// The route is immutable and shared by all drivers in a world.
const routes = new WeakMap()
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const mix = (a, b, t) => a + (b - a) * t

function prepare(points) {
  if (routes.has(points)) return routes.get(points)
  const n = points.length
  let length = 0
  const path = points.map((a, i) => {
    const b = points[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z
    const len = Math.hypot(dx, dz)
    const edge = { x: a.x, z: a.z, s: length, len, tx: dx / len, tz: dz / len }
    length += len
    return edge
  })
  for (let i = 0; i < n; i++) {
    const a = path[(i + n - 1) % n], b = path[i], c = path[(i + 1) % n]
    // Signed inverse circumradius through three consecutive samples.
    b.curve = 2 * (a.tz * b.tx - a.tx * b.tz) / Math.hypot(c.x - a.x, c.z - a.z)
    const k = Math.abs(b.curve)
    b.traffic = Math.min(20.5, Math.sqrt(3.5 / k))
    b.race = b.raceBack = Math.min(52, Math.sqrt(8.6 / k))
  }
  // Propagate braking distances twice to include the bend across the seam.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const a = path[i], b = path[(i + 1) % n]
      a.traffic = Math.min(a.traffic, Math.sqrt(b.traffic ** 2 + 2 * 3 * a.len))
      a.race = Math.min(a.race, Math.sqrt(b.race ** 2 + 2 * 4.6 * a.len))
    }
    for (let i = 0; i < n; i++) {
      const a = path[i], b = path[(i + 1) % n]
      b.raceBack = Math.min(b.raceBack, Math.sqrt(a.raceBack ** 2 + 2 * 4.6 * a.len))
    }
  }
  const route = { path, length }
  routes.set(points, route)
  return route
}

// Project onto segments, so starts, resets and short cuts need no waypoint history.
function locate(path, pos, out) {
  let best = Infinity
  for (let i = 0; i < path.length; i++) {
    const a = path[i], x = pos[0] - a.x, z = pos[2] - a.z
    const t = clamp(x * a.tx + z * a.tz, 0, a.len)
    const d = (x - t * a.tx) ** 2 + (z - t * a.tz) ** 2
    if (d >= best) continue
    best = d
    out.i = i
    out.s = a.s + t
    out.offset = x * a.tz - z * a.tx
  }
}

function sample(route, from, distance, profile, target) {
  const { path, length } = route
  let i = from.i, t = from.s - path[i].s + distance % length
  while (t >= path[i].len) {
    t -= path[i].len
    i = (i + 1) % path.length
  }
  while (t < 0) {
    i = (i + path.length - 1) % path.length
    t += path[i].len
  }
  const a = path[i], b = path[(i + 1) % path.length], f = t / a.len
  if (target) {
    target.x = a.x + t * a.tx
    target.z = a.z + t * a.tz
    target.tx = a.tx
    target.tz = a.tz
  }
  return mix(a[profile], b[profile], f)
}

function pursue(vehicle, side, distance, look) {
  const s = vehicle.state, v = Math.abs(s.speed)
  // At speed the body points slightly inside the actual direction of travel.
  const slip = clamp(s.side / Math.max(8, v), -0.04, 0.04)
  const curvature = 2 * (side / distance - 0.65 * slip) / Math.min(distance, look)
  // Effective wheelbase includes a little tyre and suspension compliance.
  const angle = Math.atan((2.9 + 0.00065 * v * v) * curvature)
  const lock = vehicle.def.steerLock
  const limit = vehicle.assist ? Math.min(lock, Math.atan(2.8 * 11.5 / Math.max(4, v * v)) + 0.075) : lock
  return clamp(angle / limit, -1, 1)
}

export function createDriver(sim, vehicle, mode) {
  const { state: s, input } = vehicle
  const route = prepare(sim.map.route)
  const traffic = mode === 'trafik', chase = mode === 'kovala', flee = mode === 'kac'
  const here = {}, other = {}, target = {}
  let pedal = 0, offset = 0, direction = 0, throttleLimit = 1
  let blocked = 0, backing = 0, turn = 0, cooldown = 0

  function pedals(dt, demand) {
    // A single signed demand releases one pedal before pressing the other.
    pedal += clamp(demand - pedal, -(traffic ? 3 : 5) * dt, (traffic ? 1.3 : 2.8) * dt)
    input.throttle = Math.max(0, pedal)
    input.brake = Math.max(0, -pedal)
    input.handbrake = 0
  }

  function stop() {
    // Holding the service brake past standstill would engage reverse.
    const slow = Math.abs(s.speed) < 0.85
    const reverse = vehicle.pt.state.gear < 0
    blocked = backing = pedal = 0
    input.throttle = 0
    input.brake = reverse ? 0 : slow ? 0.09 : 0.65
    input.handbrake = slow || reverse ? 1 : 0
    input.steer = 0
  }

  function avoidCars(dt, speed) {
    let pass = 0
    for (const car of sim.vehicles.values()) {
      if (car === vehicle) continue
      const { pos, vel } = car.state
      const dx = pos[0] - s.pos[0], dz = pos[2] - s.pos[2]
      if (dx * dx + dz * dz > 150 ** 2 || Math.abs(pos[1] - s.pos[1]) > 3) continue
      // Compare distance along the lane, including blind bends and wraparound.
      locate(route.path, pos, other)
      let gap = other.s - here.s
      if (gap < -route.length / 2) gap += route.length
      if (gap > route.length / 2) gap -= route.length
      const road = route.path[other.i]
      const lead = Math.max(0, vel[0] * road.tx + vel[2] * road.tz)
      if (traffic) {
        if (gap <= 0 || Math.abs(other.offset) > 2.4) continue
        const free = Math.max(0, gap - 7)
        if (free < 1.5 && lead < 0.5) return 0
        // Leave a time gap in a convoy and enough room to brake for a queue.
        speed = Math.min(speed, free / 1.4, Math.sqrt(lead * lead + 2 * 3 * free))
      } else if (gap > (offset > 0 ? -8 : 0) && gap < 25 + 1.8 * Math.max(0, s.speed - lead) &&
                 Math.abs(other.offset) < 2.5) {
        pass = 3.6
      }
    }
    offset += clamp(pass - offset, -2.4 * dt, 3.4 * dt)
    target.x += target.tz * offset
    target.z -= target.tx * offset
    return speed
  }

  function followRoad(dt, player, v, look) {
    locate(route.path, s.pos, here)
    const edge = route.path[here.i]
    let urgency = 0
    if (flee && player) {
      const dx = player.pos[0] - s.pos[0], dz = player.pos[2] - s.pos[2]
      const along = dx * edge.tx + dz * edge.tz
      urgency = clamp((150 - Math.hypot(dx, dz)) / 125, 0, 1)
      // Choose an escape direction once. Don't U-turn when the pursuer
      // merely draws level or crosses the road at speed.
      if (!direction || (v < 2 && Math.abs(along) > 12 && urgency > 0.5 && !backing)) {
        direction = Math.abs(along) > 2 ? -Math.sign(along) :
          Math.sign(s.fwd[0] * edge.tx + s.fwd[2] * edge.tz) || 1
      }
    } else direction = 1
    const profile = traffic ? 'traffic' : direction > 0 ? 'race' : 'raceBack'
    sample(route, here, direction * look, profile, target)
    // Look ahead by the pedal and drivetrain response time for braking,
    // but wait to pass the apex before accelerating.
    let speed = Math.min(sample(route, here, 0, profile), sample(route, here, direction * 0.65 * v, profile))
    throttleLimit = traffic ? 0.52 : 1
    if (flee) {
      throttleLimit = 0.65 + 0.35 * urgency
      speed = Math.min(speed, 25 + 20 * urgency)
    } else speed = avoidCars(dt, speed)
    return Math.abs(here.offset) > 4 ? Math.min(speed, 14) : speed
  }

  function intercept(player, v) {
    const dx = player.pos[0] - s.pos[0], dz = player.pos[2] - s.pos[2]
    const range = Math.hypot(dx, dz)
    const radial = (dx * player.vel[0] + dz * player.vel[2]) / Math.max(1, range)
    const time = Math.min(2.4, range / Math.max(10, v + 4 - radial))
    target.x = player.pos[0] + time * player.vel[0]
    target.z = player.pos[2] + time * player.vel[2]
    return 46
  }

  return function drive(dt) {
    const player = sim.vehicles.get(sim.player)?.state
    if (s.up[1] < 0 || (chase && (!player || player === s))) return stop()
    const wheels = vehicle.body?.wheels
    if (wheels) {
      for (let i = 0; i < wheels.length; i++) if (!wheels[i].attached) return stop()
    }

    const v = Math.max(0, s.speed)
    const look = 4 + 0.48 * v
    let speed = chase ? intercept(player, v) : followRoad(dt, player, v, look)
    if (speed === 0 && v < 0.85) return stop()
    const dx = target.x - s.pos[0], dz = target.z - s.pos[2]
    const distance = Math.max(1, Math.hypot(dx, dz))
    const side = dx * s.left[0] + dz * s.left[2]
    const ahead = (dx * s.fwd[0] + dz * s.fwd[2]) / distance

    cooldown = Math.max(0, cooldown - dt)
    blocked = speed > 3 && v < 0.8 && !backing && !cooldown ? blocked + dt : 0
    const away = !chase && Math.abs(here.offset) > 4 && ahead < 0
    if (!backing && !cooldown && (blocked > 2.5 || ahead < -0.25 || away)) {
      // With the route directly behind us, finish the turn towards the
      // wider, passing side of the lane.
      turn = !chase && ahead < -0.9 ? -direction : Math.sign(side) || 1
      backing = 2.5
    }
    if (backing) {
      // Start below the shift threshold for one frame to initialise the
      // gearbox hold counter even when spawned facing the wrong way.
      input.steer = v > 1 ? 0 : -turn
      pedals(dt, s.speed < -5 ? 0 : pedal >= 0 ? -0.09 : -0.7)
      if (s.speed < 1) backing -= dt
      if (backing <= 0 || (backing < 0.5 && ahead > 0.7)) {
        backing = 0
        cooldown = 3
      }
      return
    }

    // Throttle brakes in R, then selects D. Keep opposite lock until slow.
    if (s.speed < -0.9 && cooldown) input.steer = -turn
    else input.steer = ahead < 0 ? Math.sign(side) || 1 : pursue(vehicle, side, distance, look)
    if (ahead < 0.95) speed = Math.min(speed, 5 + 10 * Math.max(0, ahead) ** 4)
    const error = speed - s.speed
    const demand = 0.12 + speed * 0.003 + error * (error > 0 ? 0.24 : 0.18)
    pedals(dt, speed === 0 ? -0.4 : clamp(demand, -1, throttleLimit))
  }
}

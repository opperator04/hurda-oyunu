import test from 'node:test'
import assert from 'node:assert/strict'
import { createMap } from '../src/dunya/harita.js'
import { createSim } from '../src/fizik/benzetim.js'
import { createDriver } from '../src/fizik/surucu.js'

const map = createMap()
const ring = map.roads.find(r => r.id === 'cevre-yolu')
const dt = 0.02

function spawn(sim, pose, driver) {
  const { id } = sim.handle({ type: 'spawn', kind: 'spor', ...pose, driver, player: !driver })
  const car = sim.vehicles.get(id)
  if (!driver) car.input.handbrake = 1
  return car
}

function onRoute(i) {
  const a = map.route[i], b = map.route[(i + 1) % map.route.length]
  return { ...a, yaw: Math.atan2(b.x - a.x, b.z - a.z) }
}

function separation(a, b) {
  const p = a.state.pos, q = b.state.pos
  return Math.hypot(p[0] - q[0], p[2] - q[2])
}

// Distance to the closed polyline, including positions between samples.
function error(pos, points) {
  let min = Infinity
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    const dx = b.x - a.x, dz = b.z - a.z, x = pos[0] - a.x, z = pos[2] - a.z
    const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz)))
    min = Math.min(min, (x - t * dx) ** 2 + (z - t * dz) ** 2)
  }
  return Math.sqrt(min)
}

function tick(sim) {
  const events = sim.world.events
  events.n = 0
  sim.run(dt)
  for (let i = 0; i < events.n; i++) {
    if (events.data[i * 8 + 6] === 11) return true
  }
  return false
}

function driveRoute(mode) {
  const sim = createSim({ map, createDriver })
  const car = spawn(sim, onRoute(0), mode)
  let distance = 0, peak = 0, maxError = 0
  for (let i = 0; i < 40 / dt; i++) {
    tick(sim)
    const { speed, pos } = car.state
    distance += speed * dt
    peak = Math.max(peak, speed)
    if (i >= 3 / dt) maxError = Math.max(maxError, error(pos, map.route))
    assert.ok(error(pos, ring.points) < ring.width / 2 - 1, `${mode} left road at ${i * dt}s`)
  }
  assert.equal(car.body.damage, 0)
  assert.equal(car.body.broken, 0)
  return { distance, peak, maxError }
}

test('trafik follows the lane for 40 s and yaris covers more ground on the same road', () => {
  const traffic = driveRoute('trafik')
  assert.ok(traffic.maxError < 1.6, `lane error ${traffic.maxError} m`)
  assert.ok(traffic.distance > 550, `travelled ${traffic.distance} m`)
  assert.ok(traffic.peak * 3.6 <= 80, `peak ${traffic.peak * 3.6} km/h`)
  const race = driveRoute('yaris')
  assert.ok(race.distance > traffic.distance * 1.35, `${race.distance} vs ${traffic.distance} m`)
})

test('trafik brakes for a parked car around a bend and waits in drive', () => {
  const sim = createSim({ map, createDriver })
  const front = spawn(sim, onRoute(103), 'trafik')
  const rear = spawn(sim, onRoute(87), 'trafik')
  const resume = front.driver
  front.driver = null
  front.input.handbrake = 1
  let closest = Infinity
  for (let i = 0; i < 18 / dt; i++) {
    assert.equal(tick(sim), false)
    closest = Math.min(closest, separation(front, rear))
    if (i >= 14 / dt) {
      assert.ok(Math.abs(rear.state.speed) < 0.2)
      assert.ok(rear.pt.state.gear > 0)
    }
  }
  assert.ok(closest > 4.5 && separation(front, rear) < 11, `gap ${closest} m`)
  assert.equal(rear.body.damage, 0)
  front.driver = resume
  for (let i = 0; i < 5 / dt; i++) assert.equal(tick(sim), false)
  assert.ok(rear.state.speed > 3)
  assert.ok(separation(front, rear) > 8)
})

test('yaris passes a stopped car on the road', () => {
  const sim = createSim({ map, createDriver })
  const front = spawn(sim, onRoute(250))
  const rear = spawn(sim, onRoute(233), 'yaris')
  for (let i = 0; i < 11 / dt; i++) {
    assert.equal(tick(sim), false)
    assert.ok(error(rear.state.pos, ring.points) < ring.width / 2 - 1)
  }
  assert.ok(rear.state.pos[0] < front.state.pos[0] - 15)
  assert.equal(rear.body.damage, 0)
})

test('kovala reverses, turns and hits a parked player behind it within 25 s', () => {
  const sim = createSim({ map, createDriver })
  const hunter = spawn(sim, { x: 120, z: -220, yaw: Math.PI / 2 }, 'kovala')
  spawn(sim, { x: 45, z: -217, yaw: 0 })
  let reversed = false, hit = false
  for (let i = 0; i < 25 / dt && !hit; i++) {
    hit = tick(sim)
    if (hunter.state.speed < -1) reversed = true
  }
  assert.ok(reversed)
  assert.ok(hit)
})

test('kac opens a gap along the road across the route seam', () => {
  const sim = createSim({ map, createDriver })
  const player = spawn(sim, onRoute(map.route.length - 9))
  const runner = spawn(sim, onRoute(map.route.length - 6), 'kac')
  const start = separation(runner, player)
  for (let i = 0; i < 12 / dt; i++) {
    assert.equal(tick(sim), false)
    assert.ok(error(runner.state.pos, ring.points) < ring.width / 2 - 1)
  }
  assert.ok(separation(runner, player) > start + 150)
})

test('trafik backs out from the shoulder and rejoins the lane at 20 fps', () => {
  const sim = createSim({ map, createDriver })
  const pose = onRoute(250)
  pose.x -= 4 * Math.cos(pose.yaw)
  pose.z += 4 * Math.sin(pose.yaw)
  pose.yaw -= Math.PI / 2
  const car = spawn(sim, pose, 'trafik')
  assert.ok(error(car.state.pos, ring.points) > ring.width / 2)
  let reversed = false
  for (let i = 0; i < 200; i++) {
    sim.run(0.05)
    if (i < 60 && car.state.speed < -1) reversed = true
  }
  assert.ok(reversed)
  assert.ok(car.state.speed > 10)
  assert.ok(error(car.state.pos, map.route) < 1)
  assert.equal(car.body.damage, 0)
})

test('a disabled driver holds the car without resetting or selecting reverse', () => {
  const sim = createSim({ map, createDriver })
  const car = spawn(sim, onRoute(0), 'yaris')
  car.reset = () => assert.fail('driver reset the car')
  car.state.up[1] = -1
  car.driver(dt)
  assert.equal(car.input.throttle, 0)
  assert.equal(car.input.handbrake, 1)
  car.state.up[1] = 1
  car.body.wheels[0].attached = false
  for (let i = 0; i < 4 / dt; i++) tick(sim)
  assert.equal(car.input.throttle, 0)
  assert.equal(car.input.handbrake, 1)
  assert.ok(car.pt.state.gear > 0)
  assert.ok(Math.abs(car.state.speed) < 0.1)
})

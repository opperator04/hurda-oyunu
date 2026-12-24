import test from 'node:test'
import assert from 'node:assert/strict'
import { getHeapStatistics } from 'node:v8'
import { createPowertrain, DEFAULTS, PRESETS } from '../src/fizik/aktarma.js'

const rpmToRad = Math.PI / 30

// One rigid chassis DOF. The tyre peaks around 12% slip, with a finite
// relaxation speed near rest. Normal load follows longitudinal weight transfer.
function vehicle(config = DEFAULTS, dt = 0.0005) {
  const pt = createPowertrain(config)
  const { mass, wheels: { radius, inertia } } = config
  const input = { throttle: 0, brake: 0, clutch: 0, handbrake: 0, steer: 0 }
  const road = new Float64Array(4)
  const ws = {
    speed: 0, yawRate: 0, lateralAccel: 0, steerAngle: 0,
    load: new Float64Array(4), slipRatio: new Float64Array(4)
  }
  let accel = 0
  function tick() {
    const v = ws.speed
    const front = 0.46 * 9.81 - 0.2 * accel
    let force = -0.42 * v * Math.abs(v) - 0.012 * mass * 9.81 * Math.tanh(v)
    for (let i = 0; i < 4; i++) {
      const load = 0.5 * mass * (i < 2 ? front : 9.81 - front)
      // Bound the explicit tyre's small-slip gain at crawling speeds.
      const floor = dt * 1.24 * 1.48 * 15 * load * radius[i] ** 2 / inertia[i]
      const slip = (pt.omega[i] * radius[i] - v) / Math.max(floor, Math.abs(v))
      const fx = 1.24 * load * Math.sin(1.48 * Math.atan(15 * slip))
      ws.slipRatio[i] = slip
      ws.load[i] = load
      road[i] = -fx * radius[i]
      force += fx
    }
    pt.step(dt, input, road, ws)
    ws.speed += force / mass * dt
    accel += (force / mass - accel) * dt / 0.04
  }
  function run(seconds) {
    for (let n = Math.round(seconds / dt); n > 0; n--) tick()
  }
  function coastAt(speed) {
    ws.speed = speed
    for (let i = 0; i < 4; i++) pt.omega[i] = speed / radius[i]
  }
  return { pt, input, ws, road, dt, tick, run, coastAt }
}

test('full presets and gearing', () => {
  assert.deepEqual(DEFAULTS, PRESETS.spor)
  for (const [car, mass, layout, gears] of [
    [DEFAULTS, 1450, 'rwd', 8], [PRESETS.kamyonet, 2300, 'awd', 6],
    [PRESETS.sedan, 1150, 'fwd', 5], [PRESETS.hatchback, 960, 'fwd', 5],
    [PRESETS.kupe, 1560, 'rwd', 5], [PRESETS.suv, 1880, 'awd', 6],
    [PRESETS.minibus, 2250, 'rwd', 6]
  ]) {
    assert.equal(car.mass, mass)
    assert.equal(car.drive.layout, layout)
    assert.equal(car.gearbox.ratios.length, gears)
    assert.equal(car.wheels.radius.length, 4)
    assert.equal(car.wheels.inertia.length, 4)
    const { pt, input, run, ws } = vehicle(car)
    input.throttle = 0.65
    run(2)
    assert.ok(ws.speed > 3)
    assert.ok(pt.driveTorque[0] > 0 === (layout !== 'rwd'))
    assert.ok(pt.driveTorque[2] > 0 === (layout !== 'fwd'))
  }
  const { engine, gearbox, wheels } = DEFAULTS
  const top = engine.maxRpm * rpmToRad * wheels.radius[2] / (gearbox.final * gearbox.ratios.at(-1))
  assert.ok(Math.abs(top * 3.6 - 290) < 3)
})

for (const [kind, radius, hp, sprint, top] of [
  ['hatchback', 0.29, 80, [11, 15], [155, 180]],
  ['kupe', 0.335, 340, [4.5, 6.5], [225, 260]],
  ['suv', 0.375, 190, [8, 11], [190, 220]],
  ['minibus', 0.345, 135, [13, 19], [145, 175]]
]) {
  test(`${kind}: full-throttle acceleration, successive upshifts and top speed`, t => {
    const config = PRESETS[kind]
    assert.deepEqual(config.wheels.radius, Array(4).fill(radius))
    const { input, pt, ws, dt, tick } = vehicle(config)
    input.throttle = 1
    let time = 0, peak = 0, maxSpeed = 0, last = 1, cruise = 0
    for (let n = 1; n <= 120 / dt; n++) {
      tick()
      const speed = ws.speed * 3.6
      if (!time && speed >= 100) time = n * dt
      if (pt.state.gear !== last) {
        assert.equal(pt.state.gear, last + 1, `at ${speed} km/h`)
        last++
      }
      peak = Math.max(peak, pt.state.power / 745.7)
      maxSpeed = Math.max(maxSpeed, speed)
      if (n === 100 / dt) cruise = speed
    }
    t.diagnostic(`0–100 km/h ${time.toFixed(2)} s, top ${maxSpeed.toFixed(1)} km/h, ${peak.toFixed(1)} hp`)
    assert.equal(last, config.gearbox.ratios.length)
    assert.ok(Math.abs(peak - hp) < hp * 0.05, `${peak} hp`)
    assert.ok(time >= sprint[0] && time <= sprint[1], `${time} s`)
    assert.ok(maxSpeed >= top[0] && maxSpeed <= top[1], `${maxSpeed} km/h`)
    assert.ok(Math.abs(cruise - maxSpeed) < 1, 'speed should have settled')
    assert.equal(pt.state.stalled, false)
  })

  test(`${kind}: revving in neutral leaves the car stationary`, () => {
    const { pt, input, ws, run } = vehicle(PRESETS[kind])
    pt.selectGear(0)
    input.throttle = 1
    run(3)
    assert.equal(pt.state.gearLabel, 'N')
    assert.ok(pt.state.rpm > 0.95 * PRESETS[kind].engine.maxRpm)
    assert.ok(pt.driveTorque.every(t => t === 0))
    assert.ok(pt.omega.every(w => w === 0))
    assert.equal(ws.speed, 0)
  })
}

test('automatic holds against the brakes, creeps and never stalls', () => {
  const { pt, input, ws, run } = vehicle()
  input.brake = 1
  run(3)
  assert.equal(pt.state.gearLabel, 'D1')
  assert.equal(ws.speed, 0)
  input.brake = 0
  run(4)
  assert.ok(ws.speed > 0.4 && ws.speed < 3, `creep ${ws.speed} m/s`)
  input.brake = 1
  run(2)
  assert.equal(pt.state.stalled, false)
  assert.ok(Math.abs(pt.state.rpm - DEFAULTS.engine.idleRpm) < 100)
  assert.ok(pt.omega.every(w => w === 0))
})

for (const dt of [0.0005, 0.001]) {
  test(`spor launch with TC and static stop at dt=${dt}`, t => {
    const { input, pt, ws, tick } = vehicle(DEFAULTS, dt)
    input.throttle = 1
    let elapsed = 0, tcSteps = 0, peak = 0
    while (ws.speed < 100 / 3.6 && elapsed < 6) {
      tick()
      if (pt.state.tcActive) tcSteps++
      peak = Math.max(peak, ws.slipRatio[2])
      elapsed += dt
    }
    t.diagnostic(`0–100 km/h ${elapsed.toFixed(3)} s, peak slip ${peak.toFixed(3)}`)
    assert.ok(elapsed > 2.8 && elapsed < 5)
    assert.ok(tcSteps > 0 && peak < 0.25)
    input.throttle = 0
    input.brake = 1
    for (let n = 0; n < 5 / dt; n++) {
      tick()
      for (let i = 0; i < 4; i++) {
        if (!(pt.omega[i] >= 0)) assert.fail(`reversed wheel ${i} at ${ws.speed} m/s`)
        if (n > 4 / dt) assert.equal(pt.omega[i], 0)
      }
    }
    assert.ok(Math.abs(ws.speed) < 1e-6)
    assert.equal(pt.state.stalled, false)
  })
}

test('automatic shifts through eighth, cruise is steady, kickdown works', t => {
  const { input, pt, ws, dt, tick, coastAt } = vehicle()
  input.throttle = 1
  let last = 1, peak = 0
  for (let n = 0; n < 45 / dt; n++) {
    tick()
    peak = Math.max(peak, pt.state.power)
    if (pt.state.gear !== last) {
      assert.equal(pt.state.gear, last + 1, `at ${ws.speed * 3.6} km/h`)
      last++
    }
  }
  t.diagnostic(`peak ${Math.round(peak / 1000)} kW, ${Math.round(ws.speed * 3.6)} km/h`)
  assert.ok(peak > 310000 && peak < 350000)
  assert.equal(last, 8)
  assert.ok(ws.speed * 3.6 > 275 && ws.speed * 3.6 < 295)
  input.throttle = 0.23
  let shifts = 0
  for (let n = 0; n < 15 / dt; n++) {
    coastAt(30)
    tick()
    if (last !== pt.state.gear) shifts++
    last = pt.state.gear
  }
  assert.ok(shifts <= 1 && last >= 7, `${shifts} shifts, gear ${last}`)
  input.throttle = 1
  for (let n = 0; n < 1 / dt; n++) {
    coastAt(30)
    tick()
  }
  assert.ok(pt.state.gear < last)
})

test('ABS modulates each wheel near peak slip, disabled brakes lock', t => {
  for (const abs of [true, false]) {
    const { pt, input, ws, coastAt, dt, tick } = vehicle()
    pt.selectGear(0)
    pt.setAids({ abs })
    coastAt(40)
    input.brake = 1
    let slipSum = 0, locked = 0, cycles = 0, releasing = false
    const steps = 2 / dt
    for (let n = 0; n < steps; n++) {
      tick()
      if (n > 0.2 / dt) {
        for (let i = 0; i < 4; i++) slipSum += Math.abs(ws.slipRatio[i])
      }
      if (pt.omega[2] === 0) locked++
      const light = Math.abs(pt.brakeTorque[2]) < 0.7 * DEFAULTS.brakes.rear
      if (light && !releasing) cycles++
      releasing = light
    }
    const mean = slipSum / (4 * (steps - 0.2 / dt))
    if (abs) {
      t.diagnostic(`mean ABS slip ${mean.toFixed(3)}, ${cycles / 2} releases/s`)
      assert.ok(cycles >= 18 && cycles <= 32)
      assert.ok(mean > 0.05 && mean < 0.22)
      assert.equal(locked, 0)
    } else {
      assert.ok(locked > steps / 2)
      assert.equal(pt.state.absActive, false)
    }
  }
})

test('limiter cuts fuel with inertia and turbo lag in neutral', () => {
  const { pt, input, tick, run } = vehicle()
  pt.selectGear(0)
  input.throttle = 1
  run(0.05)
  const boost = pt.state.boost
  assert.ok(pt.state.rpm < 2000)
  run(0.3)
  assert.ok(pt.state.boost > boost)
  let cuts = 0
  for (let n = 0; n < 6000; n++) {
    tick()
    assert.ok(pt.state.rpm <= DEFAULTS.engine.maxRpm + 10)
    if (pt.state.limiter && pt.state.fuelCut) cuts++
  }
  assert.ok(cuts > 0 && pt.state.rpm > DEFAULTS.engine.maxRpm - 400)
  assert.ok(pt.state.fuel < 1)
  input.throttle = 0
  run(3)
  assert.ok(Math.abs(pt.state.rpm - DEFAULTS.engine.idleRpm) < 100)
})

test('manual clutch dump stalls, restart is isolated from the wheels', () => {
  const { pt, input, run, tick } = vehicle()
  pt.setGearboxMode('manuel')
  pt.selectGear(1)
  input.brake = input.clutch = 1
  run(0.5)
  assert.equal(pt.state.stalled, false)
  input.clutch = 0
  run(0.7)
  assert.ok(pt.state.stalled)
  assert.equal(pt.state.rpm, 0)
  pt.toggleIgnition()
  if (!pt.state.ignition) pt.toggleIgnition()
  input.brake = 0
  for (let n = 0; n < 2200; n++) {
    tick()
    assert.ok(pt.omega.every(w => Math.abs(w) < 1e-8))
    assert.ok(pt.driveTorque.every(t => Math.abs(t) < 1e-8))
  }
  input.clutch = 1
  run(1)
  assert.ok(!pt.state.stalled && pt.state.rpm > 750)
  input.clutch = 0
  run(0.2)
  assert.equal(pt.state.clutch, 1)
})

test('reverse requires selection and drives backwards', () => {
  const { pt, input, ws, run } = vehicle()
  pt.selectGear(-1)
  input.throttle = 0.6
  run(2)
  assert.equal(pt.state.gearLabel, 'R')
  assert.ok(ws.speed < -4)
  input.throttle = 0
  input.brake = 1
  run(3)
  assert.ok(pt.omega.every(w => w === 0))
  assert.equal(pt.state.gear, -1)
})

test('broken half-shaft and brake line stay disconnected under load', () => {
  const { pt, ws, input, road } = vehicle()
  pt.setWheelAttached(2, false)
  pt.omega[2] = 7
  input.throttle = 1
  let peak = 0
  for (let n = 0; n < 3000; n++) {
    if (n === 1500) input.brake = 1
    pt.step(0.0005, input, road, ws)
    assert.equal(pt.omega[2], 7)
    assert.equal(pt.driveTorque[2], 0)
    assert.equal(pt.brakeTorque[2], 0)
    peak = Math.max(peak, pt.driveTorque[3])
  }
  assert.ok(peak > 100)
  pt.reset()
  assert.ok(pt.omega.every(w => w === 0))
})

test('static friction balances external torque up to brake breakaway, in either direction', () => {
  const { pt, input, ws, road, dt } = vehicle()
  pt.selectGear(0)
  input.handbrake = 1
  pt.omega.fill(12)
  for (let n = 0; n < 150; n++) pt.step(dt, input, road, ws)
  assert.ok(Math.abs(pt.omega[0] - 12) < 1e-12)
  assert.ok(Math.abs(pt.omega[1] - 12) < 1e-12)
  assert.equal(pt.omega[2], 0)
  assert.equal(pt.omega[3], 0)
  for (let n = 0; n < 2000; n++) {
    road[2] = road[3] = n % 2 ? -2599 : 2599
    pt.step(dt, input, road, ws)
    assert.equal(pt.omega[2], 0)
    assert.equal(pt.brakeTorque[2], -road[2])
  }
  road[2] = road[3] = -2700
  pt.step(dt, input, road, ws)
  assert.equal(pt.brakeTorque[2], 2600)
  assert.ok(Math.abs(pt.omega[2] + 100 * dt / 1.6) < 1e-12)
})

test('open, limited-slip and locked differential impulses conserve angular momentum', () => {
  for (const rearDiff of ['open', 'lsd', 'locked']) {
    const pt = createPowertrain({ drive: { rearDiff } })
    const { input, ws, road, dt } = vehicle()
    pt.selectGear(0)
    pt.omega[2] = 2
    pt.omega[3] = 18
    pt.step(dt, input, road, ws)
    assert.equal(pt.driveTorque[2] + pt.driveTorque[3], 0)
    assert.ok(Math.abs(pt.omega[2] + pt.omega[3] - 20) < 1e-10)
    if (rearDiff === 'open') assert.equal(pt.omega[2], 2)
    if (rearDiff === 'lsd') assert.equal(pt.driveTorque[2], DEFAULTS.drive.lsdPreload)
    if (rearDiff === 'locked') assert.equal(pt.omega[2], pt.omega[3])
  }
})

test('AWD centre split and wheel momentum agree with reported torques', () => {
  const { pt, input, ws, road, dt } = vehicle(PRESETS.kamyonet)
  const { drive, wheels } = PRESETS.kamyonet
  input.throttle = 0.9
  road.set([-20, -21, -35, -30])
  for (let n = 0; n < 5000; n++) {
    const before = pt.omega.slice()
    if (n === 3000) input.brake = 0.8
    pt.step(dt, input, road, ws)
    const [fl, fr, rl, rr] = pt.driveTorque
    const total = fl + fr + rl + rr
    assert.ok(Math.abs(fl + fr - drive.frontShare * total) < 1e-8)
    for (let i = 0; i < 4; i++) {
      const net = pt.driveTorque[i] + pt.brakeTorque[i] + road[i]
      assert.ok(Math.abs(pt.omega[i] - before[i] - dt * net / wheels.inertia[i]) < 1e-10)
    }
  }
})

test('manual partial clutch slips at capacity then sticks without chatter', () => {
  const { pt, input, ws, road, dt } = vehicle()
  pt.setGearboxMode('manuel')
  input.clutch = 0.9
  const ratio = DEFAULTS.gearbox.final * DEFAULTS.gearbox.ratios[0]
  pt.step(dt, input, road, ws)
  assert.ok(Math.abs(2 * pt.driveTorque[2] / ratio - 82) < 1e-9)
  input.clutch = 0
  input.throttle = 0.48
  road[2] = road[3] = -250
  for (let n = 0; n < 1200; n++) {
    pt.step(dt, input, road, ws)
    if (n > 100) {
      const delta = pt.state.rpm * rpmToRad - ratio * pt.omega[2]
      assert.ok(Math.abs(delta) < 1e-8)
      assert.ok(pt.driveTorque[2] > 0)
    }
  }
})

test('sequential upshift interrupts torque, downshift blips the throttle', () => {
  const { pt, input, tick, run } = vehicle()
  pt.setGearboxMode('sirali')
  input.throttle = 0.8
  run(2)
  assert.equal(pt.state.gearLabel, '1')
  pt.shift(1)
  tick()
  assert.equal(pt.state.gearLabel, '2')
  assert.ok(pt.state.shifting)
  assert.equal(pt.state.clutch, 0)
  assert.equal(pt.driveTorque[2], 0)
  run(0.7)
  input.throttle = 0
  run(0.1)
  const before = pt.state.rpm
  pt.shift(-1)
  run(0.04)
  assert.ok(pt.state.rpm > before && pt.state.throttle > 0)
  run(0.2)
  assert.equal(pt.state.shifting, false)
  assert.equal(pt.state.gear, 1)
})

test('ESC selects the correcting wheel and cuts torque, aids can be disabled', () => {
  const { pt, input, ws, road, dt, coastAt } = vehicle()
  pt.setGearboxMode('sirali')
  coastAt(22)
  input.throttle = 1
  ws.yawRate = 0.95
  pt.step(dt, input, road, ws)
  assert.ok(pt.state.escActive && pt.state.throttle < 0.5)
  assert.ok(pt.brakeTorque[1] < 0)
  assert.ok(pt.brakeTorque.every((t, i) => i === 1 || t === 0))
  ws.yawRate = 0
  ws.steerAngle = 0.18
  pt.step(dt, input, road, ws)
  assert.ok(pt.brakeTorque[2] < 0)
  assert.ok(pt.brakeTorque.every((t, i) => i === 2 || t === 0))
  pt.setAids({ esc: false, tc: false })
  ws.slipRatio.fill(0.6)
  pt.step(dt, input, road, ws)
  assert.ok(!pt.state.escActive && !pt.state.tcActive)
  assert.ok(pt.brakeTorque.every(t => t === 0))
  assert.equal(pt.state.throttle, 1)
})

test('unequal grip releases only the locking brake', () => {
  const { pt, ws, road, dt, input, coastAt } = vehicle()
  coastAt(20)
  input.brake = 1
  ws.slipRatio[0] = -0.25
  road[0] = 540
  pt.step(dt, input, road, ws)
  assert.ok(pt.state.absActive)
  assert.ok(Math.abs(pt.brakeTorque[0]) < 540)
  assert.equal(pt.brakeTorque[1], -2600)
})

test('sustained brake work causes fade, then rotors cool', () => {
  const { pt, input, ws, road, dt, coastAt } = vehicle()
  pt.selectGear(0)
  input.brake = 1
  // Constant-speed brake dynamometer.
  for (let i = 0; i < 12 / dt; i++) {
    coastAt(58)
    pt.step(dt, input, road, ws)
  }
  const hot = pt.state.brakeTemp[0]
  assert.ok(hot > DEFAULTS.brakes.fadeStart)
  assert.ok(Math.abs(pt.brakeTorque[0]) < 0.8 * DEFAULTS.brakes.front)
  input.brake = 0
  for (let i = 0; i < 4 / dt; i++) pt.step(dt, input, road, ws)
  assert.ok(pt.state.brakeTemp[0] < hot)
})

test('a leaking radiator overheats, derates and seizes the engine', () => {
  const { pt, input, run } = vehicle()
  input.throttle = 1
  pt.damageRadiator(1)
  run(10)
  const power = pt.state.power
  run(12)
  assert.ok(pt.state.coolant > 130 && pt.state.oil > 100)
  assert.ok(pt.state.damage > 0 && pt.state.damage < 1)
  assert.ok(pt.state.power < power * 0.75)
  run(16)
  pt.toggleIgnition()
  run(1)
  assert.equal(pt.state.damage, 1)
  assert.equal(pt.state.rpm, 0)
  assert.ok(pt.state.stalled && pt.state.fuelCut)
  pt.reset()
  run(38)
  assert.ok(pt.state.coolant < 110 && pt.state.damage === 0)
  pt.damageEngine(1)
  assert.equal(pt.state.rpm, 0)
})

test('fuel depletion cuts combustion and prevents restart', () => {
  const { pt, input, run } = vehicle()
  pt.state.fuel = 1e-6
  input.throttle = 1
  run(3)
  pt.toggleIgnition()
  run(1)
  assert.equal(pt.state.fuel, 0)
  assert.ok(pt.state.fuelCut && pt.state.stalled)
  assert.equal(pt.state.rpm, 0)
})

test('closed-throttle engine braking and passive driveline dissipate energy', () => {
  const { pt, input, ws, run, tick, dt, road } = vehicle()
  pt.setGearboxMode('sirali')
  input.throttle = 1
  run(2)
  input.throttle = 0
  run(0.3)
  assert.ok(pt.state.engineTorque < 0 && pt.driveTorque[2] < 0)
  assert.ok(pt.state.fuelCut)
  const { engine, wheels, mass } = DEFAULTS
  function energy() {
    let e = mass * ws.speed ** 2 + engine.inertia * (pt.state.rpm * rpmToRad) ** 2
    for (let i = 0; i < 4; i++) e += wheels.inertia[i] * pt.omega[i] ** 2
    return e / 2
  }
  for (let n = 0; n < 2000; n++) {
    const before = energy()
    tick()
    assert.ok(energy() <= before + 1e-6)
  }
  // No idle control or contact patch work. Include clutch slip, differential
  // and brake impulses on wheels with opposite initial angular velocities.
  pt.toggleIgnition()
  pt.setGearboxMode('manuel')
  ws.speed = 0
  road.fill(0)
  pt.omega.set([-60, 10, 80, -20])
  for (let n = 0; n < 5000; n++) {
    input.clutch = 0.5 + 0.5 * Math.sin(n * 0.014)
    if (n === 1200) input.brake = 0.2
    const before = energy()
    pt.step(dt, input, road, ws)
    assert.ok(energy() <= before + 1e-7)
  }
})

test('seeded extreme controls and road impulses remain finite and deterministic', () => {
  const { pt, input, ws, road } = vehicle()
  const twin = createPowertrain()
  let seed = 0x15ab217
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let n = 0; n < 50000; n++) {
    if (n % 421 === 0) {
      const gear = Math.floor(random() * 10) - 1
      const wheel = Math.floor(random() * 4)
      const attached = random() > 0.2
      for (const p of [pt, twin]) {
        p.selectGear(gear)
        p.setWheelAttached(wheel, attached)
      }
    }
    input.throttle = random() * 4 - 1
    input.brake = random() * 3 - 1.5
    input.clutch = random()
    input.handbrake = random() > 0.8 ? 1 : 0
    input.steer = random() * 2 - 1
    ws.speed = random() * 500 - 250
    ws.yawRate = random() * 80 - 40
    ws.lateralAccel = random() * 100 - 50
    ws.steerAngle = input.steer * 1.45
    for (let i = 0; i < 4; i++) {
      road[i] = (random() - 0.5) * 2e5
      ws.slipRatio[i] = (random() - 0.5) * 1e3
      ws.load[i] = random() * 1e6
    }
    const dt = 0.0001 + 0.0009 * random()
    pt.step(dt, input, road, ws)
    twin.step(dt, input, road, ws)
    assert.ok(Number.isFinite(pt.engineReaction) && Number.isFinite(pt.state.rpm))
    for (let i = 0; i < 4; i++) {
      assert.ok(Number.isFinite(pt.omega[i]) && Number.isFinite(pt.driveTorque[i]))
      assert.ok(Number.isFinite(pt.brakeTorque[i]) && Number.isFinite(pt.state.brakeTemp[i]))
    }
    if (n % 500 === 0) {
      for (const value of Object.values(pt.state)) {
        if (typeof value === 'number') assert.ok(Number.isFinite(value))
      }
      assert.deepEqual(pt.state, twin.state)
      assert.deepEqual(pt.omega, twin.omega)
    }
  }
})

test('four warmed powertrains stay within CPU and heap budgets', t => {
  const cars = Array.from({ length: 4 }, () => createPowertrain())
  const { input, ws, road, dt } = vehicle()
  ws.load.fill(4000)
  ws.slipRatio.fill(0.09)
  ws.speed = 30
  input.throttle = 0.8
  road[2] = road[3] = -150
  for (const pt of cars) pt.selectGear(3)
  const count = 200000
  function batch() {
    for (let i = 0; i < count; i++) cars[i & 3].step(dt, input, road, ws)
  }
  batch()
  batch()
  // Warm the V8 counters too. A single boxed number per step would cost
  // multiple MB per window. Sample several windows to expose GC sawteeth.
  for (let n = 0; n < 10; n++) getHeapStatistics()
  const start = performance.now()
  let growth = 0
  for (let n = 0; n < 4; n++) {
    const before = getHeapStatistics().used_heap_size
    batch()
    growth = Math.max(growth, getHeapStatistics().used_heap_size - before)
  }
  const us = (performance.now() - start) * 1000 / (4 * count)
  t.diagnostic(`${us.toFixed(3)} µs/step, peak heap delta ${growth} bytes per ${count} steps`)
  assert.ok(us < 10)
  assert.ok(growth < 32768)
})

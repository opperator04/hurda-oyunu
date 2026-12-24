// SI units except for the engine map (rpm, gross Nm before boost and losses).
const RAD = Math.PI / 30
const AMBIENT = 22
const four = value => new Float64Array(4).fill(value)
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const unit = x => clamp(x || 0, 0, 1)

export const DEFAULTS = {
  mass: 1450,
  engine: {
    idleRpm: 900, maxRpm: 7600, inertia: 0.235,
    torqueCurve: [[0, 110], [900, 218], [1800, 318], [2800, 365], [4200, 390],
      [5400, 384], [6400, 374], [7000, 350], [7600, 313]],
    friction: 23, brakingFriction: 86,
    turbo: { maxBoost: 1.1, spoolTime: 0.32, torqueGain: 0.4 }
  },
  gearbox: {
    ratios: [4.25, 2.9, 2.22, 1.8, 1.515, 1.31, 1.15, 1.02],
    reverse: 3.7, final: 3.68, shiftTime: 0.105, clutchTorque: 820
  },
  drive: {
    layout: 'rwd', frontShare: 0.4, frontDiff: 'open', rearDiff: 'lsd',
    lsdPreload: 65, lsdLock: 0.36
  },
  brakes: { front: 2600, rear: 1500, handbrake: 2600, fadeStart: 480, fadeEnd: 780 },
  wheels: { inertia: [1.6, 1.6, 1.6, 1.6], radius: [0.38, 0.38, 0.38, 0.38] },
  coolingFactor: 1
}

export const PRESETS = {
  spor: DEFAULTS,
  kamyonet: {
    mass: 2300,
    engine: {
      idleRpm: 760, maxRpm: 4650, inertia: 0.41,
      torqueCurve: [[0, 180], [760, 260], [1300, 340], [1800, 390], [2600, 385],
        [3400, 335], [4000, 286], [4650, 215]],
      friction: 34, brakingFriction: 125,
      turbo: { maxBoost: 1.5, spoolTime: 0.48, torqueGain: 0.55 }
    },
    gearbox: {
      ratios: [4.4, 2.53, 1.65, 1.2, 0.93, 0.76], reverse: 4.1, final: 3.92,
      shiftTime: 0.23, clutchTorque: 920
    },
    drive: {
      layout: 'awd', frontShare: 0.45, frontDiff: 'open', rearDiff: 'lsd',
      lsdPreload: 125, lsdLock: 0.48
    },
    brakes: { front: 3500, rear: 2350, handbrake: 3200, fadeStart: 430, fadeEnd: 720 },
    wheels: { inertia: [2.5, 2.5, 2.5, 2.5], radius: [0.41, 0.41, 0.41, 0.41] },
    coolingFactor: 1.15
  },
  sedan: {
    mass: 1150,
    engine: {
      idleRpm: 800, maxRpm: 6650, inertia: 0.175,
      torqueCurve: [[0, 75], [800, 110], [1800, 133], [3000, 158], [4400, 172],
        [5400, 164], [6200, 149], [6650, 132]],
      friction: 15, brakingFriction: 54, turbo: null
    },
    gearbox: {
      ratios: [3.54, 2.05, 1.36, 0.97, 0.77], reverse: 3.32, final: 4.11,
      shiftTime: 0.28, clutchTorque: 305
    },
    drive: {
      layout: 'fwd', frontShare: 1, frontDiff: 'open', rearDiff: 'open',
      lsdPreload: 30, lsdLock: 0.25
    },
    brakes: { front: 1850, rear: 1050, handbrake: 1900, fadeStart: 400, fadeEnd: 680 },
    wheels: { inertia: [1.15, 1.15, 1.15, 1.15], radius: [0.315, 0.315, 0.315, 0.315] },
    coolingFactor: 0.85
  },
  hatchback: {
    mass: 960,
    engine: {
      idleRpm: 850, maxRpm: 6500, inertia: 0.15,
      torqueCurve: [[0, 44], [850, 69], [1800, 88], [3000, 106], [4100, 118],
        [5100, 119], [5800, 115], [6200, 108], [6500, 83]],
      friction: 11, brakingFriction: 40, turbo: null
    },
    gearbox: {
      ratios: [3.55, 2.05, 1.42, 1.12, 0.9], reverse: 3.46, final: 4.45,
      shiftTime: 0.34, clutchTorque: 205
    },
    drive: {
      layout: 'fwd', frontShare: 1, frontDiff: 'open', rearDiff: 'open',
      lsdPreload: 20, lsdLock: 0.2
    },
    brakes: { front: 1450, rear: 790, handbrake: 1420, fadeStart: 370, fadeEnd: 630 },
    wheels: { inertia: [0.87, 0.87, 0.87, 0.87], radius: [0.29, 0.29, 0.29, 0.29] },
    coolingFactor: 0.73
  },
  kupe: {
    mass: 1560,
    engine: {
      idleRpm: 690, maxRpm: 6500, inertia: 0.425,
      torqueCurve: [[0, 154], [690, 265], [1500, 385], [2400, 462], [3400, 494],
        [4400, 488], [5200, 479], [5800, 463], [6000, 447], [6250, 383], [6500, 250]],
      friction: 29, brakingFriction: 96, turbo: null
    },
    gearbox: {
      ratios: [2.88, 1.8, 1.32, 1.07, 0.92], reverse: 3.15, final: 3.55,
      shiftTime: 0.29, clutchTorque: 760
    },
    drive: {
      layout: 'rwd', frontShare: 0, frontDiff: 'open', rearDiff: 'lsd',
      lsdPreload: 95, lsdLock: 0.44
    },
    brakes: { front: 2250, rear: 1450, handbrake: 2200, fadeStart: 395, fadeEnd: 665 },
    wheels: { inertia: [1.48, 1.48, 1.62, 1.62], radius: [0.335, 0.335, 0.335, 0.335] },
    coolingFactor: 1.04
  },
  suv: {
    mass: 1880,
    engine: {
      idleRpm: 800, maxRpm: 6400, inertia: 0.25,
      torqueCurve: [[0, 96], [800, 140], [1600, 189], [2300, 214], [3600, 219],
        [4600, 211], [5400, 199], [5800, 186], [6100, 165], [6400, 117]],
      friction: 20, brakingFriction: 72,
      turbo: { maxBoost: 0.95, spoolTime: 0.39, torqueGain: 0.42 }
    },
    gearbox: {
      ratios: [3.65, 2.18, 1.6, 1.32, 1.1, 0.925], reverse: 3.55, final: 4.54,
      shiftTime: 0.225, clutchTorque: 510
    },
    drive: {
      layout: 'awd', frontShare: 0.57, frontDiff: 'open', rearDiff: 'lsd',
      lsdPreload: 58, lsdLock: 0.28
    },
    brakes: { front: 2850, rear: 1750, handbrake: 2600, fadeStart: 450, fadeEnd: 740 },
    wheels: { inertia: [2, 2, 2, 2], radius: [0.375, 0.375, 0.375, 0.375] },
    coolingFactor: 1.06
  },
  minibus: {
    mass: 2250,
    engine: {
      idleRpm: 750, maxRpm: 4600, inertia: 0.44,
      torqueCurve: [[0, 110], [750, 157], [1300, 196], [1750, 233], [2450, 237],
        [3100, 226], [3600, 206], [4000, 188], [4300, 148], [4600, 86]],
      friction: 28, brakingFriction: 107,
      turbo: { maxBoost: 1.35, spoolTime: 0.58, torqueGain: 0.5 }
    },
    gearbox: {
      ratios: [4.65, 2.62, 1.72, 1.28, 0.99, 0.78], reverse: 4.35, final: 4.62,
      shiftTime: 0.38, clutchTorque: 585
    },
    drive: {
      layout: 'rwd', frontShare: 0, frontDiff: 'open', rearDiff: 'open',
      lsdPreload: 0, lsdLock: 0
    },
    brakes: { front: 3050, rear: 2050, handbrake: 2850, fadeStart: 420, fadeEnd: 700 },
    wheels: { inertia: [1.87, 1.87, 1.87, 1.87], radius: [0.345, 0.345, 0.345, 0.345] },
    coolingFactor: 1.12
  }
}

function torqueAt(curve, rpm) {
  let i = 1
  while (i < curve.length && rpm > curve[i][0]) i++
  if (i === curve.length) return curve[i - 1][1]
  const a = curve[i - 1], b = curve[i]
  return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0])
}

// A dry friction impulse can remove at most the incoming angular momentum.
// The middle branch is static friction, including any road or shaft load.
function stoppedBy(momentum, limit) {
  return momentum > limit ? momentum - limit : momentum < -limit ? momentum + limit : 0
}

export function createPowertrain(config = {}) {
  const engine = { ...DEFAULTS.engine, ...config.engine }
  if (engine.turbo) engine.turbo = { ...DEFAULTS.engine.turbo, ...engine.turbo }
  const box = { ...DEFAULTS.gearbox, ...config.gearbox }
  const drive = { ...DEFAULTS.drive, ...config.drive }
  const brakes = { ...DEFAULTS.brakes, ...config.brakes }
  const { inertia, radius } = { ...DEFAULTS.wheels, ...config.wheels }
  const cooling = config.coolingFactor ?? DEFAULTS.coolingFactor
  const { idleRpm, maxRpm, turbo } = engine
  const gears = box.ratios.length
  const labels = ['N'], autoLabels = ['N']
  for (let i = 1; i <= gears; i++) {
    labels.push(String(i))
    autoLabels.push('D' + i)
  }

  const omega = four(0), driveTorque = four(0), brakeTorque = four(0)
  const attached = four(1), share = four(0)
  const momentum = four(0), brakeLimit = four(0), oldOmega = four(0)
  const release = four(0), hold = four(0)
  const aids = { abs: true, tc: true, esc: true }
  const state = {
    rpm: idleRpm, gear: 1, gearLabel: 'D1', mode: 'otomatik', clutch: 0, throttle: 0,
    boost: 0, engineTorque: 0, stalled: false, ignition: true, shifting: false,
    limiter: false, coolant: 85, oil: 80, brakeTemp: four(AMBIENT), fuel: 1,
    damage: 0, absActive: false, tcActive: false, escActive: false, power: 0, fuelCut: false
  }
  // Mutable scalars live on a persistent object. No per-tick closures, label
  // formatting, temporary vectors or replacement telemetry objects.
  const m = {
    crank: idleRpm * RAD, ratio: 0, roadRatio: 0, shifting: 0, cooldown: 0,
    downshift: false, starting: 0, interlock: false, radiator: 0, water: 1,
    tcCut: 0, wheelspin: 0,
    yawBrake: 0, yawWheel: -1, demand: 0, shiftFactor: 1, impulse: 0, shaft: 0
  }
  const pt = {
    step, omega, driveTorque, brakeTorque, engineReaction: 0, state,
    setWheelAttached, damageEngine, damageRadiator, setGearboxMode, shift,
    selectGear, setAids, toggleIgnition, reset
  }

  function updateShares() {
    const front = attached[0] + attached[1], rear = attached[2] + attached[3]
    let fraction = drive.layout === 'fwd' ? 1 : 0
    if (drive.layout === 'awd') fraction = !front ? 0 : !rear ? 1 : unit(drive.frontShare)
    for (let i = 0; i < 4; i++) {
      share[i] = attached[i] * (i < 2 ? fraction / (front || 1) : (1 - fraction) / (rear || 1))
    }
    // Same weights for torque distribution and shaft velocity conserve work.
    m.roadRatio = 0
    for (let i = 0; i < 4; i++) m.roadRatio += share[i] / radius[i]
  }

  function setWheelAttached(i, value) {
    attached[i] = value ? 1 : 0
    release[i] = 0
    if (!value) driveTorque[i] = brakeTorque[i] = 0
    updateShares()
  }

  function updateGear() {
    const g = state.gear
    state.gearLabel = g < 0 ? 'R' : (state.mode === 'otomatik' ? autoLabels : labels)[g]
    m.ratio = box.final * (g < 0 ? -Math.abs(box.reverse) : g ? box.ratios[g - 1] : 0)
  }

  function setGearboxMode(mode) {
    if (mode !== 'otomatik' && mode !== 'sirali' && mode !== 'manuel') return
    state.mode = mode
    updateGear()
  }

  function selectGear(n) {
    if (!Number.isInteger(n) || n < -1 || n > gears || n === state.gear) return
    m.downshift = n > 0 && n < state.gear
    m.shifting = n === 0 ? 0 : box.shiftTime
    state.shifting = m.shifting > 0
    m.cooldown = m.shifting + 0.42
    state.gear = n
    updateGear()
  }

  function shift(direction) {
    if (!state.shifting) selectGear(state.gear + Math.sign(direction))
  }

  function automatic(ws, input) {
    if (state.gear <= 0 || m.cooldown > 0 || !m.roadRatio || !state.ignition) return
    const base = Math.max(0, ws.speed) * m.roadRatio * box.final / RAD
    const up = Math.max(idleRpm * 2, maxRpm * (0.315 + 0.62 * unit(input.throttle)))
    const gear = state.gear
    // Compare in the lower gear in both directions, with a dead band.
    // Road speed avoids wheelspin-induced upshifts and false ABS downshifts.
    if (gear < gears && base * box.ratios[gear - 1] > up) {
      selectGear(gear + 1)
    } else if (gear > 1 && base * box.ratios[gear - 2] < up * 0.86) {
      let target = gear - 1
      while (target > 1 && base * box.ratios[target - 2] < up * 0.86) target--
      selectGear(target)
    }
  }

  function toggleIgnition() {
    if (state.ignition && !state.stalled) {
      state.ignition = false
      m.starting = 0
    } else if (state.damage < 1 && state.fuel > 0) {
      state.ignition = true
      state.stalled = false
      m.starting = 0.6
      // In gear, do not let the starter or the re-engaging clutch move
      // the car before the driver takes control of the pedal.
      m.interlock = state.mode === 'manuel' && state.gear !== 0
    }
  }

  function damageEngine(amount) {
    state.damage = unit(state.damage + unit(amount))
    if (state.damage === 1) {
      state.stalled = true
      state.ignition = false
      state.fuelCut = true
      state.throttle = state.engineTorque = state.power = pt.engineReaction = 0
      m.starting = 0
      state.rpm = m.crank = 0
    }
  }

  function damageRadiator(amount) {
    m.radiator = unit(m.radiator + unit(amount))
  }

  function setAids(options) {
    if (options.abs !== undefined) aids.abs = !!options.abs
    if (options.tc !== undefined) aids.tc = !!options.tc
    if (options.esc !== undefined) aids.esc = !!options.esc
  }

  function reset() {
    omega.fill(0)
    driveTorque.fill(0)
    brakeTorque.fill(0)
    attached.fill(1)
    release.fill(0)
    m.tcCut = m.wheelspin = m.yawBrake = 0
    m.interlock = false
    m.yawWheel = -1
    state.brakeTemp.fill(AMBIENT)
    state.gear = 1
    state.rpm = idleRpm
    m.crank = idleRpm * RAD
    m.shifting = m.cooldown = m.starting = m.radiator = 0
    m.downshift = state.shifting = state.stalled = state.limiter = false
    state.absActive = state.escActive = state.tcActive = state.fuelCut = false
    state.damage = state.clutch = state.throttle = state.boost = 0
    state.power = state.engineTorque = pt.engineReaction = 0
    state.ignition = true
    state.fuel = m.water = 1
    state.coolant = 85
    state.oil = 80
    updateShares()
    updateGear()
  }

  // Project a pair of wheels onto its brake and differential constraints
  // together. p and b are angular impulses, including the current clutch trial.
  function project(dt) {
    const impulse = m.impulse * m.ratio
    let shaft = 0
    for (let i = 0; i < 4; i += 2) {
      const kind = i === 0 ? drive.frontDiff : drive.rearDiff
      const j = i + 1
      const left = share[i] * impulse, right = share[j] * impulse
      const p = momentum[i] + left, q = momentum[j] + right
      const b = brakeLimit[i], c = brakeLimit[j]
      const a = inertia[i], d = inertia[j]
      let transfer = 0
      let wl = 0, wr = 0, locked = false
      if (kind !== 'open' && share[i] && share[j]) {
        const common = stoppedBy(p + q, b + c) / (a + d)
        // At rest both brakes can hold. Use the least cross-axle transfer
        // satisfying both static bounds. Otherwise both oppose the common spin.
        const required = common === 0
          ? Math.max(p - b, -q - c, 0) + Math.min(p + b, -q + c, 0)
          : p - Math.sign(common) * b - a * common
        transfer = required
        if (kind === 'lsd') {
          const limit = drive.lsdPreload * dt + 0.5 * drive.lsdLock * Math.abs(left + right)
          transfer = clamp(required, -limit, limit)
        }
        locked = transfer === required
        wl = wr = common
      }
      if (!locked) {
        wl = stoppedBy(p - transfer, b) / a
        wr = stoppedBy(q + transfer, c) / d
      }
      omega[i] = wl
      omega[j] = wr
      driveTorque[i] = share[i] ? (left - transfer) / dt : 0
      driveTorque[j] = share[j] ? (right + transfer) / dt : 0
      brakeTorque[i] = b ? (wl === 0 ? transfer - p : -Math.sign(wl) * b) / dt : 0
      brakeTorque[j] = c ? (wr === 0 ? -transfer - q : -Math.sign(wr) * c) / dt : 0
      shaft += wl * share[i] + wr * share[j]
    }
    m.shaft = m.ratio * shaft
  }

  // Solve for one signed clutch impulse. The free crank slows by J / inertia,
  // while the transmission speeds up. Their relative speed is continuous and
  // piecewise linear even as wheels stick. Sliding uses the full friction
  // budget, sticking uses only the impulse needed to eliminate relative speed.
  function couple(dt) {
    const free = m.crank
    const capacity = state.clutch * box.clutchTorque
    const inv = state.damage === 1 ? 0 : 1 / engine.inertia
    m.impulse = 0
    project(dt)
    let lo = 0, fLo = free - m.shaft
    if (capacity === 0 || Math.abs(fLo) < 1e-10) return
    let hi = Math.sign(fLo) * capacity * dt
    m.impulse = hi
    project(dt)
    let fHi = free - hi * inv - m.shaft
    if (fHi * fLo >= 0) {
      m.crank = Math.max(0, free - hi * inv)
      return
    }
    let trial = hi
    for (let k = 0; k < 24; k++) {
      // Secant is exact in a linear region. Safeguard around brake breakaway.
      trial = k > 2 && k % 2 ? (lo + hi) * 0.5 : lo + (hi - lo) * fLo / (fLo - fHi)
      m.impulse = trial
      project(dt)
      const error = free - trial * inv - m.shaft
      if (Math.abs(error) < 1e-10) break
      if (error * fLo > 0) {
        lo = trial
        fLo = error
      } else {
        hi = trial
        fHi = error
      }
    }
    m.crank = Math.max(0, free - trial * inv)
  }

  function engage(input) {
    const pedal = unit(input.clutch)
    const brake = Math.max(unit(input.brake), unit(input.handbrake))
    let capacity = box.clutchTorque
    if (pedal >= 0.95 || state.mode !== 'manuel' || !m.ratio) m.interlock = false
    if (!m.ratio || !m.roadRatio || m.interlock) capacity = 0
    else if (state.mode === 'manuel') capacity *= 1 - pedal
    else if (!state.ignition || state.stalled) capacity = 0
    else {
      // Centrifugal launch with a small idle preload. At low revs the
      // clutch slips under the engine, then progressively takes full torque.
      const creep = 0.044 * capacity * (1 - unit(brake * 4))
      const revs = (state.rpm - idleRpm) / (maxRpm - idleRpm)
      capacity = clamp(creep + capacity * revs * 1.5, 0, capacity)
      // On upshifts the flywheel can spin the tyres even with fuel cut.
      // Ease the automatic clutch while that stored energy is being shed.
      capacity *= 1 - unit((m.wheelspin - 0.115) * 7)
    }
    capacity *= m.shiftFactor * unit(1 - m.starting / 0.16)
    state.clutch = box.clutchTorque > 0 ? capacity / box.clutchTorque : 0
  }

  function fire(dt) {
    let throttle = m.demand
    const rpm = state.rpm, speed = rpm / maxRpm
    const running = state.ignition && !state.stalled && state.fuel > 0
    if (rpm >= maxRpm) state.limiter = true
    else if (speed < 0.978) state.limiter = false
    if (!running || state.limiter) throttle = 0

    const drag = engine.friction * (0.65 + speed) + engine.brakingFriction * speed * (1 - throttle)
    let available = torqueAt(engine.torqueCurve, rpm)
    if (turbo && turbo.maxBoost > 0) {
      const target = turbo.maxBoost * throttle * unit((rpm - 0.6 * idleRpm) / (maxRpm * 0.32))
      state.boost += (target - state.boost) * dt / (turbo.spoolTime + dt)
      available *= 1 + turbo.torqueGain * state.boost / turbo.maxBoost
    }
    available *= (1 - state.damage * 0.85) * (1 - 0.58 * unit((state.coolant - 110) / 35))
    const idle = clamp(drag + (idleRpm - rpm) * 1.5, 0, available * 0.8)
    const combustion = running && !state.limiter ? Math.max(idle, available * throttle) : 0
    state.throttle = available > 0 ? combustion / available : 0
    state.fuelCut = combustion === 0
    const starter = running && m.starting > 0 && rpm < idleRpm * 0.8 ? 65 : 0
    const net = Math.max(combustion + starter - drag, -m.crank * engine.inertia / dt)
    state.engineTorque = net
    state.power = net * m.crank
    pt.engineReaction = -net
    // Tank energy at the crank, accounting for part-load efficiency.
    state.fuel = Math.max(0, state.fuel - dt * combustion * m.crank / (5.4e8 * (0.65 + 0.35 * throttle)))
    m.crank = Math.max(0, m.crank + net * dt / engine.inertia)
  }

  function intervention(dt, ws, input) {
    const pedal = unit(input.throttle), hand = unit(input.handbrake)
    let cut = 0
    m.wheelspin = 0
    if (aids.tc && pedal > 0 && m.ratio) {
      let slip = 0
      const direction = Math.sign(m.ratio)
      for (let i = 0; i < 4; i++) {
        if (share[i]) slip = Math.max(slip, direction * ws.slipRatio[i])
      }
      const error = clamp(slip - 0.105, -0.105, 0.25)
      m.wheelspin = slip
      m.tcCut = unit(m.tcCut + 35 * dt * error)
      cut = unit(m.tcCut + 3.5 * error)
    } else {
      m.tcCut = 0
    }
    state.tcActive = cut > 0

    m.yawWheel = -1
    m.yawBrake = 0
    if (aids.esc && ws.speed > 4 && hand < 0.1) {
      // Bicycle model, bounded by lateral grip. Positive yaw turns left.
      const maxRate = 10.5 / ws.speed
      const target = clamp(ws.speed * Math.tan(ws.steerAngle) / 2.7, -maxRate, maxRate)
      const error = target - ws.yawRate
      const level = unit((Math.abs(error) - 0.12) * 1.65)
      if (level > 0) {
        // Outside front for oversteer, inside rear for understeer.
        const wheel = (error * ws.yawRate < 0 ? 0 : 2) + (error < 0 ? 1 : 0)
        if (attached[wheel]) {
          m.yawWheel = wheel
          m.yawBrake = 0.72 * level
          cut = Math.max(cut, 0.83 * level)
        }
      }
    }
    state.escActive = m.yawWheel >= 0
    m.demand *= 1 - cut
  }

  // Each hydraulic channel has its own dump, hold and reapply cycle. Estimate
  // the holding torque at impending lock, so the next pulse follows grip even
  // with different surfaces or normal loads on the two sides.
  function serviceBrake(i, demand, dt, ws, road) {
    if (!aids.abs || demand <= 0 || Math.abs(ws.speed) < 2) {
      release[i] = 0
      return demand
    }
    const slip = -Math.sign(ws.speed) * ws.slipRatio[i]
    if (release[i] <= 0 && slip > 0.145) {
      release[i] = 0.074
      hold[i] = Math.min(demand, Math.abs(road) + 9 * inertia[i] / radius[i])
    }
    if (release[i] <= 0) return demand
    state.absActive = true
    release[i] -= dt
    if (release[i] > 0.064 || slip > 0.16) return Math.min(demand, hold[i] * 0.28)
    const ramp = unit(1 - release[i] / 0.025)
    return Math.min(demand, hold[i] * (0.95 + 0.32 * ramp))
  }

  function heat(dt, ws) {
    const moving = Math.abs(ws.speed)
    for (let i = 0; i < 4; i++) {
      const work = -0.5 * brakeTorque[i] * (oldOmega[i] + omega[i])
      const loss = (state.brakeTemp[i] - AMBIENT) * (28 + 1.7 * moving)
      state.brakeTemp[i] += (Math.max(0, work) - loss) * dt / (i < 2 ? 5200 : 3800)
    }
    // Lumped coolant + block thermal mass, leaking circuit and thermostat.
    const rpm = state.rpm / maxRpm
    const running = state.ignition && !state.stalled
    m.water = Math.max(0, m.water - m.radiator * dt * (0.02 + 0.033 * rpm))
    const thermostat = unit((state.coolant - 84) / 14)
    const radiator = cooling * m.water * (1 - 0.92 * m.radiator) * thermostat
    const loss = (state.coolant - AMBIENT) * (0.03 + radiator * (0.85 + 1.3 * unit(moving / 48)))
    const waste = running ? 6 + 18 * rpm * rpm + 0.00033 * Math.max(0, state.power) : 0
    state.coolant += (waste - loss) * dt / (12 + 74 * m.water)
    state.oil += (state.coolant + (running ? rpm * 18 : 0) - state.oil) * dt / 17
    if (state.coolant > 123 && state.damage < 1) damageEngine((state.coolant - 123) * dt * 0.002)
  }

  function step(dt, input, roadTorque, ws) {
    const pedal = unit(input.throttle), brake = unit(input.brake), hand = unit(input.handbrake)
    m.cooldown = Math.max(0, m.cooldown - dt)
    m.starting = Math.max(0, m.starting - dt)
    if (state.mode === 'otomatik') automatic(ws, input)

    let throttle = pedal, shiftFactor = 1
    if (m.shifting > 0) {
      const progress = 1 - m.shifting / box.shiftTime
      shiftFactor = unit((progress - 0.52) / 0.48)
      throttle *= shiftFactor
      if (m.downshift && state.mode !== 'manuel') {
        const target = ws.speed * m.roadRatio * m.ratio / RAD
        throttle = Math.max(throttle, unit((target - state.rpm) / 450))
      }
      m.shifting = Math.max(0, m.shifting - dt)
      state.shifting = m.shifting > 0
    }
    m.demand = throttle
    m.shiftFactor = shiftFactor
    intervention(dt, ws, input)
    state.absActive = false
    for (let i = 0; i < 4; i++) {
      oldOmega[i] = omega[i]
      momentum[i] = omega[i] * inertia[i] + roadTorque[i] * dt
      const fade = 1 - 0.76 * unit((state.brakeTemp[i] - brakes.fadeStart) / (brakes.fadeEnd - brakes.fadeStart))
      const demand = Math.max(brake, i === m.yawWheel ? m.yawBrake : 0)
      const service = serviceBrake(i, attached[i] * demand * fade * (i < 2 ? brakes.front : brakes.rear),
        dt, ws, roadTorque[i])
      brakeLimit[i] = dt * (service + (i < 2 ? 0 : attached[i] * brakes.handbrake * hand))
    }

    engage(input)
    fire(dt)
    couple(dt)
    state.rpm = m.crank / RAD
    if (!state.fuel || (state.mode === 'manuel' && !m.starting && state.rpm < 0.43 * idleRpm)) {
      state.stalled = true
    }
    heat(dt, ws)
  }

  reset()
  return pt
}

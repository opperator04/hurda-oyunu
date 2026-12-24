// One entry per firing stroke in a two-revolution cycle. Unequal header
// lengths on a cross-plane V8 delay the two banks (L R R L R L L R).
const motorProfiles = [
  { // Original sound for spor, sedan, kamyonet and untyped frames.
    strength: [1.13, 0.86, 0.94, 1.06, 0.81, 1.15, 1.01, 0.89],
    offset: [-0.026, 0.041, 0.019, -0.038, 0.024, -0.015, -0.032, 0.027],
    wave: [1.14, 0.82, 0.97, 1.02, 0.78, 1.16, 1, 0.87],
    box: 96, pipe: 283, rasp: 615, echo: 0.0043, maxRpm: 7600, turbo: true, overrun: true
  },
  {
    kind: 'hatchback', strength: [0.94, 0.89, 0.91, 0.87], offset: [-0.01, 0.012, -0.007, 0.005],
    box: 125, pipe: 370, rasp: 880, echo: 0.0032, maxRpm: 6500
  },
  {
    kind: 'kupe', strength: [1.31, 0.73, 0.85, 1.22, 0.71, 1.33, 1.12, 0.78],
    offset: [-0.065, 0.086, 0.042, -0.08, 0.054, -0.038, -0.071, 0.072],
    box: 72, pipe: 191, rasp: 445, echo: 0.0068, maxRpm: 6500, overrun: true
  },
  {
    kind: 'suv', strength: [1.08, 0.99, 1.04, 0.97], offset: [0.01, -0.007, 0.006, -0.009],
    box: 92, pipe: 245, rasp: 530, echo: 0.0051, maxRpm: 6400, turbo: true
  },
  {
    kind: 'minibus', strength: [1.16, 0.92, 1.08, 0.96], offset: [-0.018, 0.028, -0.025, 0.015],
    box: 78, pipe: 176, rasp: 490, echo: 0.0072, maxRpm: 4600, turbo: true, diesel: true
  }
]
const motorIndex = new Map(motorProfiles.map((profile, i) => [profile.kind, i]))

// Keep this factory self-contained. Its source also runs in the audio thread.
function createMotor(rate, seed, profile) {
  const unit = x => Math.max(0, Math.min(1, x || 0))
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return seed / 2147483648
  }

  // Constant peak gain, including at low sample rates.
  function resonance(hz, q) {
    const angle = 2 * Math.PI * hz / rate
    const a = Math.sin(angle) / (2 * q)
    const b = a / (1 + a), c = 2 * Math.cos(angle) / (1 + a)
    const d = (a - 1) / (1 + a)
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    return x => {
      const y = b * (x - x2) + c * y1 + d * y2
      x2 = x1
      x1 = x
      y2 = y1
      y1 = y
      return y
    }
  }

  const { strength, offset, diesel } = profile
  const perStroke = 120 / strength.length
  const box = resonance(profile.box, 1.5), pipe = resonance(profile.pipe, 2.1), rasp = resonance(profile.rasp, 2.6)
  const intake = resonance(1080, 1.2), block = resonance(diesel ? 1650 : 2160, 4.8)
  const tail = new Float32Array(Math.round(rate * profile.echo))
  let tap = 0
  const slew = 1 - Math.exp(-65 / rate), dc = 1 - Math.exp(-190 / rate)
  const tickDecay = Math.exp(-590 / rate), popDecay = Math.exp(-100 / rate)
  let rpm = 0, load = 0, gate = 0, phase = 1, next = 1, cylinder = 0
  let pressure = 0, collector = 0, mean = 0, tick = 0, pop = 0, cutTime = 0
  let overrun = 0, bias = 0
  const highPass = 1 - Math.exp(-94 / rate)

  return function render(out, controls) {
    const speed = Math.min(18000, Math.max(0, controls.rpm || 0))
    const throttle = unit(controls.throttle), boost = profile.turbo ? unit(controls.boost / 1.5) : 0
    const damage = unit(controls.engineDamage)
    const on = controls.ignition !== false && !controls.stalled && speed > 30
    if (!on && gate === 0) {
      out.fill(0)
      return
    }
    if (!rpm) rpm = speed
    const demand = on ? 0.78 * throttle + 0.22 * boost : 0
    const revs = unit(speed / profile.maxRpm)
    const attack = 1 - Math.exp(-(3600 + 13200 * demand + 4400 * revs) / rate)
    const decay = Math.exp(-Math.max(220, speed / perStroke * (4.2 + demand)) / rate)
    const jitter = 0.009 + 0.028 * (1 - revs) ** 4 + 0.055 * damage
    const clatter = diesel ? 1.5 - 0.58 * revs + 0.36 * demand : 0.08
    if (profile.overrun && on && throttle < 0.12 && load > 0.32 && speed > 1800) overrun = rate * 0.85
    if (throttle > 0.2 || !on) overrun = 0
    if (!controls.limiter) cutTime = 0

    for (let i = 0; i < out.length; i++) {
      rpm += (speed - rpm) * slew
      load += (demand - load) * slew
      gate += ((on ? 1 : 0) - gate) * slew
      // One combustion stroke per cylinder per two crank revolutions.
      phase += rpm / (perStroke * rate)
      if (controls.limiter) cutTime = (cutTime + 1) % (0.091 * rate)
      if (overrun > 0) overrun--
      if (phase >= next) {
        phase -= 1
        const cut = controls.limiter && cutTime < 0.053 * rate
        const misfire = damage > 0.45 && noise() < -1 + (damage - 0.45) * 0.88
        if (on && !cut && !misfire) {
          pressure += strength[cylinder] * (1 + (0.075 + damage * 0.16) * noise())
          tick += clatter + (cylinder === 2 || cylinder === 6 ? 2.5 * damage : 0)
        }
        if (overrun > 0 && noise() < 105 / speed - 1) {
          pop = 0.62 + 0.32 * noise()
          pressure += 1.6
        }
        cylinder = (cylinder + 1) % strength.length
        next = 1 + offset[cylinder] + jitter * noise()
      }

      pressure *= decay
      tick *= tickDecay
      pop *= popDecay
      const air = noise()
      collector += attack * (pressure + air * (pop + pressure * (0.06 + 0.23 * load)) - collector)
      mean += dc * (collector - mean)
      const pulse = collector - mean
      const echo = tail[tap]
      tail[tap] = pulse - 0.34 * echo
      if (++tap === tail.length) tap = 0
      const exhaust = 0.85 * pulse + 0.24 * echo + 0.81 * box(pulse)
        + (0.45 + 0.24 * load) * pipe(pulse) + (0.15 + 0.44 * load) * rasp(pulse)
      const induction = intake(air * (0.3 + pressure)) * (0.055 + 0.35 * load + 0.12 * boost)
      const metal = block(tick * air + pop * 0.7)
      const mix = exhaust * (0.49 + 0.67 * load + 0.16 * revs) + induction + metal
      const saturated = mix / (1 + Math.abs(mix))
      bias += highPass * (saturated - bias)
      out[i] = gate * 0.84 * (saturated - bias)
    }
    if (!on && gate < 0.0001) gate = rpm = 0
  }
}

// Pure, deterministic offline render with the same controls as a vehicle frame.
export function renderEngine(controls, frames = 48000, sampleRate = 48000) {
  const out = new Float32Array(frames)
  const rate = Number.isFinite(sampleRate) ? clamp(sampleRate, 8000, 384000) : 48000
  createMotor(rate, 12345, motorProfiles[motorIndex.get(controls.kind) ?? 0])(out, controls)
  return out
}

const clamp = (x, min, max) => Math.max(min, Math.min(max, x || 0))
const unit = x => clamp(x, 0, 1)
const finite = x => Number.isFinite(x) ? x : 0

function target(param, value, now, time = 0.026) {
  if (param.setTargetAtTime) param.setTargetAtTime(value, now, time)
  else param.value = value
}

function gainNode(ctx, dest, level = 0) {
  const node = ctx.createGain()
  node.gain.value = level
  node.connect(dest)
  return node
}

function filter(ctx, dest, type, frequency, q) {
  const node = ctx.createBiquadFilter()
  node.type = type
  node.frequency.value = Math.min(ctx.sampleRate * 0.46, frequency)
  node.Q.value = q
  node.connect(dest)
  return node
}

function installMotor(makeMotor) {
  class Engine extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['rpm', 'throttle', 'boost', 'engineDamage', 'limiter', 'profile'].map(name =>
        ({ name, automationRate: 'k-rate', defaultValue: 0 }))
    }
    constructor(options) {
      super()
      // Voices can be reassigned. Keep allocation out of process().
      const { seed, profiles } = options.processorOptions
      this.motors = profiles.map(profile => makeMotor(sampleRate, seed, profile))
      this.controls = {}
    }
    process(inputs, outputs, params) {
      const c = this.controls
      c.rpm = params.rpm[0]
      c.throttle = params.throttle[0]
      c.boost = params.boost[0]
      c.engineDamage = params.engineDamage[0]
      c.limiter = params.limiter[0]
      this.motors[params.profile[0]](outputs[0][0], c)
      return true
    }
  }
  registerProcessor('hurda-v8', Engine)
}

async function loadMotor(ctx) {
  if (!ctx.audioWorklet || !globalThis.AudioWorkletNode) return false
  let url
  try {
    const source = '(' + installMotor.toString() + ')(' + createMotor.toString() + ')'
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    return true
  } catch {
    return false // file:// and content security policies vary between browsers
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}

// One two-revolution cycle, with unequal impulses for each cylinder.
// The fallback keeps the firing order even when the worklet module is denied.
function exhaustWave(ctx, profile) {
  if (!ctx.createPeriodicWave) return null
  const real = new Float32Array(97), imag = new Float32Array(97)
  const pulses = profile.wave ?? profile.strength
  for (let h = 1; h < real.length; h++) {
    for (let i = 0; i < pulses.length; i++) {
      const phase = 2 * Math.PI * h / pulses.length * (i + (pulses[i] - 1) * 0.23)
      const level = pulses[i] / (1 + 0.11 * h)
      real[h] += level * Math.cos(phase)
      imag[h] += level * Math.sin(phase)
    }
  }
  return ctx.createPeriodicWave(real, imag)
}

function workletMotor(ctx, dest, seed, fail) {
  try {
    const node = new AudioWorkletNode(ctx, 'hurda-v8', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: { seed, profiles: motorProfiles }
    })
    const p = node.parameters
    const speed = p.get('rpm'), pedal = p.get('throttle'), pressure = p.get('boost')
    const wear = p.get('engineDamage'), cut = p.get('limiter'), profile = p.get('profile')
    node.onprocessorerror = () => {
      node.disconnect()
      fail()
    }
    node.connect(dest)
    return (rpm, throttle, boost, damage, limiter, now, index) => {
      profile.value = index
      speed.value = rpm
      pedal.value = throttle
      pressure.value = boost
      wear.value = damage
      cut.value = limiter ? 1 : 0
    }
  } catch {
    return null
  }
}

function oscillatorMotor(ctx, dest, buffers) {
  const output = gainNode(ctx, dest)
  const bass = filter(ctx, output, 'peaking', 105, 1.6)
  bass.gain.value = 5
  const pipe = filter(ctx, bass, 'peaking', 345, 2)
  pipe.gain.value = 4
  const muffler = filter(ctx, pipe, 'lowpass', 900, -3)
  const crank = ctx.createOscillator()
  const waves = buffers.waves ??= []
  let current, wave
  crank.connect(muffler)
  crank.start()
  const air = noiseLayer(ctx, output, buffers.noise, 1400, 0.85)
  const knock = noiseLayer(ctx, output, buffers.grit, 2250, 4)
  let phase = 0, last = 0
  return (rpm, throttle, boost, damage, limiter, now, index) => {
    const profile = motorProfiles[index]
    if (profile !== current) {
      current = profile
      wave = waves[index] ??= exhaustWave(ctx, profile)
      if (wave && crank.setPeriodicWave) crank.setPeriodicWave(wave)
      else crank.type = 'sawtooth'
      bass.frequency.value = index ? profile.box : 105
      pipe.frequency.value = index ? profile.pipe : 345
    }
    const load = throttle * 0.78 + boost * 0.16
    const jitter = (Math.random() - 0.5) * (0.012 + 0.025 * damage)
    phase = (phase + (now - last) * rpm / 60) % 1
    last = now
    target(crank.frequency, (1 + jitter) * rpm / (wave ? 120 : 120 / profile.strength.length), now, 0.012)
    target(muffler.frequency, 520 + 2650 * load + rpm * 0.09, now)
    target(air.level, 0.08 + 0.38 * load, now)
    const clatter = profile.diesel ? 0.35 + 0.12 * load : 0
    target(knock.level, (damage + clatter) * (phase < 0.28 ? 1.6 : 0.24), now, 0.005)
    const cut = limiter && now % 0.091 < 0.053
    target(output.gain, rpm && !cut ? 0.51 + 0.49 * load : 0, now, 0.008)
  }
}

// Bake each event's layers into one voice at unlock. Glass can play
// independently over a body impact, with its own propagation and pan.
function makeBuffers(ctx) {
  const rate = ctx.sampleRate
  const random = () => 2 * Math.random() - 1
  function buffer(seconds) {
    return ctx.createBuffer(1, Math.ceil(rate * seconds), rate)
  }

  const noise = buffer(2.3), grit = buffer(2.1)
  const white = noise.getChannelData(0), grains = grit.getChannelData(0)
  for (let i = 0; i < white.length; i++) white[i] = random()
  let grain = 0
  for (let i = 0; i < grains.length; i++) {
    if (Math.random() < 140 / rate) grain = Math.random()
    grains[i] = random() * (0.12 + 0.88 * grain)
    grain *= 1 - 490 / rate
  }

  function clip(seconds, build) {
    const result = buffer(seconds), data = result.getChannelData(0)
    // Damped structural modes with an initial pitch drop under deformation.
    function ring(start, hz, drop, life, level) {
      const decay = Math.exp(-1 / (rate * life))
      const sweep = Math.exp(-4 / (rate * life))
      const end = Math.min(data.length, Math.ceil((start + life * 7) * rate))
      let phase = 0
      for (let i = Math.floor(start * rate); i < end; i++) {
        data[i] += level * Math.sin(phase)
        phase += 2 * Math.PI * (hz + drop) / rate
        drop *= sweep
        level *= decay
      }
    }
    function burst(start, life, low, high, level) {
      const a = 1 - Math.exp(-2 * Math.PI * low / rate)
      const b = 1 - Math.exp(-2 * Math.PI * high / rate)
      const decay = Math.exp(-1 / (life * rate))
      const end = Math.min(data.length, Math.ceil((start + life * 6) * rate))
      let slow = 0, fast = 0
      for (let i = Math.floor(start * rate); i < end; i++) {
        const v = random()
        slow += a * (v - slow)
        fast += b * (v - fast)
        data[i] += level * (fast - slow)
        level *= decay
      }
    }
    build(ring, burst)
    let peak = 0.001
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]))
    for (let i = 0; i < data.length; i++) {
      data[i] *= 0.91 / peak * Math.min(1, (data.length - i) / (0.012 * rate))
    }
    return result
  }

  function impact(size) {
    const crush = 0.085 + size * 0.63
    const hard = size >= 0.45
    return clip(crush + (hard ? 1.02 : 0.31), (ring, burst) => {
      // Initial shell compression and the lower, slower chassis response.
      burst(0, 0.013, 510, 9200, 1.4)
      burst(0.002, 0.042 + size * 0.045, 42, 1200, 2.65)
      ring(0.001, 164 - 42 * size, 91, 0.052, 0.62)
      ring(0.005, 98 - 43 * size, 77, 0.061 + size * 0.052, 1.1)
      ring(0.014, 315 - 106 * size, 52, 0.062, 0.24)

      // Folds arrive in groups. Each crease excites a bending panel,
      // followed by a much shorter, brighter run of tearing fasteners.
      const folds = Math.round(3 + size * 13)
      for (let i = 0; i < folds; i++) {
        const progress = (i + 0.5 + random() * 0.35) / folds
        const t = 0.009 + crush * progress ** 1.28
        const level = (1 - 0.56 * progress) * (0.86 + 0.2 * random())
        const hz = 280 + 380 * Math.random()
        ring(t, hz, 125, 0.032, level * 0.33)
        ring(t, hz * 1.71, -84, 0.022, level * 0.16)
        burst(t, 0.028, 115, hz * 3, level * 1.85)
        for (let k = 0; k < 4; k++) {
          const snap = t + Math.random() * 0.036
          burst(snap, 0.004 + 0.006 * Math.random(), 530, 5300 + 2200 * random(), level)
          ring(snap, 1640 + 650 * random(), 76, 0.009, level * 0.12)
        }
      }

      // The event stream has no individual landings. Stagger their first
      // contact across the flight time and retain each part's resonances
      // through two progressively shorter hops.
      if (!hard) return
      const pieces = Math.round(2 + size * 4)
      for (let i = 0; i < pieces; i++) {
        const metal = i % 2 === 1
        let t = 0.39 + (crush + 0.23) * (i + 0.16 * random()) / (pieces - 1)
        const hz = metal ? 1040 + 460 * random() : 475 + 161 * random()
        let level = 0.68 - 0.28 * i / pieces
        let gap = 0.09 + 0.04 * random()
        for (let k = 0; k < 3; k++) {
          burst(t, 0.008, 295, metal ? 7700 : 3300, level)
          ring(t, hz, 36, metal ? 0.032 : 0.013, level * 0.28)
          ring(t, hz * 2.37, 12, 0.014, level * 0.18)
          t += gap
          gap *= 0.39
          level *= 0.48
        }
      }
    })
  }

  const glass = clip(1.42, (ring, burst) => {
    // Safety glass unzips almost at once, then many small, inharmonic
    // contacts arrive as the crumbs rain onto the road.
    burst(0, 0.017, 320, 9500, 2.15)
    burst(0.008, 0.075, 2100, 13500, 1.05)
    ring(0, 1420, 360, 0.014, 0.44)
    const top = Math.min(6800, rate * 0.29)
    for (let i = 0; i < 176; i++) {
      const early = i < 68
      const t = early ? Math.random() ** 2 * 0.14 : 0.22 + Math.random() ** 1.55 * 0.91
      const hz = top * (0.68 + 0.31 * random())
      const level = (early ? 0.23 : 0.16) * (1 - 0.57 * t) * (0.85 + 0.3 * random())
      burst(t, 0.003, 2200, 13600, level * 2.2)
      ring(t, hz, 21, 0.012 + 0.024 * Math.random(), level)
      ring(t, hz * 1.52, -11, 0.011, level * 0.53)
      if (!early) ring(t + 0.052 + 0.035 * random(), hz, 8, 0.015, level * 0.48)
    }
  })

  const part = clip(0.76, (ring, burst) => {
    for (const t of [0, 0.104, 0.18, 0.235, 0.273]) {
      burst(t, 0.021, 270, 6600, 1.8 - 4 * t)
      for (const hz of [264, 437, 732, 1294, 1871]) {
        ring(t, hz + 13 * random(), 18, 0.07 - 0.12 * t, 0.31 - t)
      }
    }
  })
  const bang = clip(0.62, (ring, burst) => {
    ring(0, 68, 163, 0.052, 1)
    burst(0, 0.015, 100, 12600, 2.4)
    burst(0.003, 0.082, 32, 730, 4.2)
    burst(0.047, 0.108, 1080, 8600, 0.56)
  })
  const gear = clip(0.15, (ring, burst) => {
    burst(0, 0.009, 440, 7400, 1)
    ring(0, 917, 80, 0.01, 0.35)
    burst(0.033, 0.014, 80, 1910, 1.1)
    ring(0.033, 252, 100, 0.018, 0.6)
  })
  const starter = clip(0.44, (ring, burst) => {
    burst(0, 0.016, 400, 4100, 1)
    for (let i = 0; i < 6; i++) {
      const t = i * (0.083 - i * 0.005)
      ring(t, 61 + i * 7, 31, 0.042, 0.58)
      ring(t, 477 + 41 * i, -120, 0.036, 0.22)
      burst(t, 0.032, 350, 2700, 1)
    }
  })
  const stall = clip(0.41, (ring, burst) => {
    for (const t of [0, 0.068, 0.19]) {
      ring(t, 71 - 120 * t, 77, 0.039, 1 - 3 * t)
      burst(t, 0.028, 100, 1180, 1.5)
    }
  })
  const vent = clip(0.53, (ring, burst) => {
    burst(0, 0.093, 1260, 9300, 1)
    for (let i = 0; i < 5; i++) {
      burst(0.022 + 0.046 * i, 0.042, 490, 4900 - i * 620, 1.26 - 0.19 * i)
    }
  })
  return { noise, grit, glass, impacts: [impact(0), impact(0.22), impact(0.45), impact(0.72), impact(1)],
    part, bang, gear, starter, stall, vent, cockpit: cockpitClips(clip) }
}

function cockpitClips(clip) {
  const relay = clip(0.065, (ring, burst) => {
    burst(0, 0.002, 1100, 7600, 1)
    ring(0, 1680, 95, 0.005, 0.6)
    ring(0.003, 830, 40, 0.008, 0.32)
  })
  const dugme = clip(0.09, (ring, burst) => {
    burst(0, 0.004, 650, 5500, 1)
    ring(0, 1130, 180, 0.005, 0.4)
    burst(0.018, 0.006, 430, 3200, 0.75)
    ring(0.018, 610, 50, 0.009, 0.5)
  })
  const vites = clip(0.21, (ring, burst) => {
    burst(0, 0.035, 170, 1500, 1)
    ring(0, 345, 95, 0.013, 0.28)
    burst(0.072, 0.011, 270, 4200, 1.3)
    ring(0.072, 151, 68, 0.021, 0.72)
    ring(0.079, 518, 20, 0.011, 0.24)
  })
  const elfreni = clip(0.33, (ring, burst) => {
    for (let i = 0; i < 6; i++) {
      const t = i * (0.048 - i * 0.002)
      burst(t, 0.007, 600, 6200, 1)
      ring(t, 860 + 52 * i, 90, 0.008, 0.47)
      ring(t, 305, 60, 0.012, 0.22)
    }
    ring(0.218, 142, 75, 0.018, 0.6)
  })
  const elfreniBirak = clip(0.24, (ring, burst) => {
    ring(0, 1180, 80, 0.008, 0.42)
    burst(0, 0.042, 280, 2300, 1)
    burst(0.1, 0.014, 105, 1400, 1.5)
    ring(0.1, 124, 67, 0.021, 0.78)
  })
  const pedal = clip(0.115, (ring, burst) => {
    burst(0, 0.018, 120, 980, 0.8)
    ring(0.008, 174, 30, 0.017, 0.43)
  })
  return { relay, controls: {
    dugme: [dugme, 0.15], vites: [vites, 0.23], elfreni: [elfreni, 0.21],
    elfreniBirak: [elfreniBirak, 0.22], pedal: [pedal, 0.027]
  } }
}

const horns = {
  sedan: { hz: [370, 440], harmonics: [1, 0.62, 0.37, 0.16, 0.1] },
  kamyonet: { hz: [220], harmonics: [1, 0.55, 0.29, 0.12, 0.07] },
  spor: { hz: [420, 510], harmonics: [1, 0.91, 0.7, 0.48, 0.29, 0.16] },
  hatchback: { hz: [490], harmonics: [1, 0.86, 0.49, 0.24, 0.12] },
  kupe: { hz: [310, 390], harmonics: [1, 0.74, 0.52, 0.32, 0.18, 0.09] },
  suv: { hz: [400, 500], harmonics: [1, 0.48, 0.32, 0.13, 0.06] },
  minibus: { hz: [280], harmonics: [1, 0.92, 0.67, 0.36, 0.19, 0.11] }
}

function hornBuffer(ctx, { hz, harmonics }) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate / 2), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  // Yarım saniyede tam periyotlar ve hafif diyafram titreşimi.
  for (let i = 0; i < data.length; i++) {
    const t = Math.PI * i / data.length
    const flutter = 0.09 * Math.sin(6 * t)
    let sum = 0
    for (let j = 0; j < hz.length; j++) {
      const phase = hz[j] * t + flutter
      for (let h = 0; h < harmonics.length; h++) sum += harmonics[h] * Math.sin((h + 1) * phase)
    }
    data[i] = sum
  }
  return normalizeLoop(buffer)
}

function wiperBuffer(ctx, noise) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.round(rate * 1.5), rate)
  const data = buffer.getChannelData(0), white = noise.getChannelData(0)
  const low = 1 - Math.exp(-2 * Math.PI * 230 / rate)
  const high = 1 - Math.exp(-2 * Math.PI * 1650 / rate)
  let slow = 0, fast = 0
  for (let i = 0; i < data.length; i++) {
    const phase = 2 * Math.PI * i / data.length
    const speed = Math.abs(Math.sin(phase))
    // Dönüş noktalarında lastik susar, redüktör uğultusu sürer.
    const motor = 144 * phase + 0.7 * Math.sin(2 * phase)
    const hum = 0.052 * Math.sin(motor) + 0.021 * Math.sin(2 * motor)
    slow += low * (white[i] - slow)
    fast += high * (white[i] - fast)
    const rubber = Math.sin(465 * phase + 65 * Math.sin(phase) + 1.6 * Math.sin(39 * phase))
    data[i] = hum + speed * (0.7 * (fast - slow) + 0.075 * rubber)
  }
  return normalizeLoop(buffer)
}

function normalizeLoop(buffer) {
  const data = buffer.getChannelData(0)
  let peak = 0.001
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]))
  for (let i = 0; i < data.length; i++) data[i] *= 0.91 / peak
  return buffer
}

function loopVoice(ctx, dest, level) {
  let source, gain, pitch
  return (buffer, speed = 1) => {
    const now = ctx.currentTime
    if (source && source.buffer !== buffer) {
      target(gain, 0, now, 0.012)
      source.stop(now + 0.12)
      source = null
    }
    if (!buffer) return
    if (!source) {
      const output = gainNode(ctx, dest)
      source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.playbackRate.value = speed
      source.connect(output)
      source.start(now)
      gain = output.gain
      target(gain, level, now, 0.006)
    } else if (speed !== pitch) {
      target(source.playbackRate, speed, now, 0.055)
    }
    pitch = speed
  }
}

function spatialNode(ctx, dest) {
  if (!ctx.createStereoPanner) return gainNode(ctx, dest, 1)
  const node = ctx.createStereoPanner()
  node.connect(dest)
  return node
}

function shotPool(ctx, dest) {
  const slots = Array.from({ length: 24 }, () => {
    const pan = spatialNode(ctx, dest)
    return { pan, gain: gainNode(ctx, pan), until: 0 }
  })
  // Web Audio sources are single-use. Refill outside events/update, with
  // one extra burst in reserve while ended callbacks await the main thread.
  const ready = new Array(slots.length + 6)
  let available = 0
  function replenish() {
    const source = ctx.createBufferSource()
    source.onended = replenish
    ready[available++] = source
  }
  while (available < ready.length) replenish()
  return (buffer, level, pan, pitch = 1, delay = 0) => {
    if (level < 0.002 || !available) return
    const now = ctx.currentTime
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      if (slot.until > now) continue
      const source = ready[--available]
      ready[available] = null
      source.buffer = buffer
      source.playbackRate.value = pitch
      source.connect(slot.gain)
      slot.gain.gain.value = level
      if (slot.pan.pan) slot.pan.pan.value = pan
      source.start(now + delay)
      slot.until = now + delay + buffer.duration / pitch
      break
    }
  }
}

const SOUND_SPEED = 343
const attenuation = d => 1 / (1 + Math.max(0, d - 3) * 0.088)
const coord = x => clamp(x, -1e6, 1e6)
function panAt(right, x, y, z, d) {
  return clamp((x * right.x + y * right.y + z * right.z) / Math.max(d, 1), -1, 1)
}

function collisionMixer(ctx, dest, buffers, play, right) {
  const scrape = noiseLayer(ctx, dest, buffers.grit, 1560, 2, true)
  const drag = noiseLayer(ctx, dest, buffers.noise, 384, 5, true)
  const skidding = noiseLayer(ctx, dest, buffers.noise, 1180, 10, true)
  // Limit repetitive contacts before scheduling any Web Audio nodes. Keep
  // the loudest hit per body and event kind, even if it came last.
  const picks = Array.from({ length: 5 }, () =>
    ({ type: 0, power: 0, id: 0, level: 0, pan: 0, distance: 0, speed: 0 }))
  let credit = 6, last = 0
  return (data, count, listener) => {
    const now = ctx.currentTime
    credit = Math.min(6, credit + 27 * (now - last))
    last = now
    const end = Math.min(Math.floor(data.length / 8), Math.floor(count)) * 8
    let n = 0, grind = 0, dragPan = 0, dragSpeed = 0, slip = 0, slipPan = 0
    for (let i = 0; i < end; i += 8) {
      const x = coord(data[i]) - coord(listener?.x)
      const y = coord(data[i+1]) - coord(listener?.y)
      const z = coord(data[i+2]) - coord(listener?.z)
      const distance = Math.sqrt(x*x + y*y + z*z)
      if (distance > 220) continue
      const type = data[i+3], power = clamp(data[i+4], 0, 1e6), id = data[i+7]
      const falloff = attenuation(distance)
      if (type === 1 || type === 4) {
        const speed = clamp(data[i+5], 0, 100)
        const intensity = falloff * Math.sqrt(unit(power / 5000) * unit(speed / 12))
        if (type === 1 && intensity > grind) {
          grind = intensity
          dragSpeed = speed
          dragPan = panAt(right, x, y, z, distance)
        } else if (type === 4 && data[i+6] <= 1 && intensity > slip) {
          slip = intensity
          slipPan = panAt(right, x, y, z, distance)
        }
        continue
      }
      let level
      if (type === 0 && power > 0) level = 1.22 * Math.sqrt(unit(power / 400))
      else if (type === 2) level = power >= 3 ? 0.84 : 0.47
      else if (type === 3) level = 1.5
      else if (type === 5 && power > 0) level = 0.69 * Math.sqrt(unit(power / 0.9))
      else continue
      level *= falloff
      let j = 0, weakest = 0
      for (; j < n; j++) {
        if (picks[j].type === type && picks[j].id === id) break
        if (picks[j].level < picks[weakest].level) weakest = j
      }
      if (j === picks.length) j = weakest
      if (j < n && picks[j].level >= level) continue
      if (j === n) n++
      const hit = picks[j]
      hit.type = type
      hit.power = power
      hit.speed = clamp(data[i+5], 0, 100)
      hit.id = id
      hit.level = level
      hit.pan = panAt(right, x, y, z, distance)
      hit.distance = distance
    }
    if (grind) {
      excite(scrape, grind * 1.05, 1050 + 27 * dragSpeed, dragPan, now)
      excite(drag, grind * 0.66, 320 + 6 * dragSpeed, dragPan, now)
    }
    // A short slip may occur entirely between two wheel snapshots.
    if (slip) excite(skidding, slip * 0.41, 980 + 410 * slip, slipPan, now)
    while (credit >= 1 && n) {
      let j = 0
      for (let k = 1; k < n; k++) if (picks[k].level > picks[j].level) j = k
      const hit = picks[j]
      picks[j] = picks[--n]
      picks[n] = hit
      let sound, pitch = 1
      if (hit.type === 0) {
        const p = hit.power
        sound = buffers.impacts[p >= 310 ? 4 : p >= 210 ? 3 : p >= 110 ? 2 : p >= 40 ? 1 : 0]
        pitch = 1.12 - unit(p / 400) * 0.21
      } else if (hit.type === 2) {
        sound = buffers.part
        pitch = hit.power >= 3 ? 0.58 : 1
      } else if (hit.type === 5) {
        sound = buffers.glass
        pitch = 1.04 - 0.13 * unit(hit.power / 0.9) + 0.09 * unit(hit.speed / 38)
      } else sound = buffers.bang
      const variation = hit.type === 0 ? 0.035 : 0.1
      play(sound, hit.level, hit.pan, pitch * (1 + variation * (2 * Math.random() - 1)), hit.distance / SOUND_SPEED)
      credit--
    }
  }
}

function noiseLayer(ctx, dest, buffer, hz, q, spatial = false) {
  const pan = spatial ? spatialNode(ctx, dest) : null
  const gain = gainNode(ctx, pan || dest)
  const band = filter(ctx, gain, 'bandpass', hz, q)
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.connect(band)
  source.start(0, Math.random() * buffer.duration)
  return {
    level: gain.gain, frequency: band.frequency, rate: source.playbackRate, pan: pan?.pan,
    maxHz: 0.46 * ctx.sampleRate
  }
}

function texture(layer, level, hz, now, smooth = 0.039) {
  target(layer.level, level, now, smooth)
  if (level > 0) target(layer.frequency, Math.min(layer.maxHz, hz), now, smooth)
}

function excite(layer, level, hz, pan, now) {
  if (layer.pan) target(layer.pan, pan, now)
  layer.level.cancelScheduledValues?.(now)
  texture(layer, level, hz, now, 0.013)
  target(layer.level, 0, now + 0.055, 0.036)
}

function roadNoise(ctx, dest, buffers) {
  const rumble = noiseLayer(ctx, dest, buffers.noise, 120, 0.65)
  const hiss = noiseLayer(ctx, dest, buffers.noise, 1650, 0.83)
  const rattle = noiseLayer(ctx, dest, buffers.grit, 1800, 1.6)
  const rubber = noiseLayer(ctx, dest, buffers.noise, 860, 14)
  const edge = noiseLayer(ctx, dest, buffers.noise, 1380, 7)
  let wander = 0
  return (wheels, speed, doppler, dt, now) => {
    let weight = 0, loose = 0, stone = 0, slip = 0, rim = 0, sliding = 0
    for (let i = 0; i < 4; i++) {
      const w = wheels?.[i]
      if (!w || w.contact === false) continue
      const load = unit(w.load / 4700)
      const slide = clamp(w.sliding, 0, 100)
      weight += load
      if (w.burst) {
        rim += load * unit((speed + slide) / 11)
      } else if (w.surface >= 2) {
        loose += load
        if (w.surface === 4 || w.surface === 5) stone += load
      } else {
        slip += load * unit((slide - 0.6) / 9)
        sliding = Math.max(sliding, slide)
      }
    }
    const roll = Math.sqrt(unit(weight / 3) * unit(speed / 41))
    const rough = unit(loose / 3), gravel = unit(stone / 3)
    const grind = Math.sqrt(unit(rim))
    const squeal = Math.sqrt(unit(slip / 2.4))
    const motion = Math.min(speed, 75)
    wander += (Math.random() - 0.5 - wander) * Math.min(1, dt * 23)
    const pitch = (690 + 520 * Math.sqrt(unit(sliding / 27)) + wander * 310) * doppler
    texture(rumble, roll * (0.38 + 0.62 * rough), (57 + 2.8 * motion - 22 * rough) * doppler, now)
    texture(hiss, roll * (0.042 + 0.24 * rough) + 0.16 * grind,
      (1350 + 12 * motion + 1150 * gravel) * doppler, now)
    texture(rattle, roll * gravel * 1.3 + grind * 1.85, (1050 + 17 * motion) * doppler, now)
    target(rattle.rate, 0.49 + 0.021 * motion, now)
    texture(rubber, 1.72 * squeal, pitch, now, 0.021)
    texture(edge, 0.64 * squeal + 0.88 * grind, pitch * (1.41 - 0.23 * wander) + 550 * grind, now)
  }
}

function carVoice(ctx, dest, worklet, buffers, play, seed) {
  const pan = spatialNode(ctx, dest)
  const gain = gainNode(ctx, pan)
  const cabin = filter(ctx, gain, 'lowpass', 12000, -3)
  let motor = worklet && workletMotor(ctx, cabin, seed, fallback)
  function fallback() {
    worklet = false
    motor = oscillatorMotor(ctx, cabin, buffers)
  }
  if (!motor) fallback()
  const road = roadNoise(ctx, cabin, buffers)
  const turbo = noiseLayer(ctx, cabin, buffers.noise, 1800, 30)
  let id = null, index = 0, wasOn = false, oldGear = 0, oldThrottle = 0, lastBoost = 0, ventTime = 0
  return {
    get id() { return id },
    stop(now) {
      if (id === null) return
      id = null
      target(gain.gain, 0, now)
      motor(0, 0, 0, 0, false, now, index)
    },
    update(car, listener, velocity, right, dt, now) {
      const x = coord(car.pos?.x) - coord(listener?.x)
      const y = coord(car.pos?.y) - coord(listener?.y)
      const z = coord(car.pos?.z) - coord(listener?.z)
      const d = Math.sqrt(x*x + y*y + z*z)
      const inside = car.player ? unit((4 - d) / 1.8) : 0
      const balance = panAt(right, x, y, z, d) * (car.player ? 0.28 * (1 - inside) : 1)
      const level = (car.player ? 1.07 : 0.73) * attenuation(d)
      const radial = (x * (coord(car.vel?.x) - velocity.x) + y * (coord(car.vel?.y) - velocity.y)
        + z * (coord(car.vel?.z) - velocity.z)) / Math.max(d, 1)
      const doppler = car.player ? 1 : SOUND_SPEED / (SOUND_SPEED + clamp(radial, -130, 160))
      if (pan.pan) target(pan.pan, balance, now)
      target(gain.gain, level, now)
      target(cabin.frequency, Math.min(ctx.sampleRate * 0.46,
        (14800 - 13100 * inside) / (1 + d * 0.014)), now, 0.065)

      index = motorIndex.get(car.kind) ?? 0
      const profile = motorProfiles[index]
      const on = car.ignition !== false && !car.stalled
      const rpm = on ? clamp(car.rpm, 0, 12000) : 0
      const throttle = on ? unit(car.throttle) : 0
      const boost = on && profile.turbo ? clamp(car.boost, 0, 1.5) : 0
      const revs = unit(rpm / (finite(car.maxRpm) || profile.maxRpm))
      const lift = oldThrottle > 0.34 && throttle < 0.19 && !car.limiter
      if (id === car.id) {
        if (wasOn !== on) play(on ? buffers.starter : buffers.stall, level * 0.51, balance, doppler)
        if (oldGear !== car.gear) play(buffers.gear, level * 0.37, balance, doppler)
        if (!profile.diesel && lift && lastBoost > 0.2 && now >= ventTime) {
          play(buffers.vent, level * lastBoost * 0.49, balance, doppler)
          ventTime = now + 0.32
        }
        if (profile.overrun && !worklet && on && lift && rpm > 1800) {
          play(buffers.bang, level * 0.22, balance, 1.35 * doppler, 0.061)
        }
      } else ventTime = 0
      id = car.id
      oldGear = car.gear
      wasOn = on
      oldThrottle = throttle
      lastBoost = boost
      motor(rpm * doppler, throttle, boost, unit(car.engineDamage), car.limiter, now, index)
      texture(turbo, boost * (0.2 + throttle * 0.35),
        (840 + 1140 * boost + 900 * revs) * doppler * (profile.diesel ? 0.72 : 1), now, 0.08)
      road(car.wheels, Math.abs(clamp(car.speed, -200, 200)), doppler, dt, now)
    }
  }
}

// Resolve the camera's local +X (screen right) without importing three.js.
function orient(right, camera) {
  const m = camera?.matrixWorld?.elements, q = camera?.quaternion
  if (m) {
    right.x = finite(m[0])
    right.y = finite(m[1])
    right.z = finite(m[2])
  } else if (q) {
    right.x = finite(1 - 2 * (q.y*q.y + q.z*q.z))
    right.y = finite(2 * (q.x*q.y + q.w*q.z))
    right.z = finite(2 * (q.x*q.z - q.w*q.y))
  } else {
    right.x = 1
    right.y = right.z = 0
  }
}

function vehicleMixer(ctx, dest, worklet, buffers, play, right) {
  const wind = noiseLayer(ctx, dest, buffers.noise, 410, 0.69)
  const vehicles = new Array(5), voices = new Array(5), distances = new Float64Array(5)
  const velocity = { x: 0, y: 0, z: 0 }
  let lastX, lastY, lastZ, seed = 17
  return (dt, cars, camera) => {
    const now = ctx.currentTime, listener = camera?.position
    dt = clamp(dt, 0.001, 0.2)
    orient(right, camera)
    const x = coord(listener?.x), y = coord(listener?.y), z = coord(listener?.z)
    vehicles.fill(null)
    distances.fill(180 * 180)
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i]
      if (!car || (car.asleep && !car.player)) continue
      const dx = coord(car.pos?.x) - x, dy = coord(car.pos?.y) - y, dz = coord(car.pos?.z) - z
      const d2 = dx*dx + dy*dy + dz*dz
      if (car.player) {
        vehicles[0] = car
        distances[0] = d2
      } else if (d2 < distances[4]) {
        let k = 4
        while (k > 1 && d2 < distances[k-1]) {
          vehicles[k] = vehicles[k-1]
          distances[k] = distances[k-1]
          k--
        }
        vehicles[k] = car
        distances[k] = d2
      }
    }
    const player = vehicles[0]
    // Follow the car's velocity in chase views so orbiting doesn't shift pitch.
    const follow = distances[0] < 16 * 16 && player?.vel
    velocity.x = follow ? coord(follow.x) : finite((x - lastX) / dt)
    velocity.y = follow ? coord(follow.y) : finite((y - lastY) / dt)
    velocity.z = follow ? coord(follow.z) : finite((z - lastZ) / dt)
    lastX = x
    lastY = y
    lastZ = z
    const speed = Math.abs(clamp(player?.speed, -200, 200))
    texture(wind, 0.36 * unit(speed / 63) ** 1.6 * attenuation(Math.sqrt(distances[0])),
      260 + speed * 7, now, 0.13)

    // Move existing voices with their cars when the distance order changes.
    for (let i = 1; i < 5 && vehicles[i]; i++) {
      for (let j = 1; j < 5; j++) {
        if (voices[j]?.id !== vehicles[i].id) continue
        const tmp = voices[i]
        voices[i] = voices[j]
        voices[j] = tmp
        break
      }
    }
    for (let i = 0; i < 5; i++) {
      if (vehicles[i]) {
        voices[i] ??= carVoice(ctx, dest, worklet, buffers, play, ++seed)
        voices[i].update(vehicles[i], listener, velocity, right, dt, now)
      } else voices[i]?.stop(now)
    }
  }
}

function masterBus(ctx, output) {
  // Compressor attack still lets transients through. Bound those with a
  // memoryless soft knee, including sums above the waveshaper input range.
  const limiter = ctx.createWaveShaper()
  const curve = new Float32Array(4097)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 2048 - 1) * 2
    curve[i] = Math.abs(x) < 0.58 ? x : Math.sign(x) *
      (0.58 + 0.34 * Math.tanh((Math.abs(x) - 0.58) / 0.34))
  }
  limiter.curve = curve
  limiter.connect(output)
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -13
  compressor.knee.value = 12
  compressor.ratio.value = 2.6
  compressor.attack.value = 0.009
  compressor.release.value = 0.18
  compressor.connect(gainNode(ctx, limiter, 0.5))
  return filter(ctx, compressor, 'highpass', 24, -3)
}

export function createSound() {
  let ctx, master, loading, mixEvents, mixCars
  let volume = 1, paused = false, muted = false
  let unlocked = false, hornKind = null, wiperSpeed = 0, phase = false
  let play, buffers, hornLoop, wiperLoop, sweep
  const hornClips = {}

  function audible() {
    return unlocked && !paused && !muted && volume > 0
  }

  function applyLoops() {
    if (!unlocked) return
    const on = audible()
    if (on && hornKind) hornClips[hornKind] ??= hornBuffer(ctx, horns[hornKind])
    if (on && wiperSpeed) sweep ??= wiperBuffer(ctx, buffers.noise)
    hornLoop(on && hornKind ? hornClips[hornKind] : null)
    wiperLoop(on && wiperSpeed ? sweep : null, wiperSpeed === 2 ? 1.55 : 1)
  }

  function applyVolume() {
    if (master) target(master.gain, muted || paused ? 0 : volume, ctx.currentTime, 0.012)
    applyLoops()
  }

  async function init() {
    const worklet = await loadMotor(ctx)
    master = gainNode(ctx, ctx.destination)
    const bus = masterBus(ctx, master)
    buffers = makeBuffers(ctx)
    const right = { x: 1, y: 0, z: 0 }
    play = shotPool(ctx, bus)
    hornLoop = loopVoice(ctx, bus, 0.48)
    wiperLoop = loopVoice(ctx, bus, 0.12)
    mixEvents = collisionMixer(ctx, bus, buffers, play, right)
    mixCars = vehicleMixer(ctx, bus, worklet, buffers, play, right)
    applyVolume()
  }

  async function unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return
    try {
      ctx ??= new Audio()
      // Resume synchronously within the user gesture, including later retries.
      const resume = ctx.state === 'running' ? undefined : ctx.resume?.()
      loading ??= init()
      await Promise.all([loading, resume])
      if (!unlocked) {
        unlocked = true
        applyLoops()
      }
    } catch {
      // Autoplay policy and audio devices must never block the simulation.
    }
  }

  return {
    unlock,
    horn(on, kind) {
      const next = on ? (Object.hasOwn(horns, kind) ? kind : 'sedan') : null
      if (next === hornKind) return
      hornKind = next
      applyLoops()
    },
    indicator(value) {
      if (phase === !!value) return
      phase = !!value
      if (audible()) play(buffers.cockpit.relay, 0.17, 0, phase ? 1 : 0.84)
    },
    wiper(speed) {
      const next = speed === 1 || speed === 2 ? speed : 0
      if (next === wiperSpeed) return
      wiperSpeed = next
      applyLoops()
    },
    control(name) {
      if (!audible() || !Object.hasOwn(buffers.cockpit.controls, name)) return
      const [buffer, level] = buffers.cockpit.controls[name]
      play(buffer, level, 0)
    },
    events(data, count, listenerPosition) {
      if (!paused && !muted && mixEvents && data) mixEvents(data, count, listenerPosition)
    },
    update(dt, cars, camera) {
      if (!paused && mixCars && cars) mixCars(dt, cars, camera)
    },
    setVolume(value) { volume = unit(value); applyVolume() },
    setMuted(value) { muted = !!value; applyVolume() },
    setPaused(value) { paused = !!value; applyVolume() }
  }
}

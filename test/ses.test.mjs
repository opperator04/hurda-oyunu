import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { runInNewContext } from 'node:vm'
import { createSound, renderEngine } from '../src/ses.js'

class Param {
  constructor(value = 0) { this.value = value }
  set value(x) {
    assert.ok(Number.isFinite(x), 'non-finite audio parameter ' + x)
    this.current = x
  }
  get value() { return this.current }
  setTargetAtTime(x, time, duration) {
    assert.ok(Number.isFinite(time) && time >= 0 && Number.isFinite(duration) && duration > 0)
    this.value = x
    this.last = { x, time, duration }
  }
}

class FakeContext {
  sampleRate = 24000
  currentTime = 0
  destination = {}
  shots = []
  loops = []
  oscillators = []
  engines = []
  filters = []
  make(node = {}) {
    node.connect = output => (node.output = output)
    return node
  }
  createGain() {
    const node = this.make({ gain: new Param(1) })
    this.master ??= node
    return node
  }
  createStereoPanner() { return this.make({ pan: new Param() }) }
  createBiquadFilter() {
    const node = this.make({ frequency: new Param(), Q: new Param(), gain: new Param() })
    this.filters.push(node)
    return node
  }
  createWaveShaper() { return this.limiter = this.make() }
  createDynamicsCompressor() {
    return this.make({ threshold: new Param(), knee: new Param(), ratio: new Param(),
      attack: new Param(), release: new Param() })
  }
  createBuffer(channels, size, rate) {
    const samples = new Float32Array(size)
    return { duration: size / rate, getChannelData: () => samples }
  }
  createBufferSource() {
    const node = this.make({ playbackRate: new Param(1) })
    node.start = (time, offset = 0) => {
      assert.ok(Number.isFinite(time) && Number.isFinite(offset))
      node.time = time
      if (node.loop) this.loops.push(node)
      else this.shots.push(node)
    }
    node.stop = time => {
      assert.ok(Number.isFinite(time) && time >= this.currentTime)
      node.stopTime = time
    }
    return node
  }
  createPeriodicWave(real, imag) { return { real, imag } }
  createOscillator() {
    const node = this.make({ frequency: new Param(), setPeriodicWave(wave) { this.wave = wave } })
    node.start = () => this.oscillators.push(node)
    return node
  }
  resume() { this.state = 'running' }
}

// Evaluate the actual Blob in a separate realm with no module-level helpers.
class FakeWorklet {
  disconnect() { this.output = null }
  constructor(ctx, name, opts) {
    const Processor = ctx.processors[name]
    this.instance = new Processor(opts)
    this.parameters = new Map(Processor.parameterDescriptors.map(p => [p.name, new Param()]))
    ctx.engines.push(this)
    ctx.make(this)
  }
  render() {
    const output = new Float32Array(128)
    const params = Object.fromEntries([...this.parameters].map(([k, p]) => [k, [p.value]]))
    assert.equal(this.instance.process([], [[output]], params), true)
    return output
  }
}

function audio(t, mode = 'fallback') {
  const original = globalThis.AudioContext, originalWorklet = globalThis.AudioWorkletNode
  t.after(() => {
    globalThis.AudioContext = original
    globalThis.AudioWorkletNode = originalWorklet
  })
  const ctx = new FakeContext()
  globalThis.AudioContext = class { constructor() { return ctx } }
  if (mode !== 'fallback') {
    globalThis.AudioWorkletNode = FakeWorklet
    ctx.processors = {}
    ctx.audioWorklet = { async addModule(url) {
      if (mode === 'denied') throw new Error('blocked')
      const source = await resolveObjectURL(url).text()
      runInNewContext(source, {
        AudioWorkletProcessor: class {}, sampleRate: ctx.sampleRate,
        registerProcessor(name, processor) { ctx.processors[name] = processor }
      })
    } }
  }
  return ctx
}

const origin = { x: 0, y: 0, z: 0 }
const camera = { position: origin }
const car = (id = 1, x = 0, vx = 0) => ({
  id, player: id === 1, pos: { x, y: 0, z: 0 }, vel: { x: vx, y: 0, z: 0 },
  rpm: 3000, maxRpm: 7600, ignition: true, throttle: 0.8, boost: 1, gear: 2, speed: 29,
  wheels: Array.from({ length: 4 }, () => ({ load: 4000, sliding: 0, contact: true, surface: 0 }))
})
const event = (type, power, x = 0, id = 1) => [x, 0, 0, type, power, 15, 0, id]
const rms = data => Math.sqrt(data.reduce((sum, x) => sum + x*x, 0) / data.length)

test('safe before a gesture and with missing or unavailable audio', async t => {
  audio(t)
  const sound = createSound()
  for (const ctor of [undefined, class { constructor() { throw new Error('no audio device') } }]) {
    globalThis.AudioContext = ctor
    sound.setVolume(0.65)
    sound.setMuted(true)
    sound.setPaused(true)
    sound.update(0.016, [car()], camera)
    sound.events(new Float32Array(event(0, 400)), 1, origin)
    await sound.unlock()
    sound.setPaused(false)
    sound.setMuted(false)
    sound.update(0.016, [], camera)
  }
})

test('unlock is idempotent and remembers volume, mute and pause', async t => {
  const ctx = audio(t)
  const sound = createSound()
  sound.setVolume(0.35)
  sound.setMuted(true)
  await Promise.all([sound.unlock(), sound.unlock()])
  assert.equal(ctx.master.gain.value, 0)
  sound.setMuted(false)
  assert.equal(ctx.master.gain.value, 0.35)
  sound.setPaused(true)
  sound.events(event(3, 1), 1, origin)
  assert.equal(ctx.shots.length, 0)
  assert.equal(ctx.master.gain.value, 0)
  sound.setPaused(false)
  assert.equal(ctx.master.gain.value, 0.35)
  assert.equal(ctx.loops.length, 4)
  assert.ok(ctx.limiter.curve.every(x => Number.isFinite(x) && Math.abs(x) < 0.93))
})

test('Kokpit kilitliyken tek seferlik sesleri atlar, sürekli seslerin son durumunu hatırlar', async t => {
  const ctx = audio(t)
  const sound = createSound()
  sound.horn(true, 'spor')
  sound.wiper(1)
  sound.horn(false)
  sound.indicator(true)
  sound.control('vites')
  assert.equal(ctx.master, undefined)
  await sound.unlock()
  assert.equal(ctx.shots.length, 0)
  assert.equal(ctx.loops.length, 5)
  assert.ok(ctx.loops.at(-1).output.gain.value > 0)
  sound.setVolume(0.4)
  for (const toggle of [sound.setPaused, sound.setMuted]) {
    toggle(true)
    assert.equal(ctx.master.gain.value, 0)
    sound.indicator(false)
    sound.indicator(true)
    sound.control('dugme')
    sound.wiper(0)
    sound.horn(true, 'sedan')
    sound.horn(false)
    toggle(false)
    assert.equal(ctx.master.gain.value, 0.4)
    assert.equal(ctx.shots.length, 0)
  }
  sound.setVolume(0)
  sound.control('elfreni')
  assert.equal(ctx.shots.length, 0)
  assert.equal(ctx.master.gain.value, 0)
})

function samplesOf(source) {
  const samples = source.buffer.getChannelData(0)
  assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) <= 1))
  return samples
}

function amplitude(data, rate, hz) {
  let real = 0, imag = 0
  for (let i = 0; i < data.length; i++) {
    const angle = 2 * Math.PI * hz * i / rate
    real += data[i] * Math.cos(angle)
    imag += data[i] * Math.sin(angle)
  }
  return 2 * Math.hypot(real, imag) / data.length
}

test('Yedi korna farklı frekanslarda sürer ve yumuşakça susar', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  const tones = { sedan: [370, 440], kamyonet: [220], spor: [420, 510],
    hatchback: [490], kupe: [310, 390], suv: [400, 500], minibus: [280] }
  for (const [kind, hz] of Object.entries(tones)) {
    const before = ctx.loops.length
    sound.horn(true, kind)
    ctx.currentTime += 1
    sound.horn(true, kind)
    assert.equal(ctx.loops.length, before + 1)
    const horn = ctx.loops.at(-1), gain = horn.output.gain
    const data = samplesOf(horn)
    assert.ok(gain.last.duration <= 0.02)
    assert.ok(rms(data) * gain.value > 0.06 && rms(data) * gain.value < 0.35)
    for (const f of hz) assert.ok(amplitude(data, ctx.sampleRate, f) > 0.1)
    assert.equal(horn.stopTime, undefined)
    sound.horn(false)
    assert.equal(gain.value, 0)
    assert.ok(gain.last.duration <= 0.03)
    assert.ok(horn.stopTime > ctx.currentTime + 5 * gain.last.duration)
  }
})

test('Silecek gidiş ve dönüşte duyulur, hız değişince çevrimi baştan başlatmaz', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  const before = ctx.loops.length
  sound.wiper(0)
  assert.equal(ctx.loops.length, before)
  sound.wiper(1)
  const wiper = ctx.loops.at(-1), data = samplesOf(wiper)
  const level = rms(data) * wiper.output.gain.value
  assert.ok(level > 0.005 && level < 0.06)
  const stroke = data.length / 2
  for (const start of [0, stroke]) {
    const end = rms(data.subarray(start, start + stroke * 0.08))
    const middle = rms(data.subarray(start + stroke * 0.4, start + stroke * 0.6))
    assert.ok(end > 0 && middle > end * 1.3)
  }
  const slow = wiper.playbackRate.value
  sound.wiper(2)
  sound.wiper(2)
  assert.equal(ctx.loops.length, before + 1)
  assert.ok(wiper.playbackRate.value > slow)
  sound.wiper(0)
  assert.equal(wiper.output.gain.value, 0)
  assert.ok(wiper.stopTime > ctx.currentTime)
})

test('Sinyal rölesi yalnız geçişte çalar, mekanik kumandalar ayrı duyulur', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  for (const phase of [true, true, false, false]) sound.indicator(phase)
  assert.equal(ctx.shots.length, 2)
  const [tik, tak] = ctx.shots
  assert.ok(tik.playbackRate.value > tak.playbackRate.value)
  for (const name of ['dugme', 'vites', 'elfreni', 'elfreniBirak', 'pedal', 'bilinmeyen']) {
    sound.control(name)
  }
  assert.equal(ctx.shots.length, 7)
  assert.equal(new Set(ctx.shots.slice(2).map(s => s.buffer)).size, 5)
  const levels = ctx.shots.map(s => rms(samplesOf(s)) * s.output.gain.value)
  assert.ok(levels.every(x => x > 0.001 && x < 0.1))
  assert.ok(levels.at(-1) < Math.min(...levels.slice(0, -1)))
  assert.ok(ctx.shots[4].buffer.duration > ctx.shots[5].buffer.duration)
})

test('Kokpit, motor ve çarpışma aynı sınırlayıcıdan kırpılmadan geçer', async t => {
  const ctx = audio(t, 'worklet')
  const sound = createSound()
  await sound.unlock()
  sound.update(0.02, [car()], camera)
  const start = ctx.loops.length
  sound.horn(true, 'spor')
  sound.wiper(1)
  sound.indicator(true)
  sound.control('elfreni')
  sound.events(event(0, 400), 1, origin)
  const engine = ctx.engines[0]
  const bus = engine.output.output.output.output
  const voices = ctx.loops.slice(start).concat(ctx.shots)
  assert.equal(voices.length, 5)
  const mix = new Float32Array(8192)
  for (const voice of voices) {
    let node = voice.output
    while (node && node !== bus) node = node.output
    assert.equal(node, bus)
    const data = samplesOf(voice)
    for (let i = 0; i < mix.length; i++) {
      const index = Math.floor(i * voice.playbackRate.value)
      mix[i] += (data[voice.loop ? index % data.length : index] ?? 0) * voice.output.gain.value
    }
  }
  const trim = bus.output.output
  assert.equal(trim.output, ctx.limiter)
  assert.equal(ctx.limiter.output, ctx.master)
  const curve = ctx.limiter.curve
  let peak = 0
  // Kompresörün zayıflatmadığı en yüksek anlık toplamı dene.
  for (let i = 0; i < mix.length;) {
    for (const sample of engine.render()) {
      const x = (mix[i++] + sample * engine.output.output.gain.value) * trim.gain.value
      const index = Math.round((1 + Math.max(-1, Math.min(1, x))) * (curve.length - 1) / 2)
      peak = Math.max(peak, Math.abs(curve[index] * ctx.master.gain.value))
    }
  }
  assert.ok(peak > 0.35 && peak < 0.93)
})

test('impact strength, propagation, parts, bursts and continuous contacts use distinct layers', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  const hit = (type, power, distance = 0) => sound.events(new Float32Array(event(type, power, distance)), 1, origin)
  hit(0, 5)
  hit(0, 400)
  hit(0, 400, 34.3)
  hit(2, 1)
  hit(2, 3)
  hit(3, 1)
  const [tap, crash, far, part, wheel, tyre] = ctx.shots
  assert.equal(ctx.shots.length, 6)
  assert.ok(tap.output.gain.value < crash.output.gain.value / 4)
  assert.ok(crash.buffer.duration > tap.buffer.duration)
  assert.equal(crash.buffer, far.buffer)
  assert.ok(far.output.gain.value < crash.output.gain.value)
  assert.equal(far.output.output.pan.value, 1)
  assert.ok(Math.abs(far.time - 0.1) < 1e-6)
  assert.notEqual(part.buffer, crash.buffer)
  assert.equal(wheel.buffer, part.buffer)
  assert.ok(wheel.playbackRate.value < part.playbackRate.value)
  assert.notEqual(tyre.buffer, part.buffer)
  assert.ok(tyre.output.gain.value > crash.output.gain.value)
  for (const shot of ctx.shots) {
    const samples = shot.buffer.getChannelData(0)
    assert.ok(samples.every(v => Number.isFinite(v) && Math.abs(v) < 1))
    assert.ok(rms(samples) > 0.01)
  }
  ctx.currentTime = 1
  hit(1, 3000)
  hit(4, 3100)
  hit(99, 300)
  assert.equal(ctx.shots.length, 6)
  const releases = ctx.loops.filter(s => s.output.output.gain.last?.time > 1)
  assert.equal(releases.length, 3)
  assert.ok(releases.every(s => s.output.output.gain.last.x === 0))
})

test('hundreds of contacts prioritize loud hits, limit rate and reuse at most 24 slots', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  const data = new Float32Array(800 * 8)
  for (let i = 0; i < 800; i++) data.set(event(0, i < 799 ? 5 : 400, 100, i), i * 8)
  for (let i = 0; i < 100; i++) sound.events(data, 800, origin)
  assert.ok(ctx.shots.length > 0 && ctx.shots.length <= 6)
  assert.ok(ctx.shots[0].buffer.duration >= 0.9)
  for (let i = 0; i < 800; i++) data[i * 8 + 4] = 400
  for (let i = 1; i <= 30; i++) {
    ctx.currentTime = i / 30
    sound.events(data, 800, origin)
  }
  const active = ctx.shots.filter(s => s.time + s.buffer.duration / s.playbackRate.value > ctx.currentTime)
  assert.equal(active.length, 24)
  assert.equal(new Set(active.map(shot => shot.output)).size, 24)
  const total = ctx.shots.length
  ctx.currentTime = 4
  sound.events(data, 800, origin)
  assert.ok(ctx.shots.length > total)
  assert.equal(new Set(ctx.shots.map(shot => shot.output)).size, 24)
})

test('worklet renders the nearest four opponents and follows relative motion and view', async t => {
  const ctx = audio(t, 'worklet')
  const sound = createSound()
  await sound.unlock()
  const player = car(1, 0, 10), approaching = car(2, 5, -40)
  const cars = [car(8, 100), car(9, 90), car(3, -9, -40), approaching, player, car(4, 24), car(5, 15)]
  sound.update(0.016, cars, camera)
  assert.equal(ctx.engines.length, 5)
  const [own, near, far] = ctx.engines
  assert.equal(own.parameters.get('rpm').value, 3000)
  assert.ok(near.parameters.get('rpm').value > 3000)
  assert.ok(far.parameters.get('rpm').value < 3000)
  assert.equal(near.output.output.output.pan.value, 1)
  assert.equal(far.output.output.output.pan.value, -1)
  assert.ok(near.output.output.gain.value > far.output.output.gain.value)
  const inside = own.output.frequency.value
  for (const engine of ctx.engines) assert.ok(rms(engine.render()) > 0.0001)
  const nodes = ctx.loops.length
  approaching.pos.x = 11
  sound.update(0.016, cars, { position: { x: 0, y: 0, z: -6 } })
  assert.ok(own.output.frequency.value > inside * 3)
  assert.ok(near.parameters.get('rpm').value > 3000)
  assert.equal(ctx.loops.length, nodes)
  assert.equal(ctx.shots.length, 0)
  sound.update(0.016, [], camera)
  assert.ok(ctx.engines.every(e => e.parameters.get('rpm').value === 0))
  own.onprocessorerror()
  sound.update(0.016, [player], camera)
  assert.equal(own.output, null)
  assert.equal(ctx.oscillators.length, 1)
  assert.ok(ctx.oscillators[0].frequency.value > 0)
})

test('worklet denial uses oscillators, gear click, pressure release, stall and restart', async t => {
  const ctx = audio(t, 'denied')
  const sound = createSound(), player = car()
  await sound.unlock()
  sound.update(0.02, [player], camera)
  assert.equal(ctx.oscillators.length, 1)
  assert.ok(ctx.oscillators[0].wave.real[8] > 1)
  player.gear++
  player.throttle = player.boost = 0
  sound.update(0.02, [player], camera)
  assert.equal(ctx.shots.length, 3)
  player.stalled = true
  sound.update(0.02, [player], camera)
  player.stalled = false
  sound.update(0.02, [player], camera)
  assert.equal(new Set(ctx.shots.map(s => s.buffer)).size, 5)
})

test('tyre load and surface change friction, airborne wheels leave only wind', async t => {
  const ctx = audio(t, 'worklet')
  const sound = createSound(), player = car()
  await sound.unlock()
  player.boost = 0
  const frame = changes => {
    for (const wheel of player.wheels) Object.assign(wheel, changes)
    ctx.currentTime += 0.02
    sound.update(0.02, [player], camera)
  }
  frame({ sliding: 9 })
  const band = q => ctx.loops.find(s => s.output.Q.value === q).output
  const level = q => band(q).output.gain.value
  const fullLoad = level(14), rolling = level(0.65)
  assert.ok(fullLoad > 0 && rolling > 0)
  frame({ load: 600 })
  assert.ok(level(14) > 0 && level(14) < fullLoad)
  frame({ load: 4000, surface: 2 })
  assert.equal(level(14), 0)
  assert.ok(level(0.65) > rolling)
  const grass = band(0.83).frequency.value
  frame({ surface: 4 })
  assert.ok(level(1.6) > 0 && band(0.83).frequency.value > grass)
  frame({ surface: 0, burst: true })
  assert.ok(level(1.6) > 0 && level(7) > 0)
  assert.equal(level(14), 0)
  frame({ contact: false })
  for (const q of [0.65, 0.83, 1.6, 14, 7]) assert.equal(level(q), 0)
  assert.ok(level(0.69) > 0)
  player.speed = 0
  frame({})
  assert.equal(level(0.69), 0)
})

test('extreme frame and event inputs keep all AudioParams finite', async t => {
  const ctx = audio(t)
  const sound = createSound()
  await sound.unlock()
  for (const v of [NaN, Infinity, -Infinity, Number.MAX_VALUE, -1e45, 0]) {
    const player = car(1, v, v)
    const pos = { x: v, y: v, z: v }
    Object.assign(player, { speed: v, throttle: v, rpm: v, boost: v, maxRpm: v, engineDamage: v })
    for (const w of player.wheels) Object.assign(w, { load: v, sliding: v, surface: v, burst: !!v })
    sound.setVolume(v)
    sound.update(v, [player, car(2)], { position: pos, quaternion: { ...pos, w: v } })
    sound.events(new Float32Array(event(0, v, v)), Infinity, pos)
    const out = renderEngine(player, 4096)
    assert.ok(out.every(x => Number.isFinite(x) && Math.abs(x) < 1))
  }
  assert.equal(ctx.oscillators.length, 2)
})

function strongestHz(samples, rate) {
  // Goertzel on successive 2 Hz bins over half a second.
  let max = 0, peak = 0
  for (let f = 32; f <= 700; f += 2) {
    const c = 2 * Math.cos(2 * Math.PI * f / rate)
    let a = 0, b = 0
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i] + c * a - b
      b = a
      a = v
    }
    const power = a*a + b*b - c*a*b
    if (power > max) { max = power; peak = f }
  }
  return peak
}

test('offline V8 has headroom and four firing pulses per revolution', () => {
  for (const [rpm, rate] of [[900, 44100], [2400, 48000], [4500, 24000], [7200, 48000]]) {
    const samples = renderEngine({ rpm, throttle: 0.8, boost: 1 }, rate, rate).subarray(rate / 2)
    assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) < 0.95))
    assert.ok(rms(samples) > 0.065 && rms(samples) < 0.35)
    assert.ok(Math.abs(samples.reduce((s, x) => s + x, 0) / samples.length) < 0.004)
    assert.equal(strongestHz(samples, rate), rpm * 4 / 60)
  }
  const loaded = renderEngine({ rpm: 3000, throttle: 1, boost: 1 })
  assert.ok(rms(loaded) > rms(renderEngine({ rpm: 3000 })) * 1.4)
  assert.ok(rms(renderEngine({ rpm: 3000, throttle: 1, limiter: true })) < rms(loaded) * 0.8)
  assert.equal(rms(renderEngine({ rpm: 3000, stalled: true })), 0)
  assert.deepEqual(renderEngine({ rpm: 3000, throttle: 1, boost: 1 }), loaded)
})

const cylinders = { hatchback: 4, kupe: 8, suv: 4, minibus: 4 }

test('engine firing rates and timbres differ at identical rpm and load', () => {
  const rate = 24000, controls = { rpm: 3000, throttle: 0.8, boost: 0 }
  const legacy = renderEngine(controls, rate, rate)
  for (const kind of ['spor', 'sedan', 'kamyonet']) {
    assert.deepEqual(renderEngine({ ...controls, kind }, rate, rate), legacy)
  }
  const previous = [legacy.subarray(rate / 2)]
  for (const [kind, count] of Object.entries(cylinders)) {
    const samples = renderEngine({ ...controls, kind }, rate, rate).subarray(rate / 2)
    assert.ok(samples.every(x => Number.isFinite(x) && Math.abs(x) < 1))
    assert.ok(rms(samples) > 0.045 && rms(samples) < 0.35)
    assert.equal(strongestHz(samples, rate), controls.rpm * count / 120, kind)
    for (const other of previous) {
      const delta = rms(samples.map((x, i) => x - other[i]))
      assert.ok(delta > rms(samples) * 0.25, `${kind} sounds too similar`)
    }
    previous.push(samples)
  }
})

test('worklet switches firing rates as the player changes vehicle', async t => {
  const ctx = audio(t, 'worklet'), sound = createSound()
  await sound.unlock()
  const player = { ...car(), boost: 0 }
  for (const [kind, count] of Object.entries({ ...cylinders, sedan: 8 })) {
    player.kind = kind
    sound.update(0.02, [player], camera)
    const block = new Float32Array(128 * 100)
    for (let i = 0; i < block.length; i += 128) block.set(ctx.engines[0].render(), i)
    assert.equal(strongestHz(block.subarray(800), ctx.sampleRate), player.rpm * count / 120, kind)
  }
  assert.equal(ctx.engines.length, 1)
})

test('diesel clatter at idle and turbo response under load', async t => {
  // Successive-sample differences emphasize the sharp knock of ignition.
  function idleClatter(kind) {
    const idle = renderEngine({ kind, rpm: 800, throttle: 0.08 }).subarray(24000)
    return rms(idle.map((x, i) => x - (idle[i - 1] ?? x))) / rms(idle)
  }
  const diesel = idleClatter('minibus')
  assert.ok(diesel > 1.3 * Math.max(idleClatter('hatchback'), idleClatter('suv')))

  const ctx = audio(t, 'worklet'), sound = createSound()
  await sound.unlock()
  const player = car()
  for (const kind of Object.keys(cylinders)) {
    player.kind = kind
    ctx.currentTime += 1
    player.throttle = player.boost = 0.8
    sound.update(0.02, [player], camera)
    const turbo = ctx.loops.find(s => s.output.Q.value === 30)
    assert.equal(turbo.output.output.gain.value > 0, kind === 'suv' || kind === 'minibus')
    const shots = ctx.shots.length
    player.throttle = player.boost = 0
    sound.update(0.02, [player], camera)
    assert.equal(ctx.shots.length - shots, kind === 'suv' ? 1 : 0, 'petrol turbo vents on lift')
  }
})

test('fallback reuses the oscillator with a different exhaust wave per engine', async t => {
  const ctx = audio(t), sound = createSound()
  await sound.unlock()
  const player = car(), waves = []
  for (const [kind, count] of Object.entries({ spor: 8, ...cylinders })) {
    player.kind = kind
    sound.update(0.02, [player], camera)
    const { real } = ctx.oscillators[0].wave
    assert.equal(real.indexOf(Math.max(...real)), count)
    for (const other of waves) assert.notDeepEqual(real, other)
    waves.push(real)
  }
  assert.equal(ctx.oscillators.length, 1)
})

test('harder impacts extend the metal crush and leave isolated landing rattles', async t => {
  const ctx = audio(t), sound = createSound()
  await sound.unlock()
  for (const power of [55, 175, 400]) sound.events(event(0, power), 1, origin)
  const [light, hard, severe] = ctx.shots
  const duration = shot => shot.buffer.duration / shot.playbackRate.value
  assert.ok(duration(hard) > duration(light) && duration(severe) > duration(hard))
  const data = samplesOf(severe), rate = ctx.sampleRate
  assert.ok(rms(data.subarray(0, rate * 0.12)) > 0.06)
  assert.ok(rms(data.subarray(rate * 0.42, rate * 0.64)) > 0.006)
  const tail = []
  for (let t = 0.9; t + 0.03 < severe.buffer.duration; t += 0.03) {
    tail.push(rms(data.subarray(t * rate, (t + 0.03) * rate)))
  }
  assert.ok(tail.filter(level => level > 0.004).length >= 2)
  assert.ok(Math.min(...tail) < Math.max(...tail) * 0.2)
})

test('window shatter uses a distinct bright tail, pane area, propagation and contact budget', async t => {
  const ctx = audio(t), sound = createSound()
  await sound.unlock()
  sound.events(event(0, 400), 1, origin)
  sound.events(event(5, 0.2), 1, origin)
  sound.events([...event(5, 0.3), ...event(5, 0.9)], 2, origin)
  sound.events(event(5, 0.9, -34.3), 1, origin)
  const [metal, small, large, far] = ctx.shots
  assert.equal(ctx.shots.length, 4)
  assert.notEqual(large.buffer, metal.buffer)
  assert.ok(large.output.gain.value > small.output.gain.value)
  assert.ok(far.output.gain.value < large.output.gain.value)
  assert.equal(far.output.output.pan.value, -1)
  assert.ok(Math.abs(far.time - 0.1) < 1e-6)
  const data = samplesOf(large), rate = ctx.sampleRate
  const tail = data.subarray(rate * 0.55, rate * 1.05)
  assert.ok(rms(data.subarray(0, rate * 0.08)) > rms(tail) * 1.5)
  assert.ok(rms(tail) > 0.003)
  let crossings = 0
  for (let i = 1; i < tail.length; i++) if (tail[i] * tail[i - 1] < 0) crossings++
  assert.ok(crossings > 1500)
  for (let i = 0; i < 100; i++) sound.events(event(5, 0.9), 1, origin)
  assert.ok(ctx.shots.length <= 6)
})

test('replenish one-shot sources between events without building nodes in the crash path', async t => {
  const ctx = audio(t), sound = createSound()
  await sound.unlock()
  const make = ctx.createBufferSource.bind(ctx)
  let created = 0
  ctx.createBufferSource = () => { created++; return make() }
  for (let i = 0; i < 64; i++) {
    ctx.currentTime += 3
    sound.events(event(5, 0.6), 1, origin)
    assert.equal(ctx.shots.length, i + 1)
    assert.equal(created, i)
    ctx.shots[i].onended()
  }
})

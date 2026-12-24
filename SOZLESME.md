# HURDA: shared contract

A browser vehicle sandbox built on soft-body physics (every vehicle is a lattice of mass nodes and deformable, breakable beams, simulated at 2000 Hz). three.js 0.188, plain ES modules, bundled by esbuild into one offline HTML file. Player-facing text is Turkish with correct Turkish letters. Identifiers in English. No real brands, no assets from other games.

## Conventions
SI units (metres, kg, N, Nm, rad/s). Y up. A vehicle's forward is +Z, its LEFT is +X. Yaw 0 looks along +Z; positive yaw is THREE rotation.y (turns forward towards +X).
Wheel order everywhere: 0 front-left, 1 front-right, 2 rear-left, 3 rear-right. Wheel angular velocity > 0 means rolling forward.
Files used by physics (src/fizik/*, src/dunya/harita.js) run in a Web Worker and in Node: no DOM, no three.js import, no Math.random (deterministic; use a seeded generator). Code called every physics step must not allocate.

## Files and owners
- src/fizik/cekirdek.js, src/fizik/isci.js, src/arac/*, src/main.js, build.mjs, joining: Claude
- src/fizik/aktarma.js and test/aktarma.test.mjs: Codex
- src/dunya/harita.js, src/dunya/gorunum.js and test/harita.test.mjs: agy
Do not edit another owner's file.

## src/fizik/aktarma.js (Codex): engine, clutch, gearbox, differentials, brakes, driver aids
export function createPowertrain(config) -> {
  step(dt, input, roadTorque, wheelState),   // called at 2000 Hz, dt = 0.0005; must stay stable for dt up to 0.001
  omega: Float64Array(4),                    // wheel angular velocities; THIS MODULE INTEGRATES THEM
  driveTorque: Float64Array(4),              // torque the shafts put on each wheel this step (reaction goes to the chassis)
  brakeTorque: Float64Array(4),              // signed torque the brakes put on each wheel this step (reaction goes to the hub)
  engineReaction: number,                    // crank torque reaction on the engine block about the vehicle's long axis
  state: { rpm, gear /* -1 R, 0 N, 1.. */, gearLabel /* 'R','N','1','D3'... */, mode, clutch, throttle, boost, engineTorque, stalled, ignition, shifting,
           limiter, coolant /*C*/, oil /*C*/, brakeTemp: Float64Array(4), fuel /*0..1*/, damage /*0..1*/, absActive, tcActive, escActive, power /*W*/, fuelCut },
  setWheelAttached(i, attached),             // false: the shaft/half-axle and brake line to that wheel are gone
  damageEngine(amount), damageRadiator(amount), // radiator leak makes coolant fall and the engine overheat, lose power, then seize
  setGearboxMode('otomatik' | 'sirali' | 'manuel'), shift(+1 | -1), selectGear(n), setAids({abs, tc, esc}),
  toggleIgnition(), reset()
}
input: { throttle 0..1, brake 0..1, clutch 0..1 (1 = pedal pressed, manual mode only), handbrake 0..1, steer -1..1 }
roadTorque: Float64Array(4): torque the tyre contact patch puts on each wheel (= -Fx * R - rolling resistance), so omega' = (drive + brake + road) / inertia.
wheelState: { slipRatio: Float64Array(4), load: Float64Array(4) /*N*/, speed /* m/s forward */, yawRate, lateralAccel, steerAngle }.
In 'otomatik' the player holds brake at standstill to select R and throttle to select D: when gear is R the caller passes throttle/brake already swapped; the module decides R/D through selectGear only. Torque-converter-like launch: must creep a little, never stall. Kick-down on full throttle, no gear hunting. 'sirali': shift() with automatic clutch and rev-matched downshift. 'manuel': the clutch pedal is real, the engine can stall.
config (all have defaults, see DEFAULTS exported from the file): {
  engine: { idleRpm, maxRpm, inertia, torqueCurve: [[rpm, Nm]...], friction, brakingFriction, turbo: null | { maxBoost, spoolTime, torqueGain } },
  gearbox: { ratios: [..], reverse, final, shiftTime, clutchTorque },
  drive: { layout: 'rwd'|'fwd'|'awd', frontShare, frontDiff, rearDiff: 'open'|'lsd'|'locked', lsdPreload, lsdLock },
  brakes: { front, rear /* max Nm per wheel */, handbrake, fadeStart, fadeEnd },
  wheels: { inertia: [4], radius: [4] }, coolingFactor }

## src/dunya/harita.js (agy): the map as pure data
export const CELL = 2, N = 601;     // height grid N x N, covers x,z in [-600, 600]; index = iz * N + ix; x = -600 + ix * CELL
export const SURFACES = ['asfalt','beton','cim','toprak','cakil','kaya','kum'];
export function createMap() -> {
  heights: Float32Array(N*N), surfaces: Uint8Array(N*N),
  statics: Array<{ kind:'box', x,y,z (centre), hx,hy,hz (half sizes), yaw, pitch, roll (THREE Euler order 'YXZ'), surface, look }
               | { kind:'cyl', x,y,z (centre), r, h (full height, upright), surface, look }>,
  props: Array<{ kind:'koni'|'varil'|'lastik'|'kasa', x, z, yaw }>,   // movable, simulated by Claude's physics; at most 60
  spawns: Array<{ id, label /*Turkish*/, x, z, yaw }>,
  roads: Array<{ id, width, closed, surface, points: Array<{x, z}> }>,  // centre lines, a point every 4-8 m, smooth curves
  route: Array<{x, z}>                 // closed loop on the right-hand lane of real roads for AI traffic, a point every 5-8 m
}
Physics samples `heights` with Catmull-Rom bicubic interpolation, so roads must be smooth at the 2 m grid: along a road centre line the slope may change by at most 0.03 per 2 m except on purpose-built jumps, and roads are level across (|cross slope| < 0.05) over their full width plus 1.5 m.
Anything with a sharp vertical edge (walls, kerbs, ramps, stairs, houses, guard rails, bridge decks) is a static, never terrain.

## src/dunya/gorunum.js (agy): how the map looks
export function createScenery(scene, map, assets, heightAt) -> { update(dt, time, cameraPosition), setQuality('dusuk'|'orta'|'yuksek') }
heightAt(x, z) is the physics' own height function; use it so the visible ground matches. No global lights, sky or fog here. Props are drawn by Claude.

## src/varliklar.js (Claude): assets
assets.surface(name, { color, normalScale }) -> shared MeshStandardMaterial. UVs ARE IN METRES. names: asfalt beton betonDuvar cim kuruCim toprak cakil kaya sivaBeyaz sivaSari tugla kiremit ahsap
assets.textures(name) -> { renk, normal, arm /* R ao, G roughness */, size /* metres per repeat */ } raw THREE.Textures (repeat 1) for custom shaders such as terrain blending
assets.model(name) -> THREE.Group, origin bottom centre: 'bariyer' (concrete jersey barrier), 'varil', 'lastik', 'lamba' (street lamp, 3.9 m)
src/yedek.js exports createPlainAssets(): the same API with plain colours, for Node tests.
Trees come later as assets.createTrees(list); until it exists guard with `if (assets.createTrees)`: { object, update(dt,time) } from [{x,y,z,height,turn,kind:'cam'|'ladin'|'yaprakli'}].

## Look
Photograph-like clear late morning in Anatolian hills: dry-green grass, pale rock, sun from (0.55, 0.62, 0.35). Plausible albedo 0.03-0.9, real proportions, no neon colours. Budget for scenery: under 250 draw calls and 900k visible triangles; merge or instance; no per-frame allocation.

# Part 2: effects, sound, AI drivers, interface

## Event stream (from physics, once per frame): Float32Array, 8 numbers per event
x, y, z, type, power, slide, surface, bodyId. type: 0 impact (power = kg m/s of the hit node, 5 light .. 400 brutal), 1 metal scraping (power N, slide m/s), 2 part torn off (power 1 = body panel, 3 = wheel), 3 tyre burst, 4 tyre sliding (power = load N, slide = slip speed m/s). surface: index into SURFACES of harita.js, 10 = a static object, 11 = another vehicle.

## Frame info: array `cars`, one object per vehicle, reused between frames
{ id, player, pos:Vector3, vel:Vector3, fwd:Vector3, up:Vector3, speed, throttle, rpm, maxRpm, gear, boost, limiter, ignition, stalled, coolant, engineDamage, brakeTemp:[4], hood:Vector3 (engine bay), exhaust:Vector3, asleep,
  wheels: [4 x { pos:Vector3 (contact patch), lateral:Vector3 (unit, wheel axis to the left), width, load, sliding (m/s slip speed, 0 when gripping), surface, contact, burst, omega }] }

## src/efekt.js (agy)
export function createEffects(scene, { heightAt, sunDirection }) -> { events(array, count), update(dt, cars, camera), clear(), setQuality('dusuk'|'orta'|'yuksek') }
## src/ses.js (Codex)
export function createSound() -> { unlock(), events(array, count, listenerPosition), update(dt, cars, camera), setVolume(0..1), setMuted(bool), setPaused(bool) }
## src/fizik/surucu.js (Codex): runs in the worker, no DOM, no three
export function createDriver(sim, vehicle, mode) -> function drive(dt)      // called once per frame, writes vehicle.input {throttle, brake, steer, handbrake}
mode: 'trafik' (follows map.route on the right lane, obeys a curve-based speed limit, keeps distance), 'kovala' (chases and rams sim.vehicles.get(sim.player)), 'kac' (flees from the player along roads), 'yaris' (races along the route as fast as the tyres allow).
sim: { map (createMap()), ground: { height(x,z) }, vehicles: Map id -> vehicle, player: id }
vehicle: { id, input, driver, state: { pos, vel, fwd, left, up (Float64Array(3)), speed, side, yawRate, steer }, def: { steerLock }, pt.state.gear, reset(x, y, z, yaw) }. steer +1 = turn LEFT (towards +X when facing +Z).

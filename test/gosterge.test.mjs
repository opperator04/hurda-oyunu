import test from 'node:test';
import assert from 'node:assert/strict';
import { createCluster, dialAngle } from '../src/arac/gosterge.js';
import { PRESETS } from '../src/fizik/aktarma.js';

function createFakeGradient() {
  return {
    addColorStop() {},
  };
}

function createFakeContext(calls) {
  let shadowBlurVal = 0;
  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    get shadowBlur() {
      return shadowBlurVal;
    },
    set shadowBlur(v) {
      shadowBlurVal = v;
      calls.push({ op: 'shadowBlur', v });
    },
    save() { calls.push({ op: 'save' }); },
    restore() { calls.push({ op: 'restore' }); },
    translate(x, y) { calls.push({ op: 'translate', x, y }); },
    rotate(a) { calls.push({ op: 'rotate', a }); },
    scale(x, y) { calls.push({ op: 'scale', x, y }); },
    beginPath() { calls.push({ op: 'beginPath' }); },
    closePath() { calls.push({ op: 'closePath' }); },
    moveTo(x, y) { calls.push({ op: 'moveTo', x, y }); },
    lineTo(x, y) { calls.push({ op: 'lineTo', x, y }); },
    quadraticCurveTo(cpx, cpy, x, y) { calls.push({ op: 'quadraticCurveTo', cpx, cpy, x, y }); },
    arc(x, y, r, s, e) { calls.push({ op: 'arc', x, y, r, s, e }); },
    arcTo(x1, y1, x2, y2, r) { calls.push({ op: 'arcTo', x1, y1, x2, y2, r }); },
    fill() { calls.push({ op: 'fill', alpha: this.globalAlpha }); },
    stroke() { calls.push({ op: 'stroke' }); },
    fillRect(x, y, w, h) { calls.push({ op: 'fillRect', x, y, w, h }); },
    strokeRect(x, y, w, h) { calls.push({ op: 'strokeRect', x, y, w, h }); },
    fillText(text, x, y) { calls.push({ op: 'fillText', text, x, y }); },
    drawImage(img, x, y) { calls.push({ op: 'drawImage', img, x, y }); },
    createLinearGradient() { return createFakeGradient(); },
    createRadialGradient() { return createFakeGradient(); },
  };
  return ctx;
}

function makeFakeCanvasFactory() {
  const canvases = [];
  const makeCanvas = (w, h) => {
    const calls = [];
    const ctx = createFakeContext(calls);
    const c = {
      width: w,
      height: h,
      calls,
      getContext(kind) {
        assert.equal(kind, '2d');
        return ctx;
      },
    };
    canvases.push(c);
    return c;
  };
  return { makeCanvas, canvases };
}

function sampleState(overrides = {}) {
  return {
    rpm: 3200,
    speed: 85,
    gear: '3',
    fuel: 0.65,
    coolant: 88,
    oil: 92,
    boost: 0.45,
    ignition: true,
    stalled: false,
    lights: true,
    highBeam: false,
    left: false,
    right: false,
    handbrake: false,
    abs: false,
    tc: false,
    esc: false,
    engineDamage: 0,
    odometer: 12345.6,
    trip: 42.3,
    ...overrides,
  };
}

test('dialAngle grows monotonically with value and clamps at [0, max]', () => {
  const a0 = Math.PI * 0.75;
  const a1 = Math.PI * 2.25;
  const max = 7000;

  assert.equal(dialAngle(-500, max, a0, a1), a0);
  assert.equal(dialAngle(0, max, a0, a1), a0);
  assert.equal(dialAngle(max, max, a0, a1), a1);
  assert.equal(dialAngle(max + 2000, max, a0, a1), a1);

  let prev = dialAngle(0, max, a0, a1);
  for (let rpm = 250; rpm <= max; rpm += 250) {
    const cur = dialAngle(rpm, max, a0, a1);
    assert.ok(cur > prev, `expected ${cur} > ${prev} at rpm=${rpm}`);
    prev = cur;
  }

  // NaN / invalid inputs do not throw and return a0
  assert.equal(dialAngle(NaN, max, a0, a1), a0);
  assert.equal(dialAngle(1000, 0, a0, a1), a0);
});

const scales = { hatchback: 200, kupe: 260, suv: 220, minibus: 180 };

for (const [kind, maxSpeed] of Object.entries(scales)) {
  test(`${kind}: tachometer and speedometer independently sweep their scales`, () => {
    const { makeCanvas, canvases } = makeFakeCanvasFactory();
    const { maxRpm } = PRESETS[kind].engine;
    const cluster = createCluster(kind, { maxRpm, maxSpeed, makeCanvas });
    const calls = cluster.canvas.calls;
    function angles(rpm, speed, ignition = true) {
      calls.length = 0;
      assert.ok(cluster.draw(sampleState({ rpm, speed, ignition })));
      return calls.filter(c => c.op === 'rotate').slice(0, 2).map(c => c.a);
    }
    const start = angles(0, 0);
    const labels = canvases[1].calls.filter(c => c.op === 'fillText').map(c => c.text);
    assert.ok(labels.includes(String(maxSpeed)) && labels.includes('km/h'));
    const halfRpm = angles(maxRpm / 2, 0);
    const halfSpeed = angles(0, maxSpeed / 2);
    const end = angles(maxRpm, maxSpeed);
    for (let i = 0; i < 2; i++) {
      assert.ok(end[i] - start[i] > Math.PI);
      const mid = (start[i] + end[i]) / 2;
      assert.ok(Math.abs(halfRpm[i] - (i === 0 ? mid : start[i])) < 1e-8);
      assert.ok(Math.abs(halfSpeed[i] - (i === 1 ? mid : start[i])) < 1e-8);
    }
    assert.deepEqual(angles(maxRpm, maxSpeed, false), start);
    calls.length = 0;
    cluster.draw(sampleState({ highBeam: true, left: true, right: true, handbrake: true,
      abs: true, esc: true, stalled: true, engineDamage: 1, coolant: 125, fuel: 0.05 }));
    // Each lit tell-tale emits one translucent halo.
    assert.equal(calls.filter(c => c.op === 'fill' && c.alpha === 0.22).length, 12);
  });
}

for (const kind of ['sedan', 'kamyonet', 'spor', ...Object.keys(scales)]) {
  test(`${kind}: draws cleanly at zero, mid, beyond-end, and ignition-off`, () => {
    const { makeCanvas } = makeFakeCanvasFactory();
    const cluster = createCluster(kind, { maxRpm: 7000, maxSpeed: 220, makeCanvas });

    assert.equal(cluster.width, 2048);
    assert.equal(cluster.height, 768);
    assert.equal(cluster.canvas.width, 2048);
    assert.equal(cluster.canvas.height, 768);

    // Zero values (ignition off)
    assert.equal(cluster.draw(sampleState({ ignition: false, rpm: 0, speed: 0, fuel: 0, coolant: 0, oil: 0, boost: 0 })), true);
    // Mid values (ignition on)
    assert.equal(cluster.draw(sampleState()), true);
    // Beyond-the-end values + all warning lamps active
    assert.equal(
      cluster.draw(
        sampleState({
          rpm: 99999,
          speed: 999,
          fuel: 1.5,
          coolant: 180,
          oil: 200,
          boost: 2.5,
          stalled: true,
          highBeam: true,
          left: true,
          right: true,
          handbrake: true,
          abs: true,
          tc: true,
          esc: true,
          engineDamage: 0.9,
        })
      ),
      true
    );
    // Low fuel / below zero
    assert.equal(cluster.draw(sampleState({ rpm: -100, speed: -20, fuel: -0.2, coolant: -10, oil: -5, boost: -1 })), true);

    // No shadowBlur in per-frame draw calls
    const shadowCalls = cluster.canvas.calls.filter((c) => c.op === 'shadowBlur');
    assert.equal(shadowCalls.length, 0);
  });

  test(`${kind}: draw returns false when called twice with identical state`, () => {
    const { makeCanvas } = makeFakeCanvasFactory();
    const cluster = createCluster(kind, { maxRpm: 7000, maxSpeed: 220, makeCanvas });
    const st = sampleState();

    assert.equal(cluster.draw(st), true);
    const countAfterFirst = cluster.canvas.calls.length;

    assert.equal(cluster.draw({ ...st }), false);
    assert.equal(cluster.canvas.calls.length, countAfterFirst);

    // Tiny sub-quantisation jitter should also return false
    assert.equal(cluster.draw({ ...st, rpm: st.rpm + 1, speed: st.speed + 0.05 }), false);
  });

  test(`${kind}: NaN or missing fields do not throw`, () => {
    const { makeCanvas } = makeFakeCanvasFactory();
    const cluster = createCluster(kind, { makeCanvas });

    assert.doesNotThrow(() => cluster.draw(undefined));
    assert.doesNotThrow(() => cluster.draw(null));
    assert.doesNotThrow(() => cluster.draw({}));
    assert.doesNotThrow(() =>
      cluster.draw({
        ignition: true,
        rpm: NaN,
        speed: NaN,
        fuel: NaN,
        coolant: NaN,
        oil: NaN,
        boost: NaN,
        engineDamage: NaN,
        odometer: NaN,
        trip: NaN,
        gear: null,
      })
    );
  });
}

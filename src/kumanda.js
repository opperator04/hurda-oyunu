// Klavye ve oyun kolu: yumuşatılmış pedal ve direksiyon.
const CODES = { KeyW: 'gas', KeyS: 'brake', KeyA: 'left', KeyD: 'right', ArrowUp: 'gas', ArrowDown: 'brake', ArrowLeft: 'left', ArrowRight: 'right', Space: 'hand', ShiftLeft: 'clutch', KeyG: 'horn' };
export function createControls({ on }) {
  const held = new Set(), state = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0 }, pads = []; const c = { state, held, keyboard: true, enabled: true, arrows: true, update, analog: false };
  const typing = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey) return; const k = CODES[e.code]; if (k && c.enabled) { if (/^Arrow/.test(e.code) && !c.arrows) return; held.add(e.code); e.preventDefault(); return; }
    if (e.repeat) return;
    const m = { KeyC: ['camera'], KeyR: ['reset'], Home: ['home'], KeyJ: ['slow'], KeyP: ['pause'], KeyH: ['lights'], KeyE: ['shift', 1], KeyQ: ['shift', -1], Escape: ['menu'], KeyB: ['skeleton'], KeyV: ['ignition'], KeyX: ['boom', 'firlat'], KeyM: ['map'], KeyU: ['hud'], Tab: ['next'], Digit1: ['signal', 1], Digit2: ['signal', -1], Digit3: ['signal', 2], KeyK: ['high'], KeyT: ['wiper'] }[e.code]; if (m) { e.preventDefault(); on(...m); }
  });
  addEventListener('keyup', (e) => held.delete(e.code)); addEventListener('blur', () => held.clear());
  const to = (v, goal, up, down, dt) => { const r = (Math.abs(goal) > Math.abs(v) || goal * v < 0 ? up : down) * dt; return v + Math.max(-r, Math.min(r, goal - v)); };
  let prev = []; Object.defineProperty(c, 'horn', { get: () => c.enabled && held.has('KeyG') });
  function update(dt) {
    const has = (n) => { for (const h of held) if (CODES[h] === n) return 1; return 0; };
    let gas = has('gas'), brake = has('brake'), steer = has('left') - has('right'), hand = has('hand'), clutch = has('clutch'); c.analog = false;
    const g = navigator.getGamepads?.().find?.((x) => x && x.connected);
    if (g) {
      const b = (i) => g.buttons[i]?.value || 0, ax = g.axes[0] || 0, dead = Math.abs(ax) < 0.08 ? 0 : (ax - Math.sign(ax) * 0.08) / 0.92; if (b(7) > 0.02 || b(6) > 0.02 || dead) { c.analog = true; gas = Math.max(gas, b(7)); brake = Math.max(brake, b(6)); if (dead) steer = -Math.sign(dead) * Math.abs(dead) ** 1.6; } hand = Math.max(hand, b(0));
      [[1, 'camera'], [3, 'reset'], [4, 'shift', -1], [5, 'shift', 1], [9, 'menu'], [2, 'lights'], [8, 'slow']].forEach(([i, n, v]) => { const d = b(i) > 0.5; if (d && !prev[i]) on(n, v); prev[i] = d; });
    }
    if (!c.enabled) gas = brake = steer = hand = clutch = 0;
    state.throttle = to(state.throttle, gas, 5, 9, dt); state.brake = to(state.brake, brake, 4.5, 10, dt); state.handbrake = to(state.handbrake, hand, 9, 12, dt); state.clutch = to(state.clutch, clutch, 8, 4, dt); state.steer = c.analog ? to(state.steer, steer, 8, 8, dt) : to(state.steer, steer, 3.4, 4.6, dt);
  }
  return c;
}

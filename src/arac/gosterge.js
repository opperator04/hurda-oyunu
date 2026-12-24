const WIDTH = 2048;
const HEIGHT = 768;
const FONT_FAMILY = 'Barlow, sans-serif';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/**
 * Pure helper mapping a value in [0, max] to an angle in [a0, a1], clamped.
 */
export function dialAngle(value, max, a0, a1) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return a0;
  const t = Math.max(0, Math.min(1, value / max));
  return a0 + t * (a1 - a0);
}

function num(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function quant(v, step) {
  return Math.round(v / step) * step;
}

function defaultMakeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Vector Warning Lamp Icons (no emoji, no external assets)
// ---------------------------------------------------------------------------

function drawTurnIcon(ctx, cx, cy, size, dir, color) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  if (dir < 0) ctx.scale(-1, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(s * 0.95, 0);
  ctx.lineTo(s * 0.1, -s * 0.78);
  ctx.lineTo(s * 0.1, -s * 0.36);
  ctx.lineTo(-s * 0.9, -s * 0.36);
  ctx.lineTo(-s * 0.9, s * 0.36);
  ctx.lineTo(s * 0.1, s * 0.36);
  ctx.lineTo(s * 0.1, s * 0.78);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLightsIcon(ctx, cx, cy, size, color) {
  const s = size * 0.44;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.lineCap = 'round';
  // Left & right D-shaped lamps
  for (const side of [-1, 1]) {
    ctx.beginPath();
    if (side < 0) {
      ctx.arc(-s * 0.25, 0, s * 0.42, Math.PI * 0.5, Math.PI * 1.5);
    } else {
      ctx.arc(s * 0.25, 0, s * 0.42, -Math.PI * 0.5, Math.PI * 0.5);
    }
    ctx.closePath();
    ctx.fill();
    for (const dy of [-0.34, 0, 0.34]) {
      ctx.beginPath();
      ctx.moveTo(side * s * 0.45, dy * s);
      ctx.lineTo(side * s * 1.05, dy * s * 1.15);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHighBeamIcon(ctx, cx, cy, size, color) {
  const s = size * 0.44;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.085);
  ctx.lineCap = 'round';
  // Lamp body on right pointing left
  ctx.beginPath();
  ctx.arc(s * 0.25, 0, s * 0.58, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fill();
  // Horizontal beams on left
  for (const dy of [-0.45, -0.15, 0.15, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-s * 0.15, dy * s);
    ctx.lineTo(-s * 1.05, dy * s);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHandbrakeIcon(ctx, cx, cy, size, color) {
  const r = size * 0.36;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  // Brake shoes outside
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.28, -0.65, 0.65);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.28, Math.PI - 0.65, Math.PI + 0.65);
  ctx.stroke();
  ctx.font = `700 ${Math.round(size * 0.46)}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 0, 1);
  ctx.restore();
}

function drawAbsIcon(ctx, cx, cy, size, color) {
  const r = size * 0.38;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.26, -0.6, 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.26, Math.PI - 0.6, Math.PI + 0.6);
  ctx.stroke();
  ctx.font = `700 ${Math.round(size * 0.28)}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ABS', 0, 1);
  ctx.restore();
}

function drawTractionIcon(ctx, cx, cy, size, color) {
  const s = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.lineCap = 'round';
  // Car silhouette
  roundRectPath(ctx, -s * 0.65, -s * 0.65, s * 1.3, s * 0.55, s * 0.16);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 0.42, -s * 0.65);
  ctx.lineTo(-s * 0.25, -s * 0.95);
  ctx.lineTo(s * 0.25, -s * 0.95);
  ctx.lineTo(s * 0.42, -s * 0.65);
  ctx.closePath();
  ctx.fill();
  // Two wavy skid tracks below
  for (const ox of [-s * 0.35, s * 0.35]) {
    ctx.beginPath();
    ctx.moveTo(ox, s * 0.05);
    ctx.quadraticCurveTo(ox - s * 0.25, s * 0.35, ox, s * 0.6);
    ctx.quadraticCurveTo(ox + s * 0.25, s * 0.85, ox - s * 0.05, s * 1.05);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEngineIcon(ctx, cx, cy, size, color) {
  const s = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Engine block outline
  ctx.beginPath();
  ctx.moveTo(-s * 0.75, -s * 0.3);
  ctx.lineTo(-s * 0.35, -s * 0.3);
  ctx.lineTo(-s * 0.2, -s * 0.6);
  ctx.lineTo(s * 0.4, -s * 0.6);
  ctx.lineTo(s * 0.55, -s * 0.25);
  ctx.lineTo(s * 0.85, -s * 0.25);
  ctx.lineTo(s * 0.85, s * 0.45);
  ctx.lineTo(s * 0.55, s * 0.45);
  ctx.lineTo(s * 0.4, s * 0.65);
  ctx.lineTo(-s * 0.35, s * 0.65);
  ctx.lineTo(-s * 0.55, s * 0.35);
  ctx.lineTo(-s * 0.75, s * 0.35);
  ctx.closePath();
  ctx.stroke();
  // Top cap
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.82);
  ctx.lineTo(s * 0.22, -s * 0.82);
  ctx.moveTo(s * 0.11, -s * 0.82);
  ctx.lineTo(s * 0.11, -s * 0.6);
  ctx.stroke();
  // Left fan bar
  ctx.beginPath();
  ctx.moveTo(-s * 0.98, -s * 0.25);
  ctx.lineTo(-s * 0.98, s * 0.35);
  ctx.moveTo(-s * 0.98, s * 0.05);
  ctx.lineTo(-s * 0.75, s * 0.05);
  ctx.stroke();
  ctx.restore();
}

function drawOilIcon(ctx, cx, cy, size, color) {
  const s = size * 0.44;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Oil can body
  ctx.beginPath();
  ctx.moveTo(-s * 0.65, -s * 0.05);
  ctx.lineTo(s * 0.15, -s * 0.05);
  ctx.lineTo(s * 0.85, -s * 0.4);
  ctx.lineTo(s * 0.92, -s * 0.22);
  ctx.lineTo(s * 0.3, s * 0.45);
  ctx.lineTo(-s * 0.65, s * 0.45);
  ctx.closePath();
  ctx.stroke();
  // Handle
  ctx.beginPath();
  ctx.moveTo(-s * 0.65, 0);
  ctx.lineTo(-s * 1.0, -s * 0.2);
  ctx.lineTo(-s * 0.92, -s * 0.4);
  ctx.lineTo(-s * 0.55, -s * 0.25);
  ctx.stroke();
  // Top cap
  ctx.beginPath();
  ctx.moveTo(-s * 0.35, -s * 0.05);
  ctx.lineTo(-s * 0.35, -s * 0.32);
  ctx.moveTo(-s * 0.55, -s * 0.32);
  ctx.lineTo(-s * 0.15, -s * 0.32);
  ctx.stroke();
  // Oil drop at spout
  ctx.beginPath();
  ctx.moveTo(s * 0.95, -s * 0.02);
  ctx.quadraticCurveTo(s * 1.12, s * 0.25, s * 0.95, s * 0.36);
  ctx.quadraticCurveTo(s * 0.78, s * 0.25, s * 0.95, -s * 0.02);
  ctx.fill();
  ctx.restore();
}

function drawBatteryIcon(ctx, cx, cy, size, color) {
  const s = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.5, size * 0.08);
  ctx.strokeRect(-s * 0.85, -s * 0.45, s * 1.7, s * 1.05);
  // Terminals
  ctx.fillRect(-s * 0.6, -s * 0.68, s * 0.32, s * 0.22);
  ctx.fillRect(s * 0.28, -s * 0.68, s * 0.32, s * 0.22);
  // - and +
  ctx.beginPath();
  ctx.moveTo(-s * 0.55, s * 0.08);
  ctx.lineTo(-s * 0.2, s * 0.08);
  ctx.moveTo(s * 0.2, s * 0.08);
  ctx.lineTo(s * 0.55, s * 0.08);
  ctx.moveTo(s * 0.375, -s * 0.1);
  ctx.lineTo(s * 0.375, s * 0.26);
  ctx.stroke();
  ctx.restore();
}

function drawCoolantIcon(ctx, cx, cy, size, color) {
  const s = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.2, size * 0.075);
  ctx.lineCap = 'round';
  // Thermometer stem + bulb
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.85);
  ctx.lineTo(0, s * 0.25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, s * 0.38, s * 0.22, 0, TAU);
  ctx.fill();
  // Ticks on stem
  for (const ty of [-0.65, -0.35, -0.05]) {
    ctx.beginPath();
    ctx.moveTo(0, ty * s);
    ctx.lineTo(s * 0.28, ty * s);
    ctx.stroke();
  }
  // Coolant waves below
  ctx.beginPath();
  ctx.moveTo(-s * 0.75, s * 0.72);
  ctx.quadraticCurveTo(-s * 0.38, s * 0.55, 0, s * 0.72);
  ctx.quadraticCurveTo(s * 0.38, s * 0.88, s * 0.75, s * 0.72);
  ctx.stroke();
  ctx.restore();
}

function drawFuelIcon(ctx, cx, cy, size, color) {
  const s = size * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.2, size * 0.075);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Pump body
  roundRectPath(ctx, -s * 0.55, -s * 0.72, s * 0.88, s * 1.42, s * 0.12);
  ctx.stroke();
  // Pump screen
  ctx.fillRect(-s * 0.38, -s * 0.52, s * 0.54, s * 0.42);
  // Base
  ctx.fillRect(-s * 0.7, s * 0.7, s * 1.18, s * 0.14);
  // Nozzle hose
  ctx.beginPath();
  ctx.moveTo(s * 0.33, -s * 0.25);
  ctx.lineTo(s * 0.65, -s * 0.25);
  ctx.lineTo(s * 0.65, s * 0.45);
  ctx.quadraticCurveTo(s * 0.65, s * 0.65, s * 0.48, s * 0.65);
  ctx.lineTo(s * 0.48, s * 0.15);
  ctx.stroke();
  ctx.restore();
}

const LAMP_DRAWERS = {
  left: (ctx, x, y, s, c) => drawTurnIcon(ctx, x, y, s, -1, c),
  right: (ctx, x, y, s, c) => drawTurnIcon(ctx, x, y, s, 1, c),
  lights: drawLightsIcon,
  highBeam: drawHighBeamIcon,
  handbrake: drawHandbrakeIcon,
  abs: drawAbsIcon,
  tc: drawTractionIcon,
  engine: drawEngineIcon,
  oil: drawOilIcon,
  battery: drawBatteryIcon,
  overheat: drawCoolantIcon,
  lowFuel: drawFuelIcon,
};

const LAMP_COLORS = {
  left: { on: '#2ef266', off: '#16281c' },
  right: { on: '#2ef266', off: '#16281c' },
  lights: { on: '#2ef266', off: '#16281c' },
  highBeam: { on: '#3399ff', off: '#152233' },
  handbrake: { on: '#ff3b30', off: '#2e1515' },
  abs: { on: '#ffb020', off: '#2e2414' },
  tc: { on: '#ffb020', off: '#2e2414' },
  engine: { on: '#ffb020', off: '#2e2414' },
  oil: { on: '#ff3b30', off: '#2e1515' },
  battery: { on: '#ff3b30', off: '#2e1515' },
  overheat: { on: '#ff3b30', off: '#2e1515' },
  lowFuel: { on: '#ffb020', off: '#2e2414' },
};

function drawLamp(ctx, key, cx, cy, size, isOn, dimAlpha = 0.35) {
  const palette = LAMP_COLORS[key];
  const fn = LAMP_DRAWERS[key];
  if (!palette || !fn) return;
  ctx.save();
  if (isOn) {
    // Subtle glow halo without shadowBlur
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = palette.on;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.56, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    fn(ctx, cx, cy, size, palette.on);
  } else {
    ctx.globalAlpha = dimAlpha;
    fn(ctx, cx, cy, size, palette.off);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Shared Analog Drawing Primitives
// ---------------------------------------------------------------------------

function drawNeedle(ctx, cx, cy, angle, length, tail, baseWidth, tipWidth, color, tipColor, hubRadius, hubColor) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Subtle drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.moveTo(-tail, -baseWidth * 0.5 + 4);
  ctx.lineTo(length, -tipWidth * 0.5 + 4);
  ctx.lineTo(length, tipWidth * 0.5 + 4);
  ctx.lineTo(-tail, baseWidth * 0.5 + 4);
  ctx.closePath();
  ctx.fill();

  // Main body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-tail, -baseWidth * 0.5);
  ctx.lineTo(length, -tipWidth * 0.5);
  ctx.lineTo(length, tipWidth * 0.5);
  ctx.lineTo(-tail, baseWidth * 0.5);
  ctx.closePath();
  ctx.fill();

  // Optional red tip (kamyonet)
  if (tipColor) {
    const tipStart = length * 0.72;
    const wStart = baseWidth + (tipWidth - baseWidth) * ((tipStart + tail) / (length + tail));
    ctx.fillStyle = tipColor;
    ctx.beginPath();
    ctx.moveTo(tipStart, -wStart * 0.5);
    ctx.lineTo(length, -tipWidth * 0.5);
    ctx.lineTo(length, tipWidth * 0.5);
    ctx.lineTo(tipStart, wStart * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  // Center hub
  ctx.fillStyle = hubColor;
  ctx.beginPath();
  ctx.arc(0, 0, hubRadius, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, hubRadius - 2, 0, TAU);
  ctx.stroke();

  ctx.restore();
}

function drawMechanicalOdometer(ctx, cx, cy, odometer, trip, { drumBg, textColor, tenthsBg, tenthsText, labelColor }) {
  const digits = 6;
  const cellW = 30;
  const cellH = 48;
  const gap = 3;
  const totalW = (digits + 1) * cellW + digits * gap + 14;
  const x0 = cx - totalW * 0.5;
  const y0 = cy - cellH * 0.5;

  // Recessed metal frame
  ctx.save();
  roundRectPath(ctx, x0 - 6, y0 - 6, totalW + 12, cellH + 12, 8);
  ctx.fillStyle = '#050506';
  ctx.fill();
  ctx.strokeStyle = '#3a3d42';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const tenthsVal = Math.floor(Math.max(0, odometer) * 10);
  const intPart = Math.floor(tenthsVal / 10);
  const tenthDigit = tenthsVal % 10;
  const str = String(intPart % 1000000).padStart(digits, '0');

  ctx.font = `700 40px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i <= digits; i++) {
    const isTenth = i === digits;
    const dx = x0 + 8 + i * (cellW + gap);
    ctx.fillStyle = isTenth ? tenthsBg : drumBg;
    ctx.fillRect(dx, y0 + 2, cellW, cellH - 4);

    // Subtle cylindrical drum shading
    const grad = ctx.createLinearGradient(dx, y0, dx, y0 + cellH);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = grad;
    ctx.fillRect(dx, y0 + 2, cellW, cellH - 4);

    ctx.fillStyle = isTenth ? tenthsText : textColor;
    const ch = isTenth ? String(tenthDigit) : str[i];
    ctx.fillText(ch, dx + cellW * 0.5, cy + 2);
  }

  // Trip readout below odometer
  const tripVal = Math.max(0, trip).toFixed(1).padStart(5, '0');
  ctx.font = `600 24px ${FONT_FAMILY}`;
  ctx.fillStyle = labelColor;
  ctx.fillText(`YOL ${tripVal}`, cx, cy + cellH * 0.5 + 24);
  ctx.restore();
}

function drawGearWindow(ctx, cx, cy, w, h, gear, { bg, border, text, glow }) {
  ctx.save();
  roundRectPath(ctx, cx - w * 0.5, cy - h * 0.5, w, h, 14);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();

  if (glow) {
    ctx.fillStyle = glow;
    ctx.fillRect(cx - w * 0.42, cy - h * 0.42, w * 0.84, h * 0.84);
  }

  ctx.font = `700 ${Math.round(h * 0.72)}px ${FONT_FAMILY}`;
  ctx.fillStyle = text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(gear || '-', cx, cy + 3);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// SEDAN (Early 1980s Family Car)
// ---------------------------------------------------------------------------

function renderSedanStatic(ctx, { maxRpm, maxSpeed, lit }) {
  // Opaque near-black plastic surround
  const bgGrad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bgGrad.addColorStop(0, '#141619');
  bgGrad.addColorStop(0.5, '#0c0d0f');
  bgGrad.addColorStop(1, '#08090b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Subtle binnacle hood line
  ctx.strokeStyle = '#202328';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 28, 22, WIDTH - 56, HEIGHT - 44, 42);
  ctx.stroke();

  const markColor = lit ? '#ffd38a' : '#ebe7dc';
  const subColor = lit ? '#e8b468' : '#b8b4aa';
  const redColor = lit ? '#ff4a36' : '#d93829';

  const a0 = 135 * DEG;
  const a1 = 405 * DEG;

  // Helper for big round dial face
  const drawRoundDialFace = (cx, cy, r) => {
    // Thin bright chrome rim
    ctx.beginPath();
    ctx.arc(cx, cy, r + 14, 0, TAU);
    ctx.fillStyle = '#8b9199';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, TAU);
    ctx.fillStyle = '#1b1d21';
    ctx.fill();

    // Matte black face with slight radial shading
    const faceGrad = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.1, cx, cy, r);
    faceGrad.addColorStop(0, lit ? '#1e1912' : '#181a1d');
    faceGrad.addColorStop(0.78, '#101214');
    faceGrad.addColorStop(1, '#090a0c');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = faceGrad;
    ctx.fill();
  };

  // --- LEFT DIAL: REV COUNTER ---
  const rpmCx = 470;
  const rpmCy = 415;
  const rpmR = 296;
  drawRoundDialFace(rpmCx, rpmCy, rpmR);

  // Red zone arc (0.90*maxRpm to maxRpm)
  const redStart = dialAngle(maxRpm * 0.9, maxRpm, a0, a1);
  ctx.beginPath();
  ctx.arc(rpmCx, rpmCy, rpmR - 22, redStart, a1);
  ctx.strokeStyle = redColor;
  ctx.lineWidth = 22;
  ctx.stroke();

  const maxK = Math.max(1, Math.round(maxRpm / 1000));
  const totalMinor = maxK * 5;
  for (let i = 0; i <= totalMinor; i++) {
    const val = (i / totalMinor) * maxRpm;
    const ang = dialAngle(val, maxRpm, a0, a1);
    const isMajor = i % 5 === 0;
    const inRed = val >= maxRpm * 0.9 - 1;
    const rOut = rpmR - 14;
    const rIn = isMajor ? rpmR - 46 : rpmR - 30;
    ctx.strokeStyle = inRed ? redColor : markColor;
    ctx.lineWidth = isMajor ? 7 : 3.5;
    ctx.beginPath();
    ctx.moveTo(rpmCx + Math.cos(ang) * rIn, rpmCy + Math.sin(ang) * rIn);
    ctx.lineTo(rpmCx + Math.cos(ang) * rOut, rpmCy + Math.sin(ang) * rOut);
    ctx.stroke();

    if (isMajor) {
      const labelR = rpmR - 80;
      ctx.font = `700 58px ${FONT_FAMILY}`;
      ctx.fillStyle = inRed ? redColor : markColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i / 5), rpmCx + Math.cos(ang) * labelR, rpmCy + Math.sin(ang) * labelR);
    }
  }

  ctx.font = `600 32px ${FONT_FAMILY}`;
  ctx.fillStyle = subColor;
  ctx.textAlign = 'center';
  ctx.fillText('d/dk x1000', rpmCx, rpmCy + 115);

  // --- RIGHT DIAL: SPEEDOMETER ---
  const spdCx = 1578;
  const spdCy = 415;
  const spdR = 296;
  drawRoundDialFace(spdCx, spdCy, spdR);

  const majorStep = maxSpeed <= 160 ? 20 : maxSpeed <= 260 ? 20 : 40;
  const minorStep = majorStep / 4;
  const steps = Math.floor(maxSpeed / minorStep);
  for (let i = 0; i <= steps; i++) {
    const val = i * minorStep;
    const ang = dialAngle(val, maxSpeed, a0, a1);
    const isMajor = Math.abs(val % majorStep) < 0.001;
    const isMid = !isMajor && Math.abs(val % (majorStep / 2)) < 0.001;
    const rOut = spdR - 14;
    const rIn = isMajor ? spdR - 44 : isMid ? spdR - 34 : spdR - 26;
    ctx.strokeStyle = markColor;
    ctx.lineWidth = isMajor ? 7 : isMid ? 4.5 : 3;
    ctx.beginPath();
    ctx.moveTo(spdCx + Math.cos(ang) * rIn, spdCy + Math.sin(ang) * rIn);
    ctx.lineTo(spdCx + Math.cos(ang) * rOut, spdCy + Math.sin(ang) * rOut);
    ctx.stroke();

    if (isMajor) {
      const labelR = spdR - 82;
      ctx.font = `700 50px ${FONT_FAMILY}`;
      ctx.fillStyle = markColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(val)), spdCx + Math.cos(ang) * labelR, spdCy + Math.sin(ang) * labelR);
    }
  }

  ctx.font = `600 32px ${FONT_FAMILY}`;
  ctx.fillStyle = subColor;
  ctx.textAlign = 'center';
  ctx.fillText('km/h', spdCx, spdCy - 95);

  // --- CENTER SMALL GAUGES: FUEL & COOLANT ---
  const drawSmallGaugeArc = (cx, cy, r, leftLabel, rightLabel, redStartFrac, iconFn) => {
    const ga0 = 205 * DEG;
    const ga1 = 335 * DEG;

    // Small dark backing
    ctx.beginPath();
    ctx.arc(cx, cy, r + 8, ga0 - 0.25, ga1 + 0.25);
    ctx.lineTo(cx, cy + 28);
    ctx.closePath();
    ctx.fillStyle = '#111316';
    ctx.fill();
    ctx.strokeStyle = '#3c4047';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (redStartFrac != null) {
      const rs = ga0 + redStartFrac * (ga1 - ga0);
      ctx.beginPath();
      ctx.arc(cx, cy, r - 8, rs, ga1);
      ctx.strokeStyle = redColor;
      ctx.lineWidth = 10;
      ctx.stroke();
    }

    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const ang = ga0 + t * (ga1 - ga0);
      const inRed = redStartFrac != null && t >= redStartFrac - 0.01;
      ctx.strokeStyle = inRed ? redColor : markColor;
      ctx.lineWidth = i % 2 === 0 ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (r - 24), cy + Math.sin(ang) * (r - 24));
      ctx.lineTo(cx + Math.cos(ang) * (r - 4), cy + Math.sin(ang) * (r - 4));
      ctx.stroke();
    }

    ctx.font = `700 30px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = markColor;
    ctx.fillText(leftLabel, cx - r * 0.72, cy - r * 0.25);
    ctx.fillStyle = redStartFrac != null ? redColor : markColor;
    ctx.fillText(rightLabel, cx + r * 0.72, cy - r * 0.25);

    iconFn(ctx, cx, cy - 36, 36, subColor);
  };

  drawSmallGaugeArc(915, 365, 100, 'E', 'F', null, drawFuelIcon);
  drawSmallGaugeArc(1133, 365, 100, 'C', 'H', (115 - 50) / (130 - 50), drawCoolantIcon);
}

function drawSedanFrame(ctx, bg, state, { maxRpm, maxSpeed }) {
  ctx.drawImage(bg, 0, 0);

  const ign = Boolean(state.ignition);
  const a0 = 135 * DEG;
  const a1 = 405 * DEG;

  const rpmVal = ign ? clamp(num(state.rpm), 0, maxRpm) : 0;
  const spdVal = ign ? clamp(num(state.speed), 0, maxSpeed) : 0;
  const fuelVal = ign ? clamp(num(state.fuel, 0), 0, 1) : 0;
  const coolVal = ign ? clamp(num(state.coolant, 50), 50, 130) : 50;

  // Needles
  drawNeedle(ctx, 470, 415, dialAngle(rpmVal, maxRpm, a0, a1), 248, 52, 16, 7, '#ff5a1f', null, 28, '#141618');
  drawNeedle(ctx, 1578, 415, dialAngle(spdVal, maxSpeed, a0, a1), 248, 52, 16, 7, '#ff5a1f', null, 28, '#141618');

  // Small gauge needles
  const ga0 = 205 * DEG;
  const ga1 = 335 * DEG;
  drawNeedle(ctx, 915, 365, dialAngle(fuelVal, 1, ga0, ga1), 78, 12, 8, 4, '#ff5a1f', null, 13, '#141618');
  drawNeedle(ctx, 1133, 365, dialAngle(coolVal - 50, 80, ga0, ga1), 78, 12, 8, 4, '#ff5a1f', null, 13, '#141618');

  // Mechanical odometer
  drawMechanicalOdometer(ctx, 1578, 518, num(state.odometer), num(state.trip), {
    drumBg: '#15171a',
    textColor: '#ece9df',
    tenthsBg: '#d8d5cc',
    tenthsText: '#141517',
    labelColor: ign && state.lights ? '#e8b468' : '#a8a59b',
  });

  // Gear window
  const lit = ign && Boolean(state.lights);
  drawGearWindow(ctx, 1024, 575, 148, 124, ign ? (state.gear || 'N') : '', {
    bg: '#090a0c',
    border: '#3e4249',
    text: lit ? '#ffd38a' : '#ebe7dc',
    glow: lit ? 'rgba(255, 185, 80, 0.08)' : null,
  });

  // Warning lamps
  drawLamp(ctx, 'left', 135, 78, 62, ign && Boolean(state.left));
  drawLamp(ctx, 'right', 1913, 78, 62, ign && Boolean(state.right));

  const lamps = [
    ['lights', ign && Boolean(state.lights)],
    ['highBeam', ign && Boolean(state.highBeam)],
    ['handbrake', ign && Boolean(state.handbrake)],
    ['abs', ign && Boolean(state.abs)],
    ['tc', ign && Boolean(state.tc || state.esc)],
    ['engine', ign && num(state.engineDamage) > 0.15],
    ['oil', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['battery', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['overheat', ign && num(state.coolant, 0) > 115],
    ['lowFuel', ign && num(state.fuel, 1) < 0.12],
  ];
  for (let i = 0; i < lamps.length; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const lx = 864 + col * 80;
    const ly = 72 + row * 68;
    drawLamp(ctx, lamps[i][0], lx, ly, 52, lamps[i][1]);
  }
}

// ---------------------------------------------------------------------------
// KAMYONET (1980s Work Truck)
// ---------------------------------------------------------------------------

function renderKamyonetStatic(ctx, { maxRpm, maxSpeed, lit }) {
  // Utilitarian dark gray-black molded plastic
  ctx.fillStyle = '#0d0f0e';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Squarer binnacle outer frame
  ctx.strokeStyle = '#262b28';
  ctx.lineWidth = 6;
  roundRectPath(ctx, 24, 24, WIDTH - 48, HEIGHT - 48, 16);
  ctx.stroke();

  const markColor = lit ? '#6eff95' : '#d8ede0';
  const subColor = lit ? '#52d977' : '#9eb8a8';
  const redColor = lit ? '#ff4a36' : '#d93829';

  const a0 = 135 * DEG;
  const a1 = 405 * DEG;

  const drawSquareBezel = (x, y, w, h, cx, cy, r) => {
    roundRectPath(ctx, x, y, w, h, 20);
    ctx.fillStyle = '#151816';
    ctx.fill();
    ctx.strokeStyle = '#363d39';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = lit ? '#0e1711' : '#101311';
    ctx.fill();
    ctx.strokeStyle = '#242926';
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  // Left: Rev counter in squarer binnacle
  const rpmCx = 420;
  const rpmCy = 418;
  const rpmR = 268;
  drawSquareBezel(115, 115, 610, 605, rpmCx, rpmCy, rpmR);

  const redStart = dialAngle(maxRpm * 0.9, maxRpm, a0, a1);
  ctx.beginPath();
  ctx.arc(rpmCx, rpmCy, rpmR - 20, redStart, a1);
  ctx.strokeStyle = redColor;
  ctx.lineWidth = 20;
  ctx.stroke();

  const maxK = Math.max(1, Math.round(maxRpm / 1000));
  const totalMinor = maxK * 5;
  for (let i = 0; i <= totalMinor; i++) {
    const val = (i / totalMinor) * maxRpm;
    const ang = dialAngle(val, maxRpm, a0, a1);
    const isMajor = i % 5 === 0;
    const inRed = val >= maxRpm * 0.9 - 1;
    const rOut = rpmR - 12;
    const rIn = isMajor ? rpmR - 44 : rpmR - 28;
    ctx.strokeStyle = inRed ? redColor : markColor;
    ctx.lineWidth = isMajor ? 7 : 3.5;
    ctx.beginPath();
    ctx.moveTo(rpmCx + Math.cos(ang) * rIn, rpmCy + Math.sin(ang) * rIn);
    ctx.lineTo(rpmCx + Math.cos(ang) * rOut, rpmCy + Math.sin(ang) * rOut);
    ctx.stroke();

    if (isMajor) {
      const labelR = rpmR - 76;
      ctx.font = `700 54px ${FONT_FAMILY}`;
      ctx.fillStyle = inRed ? redColor : markColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i / 5), rpmCx + Math.cos(ang) * labelR, rpmCy + Math.sin(ang) * labelR);
    }
  }
  ctx.font = `600 30px ${FONT_FAMILY}`;
  ctx.fillStyle = subColor;
  ctx.textAlign = 'center';
  ctx.fillText('d/dk x1000', rpmCx, rpmCy + 105);

  // Right: Speedometer in squarer binnacle
  const spdCx = 1628;
  const spdCy = 418;
  const spdR = 268;
  drawSquareBezel(1323, 115, 610, 605, spdCx, spdCy, spdR);

  const majorStep = maxSpeed <= 160 ? 20 : maxSpeed <= 260 ? 20 : 40;
  const minorStep = majorStep / 4;
  const steps = Math.floor(maxSpeed / minorStep);
  for (let i = 0; i <= steps; i++) {
    const val = i * minorStep;
    const ang = dialAngle(val, maxSpeed, a0, a1);
    const isMajor = Math.abs(val % majorStep) < 0.001;
    const isMid = !isMajor && Math.abs(val % (majorStep / 2)) < 0.001;
    const rOut = spdR - 12;
    const rIn = isMajor ? spdR - 42 : isMid ? spdR - 32 : spdR - 24;
    ctx.strokeStyle = markColor;
    ctx.lineWidth = isMajor ? 7 : isMid ? 4.5 : 3;
    ctx.beginPath();
    ctx.moveTo(spdCx + Math.cos(ang) * rIn, spdCy + Math.sin(ang) * rIn);
    ctx.lineTo(spdCx + Math.cos(ang) * rOut, spdCy + Math.sin(ang) * rOut);
    ctx.stroke();

    if (isMajor) {
      const labelR = spdR - 76;
      ctx.font = `700 46px ${FONT_FAMILY}`;
      ctx.fillStyle = markColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(val)), spdCx + Math.cos(ang) * labelR, spdCy + Math.sin(ang) * labelR);
    }
  }
  ctx.font = `600 30px ${FONT_FAMILY}`;
  ctx.fillStyle = subColor;
  ctx.textAlign = 'center';
  ctx.fillText('km/h', spdCx, spdCy - 86);

  // Center utilitarian panel
  roundRectPath(ctx, 755, 115, 538, 605, 18);
  ctx.fillStyle = '#121513';
  ctx.fill();
  ctx.strokeStyle = '#363d39';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Three small square-framed gauges: Fuel, Coolant, Oil Temp
  const drawTruckSmallGauge = (cx, cy, r, leftLbl, rightLbl, redFrac, title, iconFn) => {
    const ga0 = 205 * DEG;
    const ga1 = 335 * DEG;
    roundRectPath(ctx, cx - 78, cy - 102, 156, 146, 10);
    ctx.fillStyle = '#0c0e0d';
    ctx.fill();
    ctx.strokeStyle = '#2d3330';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (redFrac != null) {
      const rs = ga0 + redFrac * (ga1 - ga0);
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, rs, ga1);
      ctx.strokeStyle = redColor;
      ctx.lineWidth = 8;
      ctx.stroke();
    }

    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const ang = ga0 + t * (ga1 - ga0);
      const inRed = redFrac != null && t >= redFrac - 0.01;
      ctx.strokeStyle = inRed ? redColor : markColor;
      ctx.lineWidth = i % 2 === 0 ? 4.5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (r - 20), cy + Math.sin(ang) * (r - 20));
      ctx.lineTo(cx + Math.cos(ang) * (r - 2), cy + Math.sin(ang) * (r - 2));
      ctx.stroke();
    }

    ctx.font = `700 24px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = markColor;
    ctx.fillText(leftLbl, cx - r * 0.72, cy - r * 0.25);
    ctx.fillStyle = redFrac != null ? redColor : markColor;
    ctx.fillText(rightLbl, cx + r * 0.72, cy - r * 0.25);

    iconFn(ctx, cx, cy - 30, 30, subColor);
    ctx.font = `600 20px ${FONT_FAMILY}`;
    ctx.fillStyle = subColor;
    ctx.fillText(title, cx, cy + 26);
  };

  drawTruckSmallGauge(854, 415, 76, 'E', 'F', null, 'YAKIT', drawFuelIcon);
  drawTruckSmallGauge(1024, 415, 76, '50', '130', (115 - 50) / (130 - 50), 'SU °C', drawCoolantIcon);
  drawTruckSmallGauge(1194, 415, 76, '40', '150', (130 - 40) / (150 - 40), 'YAĞ °C', drawOilIcon);
}

function drawKamyonetFrame(ctx, bg, state, { maxRpm, maxSpeed }) {
  ctx.drawImage(bg, 0, 0);

  const ign = Boolean(state.ignition);
  const a0 = 135 * DEG;
  const a1 = 405 * DEG;

  const rpmVal = ign ? clamp(num(state.rpm), 0, maxRpm) : 0;
  const spdVal = ign ? clamp(num(state.speed), 0, maxSpeed) : 0;
  const fuelVal = ign ? clamp(num(state.fuel, 0), 0, 1) : 0;
  const coolVal = ign ? clamp(num(state.coolant, 50), 50, 130) : 50;
  const oilVal = ign ? clamp(num(state.oil, 40), 40, 150) : 40;

  // White needles with red tips
  drawNeedle(ctx, 420, 418, dialAngle(rpmVal, maxRpm, a0, a1), 224, 48, 16, 7, '#f0f4f1', '#e5392c', 26, '#151816');
  drawNeedle(ctx, 1628, 418, dialAngle(spdVal, maxSpeed, a0, a1), 224, 48, 16, 7, '#f0f4f1', '#e5392c', 26, '#151816');

  const ga0 = 205 * DEG;
  const ga1 = 335 * DEG;
  drawNeedle(ctx, 854, 415, dialAngle(fuelVal, 1, ga0, ga1), 62, 10, 7, 3.5, '#f0f4f1', '#e5392c', 11, '#151816');
  drawNeedle(ctx, 1024, 415, dialAngle(coolVal - 50, 80, ga0, ga1), 62, 10, 7, 3.5, '#f0f4f1', '#e5392c', 11, '#151816');
  drawNeedle(ctx, 1194, 415, dialAngle(oilVal - 40, 110, ga0, ga1), 62, 10, 7, 3.5, '#f0f4f1', '#e5392c', 11, '#151816');

  // Mechanical odometer inside right dial
  drawMechanicalOdometer(ctx, 1628, 512, num(state.odometer), num(state.trip), {
    drumBg: '#141715',
    textColor: '#e0efe5',
    tenthsBg: '#cfded4',
    tenthsText: '#111412',
    labelColor: ign && state.lights ? '#52d977' : '#9eb8a8',
  });

  // Gear window in center lower area
  const lit = ign && Boolean(state.lights);
  drawGearWindow(ctx, 1024, 595, 164, 120, ign ? (state.gear || 'N') : '', {
    bg: '#090b0a',
    border: '#363d39',
    text: lit ? '#6eff95' : '#d8ede0',
    glow: lit ? 'rgba(80, 255, 130, 0.08)' : null,
  });

  // Turn arrows in top corners
  drawLamp(ctx, 'left', 135, 68, 58, ign && Boolean(state.left));
  drawLamp(ctx, 'right', 1913, 68, 58, ign && Boolean(state.right));

  // Center warning lamp grid (2 rows x 5 cols)
  const lamps = [
    ['lights', ign && Boolean(state.lights)],
    ['highBeam', ign && Boolean(state.highBeam)],
    ['handbrake', ign && Boolean(state.handbrake)],
    ['abs', ign && Boolean(state.abs)],
    ['tc', ign && Boolean(state.tc || state.esc)],
    ['engine', ign && num(state.engineDamage) > 0.15],
    ['oil', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['battery', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['overheat', ign && num(state.coolant, 0) > 115],
    ['lowFuel', ign && num(state.fuel, 1) < 0.12],
  ];
  for (let i = 0; i < lamps.length; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const lx = 844 + col * 90;
    const ly = 175 + row * 72;
    drawLamp(ctx, lamps[i][0], lx, ly, 52, lamps[i][1]);
  }
}

// ---------------------------------------------------------------------------
// SPOR (Modern Supercar Digital Display)
// ---------------------------------------------------------------------------

function renderSporStatic(ctx, { maxRpm, lit, ign }) {
  // Opaque near-black plastic surround outside glass
  ctx.fillStyle = '#0b0c0e';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Black glass display panel
  roundRectPath(ctx, 26, 22, WIDTH - 52, HEIGHT - 44, 34);
  ctx.fillStyle = '#050608';
  ctx.fill();
  ctx.strokeStyle = ign ? '#2d2317' : '#16181c';
  ctx.lineWidth = 4;
  ctx.stroke();

  const dimAmber = ign ? (lit ? '#6b471a' : '#4f3514') : '#16120c';
  const textDim = ign ? (lit ? '#ffb347' : '#e89d35') : '#1e1912';
  const redZone = ign ? '#ff3b28' : '#2a110e';

  // Main curved rev counter track
  const cx = 1024;
  const cy = 445;
  const rOuter = 345;
  const rInner = 272;
  const rMid = (rOuter + rInner) * 0.5;
  const arcW = rOuter - rInner;
  const a0 = 155 * DEG;
  const a1 = 385 * DEG;

  // Unlit background arc
  ctx.beginPath();
  ctx.arc(cx, cy, rMid, a0, a1);
  ctx.strokeStyle = ign ? '#1b140b' : '#0c0b09';
  ctx.lineWidth = arcW;
  ctx.stroke();

  // Red zone arc (0.90*maxRpm to end)
  const redStart = dialAngle(maxRpm * 0.9, maxRpm, a0, a1);
  ctx.beginPath();
  ctx.arc(cx, cy, rMid, redStart, a1);
  ctx.strokeStyle = ign ? 'rgba(255, 59, 40, 0.25)' : 'rgba(50, 18, 14, 0.25)';
  ctx.lineWidth = arcW;
  ctx.stroke();

  // Tick marks & RPM numbers along arc
  const maxK = Math.max(1, Math.round(maxRpm / 1000));
  const totalTicks = maxK * 2;
  for (let i = 0; i <= totalTicks; i++) {
    const val = (i / totalTicks) * maxRpm;
    const ang = dialAngle(val, maxRpm, a0, a1);
    const isMajor = i % 2 === 0;
    const inRed = val >= maxRpm * 0.9 - 1;
    ctx.strokeStyle = inRed ? redZone : dimAmber;
    ctx.lineWidth = isMajor ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * (rInner - 6), cy + Math.sin(ang) * (rInner - 6));
    ctx.lineTo(cx + Math.cos(ang) * (rOuter + 6), cy + Math.sin(ang) * (rOuter + 6));
    ctx.stroke();

    if (isMajor) {
      const lr = rInner - 38;
      ctx.font = `700 46px ${FONT_FAMILY}`;
      ctx.fillStyle = inRed ? redZone : textDim;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i / 2), cx + Math.cos(ang) * lr, cy + Math.sin(ang) * lr);
    }
  }

  // Side panel labels (Fuel, Coolant on left; Boost on right)
  ctx.font = `600 28px ${FONT_FAMILY}`;
  ctx.fillStyle = textDim;
  ctx.textAlign = 'left';
  ctx.fillText('YAKIT', 110, 210);
  ctx.fillText('HARARET', 110, 405);

  ctx.textAlign = 'right';
  ctx.fillText('TURBO', 1938, 210);
}

function drawSporBar(ctx, x, y, w, h, frac, segments, fillColor, emptyColor, warnColor, warnThreshold) {
  const segGap = 6;
  const segW = (w - segGap * (segments - 1)) / segments;
  const litCount = Math.round(clamp(frac, 0, 1) * segments);
  for (let i = 0; i < segments; i++) {
    const sx = x + i * (segW + segGap);
    const isLit = i < litCount;
    const isWarn = warnColor && i / segments >= warnThreshold;
    ctx.fillStyle = isLit ? (isWarn ? warnColor : fillColor) : emptyColor;
    ctx.fillRect(sx, y, segW, h);
  }
}

function drawSporFrame(ctx, bg, state, { maxRpm, maxSpeed }) {
  ctx.drawImage(bg, 0, 0);

  const ign = Boolean(state.ignition);
  const lit = ign && Boolean(state.lights);
  const amber = lit ? '#ffc05c' : '#ffb347';
  const amberDim = '#24180a';
  const red = '#ff3b28';

  const cx = 1024;
  const cy = 445;
  const rOuter = 345;
  const rInner = 272;
  const rMid = (rOuter + rInner) * 0.5;
  const arcW = rOuter - rInner;
  const a0 = 155 * DEG;
  const a1 = 385 * DEG;

  if (ign) {
    const rpmVal = clamp(num(state.rpm), 0, maxRpm);
    const rpmAng = dialAngle(rpmVal, maxRpm, a0, a1);
    const redStart = dialAngle(maxRpm * 0.9, maxRpm, a0, a1);

    // Active amber arc up to rpmAng (or redStart)
    if (rpmVal > 0) {
      const amberEnd = Math.min(rpmAng, redStart);
      if (amberEnd > a0) {
        ctx.beginPath();
        ctx.arc(cx, cy, rMid, a0, amberEnd);
        ctx.strokeStyle = amber;
        ctx.lineWidth = arcW - 10;
        ctx.stroke();
      }
      if (rpmAng > redStart) {
        ctx.beginPath();
        ctx.arc(cx, cy, rMid, redStart, rpmAng);
        ctx.strokeStyle = red;
        ctx.lineWidth = arcW - 10;
        ctx.stroke();
      }
    }

    // Sharp leading-edge needle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rpmAng);
    ctx.fillStyle = '#fff3dc';
    ctx.fillRect(rInner - 12, -5, (rOuter - rInner) + 26, 10);
    ctx.restore();

    // Large speed digits
    const spd = Math.round(clamp(num(state.speed), 0, maxSpeed));
    ctx.font = `700 154px ${FONT_FAMILY}`;
    ctx.fillStyle = amber;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(spd), cx, cy - 22);

    ctx.font = `600 32px ${FONT_FAMILY}`;
    ctx.fillStyle = '#c88b35';
    ctx.fillText('km/h', cx, cy + 56);

    // Large gear letter
    drawGearWindow(ctx, cx, cy + 150, 134, 114, state.gear || 'N', {
      bg: '#120d06',
      border: amber,
      text: '#fff0d4',
      glow: 'rgba(255, 179, 71, 0.12)',
    });

    // Left bars: Fuel & Coolant
    const fuelVal = clamp(num(state.fuel, 0), 0, 1);
    drawFuelIcon(ctx, 130, 265, 36, fuelVal < 0.12 ? red : amber);
    drawSporBar(ctx, 170, 245, 300, 38, fuelVal, 10, amber, amberDim, null, 1);

    const coolVal = clamp(num(state.coolant, 50), 50, 130);
    const coolFrac = (coolVal - 50) / 80;
    drawCoolantIcon(ctx, 130, 460, 36, coolVal > 115 ? red : amber);
    drawSporBar(ctx, 170, 440, 300, 38, coolFrac, 10, amber, amberDim, red, 0.8);
    ctx.font = `600 30px ${FONT_FAMILY}`;
    ctx.fillStyle = coolVal > 115 ? red : amber;
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(coolVal)} °C`, 170, 514);

    // Right bar: Boost + Odo/Trip
    const boostVal = clamp(num(state.boost, 0), 0, 1);
    drawSporBar(ctx, 1578, 245, 360, 38, boostVal, 12, amber, amberDim, '#ff6a2b', 0.85);
    ctx.font = `700 40px ${FONT_FAMILY}`;
    ctx.fillStyle = amber;
    ctx.textAlign = 'right';
    ctx.fillText(`${boostVal.toFixed(2)} BAR`, 1938, 326);

    ctx.font = `600 28px ${FONT_FAMILY}`;
    ctx.fillStyle = '#b57c2c';
    ctx.fillText(`TOPLAM ${Math.max(0, num(state.odometer)).toFixed(1)} km`, 1938, 455);
    ctx.fillText(`YOL ${Math.max(0, num(state.trip)).toFixed(1)} km`, 1938, 495);
  } else {
    // Ignition off: digital display almost dark
    ctx.font = `700 154px ${FONT_FAMILY}`;
    ctx.fillStyle = '#14100a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('0', cx, cy - 22);
    drawSporBar(ctx, 170, 245, 300, 38, 0, 10, amber, '#120e08', null, 1);
    drawSporBar(ctx, 170, 440, 300, 38, 0, 10, amber, '#120e08', null, 1);
    drawSporBar(ctx, 1578, 245, 360, 38, 0, 12, amber, '#120e08', null, 1);
  }

  // Turn signals at top corners
  drawLamp(ctx, 'left', 135, 82, 58, ign && Boolean(state.left), 0.15);
  drawLamp(ctx, 'right', 1913, 82, 58, ign && Boolean(state.right), 0.15);

  // Bottom warning lamp strip (well below the arc)
  const lamps = [
    ['lights', ign && Boolean(state.lights)],
    ['highBeam', ign && Boolean(state.highBeam)],
    ['handbrake', ign && Boolean(state.handbrake)],
    ['abs', ign && Boolean(state.abs)],
    ['tc', ign && Boolean(state.tc || state.esc)],
    ['engine', ign && num(state.engineDamage) > 0.15],
    ['oil', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['battery', ign && (Boolean(state.stalled) || Boolean(state._lampTest))],
    ['overheat', ign && num(state.coolant, 0) > 115],
    ['lowFuel', ign && num(state.fuel, 1) < 0.12],
  ];
  for (let i = 0; i < lamps.length; i++) {
    const lx = 165 + i * 74;
    const ly = 678;
    const rx = i >= 5 ? 1480 + (i - 5) * 74 : lx;
    drawLamp(ctx, lamps[i][0], rx, ly, 46, lamps[i][1], 0.15);
  }
}

// ---------------------------------------------------------------------------
// Analog clusters. The printed scale and its needle share the same geometry.
// ---------------------------------------------------------------------------

function dial(x, y, r, start) {
  return { x, y, r, a0: start * DEG, a1: (540 - start) * DEG };
}

const ANALOG = {
  hatchback: {
    maxRpm: 6500, maxSpeed: 200,
    tach: dial(360, 390, 232, 150), speed: dial(1024, 384, 326, 135),
    day: '#f3f7fa', night: '#aeeaff', needle: '#ff4237', hub: '#242932',
  },
  kupe: {
    maxRpm: 6500, maxSpeed: 260,
    tach: dial(404, 384, 298, 128), speed: dial(1644, 384, 298, 128),
    day: '#fff0ce', night: '#bafac9', needle: '#ff6027', hub: '#c4bba9',
  },
  suv: {
    maxRpm: 6400, maxSpeed: 220,
    tach: dial(418, 388, 299, 140), speed: dial(1630, 388, 299, 140),
    day: '#f0faff', night: '#bae4ff', needle: '#f3ffff', hub: '#25435e', tip: '#43e4ff',
  },
  minibus: {
    maxRpm: 4600, maxSpeed: 180,
    tach: dial(424, 432, 258, 155), speed: dial(1604, 432, 300, 150),
    day: '#f5f5e9', night: '#ffce87', needle: '#ff862f', hub: '#1e1d1a',
  },
};

function lettering(ctx, text, x, y, size, color, align = 'center') {
  ctx.font = `700 ${size}px ${FONT_FAMILY}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

function band(ctx, x, y, r, start, end, width, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, start, end);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function tick(ctx, x, y, angle, r, length, width, color) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  ctx.beginPath();
  ctx.moveTo(x + dx * r, y + dy * r);
  ctx.lineTo(x + dx * (r - length), y + dy * (r - length));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function chromeDial(ctx, x, y, r, width) {
  const rim = ctx.createLinearGradient(x - r * 0.3, y - r, x + r * 0.3, y + r);
  rim.addColorStop(0, '#fffef6');
  rim.addColorStop(0.28, '#8f948f');
  rim.addColorStop(0.46, '#e6e7de');
  rim.addColorStop(0.49, '#4c4945');
  rim.addColorStop(0.72, '#80786a');
  rim.addColorStop(1, '#f7efe1');
  band(ctx, x, y, r + width, 0, TAU, width * 2, '#050505');
  band(ctx, x, y, r + width, 0, TAU, width, rim);
  band(ctx, x, y, r + 3, 0, TAU, 3, '#918f84');
  const face = ctx.createRadialGradient(x, y, 0, x, y, r);
  face.addColorStop(0, '#302e29');
  face.addColorStop(0.77, '#171715');
  face.addColorStop(1, '#070807');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function renderScale(ctx, kind, { x, y, r, a0, a1 }, max, tach, ink) {
  const van = kind === 'minibus', classic = kind === 'kupe';
  if (classic) {
    chromeDial(ctx, x, y, r + 10, 21);
    band(ctx, x, y, r - 40, a0, a1, 2, ink);
  } else if (kind === 'suv') {
    const face = ctx.createRadialGradient(x, y, 0, x, y, r + 20);
    face.addColorStop(0, '#152434');
    face.addColorStop(0.65, '#08131f');
    face.addColorStop(1, '#164461');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(x, y, r + 20, a0, a1);
    ctx.fill();
    band(ctx, x, y, r + 18, a0, a1, 5, '#69dfff');
    band(ctx, x, y, r - 126, a0, a1, 3, '#35678b');
  } else if (van) {
    band(ctx, x, y, r, a0, a1, 5, ink);
    // Economical diesel operating range.
    if (tach) band(ctx, x, y, r + 14, dialAngle(1400, max, a0, a1),
      dialAngle(2400, max, a0, a1), 18, '#4ebb72');
  } else {
    band(ctx, x, y, r + 17, 0, TAU, 12, '#272d35');
    band(ctx, x, y, r + 9, a0, a1, 5, '#68c4ec');
  }
  const red = '#ff493c';
  if (tach) band(ctx, x, y, r - 9, dialAngle(max * 0.9, max, a0, a1), a1, 18, red);
  // Rev limits need not be whole thousands. Keep every printed number
  // at its real value, even on a dial ending partway past the last number.
  const step = tach ? 100 : 5, major = tach ? 1000 : 20;
  const size = tach ? (r < 250 ? 48 : 62) : (classic ? 46 : 54);
  const labelR = r - (tach ? 70 : 80);
  for (let value = 0; value <= max; value += step) {
    const a = dialAngle(value, max, a0, a1);
    const long = value % major === 0, mid = value % (major / 2) === 0;
    const hot = tach && value >= max * 0.9;
    tick(ctx, x, y, a, r, long ? 34 : mid ? 24 : 13, long ? (van ? 12 : 8) : mid ? 5 : 3, ink);
    if (long) {
      lettering(ctx, String(tach ? value / 1000 : value),
        x + Math.cos(a) * labelR, y + Math.sin(a) * labelR, size, hot ? red : ink);
    }
  }
  lettering(ctx, tach ? '×1000 d/dk' : 'km/h', x, y + (classic ? 134 : 112), tach ? 34 : 42, ink);
}

function renderAuxDial(ctx, x, fuel, ink) {
  chromeDial(ctx, x, 355, 111, 12);
  for (let i = 0; i <= 8; i++) {
    tick(ctx, x, 355, (200 + i * 17.5) * DEG, 100, i % 4 ? 12 : 21, i % 4 ? 3 : 6, ink);
  }
  lettering(ctx, fuel ? 'B' : '50', x - 76, 358, 30, ink);
  lettering(ctx, fuel ? 'D' : '130', x + 76, 358, 30, ink);
  lettering(ctx, fuel ? 'YAKIT' : '°C', x, 409, 33, ink);
}

function renderAnalogStatic(ctx, { kind, maxRpm, maxSpeed, lit }) {
  const style = ANALOG[kind];
  const ink = lit ? style.night : style.day;
  ctx.fillStyle = kind === 'suv' ? '#050e19' : '#0b0d0f';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (kind === 'kupe') {
    ctx.fillStyle = '#1f1c19';
    for (let y = 4; y < HEIGHT; y += 10) ctx.fillRect(0, y, WIDTH, 4);
    renderAuxDial(ctx, 882, true, ink);
    renderAuxDial(ctx, 1166, false, ink);
    lettering(ctx, 'VİTES', 1024, 538, 32, ink);
  } else if (kind === 'minibus') {
    ctx.fillStyle = '#292a28';
    ctx.fillRect(232, 23, 1584, 90);
    ctx.fillStyle = '#070808';
    for (let i = 0; i < 12; i++) ctx.fillRect(240 + i * 131, 30, 124, 76);
    ctx.fillRect(745, 182, 558, 504);
    ctx.strokeStyle = '#343631';
    ctx.lineWidth = 8;
    ctx.strokeRect(745, 182, 558, 504);
  } else if (kind === 'hatchback') {
    roundRectPath(ctx, 1440, 182, 492, 414, 22);
    ctx.fillStyle = lit ? '#aad7db' : '#c7d3c4';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#24282d';
    ctx.stroke();
  } else {
    const glass = ctx.createLinearGradient(0, 124, 0, 648);
    glass.addColorStop(0, '#103859');
    glass.addColorStop(0.6, '#081421');
    glass.addColorStop(1, '#0d2438');
    roundRectPath(ctx, 780, 124, 488, 524, 38);
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.strokeStyle = '#396586';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  renderScale(ctx, kind, style.tach, maxRpm, true, ink);
  renderScale(ctx, kind, style.speed, maxSpeed, false, ink);
}

function analogLamps(ctx, kind, s) {
  const ign = s.ignition, test = s.stalled || s._lampTest;
  const van = kind === 'minibus', classic = kind === 'kupe';
  const turnX = van ? 302 : classic ? 710 : kind === 'suv' ? 826 : 637;
  drawLamp(ctx, 'left', turnX, 68, 64, ign && s.left);
  drawLamp(ctx, 'right', WIDTH - turnX, 68, 64, ign && s.right);
  const lamps = [
    ['lights', s.lights], ['highBeam', s.highBeam], ['handbrake', s.handbrake],
    ['abs', s.abs], ['tc', s.tc || s.esc], ['engine', num(s.engineDamage) > 0.15],
    ['oil', test], ['battery', test], ['overheat', num(s.coolant) > 115], ['lowFuel', num(s.fuel, 1) < 0.12],
  ];
  const center = kind === 'suv' ? 418 : 360;
  for (let i = 0; i < lamps.length; i++) {
    const dx = (i % 5 - 2) * 90;
    const x = van ? 433 + i * 131 : classic ? 1024 + dx : (i < 5 ? center : WIDTH - center) + dx;
    const y = van ? 68 : classic ? (i < 5 ? 72 : 152) : 689;
    drawLamp(ctx, lamps[i][0], x, y, 58, ign && lamps[i][1]);
  }
}

function drawCoupeFrame(ctx, s) {
  const fuel = s.ignition ? num(s.fuel) : 0;
  const temp = s.ignition ? num(s.coolant, 50) - 50 : 0;
  drawNeedle(ctx, 882, 355, dialAngle(fuel, 1, 200 * DEG, 340 * DEG),
    94, 15, 10, 4, '#ff6027', null, 15, '#c4bba9');
  drawNeedle(ctx, 1166, 355, dialAngle(temp, 80, 200 * DEG, 340 * DEG),
    94, 15, 10, 4, '#ff6027', null, 15, '#c4bba9');
  drawMechanicalOdometer(ctx, 1644, 614, num(s.odometer), num(s.trip), {
    drumBg: '#191a16', textColor: '#fff4dd', tenthsBg: '#e9dfca', tenthsText: '#222019',
    labelColor: s.ignition && s.lights ? '#bafac9' : '#dfd6bd',
  });
  drawGearWindow(ctx, 1024, 634, 164, 116, s.ignition ? String(s.gear ?? 'N') : '', {
    bg: '#0c0c09', border: '#a6a297', text: '#ffab5a',
  });
}

function mileage(ctx, s, x, y, width, color) {
  const total = Math.floor(Math.max(0, num(s.odometer)));
  const trip = Math.max(0, num(s.trip)).toFixed(1).replace('.', ',');
  lettering(ctx, 'TOPLAM', x, y, 34, color, 'left');
  lettering(ctx, total + ' km', x + width, y, 40, color, 'right');
  lettering(ctx, 'YOL', x, y + 56, 34, color, 'left');
  lettering(ctx, trip + ' km', x + width, y + 56, 40, color, 'right');
}

function drawDisplay(ctx, kind, s, maxSpeed) {
  if (!s.ignition) return;
  const fuel = clamp(num(s.fuel), 0, 1);
  const temp = clamp(num(s.coolant, 50), 0, 160);
  const gear = String(s.gear ?? 'N');
  if (kind === 'suv') {
    const blue = '#84dbff', white = '#f5fdff';
    const boost = clamp(num(s.boost), 0, 1).toFixed(2).replace('.', ',');
    lettering(ctx, gear, 828, 183, 68, white, 'left');
    lettering(ctx, `TURBO  ${boost} bar`, 1220, 183, 37, blue, 'right');
    lettering(ctx, String(Math.round(clamp(num(s.speed), 0, maxSpeed))), 1024, 300, 156, white);
    lettering(ctx, 'km/h', 1024, 393, 38, blue);
    drawFuelIcon(ctx, 849, 465, 46, blue);
    lettering(ctx, '%' + Math.round(fuel * 100), 939, 465, 45, fuel < 0.12 ? '#ffaf33' : white);
    drawCoolantIcon(ctx, 1068, 465, 46, blue);
    lettering(ctx, Math.round(temp) + ' °C', 1164, 465, 45, temp > 115 ? '#ff594d' : white);
    ctx.fillStyle = '#396586';
    ctx.fillRect(830, 514, 388, 3);
    mileage(ctx, s, 830, 554, 388, blue);
  } else {
    const van = kind === 'minibus';
    const x = van ? 802 : 1486, y = van ? 248 : 225;
    const ink = van ? (s.lights ? '#ffad47' : '#ffd077') : '#162928';
    const dim = van ? '#392910' : '#98aba2';
    const width = van ? 444 : 400;
    lettering(ctx, gear, x + 55, y + 61, 94, ink);
    drawFuelIcon(ctx, x + 165, y + 26, 48, ink);
    drawCoolantIcon(ctx, x + 165, y + 98, 48, ink);
    drawSporBar(ctx, x + 207, y + 10, width - 207, 32, fuel, 10, ink, dim, null, 1);
    drawSporBar(ctx, x + 207, y + 82, width - 207, 32, (temp - 50) / 80, 10, ink, dim, null, 1);
    ctx.fillStyle = dim;
    ctx.fillRect(x, y + 165, width, 4);
    mileage(ctx, s, x, y + 228, width, ink);
    if (van) {
      lettering(ctx, 'HARARET', x, 617, 34, ink, 'left');
      lettering(ctx, Math.round(temp) + ' °C', x + width, 617, 48, ink, 'right');
    }
  }
}

function drawPointer(ctx, kind, { x, y, r, a0, a1 }, value, limit) {
  const { needle, tip, hub } = ANALOG[kind];
  drawNeedle(ctx, x, y, dialAngle(value, limit, a0, a1), r - 6, r * 0.18,
    kind === 'minibus' ? 21 : 16, 6, needle, tip, 29, hub);
  if (kind === 'kupe') band(ctx, x, y, 18, 0, TAU, 12, '#342e27');
}

function drawAnalogFrame(ctx, bg, state, { kind, maxRpm, maxSpeed }) {
  ctx.drawImage(bg, 0, 0);
  const { tach, speed } = ANALOG[kind];
  drawPointer(ctx, kind, tach, state.ignition ? state.rpm : 0, maxRpm);
  drawPointer(ctx, kind, speed, state.ignition ? state.speed : 0, maxSpeed);
  if (kind === 'kupe') drawCoupeFrame(ctx, state);
  else drawDisplay(ctx, kind, state, maxSpeed);
  analogLamps(ctx, kind, state);
}

// ---------------------------------------------------------------------------
// Public Factory
// ---------------------------------------------------------------------------

const CLUSTERS = {
  sedan: { maxRpm: 7000, maxSpeed: 220, render: renderSedanStatic, frame: drawSedanFrame },
  kamyonet: { maxRpm: 5500, maxSpeed: 160, render: renderKamyonetStatic, frame: drawKamyonetFrame },
  spor: { maxRpm: 9000, maxSpeed: 320, render: renderSporStatic, frame: drawSporFrame },
  ...ANALOG,
};

export function createCluster(kind = 'sedan', options = {}) {
  const normalizedKind = Object.hasOwn(CLUSTERS, kind) ? kind : 'sedan';
  const style = CLUSTERS[normalizedKind];
  const { render = renderAnalogStatic, frame = drawAnalogFrame } = style;
  const maxRpm = num(options?.maxRpm, style.maxRpm);
  const maxSpeed = num(options?.maxSpeed, style.maxSpeed);
  const scales = { kind: normalizedKind, maxRpm, maxSpeed };
  const makeCanvas = typeof options?.makeCanvas === 'function' ? options.makeCanvas : defaultMakeCanvas;

  const canvas = makeCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  // Cache static prerendered backgrounds keyed by lighting/ignition state
  const bgCache = new Map();
  const getBg = (ign, lit) => {
    const key = normalizedKind === 'spor' ? `${ign ? 1 : 0}:${lit ? 1 : 0}` : `${lit ? 1 : 0}`;
    let cached = bgCache.get(key);
    if (!cached) {
      cached = makeCanvas(WIDTH, HEIGHT);
      const bctx = cached.getContext('2d');
      render(bctx, { ...scales, lit, ign });
      bgCache.set(key, cached);
    }
    return cached;
  };

  let prevIgnition = false;
  let lampTestUntil = 0;
  let lastKey = null;

  function draw(rawState) {
    const s = rawState && typeof rawState === 'object' ? rawState : {};
    const ign = Boolean(s.ignition);
    const now = Date.now();
    if (!prevIgnition && ign) {
      lampTestUntil = now + 1000;
    } else if (!ign) {
      lampTestUntil = 0;
    }
    prevIgnition = ign;
    const lampTest = ign && now < lampTestUntil;

    const lit = ign && Boolean(s.lights);
    const qRpm = ign ? quant(clamp(num(s.rpm), 0, maxRpm), 10) : 0;
    const qSpeed = ign ? quant(clamp(num(s.speed), 0, maxSpeed), 0.25) : 0;
    const qFuel = ign ? quant(clamp(num(s.fuel, 0), 0, 1), 0.005) : 0;
    const qCool = ign ? quant(clamp(num(s.coolant, 50), 0, 160), 0.5) : 50;
    const qOil = ign ? quant(clamp(num(s.oil, 40), 0, 180), 0.5) : 40;
    const qBoost = ign ? quant(clamp(num(s.boost, 0), 0, 1), 0.01) : 0;
    const qOdo = quant(Math.max(0, num(s.odometer)), 0.1);
    const qTrip = quant(Math.max(0, num(s.trip)), 0.1);
    const gear = ign ? String(s.gear ?? 'N') : '';
    const engWarn = ign && num(s.engineDamage) > 0.15;
    const stalled = ign && Boolean(s.stalled);
    const highBeam = ign && Boolean(s.highBeam);
    const left = ign && Boolean(s.left);
    const right = ign && Boolean(s.right);
    const handbrake = ign && Boolean(s.handbrake);
    const abs = ign && Boolean(s.abs);
    const tc = ign && Boolean(s.tc || s.esc);

    const stateKey = [
      ign ? 1 : 0,
      lit ? 1 : 0,
      lampTest ? 1 : 0,
      qRpm,
      qSpeed,
      qFuel,
      qCool,
      qOil,
      qBoost,
      qOdo,
      qTrip,
      gear,
      engWarn ? 1 : 0,
      stalled ? 1 : 0,
      highBeam ? 1 : 0,
      left ? 1 : 0,
      right ? 1 : 0,
      handbrake ? 1 : 0,
      abs ? 1 : 0,
      tc ? 1 : 0,
    ].join('|');

    if (stateKey === lastKey) return false;
    lastKey = stateKey;

    const bg = getBg(ign, lit);
    const frameState = { ...s, _lampTest: lampTest };
    frame(ctx, bg, frameState, scales);
    return true;
  }

  return {
    canvas,
    width: WIDTH,
    height: HEIGHT,
    draw,
  };
}

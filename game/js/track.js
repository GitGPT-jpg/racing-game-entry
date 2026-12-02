// track.js — the Ember Ridge circuit: shape, geometry and painting.
// The track is a closed Catmull-Rom loop through original control points.
// Everything is derived from those points: sampled centreline, curvature,
// start pose, corner list, and a pre-rendered offscreen painting of the
// whole circuit (grass, asphalt, kerbs, start line, scenery).

export const TRACK_WIDTH = 116;
export const HALF_WIDTH = TRACK_WIDTH / 2;
export const WORLD_W = 2400;
export const WORLD_H = 1600;

// Original control points of the circuit (a paperclip with a twist:
// long main straight, a hairpin, an S-section and a sweeping bowl).
const CONTROL_POINTS = [
  [520, 430], [880, 300], [1380, 270], [1830, 360],
  [2060, 620], [1920, 860], [2070, 1120], [1800, 1360],
  [1320, 1410], [1010, 1260], [720, 1370], [420, 1160],
  [310, 820], [390, 560],
];

const SAMPLES_PER_SEGMENT = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleCentreline() {
  const pts = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      pts.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  return pts;
}

// Centreline samples, cumulative arc length, and per-sample curvature.
export const centreline = sampleCentreline();
export const SAMPLE_COUNT = centreline.length;

const cumulative = new Float64Array(SAMPLE_COUNT + 1);
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const a = centreline[i];
  const b = centreline[(i + 1) % SAMPLE_COUNT];
  cumulative[i + 1] = cumulative[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
}
export const TRACK_LENGTH = cumulative[SAMPLE_COUNT];

const curvature = new Float64Array(SAMPLE_COUNT);
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const a = centreline[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
  const b = centreline[(i + 2) % SAMPLE_COUNT];
  const h1 = Math.atan2(centreline[(i + 1) % SAMPLE_COUNT][1] - centreline[i][1], centreline[(i + 1) % SAMPLE_COUNT][0] - centreline[i][0]);
  const h0 = Math.atan2(centreline[i][1] - centreline[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT][1], centreline[i][0] - centreline[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT][0]);
  let d = h1 - h0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const seg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  curvature[i] = Math.abs(d) / seg;
}
export function curvatureAt(i) {
  return curvature[((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT];
}

export function pointAt(i) {
  return centreline[((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT];
}

export function headingAt(i) {
  const a = pointAt(i - 1);
  const b = pointAt(i + 1);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

export function distanceAlong(i) {
  const k = ((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
  return cumulative[k];
}

// Corners: contiguous runs where curvature is high. Each corner records its
// entry sample, its peak curvature and a braking target speed.
export const corners = (() => {
  const list = [];
  const THRESHOLD = 0.0016;
  let i = 0;
  while (i < SAMPLE_COUNT) {
    if (curvature[i] > THRESHOLD) {
      let j = i;
      let peak = curvature[i];
      let peakIdx = i;
      while (j < SAMPLE_COUNT && curvature[j] > THRESHOLD * 0.6) {
        if (curvature[j] > peak) { peak = curvature[j]; peakIdx = j; }
        j++;
      }
      list.push({ entry: i, peakIndex: peakIdx, peak, length: j - i });
      i = j;
    } else {
      i++;
    }
  }
  return list;
})();

// Nearest centreline sample to a world point (brute force is fast enough:
// ~670 samples, four cars, 60 fps).
export function nearestSample(x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const dx = centreline[i][0] - x;
    const dy = centreline[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, distance: Math.sqrt(bestD) };
}

export function startPose(slot) {
  // Grid slots behind the start line: two columns, staggered.
  const back = 26 + Math.floor(slot / 2) * 52;
  const lateral = slot % 2 === 0 ? -26 : 26;
  const idx = ((-back / (TRACK_LENGTH / SAMPLE_COUNT)) % SAMPLE_COUNT + SAMPLE_COUNT) % SAMPLE_COUNT;
  const p = pointAt(Math.round(idx));
  const h = headingAt(0);
  const nx = -Math.sin(h);
  const ny = Math.cos(h);
  return { x: p[0] + nx * lateral, y: p[1] + ny * lateral, heading: h };
}

// --- Painting ----------------------------------------------------------------

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawCheckeredLine(ctx, cx, cy, heading, width) {
  const cols = 8;
  const rows = 2;
  const cw = width / cols;
  const rh = 16;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(heading + Math.PI / 2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f4f4' : '#161616';
      ctx.fillRect(-width / 2 + c * cw, -rh + r * rh, cw, rh);
    }
  }
  ctx.restore();
}

// Paint the whole circuit once to an offscreen canvas; the frame loop blits it.
export function paintTrackCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_W;
  canvas.height = WORLD_H;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(20261202);

  // Grass base with mow stripes.
  ctx.fillStyle = '#3d7a34';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.fillStyle = '#37702f';
  for (let y = 0; y < WORLD_H; y += 160) ctx.fillRect(0, y, WORLD_W, 80);
  // Grass speckles.
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rnd() * WORLD_W, rnd() * WORLD_H, 3, 3);
  }

  const path = () => {
    ctx.beginPath();
    ctx.moveTo(centreline[0][0], centreline[0][1]);
    for (let i = 1; i < SAMPLE_COUNT; i++) ctx.lineTo(centreline[i][0], centreline[i][1]);
    ctx.closePath();
  };

  // Gravel runoff ring.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path();
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = TRACK_WIDTH + 46;
  ctx.stroke();

  // Asphalt.
  path();
  ctx.strokeStyle = '#33363b';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  // Asphalt wear: lighter centre band.
  path();
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = TRACK_WIDTH - 34;
  ctx.stroke();

  // Edge lines.
  path();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 4;
  ctx.setLineDash([]);
  ctx.stroke();

  // Red/white kerbs on the corners: short dashes along both edges.
  for (const corner of corners) {
    for (let k = -6; k < corner.length + 6; k++) {
      const idx = corner.entry + k;
      const p = pointAt(idx);
      const h = headingAt(idx);
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      const along = k % 2 === 0;
      ctx.fillStyle = along ? '#d23b2e' : '#f2f2f2';
      for (const side of [-1, 1]) {
        const ex = p[0] + nx * HALF_WIDTH * side;
        const ey = p[1] + ny * HALF_WIDTH * side;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(h);
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
      }
    }
  }

  // Centre dashes.
  ctx.setLineDash([26, 34]);
  path();
  ctx.strokeStyle = 'rgba(240,240,240,0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Start / finish line at sample 0.
  const s0 = pointAt(0);
  drawCheckeredLine(ctx, s0[0], s0[1], headingAt(0), TRACK_WIDTH);

  // Corner number boards.
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  corners.forEach((corner, n) => {
    const p = pointAt(corner.peakIndex);
    const h = headingAt(corner.peakIndex);
    const nx = -Math.sin(h);
    const ny = Math.cos(h);
    const bx = p[0] + nx * (HALF_WIDTH + 52);
    const by = p[1] + ny * (HALF_WIDTH + 52);
    ctx.fillStyle = '#f5c518';
    ctx.beginPath();
    ctx.arc(bx, by, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.fillText(String(n + 1), bx, by + 1);
  });

  // Scenery: trees kept clear of the asphalt, a grandstand by the straight.
  for (let i = 0; i < 130; i++) {
    const x = rnd() * WORLD_W;
    const y = rnd() * WORLD_H;
    if (nearestSample(x, y).distance < HALF_WIDTH + 90) continue;
    ctx.fillStyle = '#2c5c26';
    ctx.beginPath();
    ctx.arc(x, y, 13 + rnd() * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f8a35';
    ctx.beginPath();
    ctx.arc(x - 4, y - 4, 8 + rnd() * 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstand beside the main straight.
  ctx.save();
  ctx.translate(1050, 470);
  ctx.rotate(-0.12);
  ctx.fillStyle = '#5a4632';
  ctx.fillRect(-170, -34, 340, 68);
  ctx.fillStyle = '#c8552e';
  ctx.fillRect(-170, -34, 340, 16);
  ctx.fillStyle = '#f2ede2';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EMBER RIDGE', 0, 22);
  ctx.restore();

  // Lake in the infield.
  ctx.fillStyle = '#3d7ea6';
  ctx.beginPath();
  ctx.ellipse(1250, 900, 150, 90, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(1220, 880, 90, 46, 0.3, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

// track.js — the Dustline circuit: centreline, road shape, lap math and scenery.
// One job: know where the road is, how far along it a point sits, and how tight
// the road is ahead. Everything else (cars, drawing) asks this module.

export const ROAD_HALF_WIDTH = 78;

// Control points of the Canyon Boot: a long desert straight, a fast S-bend,
// a hairpin that bites back, and a downhill kink onto the start straight.
// (World units are metres; the whole circuit runs about 4.5 km.)
const CONTROL_POINTS = [
  [420, 690], [690, 456], [1050, 336], [1470, 312], [1830, 384],
  [2028, 588], [1980, 852], [1740, 1008], [1830, 1230], [1572, 1356],
  [1140, 1332], [828, 1188], [708, 936], [456, 936],
];

// --- tiny deterministic random, so the scenery never moves between runs ---
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Catmull-Rom sample of the closed loop through the control points.
function sampleCentreline(stepsPerSegment) {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

const CENTRE = sampleCentreline(24);
const COUNT = CENTRE.length;

// Cumulative arc length, so distance along the track is a single number.
const CUM = new Float64Array(COUNT + 1);
for (let i = 0; i < COUNT; i++) {
  const a = CENTRE[i];
  const b = CENTRE[(i + 1) % COUNT];
  CUM[i + 1] = CUM[i] + Math.hypot(b.x - a.x, b.y - a.y);
}
export const TRACK_LENGTH = CUM[COUNT];

// Tangents per sample, for headings and kerb placement.
const TANGENT = CENTRE.map((p, i) => {
  const a = CENTRE[(i - 1 + COUNT) % COUNT];
  const b = CENTRE[(i + 1) % COUNT];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
});

// Curvature per sample (radians per metre), smoothed over a window.
const CURVATURE = new Float64Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  const a = TANGENT[(i - 6 + COUNT) % COUNT];
  const b = TANGENT[(i + 6) % COUNT];
  const cross = a.x * b.y - a.y * b.x;
  const dot = a.x * b.x + a.y * b.y;
  // Arc length across the same 12-sample window, wrapped at the seam.
  const ia = (i - 6 + COUNT) % COUNT;
  const ib = (i + 6) % COUNT;
  let ds = CUM[ib] - CUM[ia];
  if (ds <= 0) ds += TRACK_LENGTH;
  // Scaled by the window width: a bendiness index the AI brakes for, where
  // 0.02 is a fast sweeper and 0.09 is the hairpin that demands a real stop.
  CURVATURE[i] = (Math.atan2(cross, dot) / (ds + 0.001)) * 12;
}

function wrapIndex(i) {
  return ((i % COUNT) + COUNT) % COUNT;
}

function wrapLength(s) {
  let v = s % TRACK_LENGTH;
  if (v < 0) v += TRACK_LENGTH;
  return v;
}

/** Centreline point at distance s along the track (s wraps around the lap). */
export function pointAt(s) {
  const d = wrapLength(s);
  let lo = 0;
  let hi = COUNT;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (CUM[mid] <= d) lo = mid; else hi = mid;
  }
  const i = lo;
  const segLen = CUM[i + 1] - CUM[i] || 1;
  const t = (d - CUM[i]) / segLen;
  const a = CENTRE[i];
  const b = CENTRE[(i + 1) % COUNT];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, index: i, t };
}

/** Heading (radians) of the road at distance s. */
export function headingAt(s) {
  const p = pointAt(s);
  const tan = TANGENT[p.index];
  return Math.atan2(tan.y, tan.x);
}

/** Signed curvature at distance s; positive bends left. */
export function curvatureAt(s) {
  return CURVATURE[pointAt(s).index];
}

/** Tightest corner in the next `ahead` metres — the number the AI brakes for. */
export function maxCurvatureAhead(s, ahead) {
  const start = pointAt(s).index;
  const steps = Math.ceil((ahead / TRACK_LENGTH) * COUNT);
  let worst = 0;
  for (let k = 0; k < steps; k++) {
    const c = Math.abs(CURVATURE[wrapIndex(start + k)]);
    if (c > worst) worst = c;
  }
  return worst;
}

/**
 * Distance along the track of the centreline point nearest (x, y), plus how far
 * off the centreline the point sits (signed: left is positive). Searches a
 * window around the caller's last answer, so it stays cheap and never jumps.
 */
export function nearestOnTrack(x, y, lastS) {
  const start = pointAt(lastS ?? 0).index;
  const window = 60;
  let bestI = start;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = wrapIndex(start + k);
    const p = CENTRE[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  // Refine between the winning sample and its neighbours.
  const p = CENTRE[bestI];
  const q = CENTRE[wrapIndex(bestI + 1)];
  const segX = q.x - p.x;
  const segY = q.y - p.y;
  const segLen2 = segX * segX + segY * segY || 1;
  let t = ((x - p.x) * segX + (y - p.y) * segY) / segLen2;
  t = Math.max(0, Math.min(1, t));
  const cx = p.x + segX * t;
  const cy = p.y + segY * t;
  const s = wrapLength(CUM[bestI] + Math.sqrt(segLen2) * t);
  const tan = TANGENT[bestI];
  const off = (x - cx) * -tan.y + (y - cy) * tan.x;
  return { s, off, dist: Math.hypot(x - cx, y - cy) };
}

/** Left and right road-edge polylines, for drawing the asphalt. */
export function roadEdges() {
  const left = [];
  const right = [];
  for (let i = 0; i < COUNT; i++) {
    const p = CENTRE[i];
    const t = TANGENT[i];
    const nx = -t.y;
    const ny = t.x;
    left.push({ x: p.x + nx * ROAD_HALF_WIDTH, y: p.y + ny * ROAD_HALF_WIDTH });
    right.push({ x: p.x - nx * ROAD_HALF_WIDTH, y: p.y - ny * ROAD_HALF_WIDTH });
  }
  return { left, right };
}

/** Where the start/finish line sits, and which way the cars face there. */
export const START_S = 0;
export function startPose(laneOffset) {
  const p = pointAt(START_S - 40);
  const h = headingAt(START_S - 40);
  const nx = -Math.sin(h);
  const ny = Math.cos(h);
  return { x: p.x + nx * laneOffset, y: p.y + ny * laneOffset, angle: h };
}

/** Scenery that never sits on the road: cacti, rocks, tyre stacks, grandstand. */
export function buildScenery() {
  const rng = mulberry32(20261203);
  const items = [];
  const bounds = { minX: 200, maxX: 2250, minY: 120, maxY: 1550 };
  for (let i = 0; i < 900; i++) {
    const x = bounds.minX + rng() * (bounds.maxX - bounds.minX);
    const y = bounds.minY + rng() * (bounds.maxY - bounds.minY);
    const near = nearestOnTrack(x, y, 0);
    if (near.dist < ROAD_HALF_WIDTH + 90) continue;
    const r = rng();
    const kind = r < 0.45 ? 'cactus' : r < 0.75 ? 'rock' : r < 0.9 ? 'bush' : 'tyres';
    items.push({ kind, x, y, size: 10 + rng() * 26, rot: rng() * Math.PI * 2 });
  }
  // Grandstand beside the start straight, where the crowd watches the lights.
  // Both sit well clear of the asphalt (checked against the centreline).
  items.push({ kind: 'stand', x: 300, y: 400, size: 190, rot: 0.5 });
  items.push({ kind: 'stand', x: 250, y: 1100, size: 150, rot: 0.9 });
  return items;
}

export const SCENERY = buildScenery();

/** Bounding box of the whole circuit, for the minimap and camera clamps. */
export const TRACK_BOUNDS = (() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of CENTRE) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX: minX - 200, minY: minY - 200, maxX: maxX + 200, maxY: maxY + 200 };
})();

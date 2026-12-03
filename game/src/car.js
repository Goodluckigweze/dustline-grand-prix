// car.js — one car's physics: throttle, braking, steering, drift and the road.
// The player and every rival are the same machine; only their numbers differ,
// so a car that handles differently is a car with different numbers.

import { ROAD_HALF_WIDTH, nearestOnTrack, pointAt, headingAt, TRACK_LENGTH } from './track.js';

export const KMH_PER_SPEED = 3.6; // our speed unit is metres per second

/** Car silhouettes, told apart by shape as well as colour. */
export const BODY_SHAPES = {
  wedge: 'wedge',      // long nose, swept tail — the player's Comet
  box: 'box',          // square hauler — the Vulture
  dart: 'dart',        // needle nose, wide rear wing — the Dune Fox
  pod: 'pod',          // rounded pod — the Mirage
};

export function makeCar(def) {
  return {
    name: def.name,
    color: def.color,
    accent: def.accent,
    shape: def.shape,
    isPlayer: !!def.isPlayer,
    // Handling numbers — these are what make cars play differently.
    topSpeed: def.topSpeed,       // m/s on tarmac
    accel: def.accel,             // m/s^2 at full throttle
    brake: def.brake,             // m/s^2 at full brake
    grip: def.grip,               // steering authority at speed
    drift: def.drift,             // how readily the tail steps out
    // State.
    x: def.x, y: def.y, angle: def.angle,
    speed: 0,
    slide: 0,                     // lateral slide velocity while drifting
    drifting: false,
    scraping: false,              // grinding the road edge
    offRoad: false,
    s: def.s ?? 0,                // distance along the track
    lap: 1,
    started: false,               // set on the first start-line crossing
    totalProgress: 0,
    finished: false,
    finishTime: null,
    bestLap: null,
    lapStart: 0,
    lastLapTime: null,
    // Tyre marks this car left behind (world coords, fading).
    marks: [],
  };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Advance one car one frame. `drive` is { steer: -1..1, throttle: 0..1,
 * brake: 0..1, handbrake: bool }. `dt` is seconds. Returns events the
 * renderer turns into smoke, sparks and sound-free feedback.
 */
export function stepCar(car, drive, dt, timeNow) {
  const events = { driftStart: false, scrape: false, offRoad: false };

  // Steering bites harder the slower you go; at full speed it is a suggestion.
  const speedFactor = 1 / (1 + car.speed * 0.055);
  const steerRate = car.grip * speedFactor * (car.speed > 2 ? 1 : 0.4);
  car.angle += drive.steer * steerRate * dt * Math.sign(car.speed || 1);

  // Drift: hard steering at speed breaks the rear loose. The tail steps out,
  // the car keeps most of its speed, and the slide itself is the brake.
  const wantDrift = Math.abs(drive.steer) > 0.75 && car.speed > 22 && (drive.handbrake || Math.abs(drive.steer) > 0.92);
  if (wantDrift && !car.drifting) events.driftStart = true;
  car.drifting = wantDrift;
  const slideTarget = car.drifting ? drive.steer * car.drift * car.speed * 0.28 : 0;
  car.slide += (slideTarget - car.slide) * Math.min(1, dt * (car.drifting ? 7 : 4));

  // Longitudinal: throttle, brake, drag, and the dirt's punishment.
  const near = nearestOnTrack(car.x, car.y, car.s);
  car.s = near.s;
  car.offRoad = near.dist > ROAD_HALF_WIDTH + 6;
  const maxSpeed = car.offRoad ? car.topSpeed * 0.45 : car.topSpeed;
  if (drive.throttle > 0) car.speed += car.accel * drive.throttle * dt * (car.offRoad ? 0.45 : 1);
  if (drive.brake > 0) {
    car.speed -= car.brake * drive.brake * dt;
    if (car.speed < 0 && drive.brake > 0) car.speed = Math.max(car.speed, -9); // reverse, slowly
  }
  car.speed -= car.speed * 0.22 * dt; // rolling drag
  if (car.drifting) car.speed -= car.speed * 0.12 * dt; // drift scrubs speed
  if (car.offRoad) car.speed -= car.speed * 0.55 * dt;
  if (car.speed > maxSpeed) car.speed = maxSpeed;
  if (Math.abs(car.speed) < 0.15 && drive.throttle === 0) car.speed = 0;

  // Move: forward along the nose, plus the sideways slide of a drift.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed - fy * car.slide) * dt;
  car.y += (fy * car.speed + fx * car.slide) * dt;

  // Road edge: a soft wall that scrapes speed and throws sparks, never a trap.
  const after = nearestOnTrack(car.x, car.y, car.s);
  car.s = after.s;
  const limit = ROAD_HALF_WIDTH + 14;
  if (after.dist > limit) {
    const p = pointAt(after.s);
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const push = after.dist - limit;
    car.x -= (dx / d) * push;
    car.y -= (dy / d) * push;
    if (Math.abs(car.speed) > 12) {
      car.speed *= (1 - Math.min(0.35, dt * 2.2));
      car.scraping = true;
      events.scrape = true;
    }
  } else {
    car.scraping = false;
  }
  if (car.offRoad) events.offRoad = true;

  // Lap bookkeeping lives here so the HUD and the results agree.
  // Progress is distance travelled since the lights: a car still behind
  // the line sits negative, so crossing the line first means leading.
  const START_OFFSET = 40; // cars grid 40 m before the line
  const lineS = TRACK_LENGTH - START_OFFSET;
  car.totalProgress = (car.lap - 1) * TRACK_LENGTH
    + (car.started ? car.s + START_OFFSET : car.s - lineS);
  return events;
}

/** Call when a car crosses the start line going forward: lap or finish. */
export function crossLine(car, timeNow, totalLaps) {
  if (car.finished) return 'done';
  const lapTime = timeNow - car.lapStart;
  car.lastLapTime = lapTime;
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  if (car.lap >= totalLaps) {
    car.finished = true;
    car.finishTime = timeNow;
    return 'finished';
  }
  car.lap += 1;
  car.lapStart = timeNow;
  return 'lap';
}

/** Where a car sits in the field, 1st to last, by total progress. */
export function racePositions(cars) {
  const order = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  const pos = new Map();
  order.forEach((c, i) => pos.set(c, i + 1));
  return pos;
}

/** Heading of the road under a car — used to point a spun car back at the road. */
export function roadHeading(car) {
  return headingAt(car.s);
}

export { angleDiff };

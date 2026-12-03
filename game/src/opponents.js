// opponents.js — the three rivals. Each one drives the same car physics as the
// player but reads the road ahead and brakes for it, with its own temperament:
// one is fast but lazy off the line, one grips and never slides, one is
// balanced and opportunistic. A small rubber band keeps the field close for
// a whole race without ever deciding it.

import { pointAt, headingAt, maxCurvatureAhead, TRACK_LENGTH, ROAD_HALF_WIDTH } from './track.js';
import { angleDiff } from './car.js';

/** The three rivals, in grid order behind the player. */
export const RIVAL_DEFS = [
  {
    name: 'VULTURE', color: '#d9392b', accent: '#ffb347', shape: 'box',
    topSpeed: 74, accel: 16, brake: 34, grip: 2.8, drift: 0.5,
    lookahead: 220, caution: 1.05, lane: 34,
    blurb: 'Top speed nobody can touch, brakes nobody trusts.',
  },
  {
    name: 'DUNE FOX', color: '#f2b705', accent: '#2b2b2b', shape: 'dart',
    topSpeed: 67, accel: 20, brake: 38, grip: 3.4, drift: 0.2,
    lookahead: 180, caution: 0.95, lane: -30,
    blurb: 'Grips like a burr. Slow on the straight, gone in the corners.',
  },
  {
    name: 'MIRAGE', color: '#8b5cf6', accent: '#e9d5ff', shape: 'pod',
    topSpeed: 70, accel: 18, brake: 36, grip: 3.0, drift: 0.45,
    lookahead: 200, caution: 1.0, lane: 8,
    blurb: 'The all-rounder. Waits for your mistake, then takes it.',
  },
];

/** The player's car: quick off the line, honest in the corners. */
export const PLAYER_DEF = {
  name: 'COMET', color: '#14b8a6', accent: '#f8fafc', shape: 'wedge',
  topSpeed: 71, accel: 21, brake: 40, grip: 3.1, drift: 0.65,
  isPlayer: true,
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * What a rival does this frame: aim at a point up the road, brake early for
 * the corner it can see coming, and ease off or push on so the pack never
 * strings out. Returns a drive object shaped exactly like the player's.
 */
export function driveRival(car, def, dt, player, raceTime) {
  // Off the road, the only job is getting back on it: aim at the road
  // just ahead instead of the racing line.
  const recovering = car.offRoad;
  const look = recovering ? 60 : def.lookahead;
  const lane = recovering ? 0 : def.lane;
  // Where the road is going: aim at a point ahead, offset into its own lane.
  const aimS = car.s + look;
  const aim = pointAt(aimS);
  const aimHeading = headingAt(aimS);
  const laneX = aim.x + -Math.sin(aimHeading) * lane;
  const laneY = aim.y + Math.cos(aimHeading) * lane;
  const wantAngle = Math.atan2(laneY - car.y, laneX - car.x);
  const steerErr = angleDiff(wantAngle, car.angle);
  let steer = clamp(steerErr * 2.4, -1, 1);

  // Corner speed: the tighter the road ahead, the earlier the braking.
  // A rival that brakes late is a rival in the wall; braking early is the
  // whole skill this race rewards, for the AI as much as for you.
  const corner = maxCurvatureAhead(car.s, 420);
  const cornerSpeed = 70 / (1 + corner * 14 * def.caution);
  let targetSpeed = Math.min(def.topSpeed, cornerSpeed);

  // Rubber band: a rival far behind the player finds a little more pace,
  // one far ahead gives a little back. Capped, so it tightens the race
  // without ever handing anyone a win they did not drive for.
  const gap = player ? player.totalProgress - car.totalProgress : 0;
  const band = clamp(gap / 900, -1, 1);
  targetSpeed += band * 3.2;

  // Gentle first seconds: the field leaves the line together, no pile-up.
  if (raceTime < 2.5) targetSpeed = Math.min(targetSpeed, 18 + raceTime * 10);

  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 2 ? 1 : 0;
  // Handbrake through the hairpin: rivals drift too, and it shows.
  const handbrake = Math.abs(steer) > 0.9 && car.speed > 30 && corner > 0.05;

  return { steer, throttle, brake, handbrake };
}

/** A rival's pace wobbles a touch lap to lap, so no two races run alike. */
export function wobbleRival(def, seed) {
  const wob = 1 + (Math.sin(seed * 12.9898) * 43758.5453 % 1) * 0.02;
  return { ...def, topSpeed: def.topSpeed * wob };
}

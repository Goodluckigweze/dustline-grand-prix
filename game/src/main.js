// main.js — the race itself: loop, countdown, laps, results, and the hooks
// the screenshots use to stage a moment. One job: own the race state and
// hand it to render.js every frame.

import { TRACK_LENGTH, START_S, startPose, ROAD_HALF_WIDTH, pointAt, headingAt } from './track.js';
import { makeCar, stepCar, crossLine, racePositions } from './car.js';
import { RIVAL_DEFS, PLAYER_DEF, driveRival } from './opponents.js';
import { createInput } from './input.js';
import { render } from './render.js';

const TOTAL_LAPS = 3;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot'); // start | play | end — stages a screenshot moment

let vw = 1280;
let vh = 720;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = canvas.clientWidth || window.innerWidth;
  vh = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

let cars = [];
let player = null;
let positions = new Map();
let particles = [];
let phase = 'title'; // title | countdown | racing | finished
let countdown = null;
let countdownT = 0;
let goFlash = 0;
let raceTime = 0;
let lastFrame = performance.now();
let prevS = 0;
let announced = '';

function gridCars() {
  const list = [];
  const playerPose = startPose(-26);
  const p = makeCar({ ...PLAYER_DEF, x: playerPose.x, y: playerPose.y, angle: playerPose.angle, s: START_S - 40 });
  p.lapStart = 0;
  list.push(p);
  RIVAL_DEFS.forEach((def, i) => {
    const lane = def.lane;
    const back = 55 + i * 55;
    const pose = startPose(lane);
    // Rivals queue behind the line, each in its own lane.
    const behind = { x: pose.x - Math.cos(pose.angle) * back, y: pose.y - Math.sin(pose.angle) * back, angle: pose.angle };
    const rival = makeCar({ ...def, x: behind.x, y: behind.y, angle: behind.angle, s: START_S - 40 - back });
    rival.lapStart = 0;
    list.push(rival);
  });
  return list;
}

function resetRace() {
  cars = gridCars();
  player = cars[0];
  positions = racePositions(cars);
  particles = [];
  raceTime = 0;
  goFlash = 0;
  prevS = player.s;
  phase = 'title';
  countdown = null;
  if (shot) stageShot(shot);
}

function startCountdown() {
  phase = 'countdown';
  countdownT = 0;
  countdown = { lights: 0, label: 'LIGHTS OUT IN…' };
}

function stageShot(kind) {
  // Deterministic staged moments for the screenshots: the same game, the
  // same code, just a race already in progress when the page opens.
  if (kind === 'start') {
    phase = 'countdown';
    countdownT = 2.3; // frozen just under GO: all three lights lit
    countdown = { lights: 3, label: 'LIGHTS OUT IN…' };
  } else if (kind === 'play') {
    phase = 'racing';
    // Put the field mid-race, diving into the hairpin on lap 2.
    const sHairpin = TRACK_LENGTH * 0.62;
    placeFieldAt(sHairpin, 2);
    raceTime = 74.2;
    player.lapStart = 62.0;
    player.drifting = true;
    seedDriftMarks(player);
  } else if (kind === 'end') {
    phase = 'finished';
    placeFieldAt(TRACK_LENGTH - 60, 3);
    raceTime = 188.4;
    for (const c of cars) {
      c.finished = true;
      c.finishTime = 182 + Math.random() * 12;
      c.lap = 3;
    }
    player.finishTime = 188.4;
    positions = racePositions(cars);
  }
}

function placeFieldAt(s, lap) {
  cars.forEach((car, i) => {
    const offset = -i * 70;
    const pose = poseAtS(s + offset, car === player ? -26 : (i % 2 === 0 ? 34 : -30));
    car.x = pose.x;
    car.y = pose.y;
    car.angle = pose.angle;
    car.s = s + offset;
    car.lap = lap;
    car.started = true; // staged mid-race: the next crossing is a real lap
    car.speed = 34 + (cars.length - i) * 2;
    car.lapStart = raceTime - 24;
  });
  player = cars[0];
  prevS = player.s;
  positions = racePositions(cars);
}

function poseAtS(s, laneOffset) {
  const p = pointAt(s);
  const h = headingAt(s);
  return { x: p.x + -Math.sin(h) * laneOffset, y: p.y + Math.cos(h) * laneOffset, angle: h };
}

function seedDriftMarks(car) {
  // A drift already in progress leaves rubber on the road behind the car.
  for (let i = 0; i < 14; i++) {
    const back = i * 9;
    const bx = car.x - Math.cos(car.angle) * back - Math.sin(car.angle) * (i % 2 === 0 ? 12 : -12);
    const by = car.y - Math.sin(car.angle) * back + Math.cos(car.angle) * (i % 2 === 0 ? 12 : -12);
    car.marks.push({ x1: bx, y1: by, x2: bx - 6, y2: by - 2, life: 0.85 - i * 0.04 });
  }
}

function spawnParticles(car, events, dt) {
  const backX = car.x - Math.cos(car.angle) * 26;
  const backY = car.y - Math.sin(car.angle) * 26;
  if (car.drifting && Math.abs(car.speed) > 18) {
    for (let i = 0; i < 2; i++) {
      particles.push({
        kind: 'smoke', x: backX + (Math.random() - 0.5) * 14, y: backY + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20,
        size: 7 + Math.random() * 6, life: 0.8,
      });
    }
    // Tyre marks: two dark lines where the rear wheels slid.
    const side = Math.sin(car.angle);
    const cs = Math.cos(car.angle);
    for (const off of [-11, 11]) {
      const x1 = car.x - cs * 24 - side * off;
      const y1 = car.y - Math.sin(car.angle) * 24 + cs * off;
      car.marks.push({ x1, y1, x2: x1 - cs * 4, y2: y1 - Math.sin(car.angle) * 4, life: 0.9 });
    }
    if (car.marks.length > 220) car.marks.splice(0, car.marks.length - 220);
  }
  if (car.scraping) {
    particles.push({
      kind: 'spark', x: backX + (Math.random() - 0.5) * 20, y: backY + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
      size: 3, life: 0.4,
    });
  }
  if (car.offRoad && Math.abs(car.speed) > 10) {
    particles.push({
      kind: 'dust', x: backX, y: backY,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      size: 8 + Math.random() * 8, life: 0.9,
    });
  }
  void dt;
}

function updateParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 1.1;
  }
  particles = particles.filter((p) => p.life > 0);
  for (const car of cars) {
    for (const m of car.marks) m.life -= dt * 0.12;
    car.marks = car.marks.filter((m) => m.life > 0);
  }
}

function checkLineCrossings() {
  // The start line is crossed when s wraps from near the end to near zero.
  // The first crossing, seconds after the lights, is the start of lap 1 —
  // not a lap completed — so crossings only count once the race is running.
  for (const car of cars) {
    const crossed = car._prevS !== undefined && car._prevS > TRACK_LENGTH - 120 && car.s < 120;
    car._prevS = car.s;
    if (!crossed || car.finished) continue;
    // The first crossing, seconds after the lights, is the start of lap 1 —
    // not a lap completed. Every crossing after that counts.
    if (!car.started) {
      car.started = true;
      car.lapStart = raceTime;
      continue;
    }
    const result = crossLine(car, raceTime, TOTAL_LAPS);
    if (result === 'finished' && car.isPlayer) {
      statusEl.textContent = `Finished! You placed ${positions.get(car) ?? '?'} of 4.`;
    }
  }
  positions = racePositions(cars);
  // The race ends a few seconds after the player finishes, win or lose.
  if (player.finished && phase !== 'finished' && raceTime > (player.finishTime ?? 0) + 4) {
    phase = 'finished';
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (input.consume('restart')) {
    resetRace();
  }

  if (phase === 'title') {
    if (input.consume('confirm') || input.mouse.down) {
      startCountdown();
    }
  } else if (phase === 'countdown') {
    // A staged start (?shot=start) holds the lights: the cover shot wants
    // all three red lights, not a race that already left.
    if (shot !== 'start') countdownT += dt;
    const lights = Math.min(3, Math.floor(countdownT / 0.8) + 1);
    countdown = { lights, label: countdownT < 2.4 ? 'LIGHTS OUT IN…' : 'GO!' };
    if (countdownT >= 2.4) {
      phase = 'racing';
      goFlash = 1;
      raceTime = 0;
      for (const c of cars) c.lapStart = 0;
      statusEl.textContent = 'Race started. Three laps of the Dustline circuit.';
    }
  } else if (phase === 'racing') {
    raceTime += dt;
    goFlash = Math.max(0, goFlash - dt * 1.4);
    const drive = input.readDrive(vw);
    const pEvents = stepCar(player, drive, dt, raceTime);
    spawnParticles(player, pEvents, dt);
    cars.slice(1).forEach((rival, i) => {
      const def = RIVAL_DEFS[i];
      const rDrive = driveRival(rival, def, dt, player, raceTime);
      const rEvents = stepCar(rival, rDrive, dt, raceTime);
      spawnParticles(rival, rEvents, dt);
    });
    checkLineCrossings();
  } else if (phase === 'finished') {
    goFlash = 0;
  }

  updateParticles(dt);

  // Announce position changes for screen readers, sparingly.
  const pos = positions.get(player);
  const note = phase === 'racing' ? `Lap ${player.lap} of ${TOTAL_LAPS}, position ${pos} of 4, ${Math.round(Math.abs(player.speed) * 3.6)} kilometres per hour.` : '';
  if (note && note !== announced) {
    announced = note;
    statusEl.textContent = note;
  }

  render(ctx, {
    player, cars, positions, particles,
    totalLaps: TOTAL_LAPS, raceTime, countdown, phase, goFlash,
  }, vw, vh);

  requestAnimationFrame(frame);
}

resetRace();
requestAnimationFrame(frame);

// Read-only handle for automated checks (screenshots, playtests): exposes
// the race state without changing it. Not part of the game itself.
window.__dustline = {
  state() {
    return {
      phase,
      raceTime,
      lap: player ? player.lap : 0,
      speed: player ? player.speed : 0,
      s: player ? player.s : 0,
      position: positions.get(player) ?? 0,
      cars: cars.map((c) => ({ name: c.name, lap: c.lap, s: Math.round(c.s), finished: c.finished })),
    };
  },
};

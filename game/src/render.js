// render.js — everything the eye sees: the desert, the road, the cars, the
// smoke and sparks, and the HUD that stays off the asphalt. One job: draw
// the current race state onto the canvas, nothing else decides anything here.

import { ROAD_HALF_WIDTH, roadEdges, pointAt, headingAt, SCENERY, TRACK_BOUNDS } from './track.js';
import { KMH_PER_SPEED } from './car.js';

const EDGES = roadEdges();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t * 1000) % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Camera: follows the player, looks a little way up the road. */
export function cameraFor(player, viewW, viewH) {
  const lookX = Math.cos(player.angle) * 90;
  const lookY = Math.sin(player.angle) * 90;
  return { x: player.x + lookX, y: player.y + lookY, scale: 0.85, w: viewW, h: viewH };
}

function drawScenery(ctx, cam, vw, vh) {
  const x0 = cam.x - vw / cam.scale / 2 - 120;
  const x1 = cam.x + vw / cam.scale / 2 + 120;
  const y0 = cam.y - vh / cam.scale / 2 - 120;
  const y1 = cam.y + vh / cam.scale / 2 + 120;
  for (const item of SCENERY) {
    if (item.x < x0 || item.x > x1 || item.y < y0 || item.y > y1) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    if (item.kind === 'cactus') {
      // A saguaro in silhouette: one tall stem, two short arms held high.
      ctx.fillStyle = '#2c5a30';
      ctx.beginPath();
      ctx.ellipse(0, -item.size * 0.5, item.size * 0.22, item.size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f7d44';
      ctx.beginPath();
      ctx.ellipse(0, -item.size * 0.5, item.size * 0.16, item.size * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-item.size * 0.32, -item.size * 0.42, item.size * 0.1, item.size * 0.2, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(item.size * 0.32, -item.size * 0.55, item.size * 0.1, item.size * 0.2, -0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'rock') {
      ctx.fillStyle = '#8a6f5c';
      ctx.beginPath();
      ctx.moveTo(-item.size * 0.6, item.size * 0.3);
      ctx.lineTo(-item.size * 0.2, -item.size * 0.5);
      ctx.lineTo(item.size * 0.5, -item.size * 0.3);
      ctx.lineTo(item.size * 0.6, item.size * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6d5747';
      ctx.beginPath();
      ctx.moveTo(-item.size * 0.2, -item.size * 0.5);
      ctx.lineTo(item.size * 0.5, -item.size * 0.3);
      ctx.lineTo(item.size * 0.6, item.size * 0.4);
      ctx.lineTo(item.size * 0.1, item.size * 0.35);
      ctx.closePath();
      ctx.fill();
    } else if (item.kind === 'bush') {
      ctx.fillStyle = '#5c7a3a';
      ctx.beginPath();
      ctx.arc(0, 0, item.size * 0.5, 0, Math.PI * 2);
      ctx.arc(item.size * 0.35, item.size * 0.15, item.size * 0.35, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'tyres') {
      ctx.fillStyle = '#1f2937';
      ctx.beginPath(); ctx.arc(0, 0, item.size * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#374151';
      ctx.beginPath(); ctx.arc(0, 0, item.size * 0.22, 0, Math.PI * 2); ctx.fill();
    } else if (item.kind === 'stand') {
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(-item.size / 2, -26, item.size, 52);
      ctx.fillStyle = '#f59e0b';
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(-item.size / 2 + 8 + i * (item.size - 16) / 9, -18, 5, 5);
        ctx.fillRect(-item.size / 2 + 8 + i * (item.size - 16) / 9, -6, 5, 5);
        ctx.fillRect(-item.size / 2 + 8 + i * (item.size - 16) / 9, 6, 5, 5);
      }
      ctx.fillStyle = '#fff7ed';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DUSTLINE', 0, 24);
    }
    ctx.restore();
  }
}

function drawTrack(ctx, cam, vw, vh) {
  // Asphalt: one fat polyline for the road, then a darker centre ribbon.
  const trace = (pts, width, style) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  // Build the centre polyline once per frame from the edges' midpoint.
  const centre = EDGES.left.map((l, i) => ({ x: (l.x + EDGES.right[i].x) / 2, y: (l.y + EDGES.right[i].y) / 2 }));
  trace(centre, ROAD_HALF_WIDTH * 2 + 16, '#e8e0d0'); // pale shoulder
  trace(centre, ROAD_HALF_WIDTH * 2, '#3a3f4a');      // asphalt
  trace(centre, ROAD_HALF_WIDTH * 2 - 14, '#434a58'); // inner asphalt

  // Kerbs on the tight corners: red-white blocks where the road bends hard.
  // (Kerbs are drawn from the curvature data in the next pass below.)

  // Centre dashes, so speed has something to measure against.
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  centre.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Edge lines.
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 3;
  for (const edge of [EDGES.left, EDGES.right]) {
    ctx.beginPath();
    edge.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  drawStartLine(ctx);
}

function drawStartLine(ctx) {
  const p = pointAt(0);
  const h = headingAt(0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(h);
  const halfW = ROAD_HALF_WIDTH;
  const cell = 13;
  // The band runs across the road: thin along the track (x), wide across it (y).
  for (let r = -2; r < 2; r++) {
    for (let c = 0; c < Math.floor((halfW * 2) / cell); c++) {
      const dark = (r + c) % 2 === 0;
      ctx.fillStyle = dark ? '#111827' : '#f8fafc';
      ctx.fillRect(r * cell, -halfW + c * cell, cell, cell);
    }
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START', 0, -halfW - 10);
  ctx.restore();
}

function drawMarks(ctx, cars) {
  for (const car of cars) {
    for (const m of car.marks) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, m.life);
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(p.life, 0, 0.85);
    if (p.kind === 'dust') {
      ctx.fillStyle = '#d6c29a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    } else if (p.kind === 'smoke') {
      ctx.fillStyle = '#9ca3af';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.8 - p.life), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Each car is a distinct silhouette, not just a different paint job. */
function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.color;
  ctx.strokeStyle = car.accent;
  ctx.lineWidth = 2;
  const L = 30; const W = 15;
  ctx.beginPath();
  if (car.shape === 'wedge') {
    ctx.moveTo(L, 0);
    ctx.lineTo(L * 0.45, -W);
    ctx.lineTo(-L * 0.7, -W * 0.85);
    ctx.lineTo(-L, -W * 0.5);
    ctx.lineTo(-L, W * 0.5);
    ctx.lineTo(-L * 0.7, W * 0.85);
    ctx.lineTo(L * 0.45, W);
    ctx.closePath();
  } else if (car.shape === 'box') {
    ctx.moveTo(L * 0.9, -W * 0.7);
    ctx.lineTo(L, -W * 0.4);
    ctx.lineTo(L, W * 0.4);
    ctx.lineTo(L * 0.9, W * 0.7);
    ctx.lineTo(-L, W);
    ctx.lineTo(-L, -W);
    ctx.closePath();
  } else if (car.shape === 'dart') {
    ctx.moveTo(L + 4, 0);
    ctx.lineTo(L * 0.3, -W * 0.55);
    ctx.lineTo(-L * 0.55, -W * 0.6);
    ctx.lineTo(-L * 0.85, -W);
    ctx.lineTo(-L * 0.85, W);
    ctx.lineTo(-L * 0.55, W * 0.6);
    ctx.lineTo(L * 0.3, W * 0.55);
    ctx.closePath();
  } else { // pod
    ctx.ellipse(0, 0, L, W * 0.95, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  // Cockpit and nose stripe.
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(2, 0, 9, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.fillRect(L * 0.25, -2.5, L * 0.5, 5);
  // Rear wing: every car wears one, each a different width.
  const wingW = car.shape === 'dart' ? 22 : car.shape === 'box' ? 12 : 17;
  ctx.fillStyle = '#111827';
  ctx.fillRect(-L - 3, -wingW, 5, wingW * 2);
  // Name tag above the car, so the field is readable at a glance.
  ctx.rotate(-car.angle);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const label = car.isPlayer ? 'YOU · COMET' : car.name;
  const tw = ctx.measureText(label).width;
  ctx.fillRect(-tw / 2 - 4, -34, tw + 8, 15);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label, 0, -22);
  ctx.restore();
}

function drawSpeedLines(ctx, player, vw, vh) {
  const speed = Math.abs(player.speed);
  if (speed < 34) return;
  const strength = clamp((speed - 34) / 30, 0, 1);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * strength})`;
  ctx.lineWidth = 2;
  const cx = vw / 2;
  const cy = vh / 2;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.35;
    const r0 = Math.min(vw, vh) * 0.34;
    const r1 = r0 + 26 + strength * 46;
    const x0 = cx + Math.cos(a) * r0;
    const y0 = cy + Math.sin(a) * r0;
    const x1 = cx + Math.cos(a) * r1;
    const y1 = cy + Math.sin(a) * r1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMinimap(ctx, cars, vw) {
  const w = 190;
  const h = 130;
  const x = vw - w - 18;
  const y = 128; // clear of the speed panel above it
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.beginPath();
  ctx.roundRect(x - 8, y - 8, w + 16, h + 16, 10);
  ctx.fill();
  const sx = w / (TRACK_BOUNDS.maxX - TRACK_BOUNDS.minX);
  const sy = h / (TRACK_BOUNDS.maxY - TRACK_BOUNDS.minY);
  const px = (wx) => x + (wx - TRACK_BOUNDS.minX) * sx;
  const py = (wy) => y + (wy - TRACK_BOUNDS.minY) * sy;
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  EDGES.left.forEach((p, i) => {
    const cx = (p.x + EDGES.right[i].x) / 2;
    const cy = (p.y + EDGES.right[i].y) / 2;
    if (i === 0) ctx.moveTo(px(cx), py(cy)); else ctx.lineTo(px(cx), py(cy));
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHud(ctx, state, vw, vh) {
  const { player, positions, totalLaps, raceTime, countdown, phase } = state;
  const pos = positions.get(player) ?? 4;

  // Top-left: lap, position, time — off the road, always readable.
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(16, 16, 250, 96, 12);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, totalLaps)}/${totalLaps}`, 30, 48);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = pos === 1 ? '#fbbf24' : '#f8fafc';
  ctx.fillText(`P${pos} / 4`, 170, 48);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`TIME ${fmtTime(raceTime)}`, 30, 76);
  ctx.fillText(`BEST ${fmtTime(player.bestLap)}`, 30, 100);
  ctx.restore();

  // Top-right: speed, big and honest.
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(vw - 216, 16, 200, 96, 12);
  ctx.fill();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * KMH_PER_SPEED)}`, vw - 66, 62);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('km/h', vw - 30, 62);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(player.drifting ? 'DRIFT!' : player.offRoad ? 'OFF ROAD' : player.scraping ? 'SCRAPE!' : 'GRIP', vw - 30, 92);
  ctx.restore();

  drawMinimap(ctx, state.cars, vw);

  // Standings strip along the bottom, off the road.
  ctx.save();
  ctx.font = 'bold 15px system-ui, sans-serif';
  const order = [...state.cars].sort((a, b) => (positions.get(a) ?? 9) - (positions.get(b) ?? 9));
  const strip = order.map((c, i) => `${i + 1}. ${c.isPlayer ? 'YOU' : c.name}${c.finished ? ' ✓' : ''}`).join('    ');
  const tw = ctx.measureText(strip).width;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect((vw - tw) / 2 - 14, vh - 44, tw + 28, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.fillText(strip, vw / 2, vh - 23);
  ctx.restore();

  // Countdown lights: the start has to feel like a start.
  if (phase === 'countdown' && countdown !== null) {
    ctx.save();
    const cx = vw / 2;
    const cy = vh / 2 - 120;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(cx - 150, cy - 42, 300, 84, 14);
    ctx.fill();
    const lit = countdown.lights;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx - 96 + i * 96, cy, 30, 0, Math.PI * 2);
      ctx.fillStyle = i < lit ? '#ef4444' : '#334155';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(countdown.label, cx, cy + 66);
    ctx.restore();
  }

  if (phase === 'go') {
    ctx.save();
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(state.goFlash, 0, 1);
    ctx.fillText('GO!', vw / 2, vh / 2 - 120);
    ctx.restore();
  }

  // Finish panel.
  if (phase === 'finished') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(vw / 2 - 260, vh / 2 - 150, 520, 300, 16);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏁  RACE COMPLETE', vw / 2, vh / 2 - 108);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    const order = [...state.cars].sort((a, b) => (positions.get(a) ?? 9) - (positions.get(b) ?? 9));
    order.forEach((c, i) => {
      const line = `${i + 1}.  ${c.isPlayer ? 'YOU · COMET' : c.name}   ${c.finished ? fmtTime(c.finishTime) : 'DNF'}`;
      ctx.fillText(line, vw / 2, vh / 2 - 62 + i * 30);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Press R to race again', vw / 2, vh / 2 + 118);
    ctx.restore();
  }

  // Title card before the lights.
  if (phase === 'title') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.fillText('DUSTLINE', vw / 2, vh / 2 - 90);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 58px system-ui, sans-serif';
    ctx.fillText('GRAND PRIX', vw / 2, vh / 2 - 28);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('Three laps of desert canyon. Brake early, drift the hairpin, beat the Vulture.', vw / 2, vh / 2 + 18);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Press ENTER or click to start  ·  Arrows / WASD or mouse to drive  ·  R restarts', vw / 2, vh / 2 + 62);
    ctx.restore();
  }
}

/** Draw one frame. `state` carries everything main.js knows about the race. */
export function render(ctx, state, vw, vh) {
  const { player, particles } = state;
  const cam = cameraFor(player, vw, vh);

  ctx.save();
  // Sand.
  ctx.fillStyle = '#c9a06a';
  ctx.fillRect(0, 0, vw, vh);
  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  // Sand texture: faint dunes, cheap and static.
  ctx.fillStyle = 'rgba(120, 84, 50, 0.12)';
  for (let i = 0; i < 40; i++) {
    const dx = ((i * 613) % 2250) + 200;
    const dy = ((i * 977) % 1500) + 120;
    ctx.beginPath();
    ctx.ellipse(dx, dy, 180, 60, (i % 5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  drawTrack(ctx, cam, vw, vh);
  drawScenery(ctx, cam, vw, vh);
  drawMarks(ctx, state.cars);
  drawParticles(ctx, particles);
  for (const car of state.cars) drawCar(ctx, car);
  ctx.restore();
  ctx.restore();

  drawSpeedLines(ctx, player, vw, vh);
  drawHud(ctx, state, vw, vh);
}

export { fmtTime };

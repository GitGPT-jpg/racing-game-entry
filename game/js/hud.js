// hud.js — everything drawn over the road: lap counter, speed readout,
// race times, position, minimap, countdown lights and message banners.
// The HUD stays at the screen edges so the road stays clear.

import { centreline, SAMPLE_COUNT } from './track.js';

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(12,16,20,${alpha})`;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawLapPanel(ctx, lap, totalLaps, position, carCount) {
  panel(ctx, 16, 16, 168, 92);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('LAP', 30, 38);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`${Math.min(lap, totalLaps)} / ${totalLaps}`, 30, 74);
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('POSITION', 30, 98);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(`P${position} / ${carCount}`, 106, 99);
}

export function drawTimePanel(ctx, raceTime, lastLap, bestLap) {
  panel(ctx, 200, 16, 300, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('RACE TIME', 214, 38);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(formatTime(raceTime), 214, 66);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`LAST  ${formatTime(lastLap)}`, 214, 90);
  ctx.fillText(`BEST  ${formatTime(bestLap)}`, 350, 90);
}

export function drawSpeedPanel(ctx, speedKmh, offTrack, score) {
  panel(ctx, 1064, 660, 200, 124);
  ctx.textAlign = 'right';
  ctx.fillStyle = offTrack ? '#ff9d3c' : '#fff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(String(Math.round(speedKmh)), 1240, 716);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('km/h', 1240, 742);
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(offTrack ? 'OFF TRACK — SLOW DOWN' : `SCORE  ${score}`, 1240, 768);
}

export function drawMinimap(ctx, cars, canvasW) {
  const w = 190;
  const h = 128;
  const x0 = canvasW - w - 16;
  const y0 = 16;
  panel(ctx, x0, y0, w, h);
  const sx = w / 2400;
  const sy = h / 1600;
  ctx.save();
  ctx.translate(x0, y0);
  ctx.beginPath();
  for (let i = 0; i < SAMPLE_COUNT; i += 2) {
    const px = centreline[i][0] * sx;
    const py = centreline[i][1] * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#33363b';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawCountdownLights(ctx, step, canvasW) {
  // Five red lights that go out one by one, then green GO.
  const cx = canvasW / 2;
  const cy = 170;
  ctx.fillStyle = 'rgba(12,16,20,0.75)';
  ctx.beginPath();
  ctx.roundRect(cx - 170, cy - 42, 340, 84, 12);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const lx = cx - 128 + i * 64;
    const lit = step < 3 ? i < step + 1 : false;
    const go = step >= 3;
    ctx.fillStyle = go ? '#37d67a' : lit ? '#ff2e2e' : '#3a2020';
    ctx.beginPath();
    ctx.arc(lx, cy, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(step >= 3 ? 'GO!' : step === 2 ? 'READY…' : step === 1 ? 'SET…' : 'LIGHTS…', cx, cy + 70);
}

export function drawBanner(ctx, text, subtext, canvasW, canvasH) {
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(12,16,20,0.72)';
  const w = Math.max(420, ctx.measureText(text).width + 120);
  ctx.beginPath();
  ctx.roundRect(canvasW / 2 - w / 2, canvasH / 2 - 120, w, 150, 14);
  ctx.fill();
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText(text, canvasW / 2, canvasH / 2 - 52);
  if (subtext) {
    ctx.fillStyle = '#fff';
    ctx.font = '20px sans-serif';
    ctx.fillText(subtext, canvasW / 2, canvasH / 2 - 12);
  }
}

export function drawResultsPanel(ctx, results, canvasW, canvasH) {
  const w = 560;
  const h = 330;
  const x0 = canvasW / 2 - w / 2;
  const y0 = canvasH / 2 - h / 2;
  panel(ctx, x0, y0, w, h, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('RACE COMPLETE', canvasW / 2, y0 + 52);
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('Ember Ridge Grand Prix  •  3 laps', canvasW / 2, y0 + 80);
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px sans-serif';
  results.forEach((r, i) => {
    const y = y0 + 122 + i * 38;
    ctx.fillStyle = i === 0 ? '#f5c518' : '#fff';
    ctx.fillText(`P${i + 1}`, x0 + 36, y);
    ctx.fillStyle = r.color;
    ctx.fillRect(x0 + 84, y - 14, 18, 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(r.name, x0 + 114, y);
    ctx.textAlign = 'right';
    ctx.fillText(r.timeText, x0 + w - 36, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Press R to race again  •  M to mute', canvasW / 2, y0 + h - 22);
}

export function drawPopup(ctx, text, age, canvasW) {
  // Floating bonus text near the top centre; age 0..1 over its life.
  const alpha = age < 0.7 ? 1 : 1 - (age - 0.7) / 0.3;
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#37d67a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(text, canvasW / 2, 300 - age * 40);
  ctx.globalAlpha = 1;
}

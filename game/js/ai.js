// ai.js — rival drivers: follow the racing line, brake early for corners,
// and stay in the fight with a gentle rubber band so the field stays close.

import { HALF_WIDTH, SAMPLE_COUNT, TRACK_LENGTH, curvatureAt, headingAt, pointAt } from './track.js';
import { MAX_SPEED } from './car.js';

// How far ahead of the car the driver looks, in samples, scaled by speed.
function lookaheadSamples(speed) {
  return Math.round(10 + Math.abs(speed) / 22);
}

// Cornering target speed from the sharpest curvature in the next stretch.
function cornerSpeedAhead(sampleIndex, lookahead) {
  let peak = 0;
  for (let i = 0; i < lookahead; i++) {
    const c = curvatureAt(sampleIndex + i);
    if (c > peak) peak = c;
  }
  if (peak <= 0.0004) return MAX_SPEED;
  // v = sqrt(a_lat / curvature); lateral grip ~ 950 px/s^2.
  return Math.max(210, Math.min(MAX_SPEED, Math.sqrt(950 / peak)));
}

export function driveRival(car, dt, playerTotalDistance) {
  const look = lookaheadSamples(car.speed);
  const targetIdx = car.sampleIndex + look;
  const target = pointAt(targetIdx);

  // Racing line: drift toward the inside of the upcoming corner.
  const aheadCurvature = curvatureAt(targetIdx) - curvatureAt(car.sampleIndex + 2);
  const h = headingAt(car.sampleIndex);
  const nx = -Math.sin(h);
  const ny = Math.cos(h);
  const lineOffset = Math.max(-HALF_WIDTH + 34, Math.min(HALF_WIDTH - 34, -aheadCurvature * 9000));
  const tx = target[0] + nx * lineOffset;
  const ty = target[1] + ny * lineOffset;

  // Steer toward the target point.
  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Brake early: target speed from the corners ahead, not the one under us.
  let targetSpeed = cornerSpeedAhead(car.sampleIndex, Math.max(look, 26)) * car.skill;

  // Rubber band: a rival far behind the player gains pace, one far ahead
  // eases off, so the field stays close for a whole race.
  if (playerTotalDistance !== null) {
    const gap = playerTotalDistance - car.totalDistance; // >0: player ahead
    const gapMetres = (gap / TRACK_LENGTH) * 1000;
    if (gapMetres > 120) targetSpeed *= 1.07;
    else if (gapMetres < -180) targetSpeed *= 0.94;
  }

  const speed = Math.abs(car.speed);
  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 26;

  car.drive(dt, { steer, throttle, brake });
}

// Starting pace for each rival: close enough that the player can catch them.
export const RIVAL_DEFS = [
  { name: 'Mara Voss', color: '#19b5a6', accent: '#0e7d72', number: 7, skill: 0.965 },
  { name: 'Dario Fontaine', color: '#7b5cff', accent: '#5438c8', number: 12, skill: 0.94 },
  { name: 'Kiko Tanaka', color: '#8fce3a', accent: '#5d9420', number: 23, skill: 0.915 },
];

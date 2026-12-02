// car.js — one racing car: arcade physics, track limits and drawing.
// Top-down silhouette drawn with canvas paths (no image assets).

import { HALF_WIDTH, SAMPLE_COUNT, TRACK_LENGTH, curvatureAt, nearestSample, pointAt } from './track.js';

export const MAX_SPEED = 640; // px/s on asphalt
export const OFFTRACK_MAX_SPEED = 250;

const CAR_LENGTH = 46;
const CAR_WIDTH = 24;

export class Car {
  constructor(opts) {
    this.name = opts.name;
    this.color = opts.color;
    this.accent = opts.accent;
    this.number = opts.number;
    this.isPlayer = !!opts.isPlayer;
    this.skill = opts.skill ?? 1; // AI pace factor
    this.x = opts.x;
    this.y = opts.y;
    this.heading = opts.heading;
    this.speed = 0;
    this.steer = 0; // -1..1, smoothed
    this.throttle = 0;
    this.brake = false;
    this.sampleIndex = 0;
    this.distanceFromCentre = 0;
    this.offTrack = false;
    this.totalDistance = 0; // metres of centreline covered, laps included
    this.lap = 1;
    this.lapsDone = 0;
    this.finished = false;
    this.finishTime = null;
    this.lastLapTime = null;
    this.bestLapTime = null;
    this.lapStartTime = 0;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.scrape = 0; // wall-scrape flash timer
    this.dustTimer = 0;
    this._prevSample = 0;
  }

  // Feed one frame of driver input. Steering authority falls off with speed.
  drive(dt, input) {
    const targetSteer = input.steer;
    const steerRate = 7;
    this.steer += Math.max(-steerRate * dt, Math.min(steerRate * dt, targetSteer - this.steer));
    this.throttle = input.throttle;
    this.brake = input.brake;

    const speedFactor = Math.max(0.35, 1 - Math.abs(this.speed) / (MAX_SPEED * 1.6));
    const turnRate = this.steer * 2.9 * speedFactor * Math.sign(this.speed || 1);
    this.heading += turnRate * dt * Math.min(1, Math.abs(this.speed) / 60 + 0.15);

    if (this.brake) {
      this.speed -= 760 * dt * Math.sign(this.speed || 1);
      if (Math.abs(this.speed) < 12) this.speed = 0;
    } else if (this.throttle > 0) {
      const top = this.offTrack ? OFFTRACK_MAX_SPEED : MAX_SPEED * this.skill;
      const accel = 430 * (1 - Math.max(0, this.speed) / (top * 1.15));
      this.speed += accel * this.throttle * dt;
      if (this.speed > top) this.speed = Math.max(top, this.speed - 300 * dt);
    } else {
      // Coast drag, stronger off the asphalt.
      this.speed -= this.speed * (this.offTrack ? 1.4 : 0.35) * dt;
    }
    if (this.throttle < 0 && this.speed > -160) {
      this.speed += this.throttle * 380 * dt; // reverse
    }
    if (this.speed < -160) this.speed = -160;

    // Skid: hard steering at speed slides the rear and leaves marks.
    this.skid = Math.abs(this.steer) > 0.82 && Math.abs(this.speed) > 380 ? 1 : Math.max(0, this.skid - dt * 3);

    this.x += Math.cos(this.heading) * this.speed * dt;
    this.y += Math.sin(this.heading) * this.speed * dt;

    this.applyTrackLimits(dt);
    this.updateProgress();
  }

  applyTrackLimits(dt) {
    const near = nearestSample(this.x, this.y);
    this.sampleIndex = near.index;
    this.distanceFromCentre = near.distance;
    this.offTrack = near.distance > HALF_WIDTH - 6;
    if (near.distance > HALF_WIDTH + 22) {
      // Hit the wall: push back onto the asphalt and kill only the part of
      // the velocity running into the wall, so the car slides along it
      // instead of sticking to it.
      const p = pointAt(near.index);
      const dx = this.x - p[0];
      const dy = this.y - p[1];
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;
      const push = HALF_WIDTH + 22;
      this.x = p[0] + nx * push;
      this.y = p[1] + ny * push;
      const vOut = this.speed * (Math.cos(this.heading) * nx + Math.sin(this.heading) * ny);
      if (vOut > 0) {
        this.speed -= vOut * 1.4;
        // Glance off the wall: bend the heading toward the wall tangent so
        // the car slides along the barrier instead of grinding nose-first.
        const tx = -ny;
        const ty = nx;
        const along = Math.cos(this.heading) * tx + Math.sin(this.heading) * ty;
        const sign = along >= 0 ? 1 : -1;
        const tangentHeading = Math.atan2(ty * sign, tx * sign);
        let dh = tangentHeading - this.heading;
        while (dh > Math.PI) dh -= 2 * Math.PI;
        while (dh < -Math.PI) dh += 2 * Math.PI;
        this.heading += dh * 0.3;
        this.scrape = 1;
        if (this.isPlayer) this.onScrape?.();
      }
    }
    if (this.scrape > 0) this.scrape = Math.max(0, this.scrape - dt * 2.5);
    if (this.offTrack && this.dustTimer <= 0 && Math.abs(this.speed) > 120) {
      this.dustTimer = 0.06;
      this.onDust?.(this.x, this.y);
    }
    if (this.dustTimer > 0) this.dustTimer -= dt;
  }

  // Advance totalDistance from the centreline sample, handling the wrap
  // at the start line; lapsDone counts full loops.
  updateProgress() {
    let delta = this.sampleIndex - this._prevSample;
    if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
    if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
    // Ignore teleports (resets) and reversing across the line.
    if (Math.abs(delta) < SAMPLE_COUNT / 4) {
      this.totalDistance += (delta / SAMPLE_COUNT) * TRACK_LENGTH;
    }
    this._prevSample = this.sampleIndex;
    const done = Math.floor(this.totalDistance / TRACK_LENGTH);
    if (done > this.lapsDone) {
      this.lapsDone = done;
      this.lap = done + 1;
      this.onLap?.(this.lapsDone);
    }
  }

  resetToGrid(pose) {
    this.x = pose.x;
    this.y = pose.y;
    this.heading = pose.heading;
    this.speed = 0;
    this.steer = 0;
    this.totalDistance = 0;
    this.lap = 1;
    this.lapsDone = 0;
    this.finished = false;
    this.finishTime = null;
    this.lastLapTime = null;
    this.bestLapTime = null;
    this.skid = 0;
    this.scrape = 0;
    this._prevSample = nearestSample(this.x, this.y).index;
    this.sampleIndex = this._prevSample;
  }

  // Simple circle push between two cars; the slower one loses more speed.
  collideWith(other) {
    const dx = other.x - this.x;
    const dy = other.y - this.y;
    const d = Math.hypot(dx, dy);
    const min = 44;
    if (d > 0 && d < min) {
      const push = (min - d) / 2;
      const nx = dx / d;
      const ny = dy / d;
      this.x -= nx * push;
      this.y -= ny * push;
      other.x += nx * push;
      other.y += ny * push;
      const exchange = 0.12;
      const avg = (this.speed + other.speed) / 2;
      this.speed = avg + (this.speed - avg) * (1 - exchange);
      other.speed = avg + (other.speed - avg) * (1 - exchange);
      if (this.isPlayer || other.isPlayer) {
        this.onBump?.();
        other.onBump?.();
      }
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.heading);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 8);
    ctx.fill();
    // Wheels (front pair steers visually).
    ctx.fillStyle = '#111';
    const wheelAngle = this.steer * 0.32;
    for (const [wx, wy, steerable] of [
      [13, -13, true], [13, 13, true], [-13, -13, false], [-13, 13, false],
    ]) {
      ctx.save();
      ctx.translate(wx, wy);
      if (steerable) ctx.rotate(wheelAngle);
      ctx.fillRect(-8, -4, 16, 8);
      ctx.restore();
    }
    // Body: nose, cockpit, tail wing.
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.moveTo(CAR_LENGTH / 2, 0);
    ctx.lineTo(CAR_LENGTH / 2 - 8, -CAR_WIDTH / 2 + 2);
    ctx.lineTo(-CAR_LENGTH / 2 + 8, -CAR_WIDTH / 2 + 2);
    ctx.lineTo(-CAR_LENGTH / 2, -CAR_WIDTH / 2 + 6);
    ctx.lineTo(-CAR_LENGTH / 2, CAR_WIDTH / 2 - 6);
    ctx.lineTo(-CAR_LENGTH / 2 + 8, CAR_WIDTH / 2 - 2);
    ctx.lineTo(CAR_LENGTH / 2 - 8, CAR_WIDTH / 2 - 2);
    ctx.closePath();
    ctx.fill();
    // Nose stripe.
    ctx.fillStyle = this.accent;
    ctx.fillRect(6, -3, CAR_LENGTH / 2 - 8, 6);
    // Cockpit.
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.roundRect(-6, -7, 16, 14, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,210,255,0.85)';
    ctx.beginPath();
    ctx.roundRect(-2, -5, 8, 10, 4);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = this.accent;
    ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 5, CAR_WIDTH + 2);
    // Number roundel on the nose.
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(CAR_LENGTH / 2 - 13, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.number), CAR_LENGTH / 2 - 13, 0.5);
    // Wall-scrape flash.
    if (this.scrape > 0) {
      ctx.globalAlpha = this.scrape * 0.9;
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}

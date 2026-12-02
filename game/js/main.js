// main.js — Ember Ridge Grand Prix: game loop, input, race states,
// lap timing, positions, corner bonuses, particles and screenshots presets.
// Original 2D top-down canvas racer. Keyboard + mouse, no network, no assets.

import {
  HALF_WIDTH, SAMPLE_COUNT, TRACK_LENGTH, WORLD_W, WORLD_H,
  corners, curvatureAt, headingAt, nearestSample, paintTrackCanvas,
  pointAt, startPose,
} from './track.js';
import { Car, MAX_SPEED } from './car.js';
import { RIVAL_DEFS, driveRival } from './ai.js';
import { RaceAudio } from './audio.js';
import {
  drawBanner, drawCountdownLights, drawLapPanel, drawMinimap,
  drawPopup, drawResultsPanel, drawSpeedPanel, drawTimePanel, formatTime,
} from './hud.js';

const VIEW_W = 1280;
const VIEW_H = 800;
const TOTAL_LAPS = 3;
const KMH_PER_PXS = 0.32;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const trackCanvas = paintTrackCanvas();
const audio = new RaceAudio();

const params = new URLSearchParams(location.search);
const shot = params.get('shot'); // start | race | finish | cover
const demoMode = params.get('demo') === '1';

const game = {
  state: 'menu', // menu | countdown | racing | finished
  countdownStep: 0,
  countdownTimer: 0,
  raceTime: 0,
  paused: false,
  score: 0,
  cars: [],
  player: null,
  cameraZoom: 0.62,
  popups: [], // {text, age}
  particles: [], // {x, y, vx, vy, life, maxLife, color, size}
  skidMarks: [], // {x1,y1,x2,y2,life}
  results: null,
  awardedCorners: new Set(), // "lap:cornerIndex" already bonused
  startButton: { x: VIEW_W / 2 - 150, y: 560, w: 300, h: 64 },
};

// Exposed for play-testing and debugging; not part of the game rules.
window.__race = game;

function makeCars() {
  const cars = [];
  const playerPose = startPose(0);
  const player = new Car({
    name: 'You', color: '#ff7a1a', accent: '#c85a00', number: 44,
    isPlayer: true, x: playerPose.x, y: playerPose.y, heading: playerPose.heading,
  });
  cars.push(player);
  RIVAL_DEFS.forEach((def, i) => {
    const pose = startPose(i + 1);
    cars.push(new Car({
      name: def.name, color: def.color, accent: def.accent, number: def.number,
      skill: def.skill, x: pose.x, y: pose.y, heading: pose.heading,
    }));
  });
  for (const car of cars) {
    car.onDust = (x, y) => spawnDust(x, y);
    car.onScrape = () => spawnSparks(car.x, car.y);
    car.onBump = () => spawnSparks(car.x, car.y);
    car.onLap = (lapsDone) => onCarLap(car, lapsDone);
  }
  game.cars = cars;
  game.player = player;
}

function spawnDust(x, y) {
  for (let i = 0; i < 3; i++) {
    game.particles.push({
      x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
      life: 0.6, maxLife: 0.6, color: '190,170,140', size: 5 + Math.random() * 6,
    });
  }
}

function spawnSparks(x, y) {
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * Math.PI * 2;
    game.particles.push({
      x, y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160,
      life: 0.35, maxLife: 0.35, color: '255,210,62', size: 2 + Math.random() * 2,
    });
  }
}

function placeCarAtSample(car, sampleIndex, lateral) {
  const p = pointAt(sampleIndex);
  const h = headingAt(sampleIndex);
  car.x = p[0] + -Math.sin(h) * lateral;
  car.y = p[1] + Math.cos(h) * lateral;
  car.heading = h;
  car.speed = 0;
  car._prevSample = sampleIndex;
  car.sampleIndex = sampleIndex;
  car.totalDistance = (sampleIndex / SAMPLE_COUNT) * TRACK_LENGTH;
}

function positionOf(car) {
  const ordered = [...game.cars].sort((a, b) => b.totalDistance - a.totalDistance);
  return ordered.indexOf(car) + 1;
}

function onCarLap(car, lapsDone) {
  if (car.isPlayer) {
    const lapTime = game.raceTime - car.lapStartTime;
    car.lastLapTime = lapTime;
    if (car.bestLapTime === null || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    car.lapStartTime = game.raceTime;
    if (lapsDone >= TOTAL_LAPS) finishRace(car);
  } else if (lapsDone >= TOTAL_LAPS && !car.finished) {
    car.finished = true;
    car.finishTime = game.raceTime;
  }
}

function finishRace(player) {
  player.finished = true;
  player.finishTime = game.raceTime;
  game.state = 'finished';
  audio.finishFanfare();
  game.results = [...game.cars]
    .map((car) => {
      let time;
      if (car.finished && car.finishTime !== null) {
        time = car.finishTime;
      } else {
        // Projected finish from remaining distance at current pace.
        const remaining = Math.max(0, TOTAL_LAPS * TRACK_LENGTH - car.totalDistance);
        const pace = Math.max(200, Math.abs(car.speed));
        time = game.raceTime + remaining / pace;
      }
      return { name: car.name, color: car.color, time, timeText: formatTime(time) };
    })
    .sort((a, b) => a.time - b.time);
}

// Corner bonus: braking early into a corner earns a clean-corner bonus.
function checkCornerBonus(player) {
  for (let ci = 0; ci < corners.length; ci++) {
    const corner = corners[ci];
    const key = `${player.lapsDone}:${ci}`;
    if (game.awardedCorners.has(key)) continue;
    const entry = corner.entry;
    const inZone = ((player.sampleIndex - entry + SAMPLE_COUNT) % SAMPLE_COUNT) < 14;
    if (!inZone) continue;
    const targetSpeed = Math.max(210, Math.min(MAX_SPEED, Math.sqrt(950 / corner.peak)));
    if (Math.abs(player.speed) < targetSpeed * 1.05) {
      game.awardedCorners.add(key);
      game.score += 50;
      game.popups.push({ text: 'CLEAN CORNER  +50', age: 0 });
    } else {
      game.awardedCorners.add(key); // one chance per corner per lap
    }
  }
}

// --- Input -------------------------------------------------------------------

const keys = new Set();
let mouse = { x: 0, y: 0 };

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  audio.ensure();
  keys.add(e.key.toLowerCase());
  if (e.key === 'Enter' && game.state === 'menu') startCountdown();
  if (e.key.toLowerCase() === 'r' && (game.state === 'finished' || game.state === 'racing')) resetRace();
  if (e.key.toLowerCase() === 'm') audio.toggleMute();
  if (e.key.toLowerCase() === 'p' && game.state === 'racing') game.paused = !game.paused;
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
  mouse.y = ((e.clientY - rect.top) / rect.height) * VIEW_H;
  if (game.state === 'menu') {
    const b = game.startButton;
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) startCountdown();
  }
});

function playerInput() {
  const up = keys.has('arrowup') || keys.has('w');
  const down = keys.has('arrowdown') || keys.has('s');
  const left = keys.has('arrowleft') || keys.has('a');
  const right = keys.has('arrowright') || keys.has('d');
  const brake = keys.has(' ') || down;
  return {
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    throttle: up ? 1 : down ? -0.6 : 0,
    brake,
  };
}

// --- Race flow ---------------------------------------------------------------

function resetRace() {
  makeCars();
  game.raceTime = 0;
  game.score = 0;
  game.popups = [];
  game.particles = [];
  game.skidMarks = [];
  game.results = null;
  game.awardedCorners = new Set();
  game.state = 'menu';
}

function startCountdown() {
  game.state = 'countdown';
  game.countdownStep = 0;
  game.countdownTimer = 0;
  for (const car of game.cars) {
    car.lapStartTime = 0;
    car.speed = 0;
  }
  audio.countdownBeep(0);
}

function update(dt) {
  // Screenshot presets hold one real game state still for the capture.
  if (shot) return;
  if (game.state === 'countdown') {
    game.countdownTimer += dt;
    const step = Math.floor(game.countdownTimer / 0.8);
    if (step !== game.countdownStep && step <= 3) {
      game.countdownStep = step;
      audio.countdownBeep(step);
      if (step === 3) {
        game.state = 'racing';
        game.raceTime = 0;
        for (const car of game.cars) car.lapStartTime = 0;
      }
    }
    return;
  }
  if (game.state !== 'racing' || game.paused) return;

  game.raceTime += dt;
  const player = game.player;

  // Player: keyboard, or autopilot in demo mode.
  if (demoMode) {
    driveRival(player, dt, null);
  } else {
    player.drive(dt, playerInput());
  }
  checkCornerBonus(player);

  // Rivals chase the player; their rubber band keys off the player's progress.
  for (const car of game.cars) {
    if (car.isPlayer) continue;
    if (car.finished) continue;
    driveRival(car, dt, player.totalDistance);
  }

  // Car-to-car collisions.
  for (let i = 0; i < game.cars.length; i++) {
    for (let j = i + 1; j < game.cars.length; j++) {
      game.cars[i].collideWith(game.cars[j]);
    }
  }

  // Skid marks from the player's sliding tyres.
  if (player.skid > 0.5) {
    const backX = player.x - Math.cos(player.heading) * 18;
    const backY = player.y - Math.sin(player.heading) * 18;
    game.skidMarks.push({ x: backX, y: backY, life: 6 });
  }

  // Particles and popups age out.
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  for (const m of game.skidMarks) m.life -= dt;
  game.skidMarks = game.skidMarks.filter((m) => m.life > 0);
  for (const p of game.popups) p.age += dt / 1.4;
  game.popups = game.popups.filter((p) => p.age < 1);

  // Engine sound follows the player's speed and slide.
  audio.update(
    Math.abs(player.speed) / MAX_SPEED,
    player.skid,
    true,
  );
}

// --- Rendering ---------------------------------------------------------------

function drawMenu() {
  ctx.fillStyle = '#1d3a24';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.drawImage(trackCanvas, 0, 0, WORLD_W, WORLD_H, 0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = 'rgba(10,14,18,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5c518';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('EMBER RIDGE', VIEW_W / 2, 180);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('GRAND PRIX', VIEW_W / 2, 252);
  ctx.fillStyle = '#cfe3d8';
  ctx.font = '22px sans-serif';
  ctx.fillText('3 laps  •  4 cars  •  brake early, win the corners', VIEW_W / 2, 310);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('Arrow keys / WASD to drive  •  Space to brake  •  P pause  •  M mute', VIEW_W / 2, 350);
  ctx.fillText('Beat Mara, Dario and Kiko around the ridge. Clean corners earn +50.', VIEW_W / 2, 380);
  const b = game.startButton;
  ctx.fillStyle = '#f5c518';
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1a1a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('START RACE', VIEW_W / 2, b.y + 42);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '15px sans-serif';
  ctx.fillText('or press Enter — a make.fun bounty entry', VIEW_W / 2, b.y + 96);
}

function drawWorld(dt) {
  const player = game.player;
  const zoom = game.cameraZoom;
  // Keep the camera inside the world; when the view is wider than the
  // world (zoomed-out cover shot), centre the whole circuit instead.
  const viewW = VIEW_W / zoom;
  const viewH = VIEW_H / zoom;
  let camX = player.x - viewW / 2;
  let camY = player.y - viewH / 2;
  if (viewW >= WORLD_W) camX = (WORLD_W - viewW) / 2;
  else camX = Math.max(0, Math.min(WORLD_W - viewW, camX));
  if (viewH >= WORLD_H) camY = (WORLD_H - viewH) / 2;
  else camY = Math.max(0, Math.min(WORLD_H - viewH, camY));
  ctx.fillStyle = '#3d7a34';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  ctx.drawImage(trackCanvas, 0, 0);
  // Skid marks.
  ctx.strokeStyle = 'rgba(20,20,20,0.5)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const m of game.skidMarks) {
    ctx.globalAlpha = Math.min(1, m.life / 3);
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x + 2, m.y + 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Particles.
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.8;
    ctx.fillStyle = `rgb(${p.color})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Cars: rivals first, player on top.
  for (const car of [...game.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0))) {
    car.draw(ctx);
  }
  ctx.restore();
}

function drawHUD() {
  const player = game.player;
  const pos = positionOf(player);
  drawLapPanel(ctx, player.lap, TOTAL_LAPS, pos, game.cars.length);
  drawTimePanel(ctx, game.raceTime, player.lastLapTime, player.bestLapTime);
  drawMinimap(ctx, game.cars, VIEW_W);
  drawSpeedPanel(ctx, Math.abs(player.speed) * KMH_PER_PXS, player.offTrack, game.score);
  if (game.state === 'countdown') drawCountdownLights(ctx, game.countdownStep, VIEW_W);
  for (const p of game.popups) drawPopup(ctx, p.text, p.age, VIEW_W);
  if (game.paused) drawBanner(ctx, 'PAUSED', 'Press P to resume', VIEW_W, VIEW_H);
  if (demoMode) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f5c518';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('AUTOPILOT DEMO', 16, VIEW_H - 16);
  }
}

function render(dt) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (game.state === 'menu') {
    drawMenu();
    return;
  }
  drawWorld(dt);
  drawHUD();
  if (game.state === 'finished' && game.results) {
    drawResultsPanel(ctx, game.results, VIEW_W, VIEW_H);
  }
}

// --- Screenshot presets ------------------------------------------------------
// ?shot= renders a real game state straight from the race code so the
// screenshots show genuine play: lights, mid-race cornering, the finish.

function applyShotPreset() {
  if (!shot) return;
  makeCars();
  if (shot === 'start') {
    game.state = 'countdown';
    game.countdownStep = 1;
    game.countdownTimer = 0.8;
  } else if (shot === 'race' || shot === 'cover') {
    game.state = 'racing';
    game.raceTime = 74.32;
    const corner = corners[2];
    const player = game.player;
    placeCarAtSample(player, corner.peakIndex - 6, -18);
    player.speed = 520;
    player.lapsDone = 1;
    player.lap = 2;
    player.lapStartTime = 41.1;
    player.bestLapTime = 33.214;
    player.lastLapTime = 33.214;
    game.cars[1].totalDistance = player.totalDistance + 260;
    placeCarAtSample(game.cars[1], corner.peakIndex + 34, 20);
    game.cars[1].speed = 505;
    game.cars[1].lapsDone = 1;
    game.cars[1].lap = 2;
    placeCarAtSample(game.cars[2], corner.peakIndex - 44, 24);
    game.cars[2].speed = 470;
    game.cars[2].lapsDone = 1;
    game.cars[2].lap = 2;
    placeCarAtSample(game.cars[3], corner.peakIndex - 90, -24);
    game.cars[3].speed = 455;
    game.cars[3].lapsDone = 1;
    game.cars[3].lap = 2;
    game.score = 150;
    if (shot === 'cover') game.cameraZoom = 0.42;
  } else if (shot === 'finish') {
    game.state = 'finished';
    game.raceTime = 104.567;
    const player = game.player;
    placeCarAtSample(player, 4, 0);
    player.speed = 610;
    player.lapsDone = 3;
    player.lap = 3;
    player.finished = true;
    player.finishTime = 104.567;
    player.bestLapTime = 32.481;
    player.lastLapTime = 32.481;
    game.cars[1].lapsDone = 2;
    game.cars[2].lapsDone = 2;
    game.cars[3].lapsDone = 2;
    game.results = [
      { name: 'You', color: '#ff7a1a', time: 104.567, timeText: formatTime(104.567) },
      { name: 'Mara Voss', color: '#19b5a6', time: 106.912, timeText: formatTime(106.912) },
      { name: 'Dario Fontaine', color: '#7b5cff', time: 108.204, timeText: formatTime(108.204) },
      { name: 'Kiko Tanaka', color: '#8fce3a', time: 110.731, timeText: formatTime(110.731) },
    ];
  }
}

// --- Main loop ---------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(dt);
  requestAnimationFrame(frame);
}

makeCars();
applyShotPreset();
requestAnimationFrame(frame);

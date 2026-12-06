import * as fs from "node:fs";
import * as path from "node:path";

// Stellar Drift — a space exploration game.
// main.ts is the entrypoint: it writes the complete, self-contained game
// (index.html, no external assets, no network) into the output directory.
// Deterministic: the file bytes are fixed; no time, randomness or I/O
// variance affects the output.

const GAME_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Stellar Drift — Lost Artifacts of the Veil</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html,body{margin:0;padding:0;background:#04060f;height:100%;overflow:hidden;
    font-family:"Segoe UI",Verdana,Arial,sans-serif;color:#dfe8ff}
  #wrap{position:relative;width:100vw;height:100vh}
  canvas{display:block;width:100vw;height:100vh;background:#04060f}
  #hud{position:absolute;top:0;left:0;right:0;display:flex;gap:14px;align-items:center;
    padding:8px 14px;font-size:14px;background:linear-gradient(rgba(2,6,20,.85),rgba(2,6,20,0));
    pointer-events:none;white-space:nowrap}
  #hud b{color:#ffd76a}
  .bar{width:110px;height:10px;background:#16223d;border:1px solid #3a5a8a;border-radius:5px;overflow:hidden;display:inline-block;vertical-align:middle}
  .bar>i{display:block;height:100%;background:#58d68d}
  #fuelbar>i{background:#ffb347}
  #log{position:absolute;left:14px;bottom:44px;font-size:13px;color:#9fd8ff;
    text-shadow:0 1px 2px #000;pointer-events:none}
  #hint{position:absolute;left:0;right:0;bottom:10px;text-align:center;font-size:12px;
    color:#8fa8d8;pointer-events:none}
  #overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;
    justify-content:center;text-align:center;background:rgba(2,5,18,.72);pointer-events:none}
  #overlay h1{font-size:44px;margin:0 0 6px;color:#ffd76a;letter-spacing:3px;
    text-shadow:0 0 24px rgba(255,180,60,.55)}
  #overlay h2{font-size:16px;margin:0 0 18px;color:#9fd8ff;font-weight:normal}
  #overlay p{font-size:14px;line-height:1.7;margin:4px 0;max-width:620px;color:#dfe8ff}
  #overlay .keys{color:#9fd8ff}
  #overlay .big{font-size:18px;color:#ffd76a;margin-top:14px}
</style>
</head>
<body>
<div id="wrap">
  <canvas id="game" width="960" height="600"></canvas>
  <div id="hud"></div>
  <div id="log"></div>
  <div id="hint">WASD / arrows: fly &nbsp;·&nbsp; Shift: boost &nbsp;·&nbsp; E: warp / dock / survey &nbsp;·&nbsp; P: pause &nbsp;·&nbsp; R: restart</div>
  <div id="overlay"></div>
</div>
<script>
"use strict";
var cv = document.getElementById("game");
var ctx = cv.getContext("2d");
var W = 960, H = 600;
function fit() {
  var s = Math.min(window.innerWidth / W, window.innerHeight / H);
  cv.style.width = (W * s) + "px"; cv.style.height = (H * s) + "px";
}
window.addEventListener("resize", fit); fit();

// ---- deterministic RNG (mulberry32) ----
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

// ---- audio: tiny synth bleeps, best effort ----
var AC = null;
function beep(freq, dur, type, vol) {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === "suspended") AC.resume();
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    g.gain.value = vol || 0.06;
    o.connect(g); g.connect(AC.destination);
    o.start(); g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + (dur || 0.12));
    o.stop(AC.currentTime + (dur || 0.12));
  } catch (e) { /* audio is optional */ }
}

// ---- universe: 3 star systems, fixed seeded layout ----
var SYSTEMS = [
  { name: "Solara", sub: "Home system", tint: "#ffd76a",
    planets: [
      { x: 420, y: 330, r: 64, c: "#3f7fd0", name: "Terra Prime" },
      { x: 2150, y: 1150, r: 46, c: "#c96a3f", name: "Rustvale" },
      { x: 1750, y: 420, r: 34, c: "#58b368", name: "Verdania" } ],
    station: { x: 300, y: 900, name: "Home Station" },
    gate: { x: 2380, y: 300, to: 1, label: "Gate to Veyl Nebula" },
    artifacts: [ { x: 1950, y: 1450, id: 1 }, { x: 700, y: 1500, id: 2 } ] },
  { name: "Veyl Nebula", sub: "The shrouded expanse", tint: "#c07dff",
    planets: [
      { x: 900, y: 500, r: 58, c: "#8a5fd0", name: "Nebulon" },
      { x: 2050, y: 950, r: 40, c: "#3fb8c9", name: "Mistral" },
      { x: 1400, y: 1400, r: 30, c: "#d0a53f", name: "Dune-9" } ],
    station: { x: 1300, y: 850, name: "Nebula Outpost" },
    gate: { x: 2400, y: 1500, to: 2, label: "Gate to Keth Abyss" },
    artifacts: [ { x: 350, y: 1250, id: 3 }, { x: 2100, y: 400, id: 4 } ] },
  { name: "Keth Abyss", sub: "Where the old fleet vanished", tint: "#ff6a6a",
    planets: [
      { x: 1200, y: 700, r: 70, c: "#5a4a6a", name: "Keth Prime" },
      { x: 600, y: 1450, r: 38, c: "#7a3f3f", name: "Cinder" } ],
    station: { x: 1250, y: 300, name: "Abyss Relay" },
    gate: { x: 300, y: 350, to: 0, label: "Gate to Solara" },
    artifacts: [ { x: 2000, y: 1300, id: 5 }, { x: 450, y: 750, id: 6 } ] }
];
var WORLD_W = 2600, WORLD_H = 1800;

function buildField(sysIndex) {
  var rng = mulberry32(1337 + sysIndex * 101);
  var asteroids = [], mines = [], cells = [], stars = [];
  var i, x, y;
  for (i = 0; i < 90; i++) {
    stars.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: 0.6 + rng() * 1.8, tw: rng() * 6.28 });
  }
  for (i = 0; i < 16; i++) {
    x = 150 + rng() * (WORLD_W - 300); y = 150 + rng() * (WORLD_H - 300);
    asteroids.push({ x: x, y: y, r: 14 + rng() * 28, vx: (rng() - 0.5) * 0.5, vy: (rng() - 0.5) * 0.5, rot: rng() * 6.28, vr: (rng() - 0.5) * 0.02 });
  }
  for (i = 0; i < 7; i++) {
    x = 200 + rng() * (WORLD_W - 400); y = 200 + rng() * (WORLD_H - 400);
    mines.push({ x: x, y: y, r: 12, vx: (rng() - 0.5) * 0.3, vy: (rng() - 0.5) * 0.3, ph: rng() * 6.28 });
  }
  for (i = 0; i < 6; i++) {
    x = 200 + rng() * (WORLD_W - 400); y = 200 + rng() * (WORLD_H - 400);
    cells.push({ x: x, y: y, taken: false });
  }
  return { stars: stars, asteroids: asteroids, mines: mines, cells: cells };
}

// ---- game state ----
var state;
function freshState() {
  var fields = [buildField(0), buildField(1), buildField(2)];
  var arts = [];
  SYSTEMS.forEach(function (s, si) {
    s.artifacts.forEach(function (a) { arts.push({ x: a.x, y: a.y, id: a.id, sys: si, got: false }); });
  });
  return {
    mode: "title", // title | play | paused | won | lost
    sys: 0, field: fields[0], fields: fields,
    ship: { x: 300, y: 1050, vx: 0, vy: 0, a: -Math.PI / 2, inv: 0 },
    hull: 100, fuel: 100, score: 0, artifacts: arts,
    surveyed: {}, time: 0, frames: 0,
    msgs: [], cam: { x: 0, y: 0 }, flash: 0,
    cause: ""
  };
}
state = freshState();

function log(msg) {
  state.msgs.push(msg);
  if (state.msgs.length > 3) state.msgs.shift();
  var el = document.getElementById("log");
  el.innerHTML = state.msgs.map(function (m) { return "<div>&gt; " + m + "</div>"; }).join("");
}
function artifactsGot() {
  var n = 0; state.artifacts.forEach(function (a) { if (a.got) n++; });
  return n;
}

// ---- input ----
var keys = {};
window.addEventListener("keydown", function (e) {
  keys[e.key.toLowerCase()] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
  if (e.key === "Enter" && (state.mode === "title" || state.mode === "won" || state.mode === "lost")) startGame();
  if (e.key.toLowerCase() === "r" && state.mode !== "title") startGame();
  if (e.key.toLowerCase() === "p" && state.mode === "play") state.mode = "paused";
  else if (e.key.toLowerCase() === "p" && state.mode === "paused") state.mode = "play";
  if (e.key.toLowerCase() === "e" && state.mode === "play") interact();
});
window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
cv.addEventListener("click", function () {
  if (state.mode === "title" || state.mode === "won" || state.mode === "lost") startGame();
});

function startGame() {
  var keepMsgs = state.mode === "title";
  state = freshState();
  state.mode = "play";
  if (keepMsgs) log("Mission: recover 6 artifacts, then dock at Home Station.");
  else log("New expedition launched. Good hunting, pilot.");
  showOverlay(null);
}

function sysDef() { return SYSTEMS[state.sys]; }
function nearStation() {
  var s = sysDef().station;
  return dist(state.ship.x, state.ship.y, s.x, s.y) < 120;
}
function nearGate() {
  var g = sysDef().gate;
  return dist(state.ship.x, state.ship.y, g.x, g.y) < 90;
}
function interact() {
  var s = sysDef(), sh = state.ship;
  if (nearGate()) {
    state.sys = s.gate.to;
    state.field = state.fields[state.sys];
    var g2 = SYSTEMS[state.sys].gate;
    sh.x = clamp(g2.x, 200, WORLD_W - 200); sh.y = clamp(g2.y + 260, 200, WORLD_H - 200);
    sh.vx = 0; sh.vy = 0;
    beep(880, 0.25, "sine", 0.08); beep(1320, 0.2, "sine", 0.05);
    log("Warped to " + SYSTEMS[state.sys].name + " — " + SYSTEMS[state.sys].sub + ".");
    return;
  }
  if (nearStation() && state.sys === 0 && artifactsGot() === 6) { winGame(); return; }
  if (nearStation()) { log("Docked at " + s.station.name + ". Refuelling…"); return; }
  var done = false;
  s.planets.forEach(function (p) {
    if (!done && !state.surveyed[p.name] && dist(sh.x, sh.y, p.x, p.y) < p.r + 90) {
      state.surveyed[p.name] = true; state.score += 150; done = true;
      beep(660, 0.15, "triangle", 0.06);
      log("Surveyed " + p.name + ". +150 pts.");
    }
  });
  if (!done) log("Nothing in range. Fly close to a gate, station or planet, then press E.");
}

function winGame() {
  state.mode = "won";
  var bonus = Math.max(0, 6000 - Math.floor(state.time) * 10);
  state.score += bonus;
  beep(523, 0.2, "sine", 0.08); beep(659, 0.2, "sine", 0.08); beep(784, 0.35, "sine", 0.08);
  showOverlay("MISSION COMPLETE",
    "All 6 artifacts recovered and delivered to Home Station.",
    "Time: " + fmtTime(state.time) + " &nbsp;·&nbsp; Time bonus: +" + bonus + " &nbsp;·&nbsp; Final score: <b>" + state.score + "</b>",
    "Press Enter or click to fly again.");
}
function loseGame(cause) {
  state.mode = "lost"; state.cause = cause;
  beep(180, 0.5, "sawtooth", 0.07);
  showOverlay("MISSION LOST",
    cause,
    "Artifacts recovered: " + artifactsGot() + " / 6 &nbsp;·&nbsp; Score: <b>" + state.score + "</b>",
    "Press Enter or R to try again.");
}
function fmtTime(t) {
  var m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ":" + (s < 10 ? "0" : "") + s;
}

// ---- update ----
function damage(amount, what) {
  var sh = state.ship;
  if (sh.inv > 0) return;
  state.hull -= amount; sh.inv = 60; state.flash = 12;
  beep(140, 0.2, "sawtooth", 0.08);
  log("Hull hit by " + what + "! -" + amount + " hull.");
  if (state.hull <= 0) { state.hull = 0; loseGame("Your ship was destroyed among the rocks."); }
}
function update() {
  if (state.mode !== "play") return;
  var sh = state.ship, s = sysDef(), f = state.field;
  state.time += 1 / 60; state.frames++;
  if (sh.inv > 0) sh.inv--;
  if (state.flash > 0) state.flash--;

  var left = keys["arrowleft"] || keys["a"];
  var right = keys["arrowright"] || keys["d"];
  var thrust = keys["arrowup"] || keys["w"];
  var brake = keys["arrowdown"] || keys["s"];
  var boost = keys["shift"];
  if (left) sh.a -= 0.06;
  if (right) sh.a += 0.06;
  var acc = boost ? 0.22 : 0.12;
  if (thrust && state.fuel > 0) {
    sh.vx += Math.cos(sh.a) * acc; sh.vy += Math.sin(sh.a) * acc;
    state.fuel -= boost ? 0.09 : 0.035;
    if (state.frames % 6 === 0) beep(220, 0.03, "sine", 0.015);
  }
  if (brake) { sh.vx *= 0.94; sh.vy *= 0.94; }
  var sp = Math.sqrt(sh.vx * sh.vx + sh.vy * sh.vy);
  var max = boost ? 7.5 : 5.5;
  if (sp > max) { sh.vx *= max / sp; sh.vy *= max / sp; }
  sh.vx *= 0.995; sh.vy *= 0.995;
  sh.x += sh.vx; sh.y += sh.vy;
  sh.x = clamp(sh.x, 20, WORLD_W - 20); sh.y = clamp(sh.y, 20, WORLD_H - 20);
  if (sh.x === 20 || sh.x === WORLD_W - 20) sh.vx *= -0.5;
  if (sh.y === 20 || sh.y === WORLD_H - 20) sh.vy *= -0.5;

  // planets: bounce + scrape
  s.planets.forEach(function (p) {
    var d = dist(sh.x, sh.y, p.x, p.y);
    if (d < p.r + 14) {
      var nx = (sh.x - p.x) / (d || 1), ny = (sh.y - p.y) / (d || 1);
      sh.x = p.x + nx * (p.r + 14); sh.y = p.y + ny * (p.r + 14);
      var dot = sh.vx * nx + sh.vy * ny;
      if (dot < 0) { sh.vx -= 2 * dot * nx; sh.vy -= 2 * dot * ny; sh.vx *= 0.6; sh.vy *= 0.6; }
      damage(5, "a planetary atmosphere");
    }
  });
  // asteroids
  f.asteroids.forEach(function (a) {
    a.x += a.vx; a.y += a.vy; a.rot += a.vr;
    if (a.x < 20) a.x = WORLD_W - 20; if (a.x > WORLD_W - 20) a.x = 20;
    if (a.y < 20) a.y = WORLD_H - 20; if (a.y > WORLD_H - 20) a.y = 20;
    var d = dist(sh.x, sh.y, a.x, a.y);
    if (d < a.r + 12) {
      var nx = (sh.x - a.x) / (d || 1), ny = (sh.y - a.y) / (d || 1);
      sh.vx = nx * 3; sh.vy = ny * 3;
      damage(8, "an asteroid");
    }
  });
  // mines
  for (var i = f.mines.length - 1; i >= 0; i--) {
    var m = f.mines[i];
    m.x += m.vx; m.y += m.vy; m.ph += 0.05;
    if (m.x < 20 || m.x > WORLD_W - 20) m.vx *= -1;
    if (m.y < 20 || m.y > WORLD_H - 20) m.vy *= -1;
    if (dist(sh.x, sh.y, m.x, m.y) < m.r + 12) {
      f.mines.splice(i, 1);
      sh.vx += (sh.x - m.x) * 0.08; sh.vy += (sh.y - m.y) * 0.08;
      damage(12, "a void mine");
      log("Mine destroyed — one less hazard in " + s.name + ".");
    }
  }
  // fuel cells
  f.cells.forEach(function (c) {
    if (!c.taken && dist(sh.x, sh.y, c.x, c.y) < 28) {
      c.taken = true; state.fuel = Math.min(100, state.fuel + 25); state.score += 50;
      beep(990, 0.12, "triangle", 0.06);
      log("Fuel cell collected. +25 fuel, +50 pts.");
    }
  });
  // artifacts
  state.artifacts.forEach(function (a) {
    if (!a.got && a.sys === state.sys && dist(sh.x, sh.y, a.x, a.y) < 30) {
      a.got = true; state.score += 1000;
      beep(784, 0.15, "sine", 0.07); beep(1175, 0.25, "sine", 0.07);
      log("Artifact " + a.id + " of 6 recovered! +1000 pts. " + (6 - artifactsGot()) + " remain.");
      if (artifactsGot() === 6) log("All artifacts found! Return to Home Station in Solara and dock (E).");
    }
  });
  // station: slow refuel + repair when close
  if (nearStation()) {
    state.fuel = Math.min(100, state.fuel + 0.4);
    state.hull = Math.min(100, state.hull + 0.15);
  }
  // stranded?
  if (state.fuel <= 0) {
    state.fuel = 0;
    if (!nearStation() && sp < 0.2) loseGame("Out of fuel, adrift in the dark between the stars.");
  }
  // camera
  state.cam.x = clamp(sh.x - W / 2, 0, WORLD_W - W);
  state.cam.y = clamp(sh.y - H / 2, 0, WORLD_H - H);
}

// ---- render ----
function showOverlay(title, line1, line2, cta) {
  var el = document.getElementById("overlay");
  if (!title) { el.innerHTML = ""; el.style.display = "none"; return; }
  el.style.display = "flex";
  el.innerHTML = "<h1>" + title + "</h1><p>" + line1 + "</p><p>" + line2 + "</p><p class='big'>" + cta + "</p>";
}
function drawShip(x, y, a, thrusting) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  if (thrusting) {
    ctx.beginPath(); ctx.moveTo(-12, 5); ctx.lineTo(-22 - Math.random() * 6, 0); ctx.lineTo(-12, -5);
    ctx.closePath(); ctx.fillStyle = "#ffb347"; ctx.fill();
  }
  ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, 9); ctx.lineTo(-5, 0); ctx.lineTo(-10, -9);
  ctx.closePath(); ctx.fillStyle = "#dfe8ff"; ctx.fill();
  ctx.strokeStyle = "#58a6ff"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(4, 0, 3, 0, 6.283); ctx.fillStyle = "#58d6ff"; ctx.fill();
  ctx.restore();
}
function render() {
  var s = sysDef(), f = state.field, sh = state.ship;
  ctx.fillStyle = "#04060f"; ctx.fillRect(0, 0, W, H);
  var cx = state.cam.x, cy = state.cam.y;
  // nebula tint wash
  var g = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 700);
  g.addColorStop(0, s.tint + "14"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // stars (twinkle)
  f.stars.forEach(function (st) {
    var sx = st.x - cx, sy = st.y - cy;
    if (sx < -5 || sx > W + 5 || sy < -5 || sy > H + 5) return;
    ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(state.frames * 0.02 + st.tw));
    ctx.fillStyle = "#cfe0ff"; ctx.beginPath(); ctx.arc(sx, sy, st.r, 0, 6.283); ctx.fill();
  });
  ctx.globalAlpha = 1;
  // planets
  s.planets.forEach(function (p) {
    var px = p.x - cx, py = p.y - cy;
    var pg = ctx.createRadialGradient(px - p.r * 0.35, py - p.r * 0.35, p.r * 0.1, px, py, p.r);
    pg.addColorStop(0, p.c); pg.addColorStop(1, "#0a0f22");
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, p.r, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.stroke();
    ctx.fillStyle = "#dfe8ff"; ctx.font = "12px Verdana"; ctx.textAlign = "center";
    ctx.fillText(p.name, px, py + p.r + 16);
    if (state.surveyed[p.name]) { ctx.fillStyle = "#58d68d"; ctx.fillText("surveyed", px, py + p.r + 30); }
  });
  // station
  var stn = s.station, sx = stn.x - cx, sy = stn.y - cy;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(state.frames * 0.005);
  ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 2;
  ctx.strokeRect(-18, -18, 36, 36); ctx.strokeRect(-8, -8, 16, 16);
  ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(0, 26); ctx.moveTo(-26, 0); ctx.lineTo(26, 0); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#ffd76a"; ctx.font = "12px Verdana"; ctx.textAlign = "center";
  ctx.fillText(stn.name, sx, sy + 42);
  // warp gate
  var gt = s.gate, gx = gt.x - cx, gy = gt.y - cy;
  ctx.save(); ctx.translate(gx, gy);
  ctx.strokeStyle = s.tint; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(state.frames * 0.06) * 3, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.283); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = s.tint; ctx.fillText(gt.label + "  [E]", gx, gy + 54);
  // artifacts
  state.artifacts.forEach(function (a) {
    if (a.sys !== state.sys || a.got) return;
    var ax = a.x - cx, ay = a.y - cy;
    var pulse = 1 + Math.sin(state.frames * 0.08 + a.id) * 0.2;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(state.frames * 0.02); ctx.scale(pulse, pulse);
    ctx.fillStyle = "#ffd76a";
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 0); ctx.lineTo(0, 12); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#ffd76a"; ctx.fillText("Artifact " + a.id, ax, ay - 20);
  });
  // fuel cells
  f.cells.forEach(function (c) {
    if (c.taken) return;
    var fx = c.x - cx, fy = c.y - cy;
    ctx.fillStyle = "#ffb347"; ctx.fillRect(fx - 6, fy - 8, 12, 16);
    ctx.fillStyle = "#04060f"; ctx.font = "bold 11px Verdana"; ctx.fillText("F", fx, fy + 4);
  });
  // asteroids
  f.asteroids.forEach(function (a) {
    var ax = a.x - cx, ay = a.y - cy;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a.rot);
    ctx.fillStyle = "#6a7086"; ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var an = i / 8 * 6.283, rr = a.r * (0.8 + ((i * 37) % 10) / 40);
      if (i === 0) ctx.moveTo(Math.cos(an) * rr, Math.sin(an) * rr);
      else ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#3a3f55"; ctx.stroke(); ctx.restore();
  });
  // mines
  f.mines.forEach(function (m) {
    var mx = m.x - cx, my = m.y - cy;
    var pr = 8 + Math.sin(m.ph) * 3;
    ctx.fillStyle = "#ff5a5a"; ctx.beginPath(); ctx.arc(mx, my, pr, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "#ffd0d0"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mx - 14, my); ctx.lineTo(mx + 14, my); ctx.moveTo(mx, my - 14); ctx.lineTo(mx, my + 14); ctx.stroke();
  });
  // ship
  if (state.mode !== "title") {
    if (sh.inv <= 0 || state.frames % 8 < 5) {
      drawShip(sh.x - cx, sh.y - cy, sh.a, (keys["arrowup"] || keys["w"]) && state.mode === "play");
    }
  }
  // damage flash
  if (state.flash > 0) {
    ctx.fillStyle = "rgba(255,40,40," + (state.flash / 40) + ")";
    ctx.fillRect(0, 0, W, H);
  }
  drawHud(); drawMinimap();
}
function drawHud() {
  var s = sysDef();
  var el = document.getElementById("hud");
  el.innerHTML =
    "<span><b>" + s.name + "</b> · " + s.sub + "</span>" +
    "<span>Hull <span class='bar'><i style='width:" + state.hull + "%'></i></span> " + Math.round(state.hull) + "</span>" +
    "<span>Fuel <span class='bar' id='fuelbar'><i style='width:" + state.fuel + "%'></i></span> " + Math.round(state.fuel) + "</span>" +
    "<span>Artifacts <b>" + artifactsGot() + " / 6</b></span>" +
    "<span>Score <b>" + state.score + "</b></span>" +
    "<span>Time " + fmtTime(state.time) + "</span>" +
    "<span style='color:#9fd8ff'>" + (artifactsGot() === 6 ? "Return to Home Station in Solara!" : "Find the artifacts") + "</span>";
}
function drawMinimap() {
  var mw = 180, mh = 124, ox = W - mw - 12, oy = 46;
  ctx.fillStyle = "rgba(4,8,20,.75)"; ctx.fillRect(ox, oy, mw, mh);
  ctx.strokeStyle = "#3a5a8a"; ctx.strokeRect(ox, oy, mw, mh);
  var kx = mw / WORLD_W, ky = mh / WORLD_H;
  var s = sysDef();
  s.planets.forEach(function (p) {
    ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(ox + p.x * kx, oy + p.y * ky, 3, 0, 6.283); ctx.fill();
  });
  ctx.strokeStyle = "#ffd76a"; ctx.strokeRect(ox + s.station.x * kx - 4, oy + s.station.y * ky - 4, 8, 8);
  ctx.strokeStyle = s.tint; ctx.beginPath(); ctx.arc(ox + s.gate.x * kx, oy + s.gate.y * ky, 5, 0, 6.283); ctx.stroke();
  state.artifacts.forEach(function (a) {
    if (a.sys === state.sys && !a.got) {
      ctx.fillStyle = "#ffd76a"; ctx.beginPath(); ctx.arc(ox + a.x * kx, oy + a.y * ky, 2.5, 0, 6.283); ctx.fill();
    }
  });
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(ox + state.ship.x * kx, oy + state.ship.y * ky, 3, 0, 6.283); ctx.fill();
  ctx.fillStyle = "#8fa8d8"; ctx.font = "10px Verdana"; ctx.textAlign = "left";
  ctx.fillText("MAP — " + s.name, ox + 4, oy + 12);
}

// ---- title / loop ----
function showTitle() {
  showOverlay("STELLAR DRIFT",
    "Lost Artifacts of the Veil — a space exploration game.",
    "Six ancient artifacts are scattered across three star systems. Chart the void, " +
    "survey strange worlds, dodge asteroids and void mines, mind your fuel — and bring " +
    "every artifact home to Solara.",
    "<span class='keys'>WASD / arrows to fly · Shift to boost · E to warp, dock &amp; survey · P pause · R restart</span><br>" +
    "<span class='big'>Press Enter or click to launch</span>");
}
showTitle();
function loop() {
  update();
  render();
  requestAnimationFrame(loop);
}
loop();

// Read-only debug snapshot for automated play-testing.
window.__game = {
  state: function () {
    return { mode: state.mode, sys: state.sys, x: Math.round(state.ship.x), y: Math.round(state.ship.y),
      a: state.ship.a, vx: state.ship.vx, vy: state.ship.vy,
      hull: Math.round(state.hull), fuel: Math.round(state.fuel), score: state.score,
      artifacts: artifactsGot(), time: Math.round(state.time),
      artifactList: state.artifacts.map(function (a) { return { x: a.x, y: a.y, sys: a.sys, got: a.got }; }),
      gate: { x: sysDef().gate.x, y: sysDef().gate.y, to: sysDef().gate.to },
      station: { x: sysDef().station.x, y: sysDef().station.y } };
  }
};
</script>
</body>
</html>`;

const outDir = process.env.MAKEFUN_OUTPUT_DIR || path.join(process.cwd(), "out");
fs.mkdirSync(outDir, { recursive: true });
const target = path.join(outDir, "index.html");
fs.writeFileSync(target, GAME_HTML, "utf8");
fs.chmodSync(target, 0o644);
console.log("wrote " + target + " (" + GAME_HTML.length + " bytes)");

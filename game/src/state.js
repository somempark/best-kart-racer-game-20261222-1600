// Turbo Tide Kart — pure race logic (no DOM), shared by the browser game
// and the headless playthrough test. A closed harbour circuit is a loop of
// control points; karts drive with simple arcade physics, AI rivals follow
// the racing line, and progress is measured by checkpoint gates so laps,
// positions and the finish order are always well defined.
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angDiff(a, b) { var d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  // Harbour circuit control points (world units), a flowing loop with a
  // hairpin at the lighthouse (top right) and a fast dock straight (bottom).
  var CONTROL = [
    [0, 520], [420, 560], [760, 520], [980, 380], [1020, 140], [860, -40],
    [560, -90], [300, -40], [120, -220], [-80, -300], [-330, -230],
    [-430, -10], [-380, 260], [-210, 450]
  ];
  CONTROL = CONTROL.map(function (p) { return [p[0] * 2.2, p[1] * 2.2]; });
  var TRACK_HALF = 118;         // half width of the asphalt
  var GATES = 28;               // checkpoint gates around the loop
  var LAPS = 3;

  // Catmull-Rom sampling of the closed loop -> dense centreline points.
  function buildTrack() {
    var pts = [], n = CONTROL.length, per = 24;
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i],
          p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (var j = 0; j < per; j++) {
        var t = j / per, t2 = t * t, t3 = t2 * t;
        pts.push([
          0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        ]);
      }
    }
    // cumulative length + gates evenly spaced by arc length
    var cum = [0], total = 0, k;
    for (k = 1; k <= pts.length; k++) {
      var a = pts[k - 1], b = pts[k % pts.length];
      total += Math.sqrt(dist2(a[0], a[1], b[0], b[1])); cum.push(total);
    }
    var gates = [];
    for (var g = 0; g < GATES; g++) {
      var target = total * g / GATES, lo = 0;
      while (lo < cum.length - 1 && cum[lo + 1] < target) lo++;
      var seg = cum[lo + 1] - cum[lo] || 1, f = (target - cum[lo]) / seg;
      var pa = pts[lo % pts.length], pb = pts[(lo + 1) % pts.length];
      gates.push({ x: pa[0] + (pb[0] - pa[0]) * f, y: pa[1] + (pb[1] - pa[1]) * f,
                   ang: Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) });
    }
    // boost pads on the racing line, clear of the start
    var boosts = [4, 11, 17, 23].map(function (gi) {
      var gt = gates[gi]; return { x: gt.x, y: gt.y, ang: gt.ang, gate: gi };
    });
    return { pts: pts, gates: gates, boosts: boosts, length: total };
  }

  var TRACK = buildTrack();

  // distance from a point to the centreline (sampled, good enough for arcade)
  function trackDist(x, y) {
    var best = Infinity, pts = TRACK.pts;
    for (var i = 0; i < pts.length; i += 2) {
      var d = dist2(x, y, pts[i][0], pts[i][1]);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  var RACERS = [
    { name: 'YOU',   color: '#ffd23f', skill: 1.00, player: true },
    { name: 'MARINA', color: '#ef476f', skill: 0.988 },
    { name: 'CAPTAIN', color: '#06d6a0', skill: 0.978 },
    { name: 'PELICAN', color: '#4cc9f0', skill: 0.966 },
    { name: 'ANCHOR', color: '#b388ff', skill: 0.954 },
    { name: 'BUOY',   color: '#ff8c42', skill: 0.942 }
  ];

  function makeKart(def, slot) {
    // grid: two columns behind the start gate (gate 0), staggered rows
    var g0 = TRACK.gates[0], back = 46 + Math.floor(slot / 2) * 58;
    var side = (slot % 2 === 0 ? -1 : 1) * 34;
    var px = Math.cos(g0.ang), py = Math.sin(g0.ang);
    return {
      name: def.name, color: def.color, skill: def.skill, player: !!def.player,
      x: g0.x - px * back - py * side, y: g0.y - py * back + px * side,
      ang: g0.ang, vx: 0, vy: 0, speed: 0,
      gate: 0, lap: 1, progress: -back, finished: false, finishTime: 0,
      boostT: 0, drift: 0, offTrack: false, wobble: slot * 1.7, lane: side * 0.55
    };
  }

  function createRace(seed) {
    var karts = RACERS.map(makeKart);
    return {
      phase: 'countdown', countT: 3.2, time: 0, seed: seed || 1,
      karts: karts, player: karts[0], message: '', messageT: 0,
      bestLap: 0, lapStart: 0, lastLap: 0, result: null
    };
  }

  function kartProgress(k) {
    // gates passed this lap + fractional approach to the next gate
    var next = TRACK.gates[k.gate % GATES];
    var d = Math.sqrt(dist2(k.x, k.y, next.x, next.y));
    var lapBase = (k.lap - 1) * GATES + (k.gate % GATES);
    return lapBase + clamp(1 - d / (TRACK.length / GATES), 0, 0.99);
  }

  function standings(race) {
    return race.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1; if (b.finished) return 1;
      return kartProgress(b) - kartProgress(a);
    });
  }

  function driveAI(race, k, dt) {
    // aim at a point ahead on the racing line, offset by the kart's lane,
    // with a gentle sinusoidal wander so rivals are not on rails
    var ahead = TRACK.gates[(k.gate + 1) % GATES];
    var px = Math.cos(ahead.ang), py = Math.sin(ahead.ang);
    var lane = k.lane + Math.sin(race.time * 0.35 + k.wobble) * 16;
    var tx = ahead.x - py * lane, ty = ahead.y + px * lane;
    var want = Math.atan2(ty - k.y, tx - k.x);
    var diff = angDiff(want, k.ang);
    return {
      steer: clamp(diff * 2.4, -1, 1),
      throttle: Math.abs(diff) > 1.15 ? 0.25 : 1,
      brake: Math.abs(diff) > 1.5 && k.speed > 260 ? 1 : 0
    };
  }

  function stepKart(race, k, input, dt) {
    if (k.finished) { input = { steer: 0, throttle: 0.4, brake: 0 }; }
    var maxSpeed = (k.player ? 470 : 470 * k.skill) * (k.boostT > 0 ? 1.38 : 1);
    if (k.offTrack) maxSpeed = Math.min(maxSpeed, 215);
    var accel = input.throttle * (k.boostT > 0 ? 520 : 380);
    var fx = Math.cos(k.ang), fy = Math.sin(k.ang);
    var fwd = k.vx * fx + k.vy * fy;
    k.vx += fx * accel * dt; k.vy += fy * accel * dt;
    if (input.brake) {
      var dec = (fwd > 12 ? 620 : 260) * dt;   // brake, then reverse
      k.vx -= fx * dec; k.vy -= fy * dec;
    }
    // steering bites with speed; drifting (brake+steer at speed) turns harder
    var speedNow = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
    k.drift = (input.brake && Math.abs(input.steer) > 0.4 && speedNow > 240) ? 1 : Math.max(0, k.drift - dt * 3);
    var turn = input.steer * (1.55 + k.drift * 0.85) * clamp(speedNow / 190, 0, 1) * (fwd < -4 ? -1 : 1);
    k.ang += turn * dt;
    // grip: kill sideways velocity (less while drifting = slide)
    fx = Math.cos(k.ang); fy = Math.sin(k.ang);
    fwd = k.vx * fx + k.vy * fy;
    var latx = k.vx - fx * fwd, laty = k.vy - fy * fwd;
    var grip = Math.exp(-(k.drift > 0.3 ? 2.2 : 7.5) * dt);
    k.vx = fx * fwd + latx * grip; k.vy = fy * fwd + laty * grip;
    // drag + soft speed cap
    var drag = Math.exp(-(k.offTrack ? 0.85 : 0.22) * dt);
    k.vx *= drag; k.vy *= drag;
    speedNow = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
    if (fwd > maxSpeed) { var s = maxSpeed / Math.max(1, fwd); k.vx *= (0.35 + 0.65 * s); k.vy *= (0.35 + 0.65 * s); }
    if (fwd < -120) { k.vx -= fx * (fwd + 120) * dt * 4; k.vy -= fy * (fwd + 120) * dt * 4; }
    k.x += k.vx * dt; k.y += k.vy * dt;
    k.speed = Math.sqrt(k.vx * k.vx + k.vy * k.vy);
    k.boostT = Math.max(0, k.boostT - dt);
    k.offTrack = trackDist(k.x, k.y) > TRACK_HALF + 14;

    // boost pads
    for (var i = 0; i < TRACK.boosts.length; i++) {
      var b = TRACK.boosts[i];
      if (dist2(k.x, k.y, b.x, b.y) < 46 * 46 && k.boostT <= 0.05) k.boostT = 1.15;
    }
    // checkpoint gates, in order — cutting the course cannot skip a lap
    var next = TRACK.gates[k.gate % GATES];
    if (dist2(k.x, k.y, next.x, next.y) < 175 * 175) {
      k.gate++;
      if (k.gate % GATES === 0) {
        if (k.lap >= LAPS && !k.finished) {
          k.finished = true; k.finishTime = race.time;
          if (k.player) finishRace(race);
        } else {
          k.lap++;
          if (k.player && race.phase === 'racing') {
            race.lastLap = race.time - race.lapStart; race.lapStart = race.time;
            if (!race.bestLap || race.lastLap < race.bestLap) race.bestLap = race.lastLap;
            race.message = k.lap === LAPS ? 'FINAL LAP!' : 'LAP ' + k.lap + ' / ' + LAPS;
            race.messageT = 2.2;
          }
        }
      }
    }
  }

  function finishRace(race) {
    race.phase = 'finished';
    var order = standings(race);
    var pos = order.indexOf(race.player) + 1;
    race.result = { position: pos, won: pos === 1, time: race.time, order: order.map(function (k) { return k.name; }) };
  }

  // input: {steer:-1..1, throttle:0..1, brake:0/1} for the player kart
  function step(race, input, dt) {
    dt = Math.min(dt, 1 / 30);
    if (race.phase === 'countdown') {
      race.countT -= dt;
      if (race.countT <= 0) { race.phase = 'racing'; race.lapStart = 0; race.message = 'GO!'; race.messageT = 1.1; }
      return race;
    }
    if (race.phase !== 'racing' && race.phase !== 'finished') return race;
    race.time += dt;
    race.messageT = Math.max(0, race.messageT - dt);
    for (var i = 0; i < race.karts.length; i++) {
      var k = race.karts[i];
      stepKart(race, k, k.player ? input : driveAI(race, k, dt), dt);
    }
    // gentle kart-to-kart bumps
    for (var a = 0; a < race.karts.length; a++) for (var b = a + 1; b < race.karts.length; b++) {
      var ka = race.karts[a], kb = race.karts[b];
      var dx = kb.x - ka.x, dy = kb.y - ka.y, d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < 44 * 44) {
        var d = Math.sqrt(d2), push = (44 - d) / d * 0.5;
        ka.x -= dx * push; ka.y -= dy * push; kb.x += dx * push; kb.y += dy * push;
        ka.vx -= dx / d * 26; ka.vy -= dy / d * 26; kb.vx += dx / d * 26; kb.vy += dy / d * 26;
      }
    }
    // if every rival finished and the player is a lap down, end it kindly
    if (race.phase === 'racing' && race.karts.every(function (k) { return k.player || k.finished; })
        && race.time > 240) finishRace(race);
    return race;
  }

  var api = { TRACK: TRACK, TRACK_HALF: TRACK_HALF, GATES: GATES, LAPS: LAPS,
              createRace: createRace, step: step, standings: standings,
              kartProgress: kartProgress, trackDist: trackDist, clamp: clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KartState = api;
})(typeof window !== 'undefined' ? window : globalThis);

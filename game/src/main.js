// Turbo Tide Kart — canvas presentation: harbour circuit at dusk, camera
// following the player, live position tower, minimap, synthesized audio,
// keyboard + touch controls. All race rules live in state.js.
(function () {
  'use strict';
  var S = window.KartState;
  var cv = document.getElementById('game'), ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var params = new URLSearchParams(location.search);
  var shot = params.get('shot');           // title | race | finish (screenshots)
  var race = S.createRace(7);
  var screen = shot === 'race' || shot === 'finish' ? 'race' : 'title';
  var keys = {}, touch = { steer: 0, throttle: 0, brake: 0 };
  var paused = false, muted = false, shake = 0, particles = [];
  var cam = { x: race.player.x, y: race.player.y, zoom: 0.62 };

  // deterministic decoration scatter (seeded, same harbour every load)
  var seed = 1234567;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  var decor = [];
  for (var i = 0; i < 260; i++) {
    var x = -1500 + rnd() * 4300, y = -1100 + rnd() * 3000;
    if (S.trackDist(x, y) > S.TRACK_HALF + 70) decor.push({ x: x, y: y, r: 14 + rnd() * 42, k: rnd() });
  }

  // ---- audio: tiny synthesized engine + UI beeps, no assets ----
  var AC = null, engineOsc = null, engineGain = null;
  function audio() {
    if (AC || muted) return;
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
      var filter = AC.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 700;
      engineGain = AC.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(filter); filter.connect(engineGain); engineGain.connect(AC.destination);
      engineOsc.start();
    } catch (e) { AC = null; }
  }
  function beep(freq, dur, vol) {
    if (!AC || muted) return;
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.05, AC.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + dur);
    o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
  }

  function startRace() { race = S.createRace(7); screen = 'race'; paused = false; particles = []; audio(); }
  if (shot === 'race' || shot === 'finish') {
    // drive the real simulation headlessly to a photogenic mid-race moment
    race.phase = 'racing';
    var steps = shot === 'finish' ? 60 * 120 : 60 * 21;
    for (var t = 0; t < steps && race.phase !== 'finished'; t++) {
      var k = race.player, g = S.TRACK.gates[(k.gate + 1) % S.GATES];
      var want = Math.atan2(g.y - k.y, g.x - k.x);
      var d = ((want - k.ang) % (Math.PI * 2));
      if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      S.step(race, { steer: S.clamp(d * 2.4, -1, 1), throttle: Math.abs(d) > 1.15 ? 0.25 : 1, brake: 0 }, 1 / 60);
    }
    cam.x = race.player.x; cam.y = race.player.y;
  }

  function input() {
    var steer = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0) + touch.steer;
    return {
      steer: S.clamp(steer, -1, 1),
      throttle: (keys.ArrowUp || keys.KeyW || touch.throttle) ? 1 : 0,
      brake: (keys.ArrowDown || keys.KeyS || keys.Space || touch.brake) ? 1 : 0
    };
  }

  addEventListener('keydown', function (e) {
    keys[e.code] = true; audio();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    if (screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) startRace();
    else if (e.code === 'KeyR') startRace();
    else if (e.code === 'KeyP' || e.code === 'Escape') paused = !paused;
    else if (e.code === 'KeyM') { muted = !muted; if (engineGain) engineGain.gain.value = 0; }
  });
  addEventListener('keyup', function (e) { keys[e.code] = false; });

  // touch: left/right halves steer, top-right gas, bottom-right brake
  function touchAt(e) {
    var r = cv.getBoundingClientRect();
    touch = { steer: 0, throttle: 0, brake: 0 };
    for (var j = 0; j < e.touches.length; j++) {
      var tx = (e.touches[j].clientX - r.left) / r.width, ty = (e.touches[j].clientY - r.top) / r.height;
      if (tx < 0.28) touch.steer = -1; else if (tx < 0.52) touch.steer = 1;
      else if (ty < 0.55) touch.throttle = 1; else touch.brake = 1;
    }
  }
  cv.addEventListener('touchstart', function (e) { e.preventDefault(); audio(); if (screen === 'title') startRace(); touchAt(e); }, { passive: false });
  cv.addEventListener('touchmove', function (e) { e.preventDefault(); touchAt(e); }, { passive: false });
  cv.addEventListener('touchend', function (e) { e.preventDefault(); touchAt(e); }, { passive: false });
  cv.addEventListener('mousedown', function () { audio(); if (screen === 'title') startRace(); });

  function fmt(t) {
    if (!t) return '--:--.-';
    var m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function drawTrack() {
    var pts = S.TRACK.pts;
    function path(width, style) {
      ctx.beginPath();
      for (var j = 0; j <= pts.length; j++) {
        var p = pts[j % pts.length];
        if (j === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.lineWidth = width; ctx.strokeStyle = style; ctx.lineJoin = 'round'; ctx.stroke();
    }
    path(S.TRACK_HALF * 2 + 46, '#c94f4f');            // kerb base
    // alternating kerb dashes
    ctx.setLineDash([46, 46]); path(S.TRACK_HALF * 2 + 46, '#f4f1de'); ctx.setLineDash([]);
    path(S.TRACK_HALF * 2 + 14, '#3d4756');            // shoulder
    path(S.TRACK_HALF * 2, '#4a5568');                 // asphalt
    ctx.setLineDash([34, 40]); path(7, 'rgba(244,241,222,.75)'); ctx.setLineDash([]);
    // start line chequers
    var g0 = S.TRACK.gates[0];
    ctx.save(); ctx.translate(g0.x, g0.y); ctx.rotate(g0.ang);
    for (var r = 0; r < 8; r++) for (var c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111' : '#fff';
      ctx.fillRect(-13 + c * 13, -S.TRACK_HALF + r * (S.TRACK_HALF * 2 / 8), 13, S.TRACK_HALF * 2 / 8);
    }
    ctx.restore();
    // boost pads
    S.TRACK.boosts.forEach(function (b) {
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ang);
      ctx.fillStyle = 'rgba(0,229,255,.28)'; ctx.fillRect(-34, -52, 68, 104);
      ctx.fillStyle = '#00e5ff';
      for (var a = -1; a <= 1; a++) {
        ctx.beginPath(); ctx.moveTo(-16, a * 34 - 13); ctx.lineTo(18, a * 34); ctx.lineTo(-16, a * 34 + 13);
        ctx.lineTo(-6, a * 34); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    });
    // next-gate guide arrow for the player
    if (screen === 'race' && race.phase === 'racing') {
      var ng = S.TRACK.gates[race.player.gate % S.GATES];
      ctx.save(); ctx.translate(ng.x, ng.y);
      ctx.strokeStyle = 'rgba(255,210,63,.5)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, 60 + Math.sin(performance.now() / 240) * 8, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawKart(k) {
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.ang);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(3, 6, 30, 19, 0, 0, Math.PI * 2); ctx.fill();
    // wheels
    ctx.fillStyle = '#14181f';
    [[16, -19], [16, 13], [-19, -20], [-19, 14]].forEach(function (w) { ctx.fillRect(w[0], w[1], 13, 7); });
    // body
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.quadraticCurveTo(28, -15, 8, -16); ctx.lineTo(-20, -15);
    ctx.quadraticCurveTo(-30, -8, -30, 0); ctx.quadraticCurveTo(-30, 8, -20, 15);
    ctx.lineTo(8, 16); ctx.quadraticCurveTo(28, 15, 30, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(6, -4, 20, 8);       // nose stripe
    ctx.fillStyle = '#22293a'; ctx.beginPath(); ctx.ellipse(-6, 0, 13, 10, 0, 0, Math.PI * 2); ctx.fill(); // seat
    ctx.fillStyle = k.player ? '#fff' : k.color;                                 // helmet
    ctx.beginPath(); ctx.arc(-6, 0, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22293a'; ctx.fillRect(0, -6, 5, 12);                       // visor
    ctx.fillStyle = k.color; ctx.fillRect(-34, -17, 6, 34);                      // spoiler
    if (k.boostT > 0) {                                                          // boost flame
      var fl = 26 + Math.random() * 22;
      var grad = ctx.createLinearGradient(-34, 0, -34 - fl, 0);
      grad.addColorStop(0, 'rgba(0,229,255,.95)'); grad.addColorStop(1, 'rgba(0,229,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(-34, -9); ctx.lineTo(-34 - fl, 0); ctx.lineTo(-34, 9); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (k.player) {
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 17px Verdana'; ctx.textAlign = 'center';
      ctx.fillText('▼ YOU', k.x, k.y - 42);
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(8,24,38,.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5; ctx.stroke();
  }

  function drawHUD() {
    var order = S.standings(race);
    var pos = order.indexOf(race.player) + 1;
    panel(18, 16, 232, 118);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 44px Verdana';
    ctx.fillText(pos + (pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'), 36, 66);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 21px Verdana';
    ctx.fillText('LAP ' + Math.min(race.player.lap, S.LAPS) + ' / ' + S.LAPS, 128, 52);
    ctx.font = '17px Verdana'; ctx.fillStyle = '#bfe3f2';
    ctx.fillText('TIME ' + fmt(race.time), 36, 100);
    ctx.fillText('BEST ' + fmt(race.bestLap), 140, 100);
    // position tower
    panel(W - 216, 16, 198, 34 + order.length * 30);
    ctx.font = 'bold 16px Verdana'; ctx.fillStyle = '#ffd23f';
    ctx.fillText('STANDINGS', W - 198, 42);
    order.forEach(function (k, idx) {
      ctx.fillStyle = k.color; ctx.fillRect(W - 198, 56 + idx * 30, 14, 14);
      ctx.fillStyle = k.player ? '#ffd23f' : '#fff'; ctx.font = (k.player ? 'bold ' : '') + '16px Verdana';
      ctx.fillText((idx + 1) + '. ' + k.name + (k.finished ? '  🏁' : ''), W - 176, 68 + idx * 30);
    });
    // speedometer
    var kmh = Math.round(race.player.speed * 0.32);
    panel(18, H - 104, 210, 86);
    ctx.fillStyle = race.player.boostT > 0 ? '#00e5ff' : '#fff'; ctx.font = 'bold 46px Verdana';
    ctx.fillText(kmh, 36, H - 44);
    ctx.font = '16px Verdana'; ctx.fillStyle = '#bfe3f2'; ctx.fillText('km/h', 140, H - 44);
    if (race.player.offTrack && race.phase === 'racing') {
      ctx.fillStyle = '#ff8c42'; ctx.font = 'bold 17px Verdana';
      ctx.fillText('OFF TRACK!', 36, H - 74);
    }
    // minimap
    var mx = W - 252, my = H - 196, mw = 234, mh = 178;
    panel(mx - 8, my - 8, mw + 16, mh + 16);
    var pts = S.TRACK.pts, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    pts.forEach(function (p) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
    function mm(x, y) { return [mx + (x - minX) / (maxX - minX) * mw, my + (y - minY) / (maxY - minY) * mh]; }
    ctx.beginPath();
    pts.forEach(function (p, j) { var q = mm(p[0], p[1]); if (j === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); });
    ctx.closePath(); ctx.lineWidth = 9; ctx.strokeStyle = '#4a5568'; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#f4f1de'; ctx.stroke();
    race.karts.forEach(function (k) {
      var q = mm(k.x, k.y);
      ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(q[0], q[1], k.player ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
      if (k.player) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    });
    // centre messages
    ctx.textAlign = 'center';
    if (race.phase === 'countdown') {
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 130px Verdana';
      ctx.fillText(Math.ceil(race.countT), W / 2, H / 2);
      ctx.font = 'bold 26px Verdana'; ctx.fillStyle = '#fff';
      ctx.fillText('3 laps · beat 5 rivals · cyan pads = boost', W / 2, H / 2 + 58);
    } else if (race.messageT > 0) {
      ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 64px Verdana';
      ctx.fillText(race.message, W / 2, 150);
    }
    if (paused) {
      ctx.fillStyle = 'rgba(4,14,24,.6)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 54px Verdana'; ctx.fillText('PAUSED', W / 2, H / 2);
      ctx.font = '22px Verdana'; ctx.fillText('P resume · R restart · M mute', W / 2, H / 2 + 44);
    }
    ctx.font = '15px Verdana'; ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText('←→ steer · ↑ gas · ↓ brake/drift · R restart · P pause · M mute', W / 2, H - 16);
  }

  function drawTitle() {
    // whole harbour in frame behind the title
    cam.x = 650; cam.y = 240; cam.zoom = 0.30;
    drawWorld();
    ctx.fillStyle = 'rgba(4,16,28,.45)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 92px Verdana';
    ctx.fillText('TURBO TIDE KART', W / 2, 240);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Verdana';
    ctx.fillText('3 laps around the flooded harbour · 5 rivals · one trophy', W / 2, 300);
    ctx.font = '24px Verdana'; ctx.fillStyle = '#bfe3f2';
    ctx.fillText('← → steer    ↑ accelerate    ↓ brake / drift', W / 2, 392);
    ctx.fillText('Cyan pads give a boost. Grass and water slow you down.', W / 2, 434);
    ctx.fillText('Follow the gold ring — checkpoints keep the lap honest.', W / 2, 476);
    var pulse = 0.75 + Math.sin(performance.now() / 300) * 0.25;
    ctx.fillStyle = 'rgba(255,210,63,' + pulse + ')'; ctx.font = 'bold 38px Verdana';
    ctx.fillText('PRESS ENTER OR TAP TO RACE', W / 2, 590);
  }

  function drawFinish() {
    drawWorld(); drawHUD();
    var r = race.result; if (!r) return;
    ctx.fillStyle = 'rgba(4,16,28,.62)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = r.won ? '#ffd23f' : '#fff'; ctx.font = 'bold 84px Verdana';
    ctx.fillText(r.won ? '🏆 YOU WIN!' : 'FINISHED ' + r.position + (r.position === 2 ? 'nd' : r.position === 3 ? 'rd' : 'th'), W / 2, 230);
    ctx.font = 'bold 30px Verdana'; ctx.fillStyle = '#fff';
    ctx.fillText('Time ' + fmt(r.time) + '   ·   Best lap ' + fmt(race.bestLap), W / 2, 292);
    ctx.font = '24px Verdana';
    r.order.forEach(function (name, idx) {
      var kart = race.karts.filter(function (k) { return k.name === name; })[0];
      ctx.fillStyle = kart && kart.player ? '#ffd23f' : '#d7ecf5';
      ctx.fillText((idx + 1) + '.  ' + name, W / 2, 356 + idx * 38);
    });
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 32px Verdana';
    ctx.fillText('PRESS R TO RACE AGAIN', W / 2, 640);
  }

  function drawWorld() {
    // water + land
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#17557c'); grad.addColorStop(1, '#0e3a57');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x + (Math.random() - 0.5) * shake, -cam.y + (Math.random() - 0.5) * shake);
    // island landmass under the circuit
    ctx.beginPath();
    S.TRACK.pts.forEach(function (p, j) { if (j === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
    ctx.closePath();
    ctx.lineWidth = S.TRACK_HALF * 2 + 560; ctx.strokeStyle = '#2e7d5b'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.lineWidth = S.TRACK_HALF * 2 + 430; ctx.strokeStyle = '#37936b'; ctx.stroke();
    // trees / crates / buoys
    decor.forEach(function (d) {
      if (d.k < 0.62) {
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.arc(d.x + 5, d.y + 7, d.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = d.k < 0.3 ? '#1f6b4a' : '#27875e';
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.14)';
        ctx.beginPath(); ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.45, 0, Math.PI * 2); ctx.fill();
      } else if (d.k < 0.82) {
        ctx.fillStyle = '#8a6b46'; ctx.fillRect(d.x - 16, d.y - 16, 32, 32);
        ctx.strokeStyle = '#6e5436'; ctx.lineWidth = 3; ctx.strokeRect(d.x - 16, d.y - 16, 32, 32);
      } else {
        ctx.fillStyle = '#ef476f'; ctx.beginPath(); ctx.arc(d.x, d.y, 13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(d.x - 13, d.y - 4, 26, 8);
      }
    });
    drawTrack();
    // drift smoke / boost sparks
    particles.forEach(function (p) {
      ctx.fillStyle = 'rgba(' + p.c + ',' + Math.max(0, p.life) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    });
    race.karts.slice().sort(function (a, b) { return a.y - b.y; }).forEach(drawKart);
    ctx.restore();
  }

  var last = performance.now(), lastCount = 4;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (screen === 'race' && !paused && !shot) {
      var before = race.phase;
      S.step(race, input(), dt);
      if (before === 'countdown') {
        var c = Math.ceil(race.countT);
        if (c !== lastCount && c > 0) { beep(440, 0.14, 0.06); lastCount = c; }
        if (race.phase === 'racing') beep(880, 0.3, 0.08);
      }
      if (race.player.boostT > 1.1) beep(1200, 0.12, 0.04);
      // particles from the player kart
      var p = race.player;
      if ((p.drift > 0.3 || p.offTrack) && p.speed > 160) {
        particles.push({ x: p.x - Math.cos(p.ang) * 26, y: p.y - Math.sin(p.ang) * 26,
                         r: 7 + Math.random() * 9, life: 0.55, c: p.offTrack ? '150,190,220' : '230,230,230' });
      }
      if (p.boostT > 0) particles.push({ x: p.x - Math.cos(p.ang) * 40, y: p.y - Math.sin(p.ang) * 40,
                                         r: 5 + Math.random() * 6, life: 0.7, c: '0,229,255' });
      particles = particles.filter(function (q) { q.life -= dt * 1.6; q.r += dt * 16; return q.life > 0; });
      shake = p.offTrack && p.speed > 180 ? 5 : Math.max(0, shake - dt * 30);
      // camera: look ahead of the kart, ease the zoom with speed
      var tx = p.x + p.vx * 0.42, ty = p.y + p.vy * 0.42;
      cam.x += (tx - cam.x) * Math.min(1, dt * 4.5);
      cam.y += (ty - cam.y) * Math.min(1, dt * 4.5);
      cam.zoom += ((p.boostT > 0 ? 0.55 : 0.62) - cam.zoom) * Math.min(1, dt * 2.5);
      if (engineOsc && !muted) {
        engineOsc.frequency.value = 55 + p.speed * 0.34;
        engineGain.gain.value = screen === 'race' && race.phase === 'racing' ? 0.028 : 0.012;
      }
    }
    if (screen === 'title') drawTitle();
    else if (race.phase === 'finished') drawFinish();
    else { drawWorld(); drawHUD(); }
  }
  requestAnimationFrame(frame);
})();

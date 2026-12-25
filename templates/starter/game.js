// Star Dodger — a small but complete H5 game wired to GameSDK:
// init / ready / gameStart / score / gameOver, leaderboard.submit (+ guest log-in),
// pause / resume / mute from the site, a midgame ad between rounds, an optional
// rewarded revive, GameSDK.data saves, en / zh text (?lang=zh to test) and a
// canvas that fits any window. Replace the gameplay, keep the SDK calls.
(function () {
  'use strict';

  // ---------- offline stub: lets you open index.html straight from disk ----------
  // On the site (and in the review) the real SDK from /sdk/v1/gamesdk.js is used.
  if (!window.GameSDK) {
    var stubLang = (/[?&]lang=(\w+)/.exec(location.search) || [])[1] || (navigator.language || 'en');
    var stubStore = {};
    var none = function (v) { return Promise.resolve(v); };
    window.GameSDK = {
      init: function () { return none({ lang: /^zh/i.test(stubLang) ? 'zh' : 'en', muted: false, inSite: false, device: { type: 'desktop', touch: 'ontouchstart' in window }, country: '' }); },
      loading: function () {}, ready: function () {}, gameStart: function () {}, score: function () {}, gameOver: function () {},
      gameplayStart: function () {}, gameplayStop: function () {},
      requestAd: function (k, cb) { var r = { shown: false, rewarded: false, error: 'unavailable' }; if (cb && cb.adError) cb.adError({ code: 'unavailable' }); return none(r); },
      adsAvailable: function () { return none(false); },
      on: function () {}, off: function () {}, login: function () {},
      player: function () { return none({ loggedIn: false, guest: true, name: '' }); },
      leaderboard: {
        submit: function (s) { return none({ guest: true, me: { rank: 1, score: s, name: 'You' }, items: [{ rank: 1, name: 'You', score: s, me: true }] }); },
        top: function () { return none({ guest: true, items: [] }); }
      },
      data: {
        getItem: function (k) { return k in stubStore ? stubStore[k] : null; },
        setItem: function (k, v) { stubStore[k] = String(v); }, removeItem: function (k) { delete stubStore[k]; },
        clear: function () { stubStore = {}; }, keys: function () { return Object.keys(stubStore); }
      }
    };
  }

  // ---------- texts (English first; the site passes the visitor's language) ----------
  var TEXT = {
    en: { sub: 'Dodge the falling rocks. How long can you last?', play: 'Play', again: 'Play again', resume: 'Resume', paused: 'Paused',
      over: 'Game over', best: 'Best', rank: 'Your rank', guest: 'Log in to put your name on the leaderboard', revive: 'Watch an ad to continue',
      help: 'Drag, tap the sides or use ← → / A D to steer. P pauses.' },
    zh: { sub: '躲开落下的陨石，看你能坚持多久！', play: '开始', again: '再玩一次', resume: '继续', paused: '已暂停',
      over: '游戏结束', best: '最高分', rank: '你的排名', guest: '登录后成绩进入排行榜', revive: '看广告复活',
      help: '拖动、点屏幕两侧或用 ← → / A D 控制飞船，P 暂停。' }
  };
  var t = TEXT.en;

  // ---------- elements ----------
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game'), ctx = canvas.getContext('2d');
  var panel = $('panel'), hud = $('hud');
  var W = 0, H = 0, DPR = 1;

  // ---------- state ----------
  var ship = { x: 0, y: 0, r: 18, vx: 0 };
  var rocks = [], stars = [];
  var score = 0, best = 0, time = 0, spawn = 0;
  var state = 'menu';            // menu | play | paused | over
  var sitePaused = false;        // the site asked us to pause (tab hidden, ad, scrolled away)
  var muted = false, revived = false, keys = {}, pointerX = null;
  var audio = null;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ship.r = Math.max(14, Math.min(W, H) * 0.035);
    ship.y = H - ship.r * 3;
    ship.x = Math.min(Math.max(ship.x || W / 2, ship.r), W - ship.r);
    if (!stars.length) for (var i = 0; i < 80; i++) stars.push({ x: Math.random(), y: Math.random(), s: Math.random() * 1.6 + 0.4 });
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- sound (tiny beeps, respects mute) ----------
  function beep(freq, dur) {
    if (muted || sitePaused) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = freq; g.gain.value = 0.04;
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.08));
    } catch (e) { /* no audio */ }
  }
  function setMuted(m) { muted = m; $('muteBtn').style.opacity = m ? 0.45 : 1; if (audio) { if (m) audio.suspend(); else if (!sitePaused) audio.resume(); } }

  // ---------- the site controls pause and sound ----------
  GameSDK.on('pause', function () { sitePaused = true; if (audio) audio.suspend(); });
  GameSDK.on('resume', function () { sitePaused = false; if (audio && !muted) audio.resume(); last = performance.now(); });
  GameSDK.on('mute', function () { setMuted(true); });
  GameSDK.on('unmute', function () { setMuted(false); });
  GameSDK.on('lang', function (l) { t = TEXT[l] || TEXT.en; showPanel(); });
  GameSDK.on('player', function () { if (state === 'over') submitScore(); }); // logged in: send the result again

  // ---------- input: pointer, touch and keys ----------
  window.addEventListener('pointerdown', function (e) { if (state === 'play') pointerX = e.clientX; });
  window.addEventListener('pointermove', function (e) { if (pointerX !== null || e.pointerType === 'mouse') pointerX = e.clientX; });
  window.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') pointerX = null; });
  window.addEventListener('keydown', function (e) {
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') togglePause();
    if ((e.key === ' ' || e.key === 'Enter') && state !== 'play') $('playBtn').click();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  $('muteBtn').addEventListener('click', function () { setMuted(!muted); });
  $('pauseBtn').addEventListener('click', togglePause);

  // ---------- screens ----------
  function showPanel() {
    $('title').textContent = state === 'over' ? t.over : state === 'paused' ? t.paused : 'Star Dodger';
    $('subtitle').textContent = state === 'menu' ? t.sub : (state === 'paused' ? '' : t.best + ': ' + best);
    $('playBtn').textContent = state === 'paused' ? t.resume : state === 'over' ? t.again : t.play;
    $('help').textContent = t.help;
    $('result').hidden = state !== 'over';
    $('reviveBtn').textContent = t.revive;
    panel.hidden = state === 'play';
    hud.hidden = state === 'menu';
  }

  $('playBtn').addEventListener('click', function () {
    if (state === 'paused') { state = 'play'; GameSDK.gameplayStart(); showPanel(); return; }
    startRound();
  });

  function togglePause() {
    if (state === 'play') { state = 'paused'; GameSDK.gameplayStop(); showPanel(); }
    else if (state === 'paused') { state = 'play'; GameSDK.gameplayStart(); showPanel(); }
  }

  function startRound() {
    rocks = []; score = 0; time = 0; spawn = 0; revived = false;
    ship.x = W / 2; pointerX = null;
    state = 'play';
    showPanel();
    GameSDK.gameStart();                       // a round starts (also means "playing")
    GameSDK.score(0);                          // the live score starts at 0
  }

  function endRound() {
    state = 'over';
    var final = Math.floor(score);
    if (final > best) { best = final; GameSDK.data.setItem('best', String(best)); }
    GameSDK.gameOver({ score: final });        // a round ends (also means "not playing")
    $('finalScore').textContent = final;
    $('rank').textContent = ''; $('board').innerHTML = ''; $('loginBtn').hidden = true; $('reviveBtn').hidden = true;
    showPanel();
    beep(180, 0.3);
    submitScore();
    GameSDK.requestAd('midgame');              // between rounds only; the game goes on whatever happens
    if (!revived) {
      GameSDK.adsAvailable('rewarded').then(function (ok) { $('reviveBtn').hidden = !ok || state !== 'over'; });
    }
  }

  // ---------- leaderboard ----------
  function submitScore() {
    var final = Math.floor(score);
    GameSDK.leaderboard.submit(final, { ownLogin: true }).then(function (r) {
      if (!r) return;
      if (r.me && r.me.rank) $('rank').textContent = t.rank + ': #' + r.me.rank;
      var ol = $('board'); ol.innerHTML = '';
      (r.items || []).slice(0, 5).forEach(function (it) {
        var li = document.createElement('li');
        li.textContent = it.name + ' — ' + it.score;
        if (it.me) li.className = 'me';
        ol.appendChild(li);
      });
      var lb = $('loginBtn');
      lb.hidden = !r.guest; lb.textContent = t.guest;   // guests aren't ranked: offer the site's log-in
    }).catch(function () { /* offline: keep playing */ });
  }
  $('loginBtn').addEventListener('click', function () { GameSDK.login(); });

  // ---------- rewarded revive (shown only when the site has rewarded ads) ----------
  $('reviveBtn').addEventListener('click', function () {
    $('reviveBtn').hidden = true;
    GameSDK.requestAd('rewarded', {
      adFinished: function (r) {
        if (r && r.rewarded && state === 'over') {
          revived = true; rocks = []; state = 'play'; showPanel(); GameSDK.gameplayStart();
        }
      }
    });
  });

  // ---------- game loop ----------
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state === 'play' && !sitePaused) update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function update(dt) {
    time += dt; score += dt * 10;
    $('score').textContent = Math.floor(score);
    GameSDK.score(Math.floor(score));          // the current total on every change ("12 more to pass #3"); the SDK throttles
    // steering: keys, or follow the pointer / finger
    var speed = W * 0.9, dir = 0;
    if (keys.arrowleft || keys.a) dir -= 1;
    if (keys.arrowright || keys.d) dir += 1;
    if (dir) ship.x += dir * speed * dt;
    else if (pointerX !== null) ship.x += (pointerX - ship.x) * Math.min(1, dt * 12);
    ship.x = Math.min(Math.max(ship.x, ship.r), W - ship.r);
    // rocks: more and faster over time
    spawn -= dt;
    if (spawn <= 0) {
      spawn = Math.max(0.18, 0.8 - time * 0.015);
      var r = ship.r * (0.6 + Math.random() * 1.1);
      rocks.push({ x: r + Math.random() * (W - 2 * r), y: -r, r: r, v: H * (0.3 + Math.random() * 0.25 + time * 0.008) });
    }
    for (var i = rocks.length - 1; i >= 0; i--) {
      var k = rocks[i]; k.y += k.v * dt;
      if (k.y - k.r > H) { rocks.splice(i, 1); beep(660, 0.03); continue; }
      var dx = k.x - ship.x, dy = k.y - ship.y, rr = k.r + ship.r * 0.7;
      if (dx * dx + dy * dy < rr * rr) { endRound(); return; }
    }
  }

  function draw() {
    ctx.fillStyle = '#0b1030'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#dfe7ff';
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      if (state === 'play' && !sitePaused) s.y = (s.y + s.s * 0.0015) % 1;
      ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
    }
    ctx.fillStyle = '#8c78a0';
    rocks.forEach(function (k) { ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2); ctx.fill(); });
    // the ship
    ctx.fillStyle = '#4fc3f7';
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y - ship.r * 1.2);
    ctx.lineTo(ship.x - ship.r, ship.y + ship.r);
    ctx.lineTo(ship.x + ship.r, ship.y + ship.r);
    ctx.closePath(); ctx.fill();
    if (state === 'play') { ctx.fillStyle = '#ffb43c'; ctx.beginPath(); ctx.arc(ship.x, ship.y + ship.r * 1.2, ship.r * 0.3 * (0.8 + Math.random() * 0.4), 0, Math.PI * 2); ctx.fill(); }
  }

  // ---------- start: init → load → ready ----------
  GameSDK.init().then(function (info) {
    t = TEXT[info && info.lang] || TEXT.en;
    setMuted(!!(info && info.muted));
    best = Number(GameSDK.data.getItem('best')) || 0;
    // "load" assets here and report progress; this template has none
    var p = 0;
    var tick = setInterval(function () {
      p = Math.min(100, p + 25);
      GameSDK.loading(p);
      $('loadBar').style.width = p + '%';
      if (p >= 100) {
        clearInterval(tick);
        $('loading').hidden = true;
        showPanel();
        GameSDK.ready();                         // loaded: ready to play
      }
    }, 60);
    requestAnimationFrame(frame);
  });
})();

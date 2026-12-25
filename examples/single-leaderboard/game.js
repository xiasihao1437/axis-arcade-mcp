// Tap Catcher — a minimal game showing every required GameSDK call.
(function () {
  var TEXT = { en: { play: 'Play', again: 'Play again', over: 'Game over' }, zh: { play: '开始', again: '再玩一次', over: '游戏结束' } };
  var c = document.getElementById('c'), ctx = c.getContext('2d');
  var hud = document.getElementById('hud'), ui = document.getElementById('ui'), btn = document.getElementById('start'), muteBtn = document.getElementById('mute');
  var W = 0, H = 0, basket = { x: 0, w: 120 }, stars = [], score = 0, best = 0, lives = 3, playing = false, paused = false, muted = false, t = TEXT.en, last = 0, spawn = 0;
  var actx = null;

  function resize() { W = c.width = innerWidth; H = c.height = innerHeight; basket.x = Math.min(basket.x || W / 2, W); }
  addEventListener('resize', resize); resize();

  function beep(f) {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; g.gain.value = 0.05; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.08);
    } catch (e) { /* no audio */ }
  }
  function setMute(m) { muted = m; muteBtn.textContent = m ? '🔇' : '🔊'; }

  // 2. pause / resume / mute come from the site (tab hidden, ads, site mute button)
  GameSDK.on('pause', function () { paused = true; if (actx) actx.suspend(); });
  GameSDK.on('resume', function () { paused = false; if (actx) actx.resume(); last = performance.now(); });
  GameSDK.on('mute', function () { setMute(true); });
  GameSDK.on('unmute', function () { setMute(false); });
  muteBtn.addEventListener('click', function () { setMute(!muted); });

  function move(x) { basket.x = Math.max(basket.w / 2, Math.min(W - basket.w / 2, x)); }
  addEventListener('pointermove', function (e) { move(e.clientX); });
  addEventListener('pointerdown', function (e) { move(e.clientX); });
  addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') move(basket.x - 40); if (e.key === 'ArrowRight') move(basket.x + 40); });

  function start() {
    score = 0; lives = 3; stars = []; playing = true; ui.style.display = 'none'; hud.textContent = '0';
    GameSDK.gameStart();                     // 3. a round starts (= gameplayStart: playing now)
    GameSDK.score(0);
  }
  function over() {
    playing = false;
    // 4. a round ends (= gameplayStop: not playing). 8. leaderboards: the SDK puts the round on the boards by
    //    itself (automatic boards: best score, stars caught, play time); a game with levels / distance / wins
    //    reports them here too: gameOver({ score, level, distance, won, mode })
    GameSDK.gameOver({ score: score });
    if (score > best) { best = score; GameSDK.data.setItem('best', String(best)); } // 5. saves go through GameSDK.data
    btn.textContent = t.over + ' · ' + score + ' — ' + t.again;
    ui.style.display = 'grid';
    // 6. ads only between rounds (here: after losing), never on the button;
    //    the SDK keeps the cooldown, skips the first round, pauses / mutes the
    //    game while it shows, and the game goes on whatever happens
    GameSDK.showInterstitial('game-over');
  }
  btn.addEventListener('click', start);

  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    if (playing && !paused) {
      spawn -= dt;
      if (spawn <= 0) { spawn = Math.max(0.35, 1 - score / 60); stars.push({ x: 20 + Math.random() * (W - 40), y: -20, v: 140 + Math.random() * 120 + score * 4 }); }
      for (var i = stars.length - 1; i >= 0; i--) {
        var s = stars[i]; s.y += s.v * dt;
        if (s.y > H - 50 && s.y < H - 20 && Math.abs(s.x - basket.x) < basket.w / 2) { stars.splice(i, 1); score++; hud.textContent = score; GameSDK.score(score); beep(880); } // the current total on every change
        else if (s.y > H + 20) { stars.splice(i, 1); lives--; beep(220); if (lives <= 0) over(); }
      }
    }
    ctx.fillStyle = '#1b2a4e'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd54a';
    stars.forEach(function (s) { ctx.beginPath(); ctx.arc(s.x, s.y, 12, 0, 7); ctx.fill(); });
    ctx.fillStyle = '#4fc3f7'; ctx.fillRect(basket.x - basket.w / 2, H - 40, basket.w, 20);
    ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.textAlign = 'right'; ctx.fillText('♥'.repeat(Math.max(0, lives)), W - 56, 30);
    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H); }
    requestAnimationFrame(frame);
  }

  // 1. init first: language, mute state and device come from the site
  GameSDK.init().then(function (info) {
    t = TEXT[info.lang] || TEXT.en;
    if (info.device.type !== 'desktop') basket.w = 150; // bigger target for fingers
    best = Number(GameSDK.data.getItem('best')) || 0;
    btn.textContent = t.play;
    setMute(info.muted);
    // 8. leaderboards: declare once what gameOver reports; the SDK fills the boards with the right order
    GameSDK.leaderboard.auto({ score: 'desc', total: { order: 'sum', name: { en: 'Stars caught', zh: '累计接住' } } });
    // the official in-game board (lb.js): 🏆 button and board tabs come from the automatic boards
    if (window.GameLB) GameLB.setup({ button: '#lb', result: '#board', onOpen: function () { paused = true; }, onClose: function () { paused = false; last = performance.now(); } });
    GameSDK.ready();                         // 7. loaded, ready to play
    requestAnimationFrame(frame);
  });
})();

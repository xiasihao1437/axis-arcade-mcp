// Pong Duel — a multiplayer example on the official lobby (/sdk/v1/lobby.js) and MPSync.state:
// the lobby finds or makes the room and starts both players together; the host simulates, the
// guest sends its paddle and draws the host's snapshots (interpolated, own paddle predicted).
(function () {
  var W = 800, H = 450, PH = 90, WIN = 5;
  var L = (GameSDK.lang || 'en').indexOf('zh') === 0;
  var TX = L ? { title: '对决乒乓', online: '联机对战', cpu: '和电脑玩', win: '你赢了！', lose: '你输了', again: '再来一局', lobby: '回到房间', menu: '菜单', left: '对手离开了', wait: '等房主开始下一局…' }
    : { title: 'Pong Duel', online: 'Play online', cpu: 'Play the computer', win: 'You win!', lose: 'You lose', again: 'Rematch', lobby: 'Back to the room', menu: 'Menu', left: 'Your opponent left', wait: 'Waiting for the host…' };
  var c = document.getElementById('c'), ctx = c.getContext('2d'), ui = document.getElementById('ui');
  var sync = null, room = null, info = null, myY = H / 2, keys = {}, pointerY = null, scale = 1, ox = 0, oy = 0, ended = false;

  function resize() { c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; scale = Math.min(c.width / W, c.height / H); ox = (c.width - W * scale) / 2; oy = (c.height - H * scale) / 2; }
  addEventListener('resize', resize); resize();
  addEventListener('keydown', function (e) { keys[e.key] = true; });
  addEventListener('keyup', function (e) { keys[e.key] = false; });
  function py(e) { return ((e.clientY * devicePixelRatio) - oy) / scale; }
  c.addEventListener('pointerdown', function (e) { pointerY = py(e); });
  c.addEventListener('pointermove', function (e) { if (e.buttons || e.pointerType === 'touch') pointerY = py(e); });
  addEventListener('pointerup', function () { pointerY = null; });

  // my paddle moves here at once (prediction); the host gets its position as my input
  function movePaddle(dt) {
    var d = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0);
    if (pointerY != null) myY += Math.max(-600 * dt, Math.min(600 * dt, pointerY - myY));
    else myY += d * 420 * dt;
    myY = Math.max(PH / 2, Math.min(H - PH / 2, myY));
  }
  function newBall(dir) { return { x: W / 2, y: H / 2, vx: 300 * dir, vy: (Math.random() - 0.5) * 300 }; }
  function r1(v) { return Math.round(v * 10) / 10; }

  // the host's simulation (MPSync.state runs it in GameSDK.mp.tick: it keeps going while the host's page is hidden)
  function step(s, inputs, dt) {
    if (s.over) return;
    var ids = s.ids;
    ids.forEach(function (id, i) {
      var inp = inputs[id];
      if (inp && typeof inp.y === 'number') s.p[i] = Math.max(PH / 2, Math.min(H - PH / 2, inp.y));
      else if (!room && i === 1) s.p[1] += Math.max(-260 * dt, Math.min(260 * dt, s.b.y - s.p[1])); // the computer
    });
    var b = s.b;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y < 8 && b.vy < 0 || b.y > H - 8 && b.vy > 0) b.vy = -b.vy;
    [[0, 30], [1, W - 30]].forEach(function (pd) {
      var px = pd[1], y = s.p[pd[0]];
      if (Math.abs(b.x - px) < 12 && Math.abs(b.y - y) < PH / 2 + 8 && (pd[0] === 0 ? b.vx < 0 : b.vx > 0)) {
        b.vx = -b.vx * 1.05; b.vy += (b.y - y) * 5;
      }
    });
    if (b.x < -20 || b.x > W + 20) {
      var who = b.x < 0 ? 1 : 0;
      s.sc[who]++;
      if (s.sc[who] >= WIN) s.over = who + 1; else s.b = newBall(who ? 1 : -1);
    }
    b.x = r1(b.x); b.y = r1(b.y); s.p = s.p.map(r1);
  }
  function lerp(a, b, t) {
    var o = JSON.parse(JSON.stringify(b));
    if (Math.abs(b.b.x - a.b.x) < 200) { o.b.x = a.b.x + (b.b.x - a.b.x) * t; o.b.y = a.b.y + (b.b.y - a.b.y) * t; }
    o.p = b.p.map(function (y, i) { return a.p[i] + (y - a.p[i]) * t; });
    return o;
  }

  function play(r, inf) {
    if (sync) sync.stop();
    room = r; info = inf; ended = false; myY = H / 2; ui.style.display = 'none';
    var ids = r ? info.order.slice(0, 2) : [0, -1];
    var me = r ? info.index : 0;
    sync = MPSync.state(r, {
      hz: 20,
      init: { ids: ids, p: [H / 2, H / 2], sc: [0, 0], b: newBall(Math.random() < 0.5 ? 1 : -1), over: 0 },
      step: step,
      input: function () { return { y: Math.round(myY) }; },
      lerp: lerp,
      predict: function (s) { s.p[me] = myY; return s; }
    });
    GameSDK.gameStart();
  }
  function over(won) {
    ended = true;
    GameSDK.gameOver({ won: won });
    var btns = room ? (room.isHost() ? [['again', function () { GameLobby.rematch(); }], ['lobby', function () { GameLobby.backToLobby(); }]]
      : [['lobby', function () { GameLobby.backToLobby(); }]])
      : [['again', function () { play(null, null); }], ['menu', menu]];
    show(won ? TX.win : TX.lose, room && !room.isHost() ? TX.wait : '', btns);
  }
  function show(t, m, btns) {
    document.getElementById('t').textContent = t;
    document.getElementById('m').textContent = m;
    var b = document.getElementById('b');
    b.innerHTML = '';
    btns.forEach(function (x, i) {
      var e = document.createElement('button');
      e.textContent = TX[x[0]]; if (i) e.className = 'alt';
      e.onclick = function () { ui.style.display = 'none'; x[1](); };
      b.appendChild(e);
    });
    ui.style.display = 'grid';
  }
  function menu() {
    if (sync) { sync.stop(); sync = null; }
    room = null;
    show(TX.title, '', [['online', function () { GameLobby.open(); }], ['cpu', function () { play(null, null); }]]);
  }

  function frame() {
    requestAnimationFrame(frame);
    movePaddle(1 / 60);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b1530'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    ctx.fillStyle = '#12224a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.15)'; for (var y = 10; y < H; y += 30) ctx.fillRect(W / 2 - 2, y, 4, 16);
    var s = sync && sync.view();
    if (!s) return;
    ctx.fillStyle = '#ffd54a'; ctx.fillRect(22, s.p[0] - PH / 2, 12, PH);
    ctx.fillStyle = '#5fe0ff'; ctx.fillRect(W - 34, s.p[1] - PH / 2, 12, PH);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.b.x, s.b.y, 8, 0, 7); ctx.fill();
    ctx.font = '800 44px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(s.sc[0], W / 2 - 60, 56); ctx.fillText(s.sc[1], W / 2 + 60, 56);
    if (s.over && !ended) over(s.over - 1 === (room ? info.index : 0));
  }
  requestAnimationFrame(frame);

  GameSDK.init().then(function () {
    GameSDK.ready();
    // at start: an invite link goes straight into the friend's room
    GameLobby.setup({
      max: 2, min: 2, title: TX.title,
      vsComputer: function () { play(null, null); },
      onStart: function (r, inf) { play(r, inf); },   // both players, same seed / order / host
      onPlayerLeave: function () { if (sync) { sync.stop(); sync = null; } ended = true; show(TX.left, '', [['lobby', function () { GameLobby.backToLobby(); }], ['menu', function () { GameLobby.close(); menu(); }]]); },
      onLeave: menu
    });
    if (GameLobby.state === 'idle') menu();
  });
})();

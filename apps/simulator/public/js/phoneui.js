// スマホをコントローラーにする：PC の側。QRコードを出し、届いた操作を input に渡し、つながり具合を画面に出す
DS.phonePad = function (F) {
  const { $, set, input } = F,
    P = DS.phone,
    KEEP = 'drone-school-phone'; // ページを開き直しても同じスマホが戻れるよう、閉じるまで覚えておく
  let key = null,
    host = null,
    relay = null, // 中継につながっているか。null はまだ分からない
    line = '', // 'try'（つないでいる）か 'blocked'（直接つなげない）
    joined = false, // 一度つながった。切れても戻ってくるのを待つ
    cut = false, // スマホが切れたので、飛行を止めている
    sent = '';
  try {
    key = sessionStorage.getItem(KEEP);
  } catch (e) {}
  const keep = () => {
    try {
      key ? sessionStorage.setItem(KEEP, key) : sessionStorage.removeItem(KEEP);
    } catch (e) {}
  };

  function open() {
    host = new P.Host(key, {
      relay: (on) => {
        relay = on;
        draw();
      },
      line: (s) => {
        line = s;
        draw();
      },
      join: () => {
        joined = true;
        line = '';
        sent = '';
        input.src = 'phone';
        keep();
        draw();
      },
      say,
      stick: (axes, touch) => {
        input.phone = axes;
        if (touch) input.src = 'phone';
      },
      state,
    });
  }
  function close() {
    host?.close();
    host = key = relay = null;
    line = '';
    joined = false;
    keep();
    if (input.src === 'phone') input.src = 'kb';
    draw();
  }

  // スマホのボタン。ゲームパッドのボタンと同じ番号で受ける
  function say(m) {
    if (m.turn) input.turn = m.turn === 'button';
    if (!m.fly && !Number.isInteger(m.button)) return;
    $('phone').hidden = true;
    if (document.querySelector('.sheet:not([hidden], #pause, #res)')) return;
    if (!m.fly) input.on.button(m.button);
    else if (F.st === 'menu' && !$('menu').hidden) $('fly').click();
  }
  function state(s) {
    if (s === 'lost' || s === 'none') {
      // 操縦している途中で切れたら、機体が流れたり減点されたりしないよう止める
      if (joined && input.src === 'phone' && F.st === 'fly' && !F.auto && !F.run.over) {
        cut = true;
        if (!F.paused) F.pause(true);
      }
    } else if (s === 'ok' && cut && !F.paused) cut = false;
    draw();
  }

  const live = () => host && ['ok', 'weak'].includes(host.state);
  const NOTE = {
    wait: 'スマホのカメラでQRコードを読み、出てきたリンクを開きます。',
    try: 'スマホとつないでいます…',
    relay: 'つなぐための中継に届きません。パソコンのインターネット接続を確かめてください。',
    blocked:
      'スマホは見つかりましたが、直接つなげませんでした。スマホが同じWi-Fiにあるか、どちらかでVPNを使っていないかを確かめてください。大学や店のWi-Fiは、端末どうしの通信を止めていることがあります。そのときは、家のWi-Fiや、スマホのテザリングで試してください。',
  };
  function draw() {
    const s = host ? host.state : 'none',
      on = live(),
      back = joined && !on;
    $('ph-qr').hidden = !host || on;
    $('ph-in').hidden = !on;
    $('ph-n').hidden = on;
    $('ph-off').hidden = !joined;
    $('ph-m').textContent = on
      ? ''
      : relay === false
        ? NOTE.relay
        : NOTE[line] ||
          (back ? 'スマホが切れています。スマホの画面を開くと、自動でつなぎ直します。' : NOTE.wait);
    $('ph-m').classList.toggle('w', !on && (relay === false || line === 'blocked'));
    $('ph-go').textContent = on ? 'スマホがつながっています' : 'スマホをコントローラーにする';
    // 飛行中の表示と、一時停止の画面
    $('ph-s').hidden = !joined;
    $('ph-s').className = s === 'ok' ? '' : 'w';
    if (s === 'weak') $('ph-s').textContent = 'スマホの電波が弱い';
    else if (!on) $('ph-s').textContent = 'スマホが切れています';
    else $('ph-s').textContent = `スマホ ${Math.max(1, Math.round((host.rtt || 0) / 2))}ms`;
    $('ph-p').hidden = $('ph-re').hidden = !cut;
    $('ph-re').hidden ||= on;
    $('ph-p').textContent = on
      ? 'スマホが戻りました。'
      : host?.inbox?.away
        ? 'スマホの画面が閉じたので、止めました。スマホの画面を開くと戻ります。'
        : 'スマホとの接続が切れたので、止めました。スマホの画面を開くと、自動でつなぎ直します。';
  }

  // PC の状態をスマホに知らせる。変わったときだけ送る
  setInterval(() => {
    if (!F.paused) cut = false;
    if (!host) return;
    draw();
    if (!live()) return;
    const { sim } = F,
      at = F.st === 'fly' && F.auto ? 'demo' : F.st === 'menu' && $('menu').hidden ? 'busy' : F.st,
      now = JSON.stringify({
        at,
        axes: DS.STICKS[set.stick],
        paused: F.paused,
        armed: !!sim?.armed,
        down: !!sim && (sim.landed || !!sim.contact),
        name: (F.st === 'menu' ? F.sel : F.L).name,
      });
    if (now !== sent) {
      sent = now;
      host.say({ pc: JSON.parse(now) });
    }
  }, 100);

  function qr() {
    const q = qrcode(0, 'M'),
      url = new URL('phone.html', location.href);
    url.hash = key;
    url.search = '';
    q.addData(url.href);
    q.make();
    const c = $('ph-qr'),
      n = q.getModuleCount() + 8, // まわりの白い余白は4つ分ずつ
      z = Math.max(2, Math.floor(560 / n)),
      x = c.getContext('2d');
    c.width = c.height = n * z;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#000';
    for (let i = 0; i < n - 8; i++)
      for (let k = 0; k < n - 8; k++)
        if (q.isDark(k, i)) x.fillRect((i + 4) * z, (k + 4) * z, z, z);
  }
  function show() {
    if (!host) {
      key ||= P.random(16);
      open();
    }
    if (line === 'blocked') line = '';
    qr();
    draw();
    $('phone').hidden = false;
    $('ph-t').focus({ preventScroll: true });
  }
  function hide() {
    $('phone').hidden = true;
    if (!joined) close(); // 使わないなら、中継との接続も残さない
    (F.paused ? $('p-go') : $('ph-go')).focus({ preventScroll: true });
  }
  $('ph-go').onclick = $('ph-re').onclick = show;
  $('ph-x').onclick = hide;
  $('ph-off').onclick = () => {
    close();
    $('phone').hidden = true;
  };
  $('phone').addEventListener('keydown', (e) => e.key === 'Escape' && hide());
  if (key) {
    open();
    setTimeout(() => !joined && $('phone').hidden && close(), 60000);
  }
  draw();
  return {
    get host() {
      return host;
    },
  };
};

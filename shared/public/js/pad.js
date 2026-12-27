// スマホのコントローラーの画面。スティックとボタンを読み、PC へ送る
(function () {
  const P = DS.phone,
    $ = (id) => document.getElementById(id),
    clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
    WORD = {
      thr: ['上昇', '下降'],
      pit: ['前進', '後退'],
      yaw: ['左回転', '右回転'],
      rol: ['左へ', '右へ'],
    },
    store = (box, k, v) => {
      try {
        if (v !== undefined) box.setItem(k, v);
        return box.getItem(k);
      } catch (e) {
        return null;
      }
    };
  // 指が外へ出ても、離すまで同じ所で受ける
  const grab = (el, id) => {
    try {
      el.setPointerCapture(id);
    } catch (e) {}
  };
  const me = store(sessionStorage, 'pad-me') || P.random(8);
  store(sessionStorage, 'pad-me', me);

  let turning = store(localStorage, 'pad-turn') !== 'stick', // 回転を左右のボタンにするか
    pc = { at: 'menu', axes: { lx: 'yaw', ly: 'thr', rx: 'rol', ry: 'pit' } }, // PC の状態
    line = null,
    rtt = 0,
    recent = [], // この10秒の、返事の往復の時間 [受け取った時刻, ms]
    heard = 0,
    seq = 0;

  // ---- スティック ----
  const axes = { ...P.ZERO },
    sticks = {};
  for (const s of 'lr') {
    const box = $(s).querySelector('.stick'),
      knob = box.querySelector('.base i');
    let id = null,
      finger = false,
      x0 = 0,
      y0 = 0,
      R = 0;
    const put = (x, y) => {
      if (sticks[s].lock) x = 0;
      axes[s + 'x'] = x;
      axes[s + 'y'] = y;
      knob.style.transform = `translate(${x * R}px, ${-y * R}px)`;
    };
    const move = (e) => {
      const x = (e.clientX - x0) / R,
        y = (y0 - e.clientY) / R,
        d = sticks[s].lock ? 1 : Math.max(1, Math.hypot(x, y)); // 円の外へは出さない
      put(clamp(x / d, -1, 1), clamp(y / d, -1, 1));
      send();
    };
    const off = () => {
      id = null;
      box.classList.remove('on');
      put(0, 0);
    };
    sticks[s] = {
      lock: false,
      off,
      fit() {
        const r = box.getBoundingClientRect(),
          to = clamp(Math.min(r.height, this.lock ? 999 : r.width) * 0.36, 36, 84);
        if (to === R) return; // 大きさが同じなら、触れている指を離さない
        R = to;
        box.style.setProperty('--r', R + 'px');
        off();
      },
      get on() {
        return id !== null;
      },
    };
    box.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      e.preventDefault();
      id = e.pointerId;
      finger = e.pointerType === 'touch';
      grab(box, id);
      box.classList.add('on');
      // どこに触れても、そこからの動きで倒す。枠は動かさず、触れただけでは機体も動かない
      x0 = e.clientX;
      y0 = e.clientY;
      move(e);
    });
    box.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
      box.addEventListener(k, (e) => {
        if (e.pointerId !== id) return;
        off();
        send();
      });
    DS.letGo(box, () => {
      if (id === null || !finger) return;
      off();
      send();
    });
  }

  // ---- 回転のボタン ----
  const turn = new P.Turn(),
    held = { 't-l': null, 't-r': null };
  for (const k in held) {
    let finger = false;
    const b = $(k),
      set = (v) => {
        held[k] = v;
        b.classList.toggle('on', v !== null);
      };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      finger = e.pointerType === 'touch';
      grab(b, e.pointerId);
      set(e.pointerId);
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'])
      b.addEventListener(n, (e) => e.pointerId === held[k] && set(null));
    b.off = () => set(null);
    DS.letGo(b, () => finger && held[k] !== null && set(null));
  }
  const yawAxis = () => Object.keys(pc.axes).find((k) => pc.axes[k] === 'yaw');
  function release() {
    for (const s in sticks) sticks[s].off();
    for (const k in held) $(k).off();
    turn.v = 0;
  }

  // スティックの文字と、回転のボタンの置き場所
  function layout() {
    const side = yawAxis()[0];
    for (const s of 'lr') {
      const box = $(s),
        split = turning && s === side,
        [up, across] = [WORD[pc.axes[s + 'y']], WORD[pc.axes[s + 'x']]];
      box.classList.toggle('split', split);
      sticks[s].lock = split;
      const word = { u: up[0], d: up[1], w: split ? '' : across[0], e: split ? '' : across[1] };
      for (const k in word) box.querySelector('.' + k).textContent = word[k];
      if (split) {
        box.prepend($('t-l'));
        box.append($('t-r'));
        if (innerHeight > innerWidth) box.prepend($('t-l'), $('t-r'));
      }
    }
    $('t-l').hidden = $('t-r').hidden = !turning;
    $('b-turn').textContent = turning ? '回転：ボタン' : '回転：スティック';
    for (const s in sticks) sticks[s].fit();
  }

  // ---- ボタン ----
  // 片方の指がスティックにあると、2本目の指では click が来ない端末がある。指を離した時に動かす
  function press(b, act) {
    let id = null;
    b.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      b.classList.add('on');
    });
    b.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return;
      const r = b.getBoundingClientRect(),
        inside =
          e.clientX > r.left - 12 &&
          e.clientX < r.right + 12 &&
          e.clientY > r.top - 12 &&
          e.clientY < r.bottom + 12;
      id = null;
      b.classList.remove('on');
      if (inside) act();
    });
    b.addEventListener('pointercancel', () => {
      id = null;
      b.classList.remove('on');
    });
    b.addEventListener('click', (e) => e.detail === 0 && !e.pointerType && act()); // キーボードなど
  }
  const button = (i) => () => line?.say({ button: i });
  press($('b-view'), button(3));
  press($('b-again'), button(8));
  press($('b-stop'), button(9));
  const go = [null, null]; // 真ん中のボタンを押したときに、PC へ返す中身
  ['go', 'go2'].forEach((id, i) => press($(id), () => go[i] && line?.say(go[i])));
  press($('b-turn'), () => {
    turning = !turning;
    store(localStorage, 'pad-turn', turning ? 'button' : 'stick');
    release();
    layout();
    line?.say({ turn: turning ? 'button' : 'stick' });
  });
  const root = document.documentElement;
  press($('b-full'), () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}),
  );

  function draw() {
    const { at, paused, armed } = pc,
      fly = line && at === 'fly';
    // 真ん中の文字とボタンは、PC が決めて送ってくる。つながるまでは、押すものを出さない
    ['go', 'go2'].forEach((id, i) => {
      const [name = '', say] = (line && pc.go?.[i]) || [],
        t = name.replace(/を/g, 'を\u200b'); // 長い名前は「を」のあとで折り返す
      go[i] = say;
      $(id).hidden = !say;
      if ($(id).textContent !== t) $(id).textContent = t;
    });
    $('now').textContent = pc.now || '';
    $('b-view').hidden = !fly || paused;
    $('b-again').hidden = !fly || paused;
    $('b-stop').hidden = !fly || paused;
    $('b-turn').hidden = fly && !paused && armed;
    $('b-full').hidden = !root.requestFullscreen || (fly && !paused);
  }

  // ---- PC へ送る ----
  let sentAt = 0,
    tickAt = 0,
    soon = 0;
  const clock = () => performance.now();
  function send() {
    const now = clock(),
      early = 7 - (now - sentAt);
    clearTimeout(soon);
    if (!line || document.hidden) return;
    // 続けて送りすぎない。最後の動きは、間を空けてから必ず送る
    if (early > 0) return void (soon = setTimeout(send, early));
    sentAt = now;
    const out = { ...axes };
    if (turning) out[yawAxis()] = turn.v;
    line.beam(
      P.pack({
        seq: ++seq,
        time: Math.round(now * 10),
        rtt,
        touch: sticks.l.on || sticks.r.on || held['t-l'] !== null || held['t-r'] !== null,
        axes: out,
      }),
    );
  }
  let skip = 0;
  setInterval(() => {
    const now = clock(),
      dt = Math.min(0.05, (now - tickAt) / 1000);
    tickAt = now;
    turn.tick(dt, (held['t-r'] !== null) - (held['t-l'] !== null));
    if (!line) return;
    // 操縦中は1秒に約120回、ほかは約20回。指を動かした時は、待たずに送る。
    // 間を詰めて送り続けるのは、Wi-Fi の省電力で次の1通が待たされにくくするため
    if (pc.at === 'fly' || ++skip % 6 === 0) send();
    if (document.hidden) return;
    const quiet = now - heard;
    if (quiet > 4000) return link();
    while (recent.length && now - recent[0][0] > 10000) recent.shift();
    const ms = (v) => Math.max(1, Math.round(v / 2)), // 片道は往復の半分とみなす
      most = ms(Math.max(rtt, ...recent.map((r) => r[1])));
    status(
      quiet > 1000 ? 'つながりが弱くなっています' : `接続中　${ms(rtt)}ms（最大${most}ms）`,
      quiet <= 1000,
    );
  }, 8);
  function status(t, ok) {
    if ($('st').textContent !== t) $('st').textContent = t;
    $('st').className = ok ? 'ok' : '';
  }

  // ---- つなぐ ----
  const WHY = {
    qr: ['パソコンの画面のQRコードから開いてください', []],
    relay: [
      'つなぐための中継に届きません',
      ['スマホがインターネットにつながっているか確かめてください。', '自動でつなぎ直しています。'],
    ],
    nopc: [
      'パソコンの画面が見つかりません',
      [
        'パソコンのドローンの画面を開いたままにしてください。',
        'QRコードを出し直したときは、新しいほうを読んでください。',
        '自動でつなぎ直しています。',
      ],
    ],
    blocked: [
      'パソコンは見つかりましたが、直接つなげませんでした',
      [
        'スマホを、パソコンと同じWi-Fiにつなぎます（モバイル通信のままでは、つながらないことがあります）。',
        'スマホかパソコンでVPNを使っていたら切ります。',
        '大学や店のWi-Fiは、端末どうしの通信を止めていることがあります。家のWi-Fiや、スマホのテザリングで試してください。',
        'iPhoneでは、Safariで開いてください。',
      ],
    ],
    busy: [
      '別のスマホがつながっています',
      ['そのスマホの画面を閉じるか、パソコンで「スマホを切り離す」を押してください。'],
    ],
    bye: [
      'パソコン側で切り離しました',
      ['もう一度使うときは、パソコンでQRコードを出して読みます。'],
    ],
  };
  function card(why) {
    $('card').hidden = !why;
    if (!why) return;
    const [t, list] = WHY[why];
    $('c-t').textContent = t;
    $('c-l').replaceChildren(
      ...list.map((s) => Object.assign(document.createElement('li'), { textContent: s })),
    );
    $('c-b').hidden = !['blocked', 'busy'].includes(why);
  }
  let turnNo = 0,
    idle = false; // 自動ではつなぎ直さない
  async function link(first) {
    const no = ++turnNo,
      key = location.hash.slice(1);
    line?.close();
    line = null;
    idle = false;
    release();
    draw();
    if (!/^[0-9a-f]{32}$/.test(key)) return stop('qr');
    status('パソコンとつないでいます…');
    for (let i = 0; i < 60; i++) {
      let got;
      try {
        got = await P.join(key, me);
      } catch (e) {
        if (no !== turnNo) return;
        const why = WHY[e.message] ? e.message : 'blocked';
        // つながっていたものが切れたときは、少し粘ってから理由を出す
        if (why === 'busy' || (why === 'blocked' && (first || i > 1))) return stop(why);
        if (first || i > 0) card(why);
        await new Promise((r) => setTimeout(r, Math.min(5000, 1000 + i * 500)));
        if (no !== turnNo || document.hidden) return;
        continue;
      }
      if (no !== turnNo) return got.close();
      line = got;
      recent = [];
      heard = clock();
      line.onfail = () => link();
      line.onsay = (m) => {
        if (m.bye) {
          turnNo++;
          stop('bye');
        } else if (m.pc) {
          const moved = JSON.stringify(m.pc.axes) !== JSON.stringify(pc.axes);
          pc = m.pc;
          if (moved) {
            release();
            layout();
          }
          draw();
        }
      };
      line.onstick = (d) => {
        if (!(d instanceof ArrayBuffer) || d.byteLength !== 5) return;
        heard = clock();
        const one = Math.round(heard * 10) - new DataView(d).getUint32(1);
        if (one < 0 || one >= 50000) return;
        rtt += (one / 10 - rtt) * (rtt ? 0.2 : 1);
        recent.push([heard, one / 10]);
      };
      line.say({ turn: turning ? 'button' : 'stick' });
      card();
      draw();
      awake();
      return;
    }
    stop('blocked');
  }
  function stop(why) {
    idle = true;
    line?.close();
    line = null;
    status('つながっていません');
    card(why);
  }
  press($('c-b'), () => {
    card();
    link(true);
  });

  // 操縦中に画面が消えないようにする
  let lock = null;
  async function awake() {
    if (document.hidden || (lock && !lock.released)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch (e) {}
  }
  addEventListener('pointerup', () => line && awake());

  // 画面が消えた・別のアプリに移った：すぐ PC に知らせて、スティックを戻す
  function leave() {
    release();
    line?.say({ away: 1 });
  }
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return leave();
    if (!line) return idle || link(true);
    // 返事が来なければ、上の setInterval がつなぎ直す
    heard = clock() - 2500;
    line.say({ away: 0 });
    awake();
  });
  addEventListener('blur', release);
  addEventListener('hashchange', () => link(true));
  addEventListener('resize', layout);
  for (const k of ['gesturestart', 'dblclick', 'contextmenu'])
    document.addEventListener(k, (e) => e.preventDefault());
  // 画面がずれたり拡大されたりしないようにする（iPhone の Safari は touch-action だけでは足りない）
  document.addEventListener(
    'touchmove',
    (e) => e.cancelable && !e.target.closest('#card') && e.preventDefault(),
    { passive: false },
  );
  for (const el of document.querySelectorAll('.stick, .turn'))
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  layout();
  draw();
  link(true);
  DS.pad = {
    axes,
    turn,
    sticks,
    get line() {
      return line;
    },
    get pc() {
      return pc;
    },
    get rtt() {
      return rtt;
    },
  };
})();

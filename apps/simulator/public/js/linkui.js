// 機体とプロポを接続する画面。手順と判定は link.js、ここは見た目と操作だけ。
(function () {
  const DS = window.DS,
    $ = (id) => document.getElementById(id);
  const txSpec = (t) =>
    [
      DS.PROTO[t.proto],
      t.band,
      `最大${t.ch}チャンネル${t.chNote ? `（${t.chNote}）` : ''}`,
      t.m ? `${t.m}g${t.mNote ? `（${t.mNote}）` : ''}` : '重さの公表値は見つかっていません',
      t.power,
    ].join('・');
  const src = (u) => `<a href="${u}" target="_blank" rel="noopener">出典</a>`;

  // 設定の「部品で組む」の下に出す欄
  DS.linkPanel = (set) => {
    const { tx, ok } = set.link,
      t = DS.TX[tx],
      p = DS.linkPlan(tx, set.build),
      day = ok[DS.linkKey(tx, set.build)];
    return `<div id="radio" class="part" role="group" aria-label="プロポ"><label for="link-tx">プロポ（送信機）</label><select id="link-tx">${Object.entries(
      DS.TX,
    )
      .map(([k, v]) => `<option value="${k}" ${k === tx ? 'selected' : ''}>${v.name}</option>`)
      .join(
        '',
      )}</select><p class="note">${txSpec(t)} ${src(t.src)}</p>${t.care ? `<p class="note">${t.care}</p>` : ''}
      <p class="note">日本で電波を出すには、プロポと受信機の両方に技適マークが要ります。買う前に、実物の表示を販売店に確かめてください。</p>
      <p id="link-st"><b>${day ? `接続済み（${day}）` : p.ok ? 'まだ接続していません' : '受信機と方式が合っていません'}</b></p>
      <button class="b s" id="link-go">${day ? 'もう一度、接続を練習する' : '受信機と接続する'}</button></div>`;
  };

  DS.linkSheet = (ctx) => {
    const { set, input } = ctx,
      TABS = ['組み合わせ', '配線', '設定', 'バインド', 'スティック', '電波切れ'];
    let i, top, plan, wires, pick, conf, bind, chk, arm, thr, txOn, prev, raf, keyFn, moved, from;

    const msg = (t, bad) => {
      $('lk-m').textContent = t || '';
      $('lk-m').className = t ? (bad ? 'bad' : 'good') : '';
    };
    const build = () => set.build;
    const plans = () => (plan = DS.linkPlan(set.link.tx, build()));
    // 組み合わせが変わったら、その先はやり直し
    const reset = () => {
      plans();
      top = 0;
      wires = {};
      pick = null;
      conf = {};
      bind = new DS.Bind(DS.TX[set.link.tx].proto);
      chk = 0;
      moved = false;
      arm = new DS.Arm();
      thr = -1;
      txOn = true;
    };
    const wired = () => plan.ok && Object.keys(plan.pads).every((k) => wires[k]);
    const confd = () => plan.conf.every((c) => conf[c.id] === c.ans);
    const DONE = [
      () => plan.ok,
      wired,
      confd,
      () => bind.done,
      () => chk >= DS.CHECKS.length,
      () => arm.back,
    ];

    function go(n) {
      i = n;
      top = Math.max(top, n);
      msg('');
      input.active = n > 3;
      input.keys.clear();
      input.release();
      draw();
      $('link').firstElementChild.scrollTop = 0;
      $('lk-t').focus({ preventScroll: true });
    }
    const foot = () => {
      $('lk-p').hidden = i === 0;
      $('lk-g').disabled = !DONE[i]();
      $('lk-g').textContent = i === 5 ? 'この機体で飛ばす' : '次へ';
    };
    function draw() {
      $('lk-t').textContent = [
        'プロポと受信機を選ぶ',
        '受信機を配線する',
        'フライトコントローラーを設定する',
        'プロポと受信機をバインドする',
        'スティックの動きを確かめる',
        '電波が切れたときを確かめる',
      ][i];
      $('lk-n').innerHTML = TABS.map(
        (t, n) =>
          `<li ${n === i ? 'aria-current="step"' : ''} class="${n < top || (n === top && DONE[n]()) ? 'ok' : ''}">${t}</li>`,
      ).join('');
      $('lk-b').innerHTML = [vPair, vWire, vConf, vBind, vStick, vLost][i]();
      if (i === 1) lines();
      if (i === 4) {
        input.bind($('lk-sl'), 'l');
        input.bind($('lk-sr'), 'r');
      }
      foot();
    }

    // 1 組み合わせ
    function vPair() {
      const t = DS.TX[set.link.tx],
        P = DS.PARTS,
        rx = P.rx.items[build().rx];
      return `<div class="lk-2"><div class="part"><label for="lk-tx">プロポ</label><select id="lk-tx">${Object.entries(
        DS.TX,
      )
        .map(
          ([k, v]) =>
            `<option value="${k}" ${k === set.link.tx ? 'selected' : ''}>${v.name}</option>`,
        )
        .join('')}</select><p class="note">${txSpec(t)} ${src(t.src)}</p></div>
        <div class="part"><label for="lk-rx">機体の受信機</label><select id="lk-rx">${Object.entries(
          P.rx.items,
        )
          .map(
            ([k, v]) =>
              `<option value="${k}" ${k === build().rx ? 'selected' : ''}>${v.name}</option>`,
          )
          .join(
            '',
          )}</select><p class="note">${DS.PROTO[rx.proto]}・${rx.m}g・出力 ${rx.out.join('、')} ${src(rx.src)}</p></div></div>
        ${
          plan.ok
            ? `<p class="good">どちらも${DS.PROTO[t.proto]}なので、つながります。</p>`
            : `<p class="bad">${plan.why}</p>${plan.fix ? `<button class="b s" data-fix="${plan.fix}">受信機を ${P.rx.items[plan.fix].name} に替える</button>` : ''}`
        }
        ${t.proto === 'ELRS24' ? '<p class="note">実物では、プロポと受信機のExpressLRSのバージョンの先頭の数字と、電波の地域設定もそろえます。</p>' : ''}
        <p class="note">ここで行うのは、実物と同じ手順の練習です。本物の機体やプロポには何も送りません。</p>`;
    }

    // 2 配線
    const COL = { V: '#d8261c', G: 'var(--ink)', TX: '#e0a100', RX: '#1f8f4d' };
    function vWire() {
      const pad = (side, k, t, on) =>
        `<button data-${side}="${k}" aria-pressed="${on}" ${side === 'r' && wires[k] ? `style="--w:${COL[k]}"` : ''}>${t}</button>`;
      return `<p>受信機の端子を選び、つなぐ先の端子を選びます。実物では、電池とUSBを外し、<b>プロペラも外してから</b>はんだ付けします。</p>
        <div id="lk-w"><svg aria-hidden="true"></svg>
          <div><h3>受信機</h3>${Object.entries(plan.pads)
            .map(([k, t]) => pad('r', k, t, pick === k))
            .join('')}</div>
          <div><h3>${DS.PARTS.fc.items[build().fc].name}</h3>${plan.fc.map((k) => pad('f', k, k, false)).join('')}</div>
        </div>
        <p class="note">${
          Object.entries(wires)
            .map(([r, f]) => `${plan.pads[r]} → ${f}`)
            .join('、') || 'まだ1本もつながっていません。'
        }</p>
        <p class="note">${src(plan.f4 ? 'https://betaflight.com/docs/wiki/boards/current/SPEEDYBEEF405V4' : plan.two ? 'https://docs.px4.io/main/en/telemetry/crsf_telemetry.html' : 'https://docs.px4.io/main/en/assembly/quick_start_pixhawk6c.html')}</p>`;
    }
    function lines() {
      const box = $('lk-w'),
        o = box.getBoundingClientRect();
      box.firstElementChild.innerHTML = Object.entries(wires)
        .map(([r, f]) => {
          const a = box.querySelector(`[data-r="${r}"]`).getBoundingClientRect(),
            b = box.querySelector(`[data-f="${f}"]`).getBoundingClientRect(),
            x = a.right - o.left,
            y = a.top + a.height / 2 - o.top,
            X = b.left - o.left,
            Y = b.top + b.height / 2 - o.top,
            m = (x + X) / 2;
          return `<path d="M${x} ${y}C${m} ${y} ${m} ${Y} ${X} ${Y}" style="stroke:${COL[r]}"/>`;
        })
        .join('');
    }

    // 3 設定
    function vConf() {
      if (!plan.conf.length)
        return '<p>この組み合わせでは、設定する項目はありません。PPM/SBUSの端子に来た信号は、標準のPX4がそのまま読みます。</p>';
      return `<p>${plan.f4 ? 'Betaflight の設定画面と同じ項目です。' : 'PX4 の設定（QGroundControl の Parameters）と同じ項目です。'}受信機の信号を読めるように選びます。</p>
        <div class="lk-c">${plan.conf
          .map(
            (c) =>
              `<div class="part"><label for="lk-c-${c.id}">${c.name}</label><select id="lk-c-${c.id}" data-conf="${c.id}"><option value="">選んでください</option>${c.opts.map((o) => `<option ${conf[c.id] === o ? 'selected' : ''}>${o}</option>`).join('')}</select>${conf[c.id] ? `<p class="${conf[c.id] === c.ans ? 'good' : 'bad'}">${conf[c.id] === c.ans ? '合っています。' : 'このままでは信号を読めません。'}${c.why}</p>` : ''}</div>`,
          )
          .join('')}</div>`;
    }

    // 4 バインド
    function vBind() {
      const n = bind.next(),
        [c, how, t] = bind.led;
      const rx = bind.rx !== 'off',
        tx = bind.tx !== 'off';
      return `<div class="lk-2"><div class="dev"><h3>機体</h3><p class="led"><i class="${c} ${how}"></i><span>${t}</span></p>
          <button class="b" data-b="rxPower" aria-pressed="${rx}">機体の電源を${rx ? '切る' : '入れる'}</button>
          ${bind.holdName ? `<button class="b s" data-b="rxHold" aria-pressed="${bind.hold}">${bind.p === 'AFHDS2A' ? `バインドプラグを${bind.hold ? '抜く' : '挿す'}` : `${bind.holdName}を${bind.hold ? '離す' : '押したままにする'}`}</button>` : ''}</div>
        <div class="dev"><h3>プロポ</h3><p class="led"><i class="${tx ? 'green' : 'off'}"></i><span>${!tx ? '消えている' : bind.done ? '受信機とつながっている' : bind.tx === 'bind' ? '相手を探している' : bind.tx === 'reg' ? '登録の画面' : '電源が入っている'}</span></p>
          <button class="b" data-b="txPower" aria-pressed="${tx}">プロポの電源を${tx ? '切る' : '入れる'}</button>
          <button class="b s" data-b="txBtn" ${bind.bound ? 'disabled' : ''}>${bind.txLabel}</button></div></div>
        <ol id="lk-s">${bind.steps.map((s, k) => `<li class="${k < n ? 'ok' : k === n ? 'now' : ''}">${s}${k === 0 && bind.p === 'ELRS24' && n === 0 ? `<b>（${bind.offs} / 3回）</b>` : ''}</li>`).join('')}</ol>
        <p class="note">${src(DS.BIND_SRC[bind.p])}　つながるまでの時間は、このアプリで決めた長さです。</p>`;
    }

    // 5 スティック
    const sticks = (mid = '') =>
      `<div class="lk-st"><div id="lk-sl" aria-label="左スティック"><i></i></div>${mid}<div id="lk-sr" aria-label="右スティック"><i></i></div></div>`;
    const bars = () =>
      `<div id="lk-ch">${['エルロン', 'エレベーター', 'スロットル', 'ラダー', 'アーム'].map((t, k) => `<div><span>CH${k + 1} ${t}</span><meter min="1000" max="2000" value="1500"></meter><b></b></div>`).join('')}</div>`;
    function vStick() {
      return `${sticks('<p id="lk-do"></p>')}${bars()}<p class="note">受信機からフライトコントローラーに届いた値です。真ん中が1500、端が1000と2000。スロットルは、実物のプロポと同じく、離しても戻りません。${DS.TX[set.link.tx].usb ? '本物のプロポをUSBでつなぐと、その動きで確かめられます。' : ''}</p>`;
    }
    function doText() {
      const c = DS.CHECKS[chk];
      if (!c) return '全部の舵が、正しいチャンネルと向きで届いています。';
      const k = { rol: '→', pit: '↑', yaw: 'D', thr: c.low ? 'S' : 'W' }[c.fn];
      return `${chk + 1} / ${DS.CHECKS.length}　${DS.FN.JP[c.fn]}（${DS.FN.DO[c.fn]}）：${
        input.src === 'kb'
          ? `Shift と ${k} キーを押し続ける`
          : `${DS.where(c.fn, set.stick).slice(0, 6)}を${c.t}に倒す`
      }`;
    }

    // 6 電波切れ
    function vLost() {
      return `<p>プロペラを外したまま、モーターが回っているときにプロポの電源を切り、モーターが止まることを確かめます。</p>
        <ol id="lk-s"></ol>
        <div class="lk-a"><button class="b" id="lk-arm" aria-pressed="false">アームスイッチ：切</button><button class="b s" id="lk-off">プロポの電源を切る</button></div>
        <div id="lk-mo"><i></i><i></i><i></i><i></i><p id="lk-ms" role="status"></p></div>${sticks()}
        <p class="note">時間は Betaflight 4.5 の初期設定で、電波が切れて0.3秒は直前の値を保ち、そのあとスロットルを0にし、最後の受信から1.5秒で止まります。${plan.f4 ? '' : 'PX4 では動作を選べます（帰還や着陸など）。選んだとおりに動くかを、同じように確かめます。'} ${src('https://betaflight.com/docs/wiki/guides/current/Failsafe')}</p>`;
    }

    // ---- 毎フレーム ----
    function tick(now) {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - prev) / 1000 || 0);
      prev = now;
      if (i === 3) {
        const a = bind.rx + bind.tx;
        bind.tick(dt);
        if (bind.rx + bind.tx !== a) {
          keep(draw);
          if (bind.done) msg('つながりました。次からは、電源を入れるだけでつながります。');
        }
      }
      if (i < 4) return;
      const f = input.read(dt);
      // スロットルは、ばねで戻らない
      if (input.src === 'gp') thr = f.thr;
      else if (input.src === 'touch') {
        const s = DS.STICKS[set.stick].ly === 'thr' ? 'l' : 'r';
        if (input.down[s] !== null) thr = f.thr;
      } else thr = DS.clamp(thr + f.thr * dt * 1.6, -1, 1);
      f.thr = thr;
      const ch = DS.channels(f, arm.sw),
        r = input.raw(f);
      for (const s of ['l', 'r'])
        $('lk-s' + s).firstElementChild.style.transform =
          `translate(${r[s + 'x'] * 36}px,${-r[s + 'y'] * 36}px)`;
      if (i === 4) {
        [...$('lk-ch').children].forEach((d, k) => {
          d.children[1].value = ch[k];
          d.children[2].textContent = ch[k];
        });
        if (chk < DS.CHECKS.length) {
          const q = DS.checkStick(chk, ch);
          if (q.ok) {
            chk++;
            msg('');
            if (chk >= DS.CHECKS.length) keep(draw);
          } else if (q.why !== $('lk-m').textContent) msg(q.why, true);
        }
        const t = doText();
        if ($('lk-do').textContent !== t) $('lk-do').textContent = t;
      } else lost(dt, ch[2]);
    }
    function lost(dt, t) {
      arm.step(dt, t, txOn);
      const set1 = (id, v) => $(id).textContent !== v && ($(id).textContent = v);
      set1('lk-arm', 'アームスイッチ：' + (arm.sw ? '入' : '切'));
      $('lk-arm').setAttribute('aria-pressed', arm.sw);
      set1('lk-off', `プロポの電源を${txOn ? '切る' : '入れる'}`);
      for (const m of $('lk-mo').querySelectorAll('i')) {
        m.className = arm.motor ? 'on' : '';
        m.style.animationDuration = (0.9 - 0.75 * arm.motor).toFixed(1) + 's';
      }
      set1(
        'lk-ms',
        arm.say ||
          (arm.stage === 'hold'
            ? '電波が切れました。直前の値を保っています。'
            : arm.stage === 'guard'
              ? arm.armed
                ? 'スロットルを0にして、電波が戻るのを待っています。'
                : '電波が届いていません。'
              : arm.stage === 'drop'
                ? arm.dropped
                  ? 'モーターが止まりました。'
                  : '電波が届いていません。'
                : arm.armed
                  ? 'モーターが回っています。'
                  : 'モーターは止まっています。'),
      );
      const n = arm.back ? 4 : arm.dropped ? (arm.sw ? 2 : 3) : arm.spun && arm.armed ? 1 : 0;
      if (moved !== n) {
        moved = n;
        $('lk-s').innerHTML = [
          'スロットルをいちばん下にして、アームスイッチを入れる',
          'プロポの電源を切って、モーターが止まるのを待つ',
          'アームスイッチを切る',
          'プロポの電源を入れ直す',
        ]
          .map((s, k) => `<li class="${k < n ? 'ok' : k === n ? 'now' : ''}">${s}</li>`)
          .join('');
        if (n === 4) {
          set.link.ok[DS.linkKey(set.link.tx, build())] = new Date().toLocaleDateString('ja-JP');
          ctx.save();
          msg('接続できました。実物では、最後にプロペラを付けます。');
        }
        foot();
      }
    }
    // 描き直しても、押していたボタンにフォーカスを残す
    function keep(fn) {
      const a = document.activeElement,
        d = a && a.dataset ? a.dataset : {},
        k = Object.keys(d)[0],
        id = a && a.id;
      fn();
      const e = id ? $(id) : k && $('lk-b').querySelector(`[data-${k}="${d[k]}"]`);
      if (e) e.focus({ preventScroll: true });
    }

    $('lk-b').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.fix) {
        ctx.setPart('rx', d.fix);
        reset();
        draw();
      } else if (d.r) {
        delete wires[d.r];
        pick = pick === d.r ? null : d.r;
        msg('');
        keep(draw);
      } else if (d.f) {
        if (!pick) return msg('先に、受信機の端子を選びます。', true);
        if (Object.values(wires).includes(d.f))
          return msg('この端子には、もうつながっています。', true);
        const why = plan.wire(pick, d.f);
        if (why) return msg(why, true);
        wires[pick] = d.f;
        pick = null;
        msg(wired() ? '全部つながりました。' : '');
        keep(draw);
      } else if (d.b) {
        bind[d.b]();
        msg(bind.say, true);
        keep(draw);
      } else if (b.id === 'lk-arm') arm.flip(1500 + 500 * thr, txOn);
      else if (b.id === 'lk-off') txOn = !txOn;
    });
    $('lk-b').addEventListener('change', (e) => {
      const t = e.target;
      if (t.id === 'lk-tx') {
        set.link.tx = t.value;
        ctx.save();
      } else if (t.id === 'lk-rx') ctx.setPart('rx', t.value);
      else if (t.dataset.conf) conf[t.dataset.conf] = t.value;
      else return;
      if (t.id) t.dataset.conf || reset();
      keep(draw);
    });
    $('lk-p').onclick = () => go(i - 1);
    $('lk-g').onclick = () => {
      if (i < 5) return go(i + 1);
      close();
      ctx.fly();
    };
    addEventListener('resize', () => !$('link').hidden && i === 1 && lines());
    const esc = (e) => {
      if (e.key === 'Escape') close();
      // 開いている間は、Tab で後ろの画面に出ない
      if (e.key !== 'Tab') return;
      const a = [...$('link').querySelectorAll('button,select,a')].filter(
        (q) => !q.disabled && q.offsetParent,
      );
      const end = e.shiftKey ? a[0] : a[a.length - 1];
      if (document.activeElement === end) {
        e.preventDefault();
        (e.shiftKey ? a[a.length - 1] : a[0]).focus();
      }
    };
    function open() {
      from = document.activeElement && document.activeElement.id;
      reset();
      keyFn = input.on.key;
      input.on.key = null;
      $('link').hidden = false;
      addEventListener('keydown', esc);
      prev = performance.now();
      raf = requestAnimationFrame(tick);
      go(0);
    }
    function close() {
      cancelAnimationFrame(raf);
      removeEventListener('keydown', esc);
      input.on.key = keyFn;
      input.active = false;
      input.keys.clear();
      input.release();
      $('link').hidden = true;
      ctx.redraw();
      if (from && $(from)) $(from).focus({ preventScroll: true });
    }
    $('lk-x').onclick = close;
    return { open, close };
  };
})();

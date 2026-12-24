// ドローン教習場（操縦の練習）。教習の一覧、お手本、採点の結果、リプレイ。飛行画面は shared/js/flight.js
DS.flight(
  {
    key: 'drone-school-1',
    set: { assist: 2, ring: 0, rec: {}, total: 0, flights: 0, sel: 'hover' },
    list: DS.LESSONS,
    lead: '河川敷の教習場で、離陸から国家試験のコース、FPVレースまで。',
  },
  (F) => {
    const { $, set, save, esc, fit, input, snd, toast, mmss, course2 } = F,
      { clamp } = DS,
      DEMO = 3; // お手本は、いつも同じ風で飛ばす
    let rec = [], // リプレイの記録
      recT = 0,
      overT = 0,
      last = null,
      guide = null,
      mem = {}, // 自動の操縦の途中の値。mem はお手本、hm は黄色い輪
      hm = {};
    set.link = DS.fixLink(set.link);

    // ---- お手本 ----
    const demo = {
      again: () => F.start(F.L, 'demo', DEMO),
      pre() {
        const { sim, run } = F;
        if (!sim.armed && run.p.kind === 'arm' && run.t > 1) sim.arm();
      },
      sticks(dt) {
        const { sim, run } = F,
          s = DS.coach(sim, guide, mem, dt);
        return guide.off || run.over
          ? { thr: sim.mode === 'ANGLE' || sim.mode === 'ACRO' ? -1 : 0, yaw: 0, pit: 0, rol: 0 }
          : s;
      },
    };
    const isDemo = () => F.auto === demo;
    $('demo').onclick = () => F.start(F.sel, 'demo', DEMO);

    // ---- 飛んでいる間 ----
    // 黄色い輪（お手本のスティック位置）と、リプレイの記録
    function frame(dt) {
      const { sim, run, L, sticks } = F;
      F.hint =
        !F.auto &&
        set.assist > 1 &&
        guide &&
        !guide.off &&
        sim.armed &&
        !L.free &&
        !(run.p.kind === 'land' && sim.landed)
          ? DS.coach(sim, guide, hm, dt)
          : null;
      recT += dt;
      if (recT > 1 / 30) {
        recT = 0;
        if (rec.length < 20000)
          rec.push([
            sim.t,
            ...sim.p,
            ...sim.q,
            ...sim.n,
            sticks.thr,
            sticks.yaw,
            sticks.pit,
            sticks.rol,
            run.i,
          ]);
      }
    }
    // 教習が終わったら、少し見せてから結果を出す
    function over(dt) {
      if (F.run.over && (overT += dt) > (F.run.over.done ? 1.1 : 2)) finish();
    }
    function event(e) {
      const { run } = F;
      if (e.type === 'dock') {
        toast(e.d.text, 0, e.d.pts);
        snd.beep([[330, 0, 0.16]]);
      } else if (e.type === 'warn') {
        toast(e.text, 1);
        snd.beep([
          [520, 0, 0.1],
          [520, 0.14, 0.1],
        ]);
      } else if (e.type === 'step') {
        F.say();
        snd.beep([
          [880, 0, 0.1, 0.06],
          [1320, 0.08, 0.14, 0.06],
        ]);
        hm = {};
      } else if (e.type === 'gate') {
        F.say();
        snd.beep([
          [1050, 0, 0.08],
          [1570, 0.06, 0.16],
        ]);
      } else if (e.type === 'over') {
        const o = run.over;
        if (o.done)
          snd.beep(
            o.pass
              ? [
                  [784, 0, 0.14],
                  [988, 0.12, 0.14],
                  [1318, 0.24, 0.32],
                ]
              : [
                  [440, 0, 0.2],
                  [392, 0.2, 0.3],
                ],
          );
        else {
          snd.thud();
          toast(`終了：${o.why}`, 1);
        }
      }
    }

    let whyK = '',
      whyT = 0;
    function whyNot(dt) {
      // うまく進まない理由が2.5秒続いたら、指示の下に出す
      const w = F.st === 'fly' && !F.auto && set.assist > 0 && !F.run.over ? DS.why(F.run) : '',
        k = w.replace(/^[\d.]+/, '');
      if (k !== whyK) {
        whyK = k;
        whyT = 0;
      } else whyT += dt;
      const t = w && whyT > 2.5 ? DS.fillHow(w, set.stick, input.by) : '';
      if ($('fix').textContent !== t) {
        $('fix').textContent = t;
        $('card').classList.toggle('fx', !!t);
      }
    }

    // ---- 結果 ----
    const stamp = (ok, d) =>
      `<svg viewBox="0 0 100 100" role="img" aria-label="${ok ? '合格' : ''}" style="transform:rotate(-9deg);color:var(--shu)"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="50" y="${d ? 53 : 60}" text-anchor="middle" font-size="${d ? 27 : 30}" font-weight="700" fill="currentColor">合格</text>${d ? `<text x="50" y="72" text-anchor="middle" font-size="14" fill="currentColor">${esc(d)}</text>` : ''}</svg>`;
    const day = () => {
      const d = new Date();
      return `${d.getMonth() + 1}/${d.getDate()}`;
    };
    function finish() {
      const { run, L, sim } = F,
        o = run.over,
        demo = isDemo();
      F.st = 'result';
      snd.quiet();
      input.active = false;
      input.release();
      last = { rec, run, L, sim, craft: sim.craft };
      set.total += demo ? 0 : run.t;
      if (!demo) set.flights++;
      const b = (set.rec[L.id] = set.rec[L.id] || { best: 0, n: 0 });
      let news = '';
      if (!demo) {
        b.n++;
        if (o.done && o.pts > b.best) {
          if (b.best) news = `自己最高（前回まで${b.best}点）`;
          b.best = o.pts;
        }
        if (o.done && L.race && (!b.time || run.note.time < b.time)) {
          if (b.time) news = `自己ベスト（前回まで${b.time.toFixed(1)}秒）`;
          b.time = run.note.time;
        }
        if (o.pass && !b.pass) b.pass = day();
      }
      save();
      const S = rec.map((r) => ({ thr: r[12], yaw: r[13], pit: r[14], rol: r[15] })),
        rv = DS.review(run, S),
        m = rv.m;
      $('hud').hidden = true;
      $('res').hidden = false;
      $('rn').textContent = (demo ? 'お手本　' : '') + L.name;
      $('rw').textContent = o.done
        ? o.pass
          ? news ||
            (demo
              ? 'このスティックの動きをまねして飛んでみましょう。'
              : `合格です（基準は${L.race ? '2周の完走' : (L.pass || 70) + '点以上'}）。`)
          : `合格まであと${(L.pass || 70) - o.pts}点です。`
        : `途中で終了：${o.why}`;
      $('pt').innerHTML =
        L.race && o.done
          ? `${run.note.time.toFixed(1)}<small>秒</small>`
          : `${o.pts}<small>点</small>`;
      $('rs').innerHTML = o.pass && !demo ? stamp(1, day()) : '';
      $('tips').innerHTML = rv.tips
        .map((t) => `<li>${esc(DS.fillHow(t, set.stick, input.by))}</li>`)
        .join('');
      $('ded').innerHTML = run.ded.length
        ? run.ded
            .slice(0, 14)
            .map(
              (d) =>
                `<li><b>${d.pts ? '−' + d.pts : '終了'}</b><span>${esc(d.name)}：${esc(d.text)}</span><i>${mmss(d.t)}</i></li>`,
            )
            .join('')
        : '<li><b>0</b><span>減点はありません</span><i></i></li>';
      const rows = [['飛行時間', mmss(run.t)]];
      if (m.off) rows.push(['経路からのずれ（平均的な幅）', m.off.toFixed(2) + ' m']);
      if (m.hover) rows.push(['ホバリングのずれ', m.hover.toFixed(2) + ' m']);
      if (m.alt) rows.push(['高度のずれ', m.alt.toFixed(2) + ' m']);
      if (run.note.land !== undefined)
        rows.push(['着陸の中心からのずれ', run.note.land.toFixed(2) + ' m']);
      if (sim.c.ph) {
        const k = sim.peak;
        rows.push(['使った電池', `${Math.round((1 - sim.soc) * sim.c.ph.Ah * 1000)} mAh`]);
        rows.push(['いちばん大きかった電流', k.A.toFixed(0) + ' A']);
        rows.push(['いちばん低かった電圧', k.V.toFixed(1) + ' V']);
      }
      if (run.note.spin) rows.push(['1回転の時間', run.note.spin.toFixed(1) + ' 秒']);
      if (m.max) rows.push(['いちばん速かった速度', m.max.toFixed(1) + ' m/s']);
      if (m.smooth) rows.push(['操作のなめらかさ', m.smooth + ' / 100']);
      $('nums').innerHTML = rows
        .map((r) => `<tr><th scope="row">${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`)
        .join('');
      const i = DS.LESSONS.indexOf(L),
        nx = DS.LESSONS[i + 1];
      $('r-re').textContent = demo ? '自分で飛ばす' : 'もう一度飛ばす';
      $('r-nx').hidden = !nx || demo;
      $('r-nx').onclick = () => {
        F.sel = nx;
        F.menu();
      };
      $('r-rp').hidden = rec.length < 20;
      charts();
      $('res').firstElementChild.scrollTop = 0;
      $('r-re').focus({ preventScroll: true });
    }
    function charts() {
      const { L } = last,
        ink = getComputedStyle($('res').firstElementChild).color,
        dark =
          (matchMedia('(prefers-color-scheme:dark)').matches &&
            document.documentElement.dataset.theme !== 'light') ||
          document.documentElement.dataset.theme === 'dark',
        grid = dark ? '#36496c' : '#a9c0de',
        bg = dark ? '#1a2740' : '#eef4fb',
        C = L.course || {},
        log = last.run.log;
      const c = $('c1'),
        w = c.clientWidth || 400,
        h = Math.round(w * 0.62),
        x = fit(c, w, h);
      c.style.height = h + 'px';
      x.fillStyle = bg;
      x.fillRect(0, 0, w, h);
      if (!log.length) return;
      let x0 = Math.min(...log.map((r) => r[1])),
        x1 = Math.max(...log.map((r) => r[1])),
        z0 = Math.min(...log.map((r) => r[3])),
        z1 = Math.max(...log.map((r) => r[3]));
      for (const p of [
        ...(C.line || []),
        ...(C.circles || []).flatMap((q) => [
          [q[0] - q[2], q[1] - q[2]],
          [q[0] + q[2], q[1] + q[2]],
        ]),
        [L.pilot.x, L.pilot.z],
      ]) {
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        z0 = Math.min(z0, p[1]);
        z1 = Math.max(z1, p[1]);
      }
      if (C.orbit) {
        const t = DS.TOWER;
        x0 = Math.min(x0, t.x - t.R);
        x1 = Math.max(x1, t.x + t.R);
        z0 = Math.min(z0, t.z - t.R);
        z1 = Math.max(z1, t.z + t.R);
      }
      const sc = Math.min((w - 40) / Math.max(4, x1 - x0), (h - 36) / Math.max(4, z1 - z0)),
        X = (v) => w / 2 + (v - (x0 + x1) / 2) * sc,
        Z = (v) => h / 2 + (v - (z0 + z1) / 2) * sc;
      course2(x, X, Z, sc, grid);
      x.fillStyle = ink;
      x.beginPath();
      x.arc(X(L.pilot.x), Z(L.pilot.z), 4, 0, 7);
      x.fill();
      x.font = '13px "BIZ UDPGothic",sans-serif';
      x.textAlign = X(L.pilot.x) > w - 60 ? 'right' : 'left';
      x.fillText('操縦者', X(L.pilot.x) + (x.textAlign === 'right' ? -8 : 8), Z(L.pilot.z) + 4);
      x.lineCap = 'round';
      x.lineWidth = 2.6;
      for (let i = 1; i < log.length; i++) {
        const a = log[i - 1],
          b = log[i],
          k = clamp(b[7] / 1.5, 0, 1);
        x.strokeStyle = k > 0.55 ? '#d63d14' : k > 0.28 ? '#d99100' : dark ? '#8fc0ff' : '#1f5fb4';
        x.beginPath();
        x.moveTo(X(a[1]), Z(a[3]));
        x.lineTo(X(b[1]), Z(b[3]));
        x.stroke();
      }
      for (const d of last.run.ded) {
        x.fillStyle = '#d63d14';
        x.strokeStyle = '#fff';
        x.lineWidth = 2;
        x.beginPath();
        x.arc(X(d.x), Z(d.z), 6, 0, 7);
        x.fill();
        x.stroke();
      }
      const c2 = $('c2'),
        w2 = c2.clientWidth || 400,
        h2 = 128,
        y = fit(c2, w2, h2);
      c2.style.height = h2 + 'px';
      y.fillStyle = bg;
      y.fillRect(0, 0, w2, h2);
      const tm = Math.max(1, last.run.t),
        am = Math.max(2, ...log.map((r) => r[2])) * 1.15,
        vm = Math.max(1.5, ...log.map((r) => r[5])) * 1.15,
        X2 = (t) => 34 + (t / tm) * (w2 - 44),
        mid = h2 / 2;
      y.font = '13px "BIZ UDPGothic",sans-serif';
      y.fillStyle = ink;
      y.textBaseline = 'middle';
      y.fillText('高度', 4, 12);
      y.fillText('速度', 4, mid + 12);
      y.strokeStyle = grid;
      y.lineWidth = 1;
      for (const q of [mid - 4, h2 - 5]) {
        y.beginPath();
        y.moveTo(34, q);
        y.lineTo(w2 - 8, q);
        y.stroke();
      }
      const plot = (f, col, base, mx, dash) => {
        y.strokeStyle = col;
        y.lineWidth = dash ? 1.5 : 2;
        y.setLineDash(dash || []);
        y.beginPath();
        let on = 0;
        log.forEach((r) => {
          const v = f(r);
          if (v === null) {
            on = 0;
            return;
          }
          const a = X2(r[0]),
            b = base - (v / mx) * (mid - 12);
          on ? y.lineTo(a, b) : y.moveTo(a, b);
          on = 1;
        });
        y.stroke();
        y.setLineDash([]);
      };
      plot((r) => r[8], '#d99100', mid - 4, am, [5, 4]);
      plot((r) => r[2], dark ? '#8fc0ff' : '#1f5fb4', mid - 4, am);
      plot((r) => r[5], '#d63d14', h2 - 5, vm);
    }

    // ---- リプレイ ----
    let rpT = 0,
      rpEnd = 1,
      rpPlay = true,
      rpV = 1;
    function replay() {
      if (!last) return;
      F.st = 'replay';
      F.L = last.L;
      F.sim = last.sim;
      F.run = last.run;
      rec = last.rec;
      F.show(last.craft);
      rpT = 0;
      rpEnd = rec[rec.length - 1][0];
      rpPlay = true;
      rpV = 1;
      $('rpx').textContent = '1倍';
      $('rpp').textContent = '一時停止';
      $('res').hidden = true;
      F.openHud();
      $('rp').hidden = false;
      $('go').hidden = true;
      $('hn').textContent = 'リプレイ　' + last.L.name;
      $('hs').textContent = '';
      $('how').textContent = '';
      F.trail = [];
      F.hint = null;
      F.labels();
    }
    function play(dt) {
      if (F.st !== 'replay') return false;
      if (rpPlay) {
        rpT += dt * rpV;
        if (rpT >= rpEnd) {
          rpT = rpEnd;
          rpPlay = false;
          $('rpp').textContent = '再生';
        }
        $('rps').value = (rpT / rpEnd) * 1000;
      }
      seek(rpT);
      return true;
    }
    function seek(t) {
      const { sim, run } = F;
      let lo = 0,
        hi = rec.length - 2;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        rec[m][0] <= t ? (lo = m) : (hi = m - 1);
      }
      const a = rec[lo],
        b = rec[lo + 1],
        d = b[0] - a[0] || 1,
        k = clamp((t - a[0]) / d, 0, 1),
        l = (i) => a[i] + (b[i] - a[i]) * k;
      sim.p = [l(1), l(2), l(3)];
      const s = a[4] * b[4] + a[5] * b[5] + a[6] * b[6] + a[7] * b[7] < 0 ? -1 : 1;
      let q = [4, 5, 6, 7].map((i) => a[i] * (1 - k) + s * b[i] * k),
        n = Math.hypot(...q);
      sim.q = q.map((v) => v / n);
      sim.n = [l(8), l(9), l(10), l(11)];
      sim.v = [1, 2, 3].map((i) => (b[i] - a[i]) / d);
      sim.armed = Math.max(...sim.n) > 0.08;
      F.sticks = { thr: l(12), yaw: l(13), pit: l(14), rol: l(15) };
      const p = run.phases[Math.min(a[16], run.phases.length - 1)];
      if ($('say').textContent !== p.say) $('say').textContent = p.say;
      $('bar').firstElementChild.style.width = (t / rpEnd) * 100 + '%';
      $('hs').textContent = `${mmss(t)} / ${mmss(rpEnd)}`;
      F.trail = rec.slice(Math.max(0, lo - 880), lo + 1).map((r) => [r[1], r[2], r[3]]);
    }

    // ---- 一覧と設定 ----
    function list() {
      const { rec } = set,
        done = DS.LESSONS.filter((l) => rec[l.id] && rec[l.id].pass).length,
        all = DS.LESSONS.filter((l) => !l.free).length,
        h = Math.floor(set.total / 3600),
        mi = Math.floor((set.total % 3600) / 60);
      $('log').innerHTML =
        `<div><b>${h}時間${String(mi).padStart(2, '0')}分</b>総飛行時間</div><div><b>${set.flights}回</b>飛行回数</div><div><b>${done} / ${all}</b>合格した教習</div>`;
      $('rows').innerHTML = Object.entries(DS.CHAPTERS)
        .map(
          ([c, n]) =>
            `<h2>${n}</h2>` +
            DS.LESSONS.filter((l) => l.ch === c)
              .map((l) => {
                const r = rec[l.id] || {};
                return `<button class="row" data-id="${l.id}" aria-pressed="${l === F.sel}"><b>${l.name}</b><i>${l.free ? '' : l.race && r.time ? r.time.toFixed(1) + '<small>秒</small>' : r.best ? r.best + '<small>点</small>' : r.n ? '0<small>点</small>' : ''}</i>${r.pass ? `<span class="st">${stamp(1, r.pass)}</span>` : l.free ? '<span></span>' : '<span class="no" aria-label="未合格"></span>'}</button>`;
              })
              .join(''),
        )
        .join('');
    }

    // 部品で組んだ機体の受信機と、プロポを接続する練習
    const link = DS.linkSheet({
      set,
      input,
      save,
      setPart: F.setPart,
      redraw: F.redraw,
      fly: () => F.start(F.sel),
    });
    $('det').addEventListener('click', (e) => e.target.id === 'link-go' && link.open());
    $('det').addEventListener('change', (e) => {
      if (e.target.id !== 'link-tx') return;
      set.link.tx = e.target.value;
      save();
      F.redraw();
      $('link-tx').focus({ preventScroll: true });
    });

    // スマホをコントローラーにする
    const phone = DS.phonePad(F, { now: () => F.auto && 'お手本：' + F.L.name });

    // ---- 結果とリプレイのボタン ----
    $('r-re').onclick = () => F.start(last.L);
    $('r-ex').onclick = F.menu;
    $('r-rp').onclick = replay;
    $('rpe').onclick = () => {
      $('hud').hidden = true;
      $('res').hidden = false;
      F.st = 'result';
      input.active = false;
      snd.quiet();
      charts();
    };
    $('rpp').onclick = () => {
      if (!rpPlay && rpT >= rpEnd) rpT = 0;
      rpPlay = !rpPlay;
      $('rpp').textContent = rpPlay ? '一時停止' : '再生';
    };
    $('rpx').onclick = () => {
      rpV = rpV === 1 ? 2 : rpV === 2 ? 0.5 : 1;
      $('rpx').textContent = rpV === 0.5 ? '半分' : rpV + '倍';
    };
    $('rps').oninput = (e) => {
      rpT = (e.target.value / 1000) * rpEnd;
      rpPlay = false;
      $('rpp').textContent = '再生';
    };
    $('p-re').onclick = () => (F.st === 'replay' ? (F.pause(false), replay()) : F.again());

    return {
      run: (l, sim, seed) => new DS.Run(l, sim, seed),
      list,
      cond: (l) => [
        ['合格', l.free ? '採点なし' : l.race ? '2周を完走' : `${l.pass || 70}点以上`],
        ['制限時間', l.limit ? `${Math.round(l.limit / 60)}分` : 'なし'],
      ],
      opts: (l) => [
        F.opt.stick(),
        F.opt.craft(l),
        set.craft === 'custom' ? DS.linkPanel(set) : '',
        F.seg(
          'assist',
          '補助',
          [
            [2, '多い'],
            [1, '少し'],
            [0, 'なし'],
          ],
          [
            '線とパイロンだけで飛びます（試験と同じ見え方）。',
            '区画の色、目標の輪、機体の真下の印を出します。',
            '「少し」に加えて、お手本のスティック位置を黄色の輪で示します。',
          ][set.assist],
        ),
        F.opt.vol(),
        F.opt.speed(l),
        F.opt.wind(),
        F.opt.mode(l),
        F.opt.sky(),
      ],
      detail: (l) => ($('demo').hidden = !!l.free),
      boot: () => ($('demo').disabled = false),
      begin(l, how) {
        mem = {};
        hm = {};
        rec = [];
        recT = overT = 0;
        $('res').hidden = $('rp').hidden = true;
        $('inst').hidden = false;
        if (how !== 'demo') return;
        F.auto = demo;
        $('hn').textContent = 'お手本　' + l.name;
        $('card').className = 'demo';
      },
      ready(l) {
        if (!F.auto && set.assist > 1 && !l.free && set.ring < 3) {
          set.ring++;
          toast('黄色い輪はお手本です。白い丸を輪に重ねるように倒します');
        }
        if (F.auto) toast('自動で操縦します。スティックの動きに注目してください');
        else if (input.src === 'kb' && !set.flights)
          toast('キーボードでも飛べますが、ゲームパッドか送信機の方が練習になります');
      },
      idle: () => ($('res').hidden = true),
      each: () => (guide = F.run.p.guide(F.run)),
      play,
      frame,
      event,
      after: over,
      score: () => {
        const { run, L } = F;
        return L.race
          ? `${(run.note.time || 0).toFixed(1)}秒　${Math.min(2, (run.p.lap || 0) + 1)}周目`
          : `${run.pts}点　${mmss(Math.max(0, L.limit - run.t))}`;
      },
      hud: whyNot,
      toggle: () => $('rpp').click(),
      button: (i) => i === 0 && $('r-re').click(),
      resize() {
        if (F.st !== 'result') return;
        charts();
        F.render();
      },
      dbg: { replay, phone },
    };
  },
);

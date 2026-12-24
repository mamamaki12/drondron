// 画面・カメラ・計器・結果・リプレイ
(function () {
  const DS = window.DS,
    { clamp, wrap, D2R } = DS,
    $ = (id) => document.getElementById(id),
    PI = Math.PI,
    DT = 1 / 500;
  if (!window.THREE) return;
  const T = THREE,
    coarse = matchMedia('(pointer:coarse)').matches,
    still = matchMedia('(prefers-reduced-motion:reduce)').matches,
    // スマホの大きさ。表示を減らす（style.css の「スマホの飛行画面」と同じ条件）
    lite = matchMedia('(max-height: 500px), (max-width: 720px) and (orientation: portrait)');
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );

  // ---- 保存 ----
  const KEY = 'drone-school-1';
  const set = {
    stick: 2,
    craft: 'cam',
    speed: '',
    wind: '',
    mode: '',
    sky: 'day',
    assist: 2,
    vol: null,
    ring: 0,
    voice: false,
    curve: 0.2,
    zoom: 0.7,
    q: '',
    pip: 'zoom',
    sub: 'map',
    rc: {},
    rec: {},
    total: 0,
    flights: 0,
    sel: 'hover',
  };
  try {
    Object.assign(set, JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch (e) {}
  if (set.vol === null) set.vol = set.sound === false ? 0 : 2;
  delete set.sound;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(set));
    } catch (e) {}
  };
  set.build = DS.fixBuild(set.build);
  set.link = DS.fixLink(set.link);
  if (!DS.setBuild(set.build).ok) DS.setBuild((set.build = DS.startSet(set.build.frame)));
  if (!DS.CRAFTS[set.craft]) set.craft = 'cam';
  let sel = DS.lesson(set.sel) || DS.LESSONS[0];

  // ---- 3D ----
  const Q = {
    L: { shadow: 1024, tree: 70, grass: 0, dpr: 1 },
    M: { shadow: 2048, tree: 130, grass: 5000, dpr: 1.5 },
    H: { shadow: 2048, tree: 190, grass: 12000, dpr: 2 },
  }[set.q || (coarse ? 'M' : 'H')];
  let gl;
  try {
    gl = new T.WebGLRenderer({
      canvas: $('gl'),
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    $('err').hidden = false;
    $('err').textContent =
      'このブラウザでは3D表示を使えません。ChromeかSafariの新しい版で開いてください。';
    return;
  }
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = T.PCFSoftShadowMap;
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.autoClear = false;
  let dpr = Math.min(devicePixelRatio || 1, Q.dpr);
  const cam = new T.PerspectiveCamera(45, 1, 0.06, 2600),
    cam2 = new T.PerspectiveCamera(20, 4 / 3, 0.06, 2600);
  let W = 1,
    H = 1;
  const size = () => {
    W = innerWidth - (editor.docked ? $('code').offsetWidth : 0);
    H = innerHeight;
    gl.setPixelRatio(dpr);
    gl.setSize(W, H, false);
    stickSize();
  };
  const editor = new DS.Editor(set, save, {
    run: () => start(L, false, true),
    stop: () => progEnd('プログラムを止めました'),
    resize: () => {
      if (!world) return;
      size();
      labels();
    },
  });
  const input = new DS.Input(set),
    snd = new DS.Sound();
  snd.level(set.vol);
  for (const k of ['pointerup', 'touchend', 'keydown'])
    addEventListener(k, () => st !== 'menu' && snd.wake(), { capture: true, passive: true });

  const vision = new DS.Vision();
  let world,
    targets = null, // カメラで見つける的
    craftG = {},
    drone = null,
    arrow;
  const show = (k) => {
    if (!craftG[k]) {
      craftG[k] = DS.buildDrone(k);
      world.scene.add(craftG[k]);
    }
    for (const q in craftG) craftG[q].visible = q === k;
    drone = craftG[k];
    drone.add(arrow);
  };

  // 部品を替えたら、3Dの機体を作り直す
  const dropCustom = () => {
    if (!craftG.custom) return;
    if (arrow.parent === craftG.custom) craftG.custom.remove(arrow);
    DS.dropDrone(craftG.custom);
    delete craftG.custom;
  };

  // ---- 飛行の状態 ----
  let st = 'menu',
    L = sel,
    sim,
    run = null,
    prog = null, // 実行中のプログラム
    rest = null, // 実行を始めたときのスティックの位置
    caught = true, // 手動に代わったあと、スロットルを受け取ったか
    demo = false,
    paused = false,
    acc = 0,
    sub = 0,
    mem = {},
    hm = {},
    sticks = { thr: 0, yaw: 0, pit: 0, rol: 0 },
    hint = null,
    rec = [],
    recT = 0,
    trail = [],
    view = 'los',
    gimbal = -5,
    endT = 0,
    last = null,
    csc = 0,
    warned = {},
    guide = null,
    seed = 1;
  const VIEWS = { los: '目視', chase: '追従', fpv: '機体カメラ', top: '真上' },
    PIPS = { zoom: '拡大', cam: '機体カメラ', off: 'なし' },
    SUBS = { map: '地図', mot: 'モーター', ...PIPS }; // スマホでは、地図と小窓のどれか1つだけを出す
  const subOf = () => (set.sub === 'mot' && !L.prog ? 'map' : set.sub); // モーターの出力は、プログラム飛行だけ
  const mkSim = (craft, wind, l) => {
    const s = new DS.Sim(craft, {
      wind,
      windDir: (seed * 2.399) % (2 * PI),
      seed,
      boxes: l.vision ? world.boxes.concat(DS.targetBoxes()) : world.boxes,
      cyls: world.cyls,
      h: DS.terrain.h,
      water: DS.terrain.water,
    });
    s.hoverCenter = true;
    const p = l.start || { x: 0, z: 0, yaw: 0 };
    s.reset(p.x, p.z, p.yaw);
    s.floorY = 0;
    return s;
  };
  const modeOf = (l) => (l.exam || l.prog || !set.mode ? l.mode : set.mode),
    craftOf = (l) => (l.craft && !DS.CRAFTS[set.craft].fpv ? l.craft : set.craft),
    speedOf = (l) => (!l.prog && set.speed) || l.speed || 'C',
    windOf = (l) => (set.wind === '' ? l.wind || 0 : +set.wind);

  // メニューで、機体を見る向き。az は横回り、el は上下（ラジアン）
  const TURN = { top: [0.5, 1.5], side: [PI / 2 - 0.5, 0], under: [0.5, -1.5] };
  const orbit = { az: 0.5, el: 0.1, to: null, auto: true };
  const lamp = new T.DirectionalLight('#fff', 0); // 下から見たとき、機体が黒くつぶれないように照らす
  const menuFar = () =>
    sim.c.size ? 4.4 * sim.c.size : { cam: 1.02, fpv: 0.66 }[sim.craft] || 0.68;
  let menuY = 1.5; // 真下から見ても地面に入らない高さ
  function menuSim() {
    L = sel;
    seed = 5;
    const k = craftOf(sel);
    sim = mkSim(k, Math.max(1, Math.min(windOf(sel), 5)), { start: { x: 0, z: 0, yaw: -0.5 } });
    sim.mode = 'GPS';
    sim.arm();
    menuY = Math.max(1.5, menuFar() + 0.5);
    sim.p[1] = menuY + 0.05;
    sim.landed = false;
    sim.altSp = menuY + 0.05;
    sim.n = [sim.hov, sim.hov, sim.hov, sim.hov];
    show(k);
    run = null;
    trail = [];
  }
  function start(l, asDemo, asProg) {
    // 弱めたモーターは、プログラム飛行を続ける間だけ残す。ほかの教習には持ち込まない
    const eff = st === 'fly' && l === L && l.prog ? sim.eff : null;
    L = l;
    if (prog) progEnd('');
    demo = !!asDemo;
    seed = demo ? 3 : (Date.now() % 9973) + 1;
    const k = craftOf(l);
    sim = mkSim(k, windOf(l), l);
    sim.mode = modeOf(l);
    sim.speed = speedOf(l);
    if (eff) sim.eff = eff;
    show(k);
    run = new DS.Run(l, sim, seed);
    mem = {};
    hm = {};
    rec = [];
    trail = [];
    acc = sub = recT = endT = csc = 0;
    warned = {};
    paused = false;
    caught = true;
    st = 'fly';
    hint = null;
    look.set(sim.p[0], 1, sim.p[2]);
    cp.set(0, 0, 0);
    view = l.cam || (!asProg && (view === 'fpv' || view === 'top') ? 'los' : view);
    gimbal = l.id === 'orbit' ? 0 : -8;
    world.course(l, set.assist > 0 || l.exam);
    vision.clear();
    if (l.vision) {
      vision.load();
      if (!targets) world.scene.add((targets = DS.buildTargets()));
    }
    if (targets) targets.visible = !!l.vision;
    $('menu').hidden = $('res').hidden = $('pause').hidden = true;
    $('hud').hidden = false;
    $('rp').hidden = true;
    $('inst').hidden = false;
    input.active = true;
    input.keys.clear();
    document.activeElement && document.activeElement.blur();
    $('msg').innerHTML = '';
    $('hn').textContent = (demo ? 'お手本　' : '') + l.name;
    $('card').className = demo ? 'demo' : '';
    say(true);
    labels();
    snd.start();
    world.guideOff && world.guideOff();
    if (!demo && set.assist > 1 && !l.free && set.ring < 3) {
      set.ring++;
      toast('黄色い輪はお手本です。白い丸を輪に重ねるように倒します');
    }
    if (l.prog) {
      if (asProg) progStart();
      else editor.open(true);
    } else if (demo) toast('自動で操縦します。スティックの動きに注目してください');
    else if (input.src === 'kb' && !set.flights)
      toast('キーボードでも飛べますが、ゲームパッドか送信機の方が練習になります');
  }
  function progStart() {
    editor.start();
    rest = null;
    prog = new DS.Program(set.code, sim);
    if (prog.over) return progEnd();
    if (!editor.docked) editor.open(false);
    labels();
  }
  // プログラムの終わり。飛んでいれば、そのまま手動の操縦に移る（GPS なので、手を離すと止まる）
  function progEnd(why) {
    const p = prog,
      o = p.over || {},
      air = sim.armed && !sim.landed;
    prog = null;
    sim.release();
    caught = !(air && input.springless);
    sticks = { thr: 0, yaw: 0, pit: 0, rol: 0 };
    run.p.aim = null;
    const head = why ?? (o.error ? `${o.line}行目：${o.error}` : 'プログラムが終わりました');
    editor.end(p, head);
    run.p.say = head;
    run.p.how = air
      ? caught
        ? 'まだ飛んでいます。ここからは自分で操縦できます。'
        : 'まだ飛んでいます。スロットルを真ん中に合わせると、上下も操縦できます。'
      : o.error
        ? 'プログラムを直して、もう一度実行します。'
        : '';
    run.p.alert = !!o.error;
    say();
    labels();
  }
  function menu() {
    if (prog) progEnd('');
    editor.open(false);
    st = 'menu';
    demo = false;
    vision.clear();
    if (targets) targets.visible = false;
    $('menu').hidden = false;
    $('hud').hidden = $('res').hidden = $('pause').hidden = true;
    input.active = false;
    input.release();
    snd.quiet();
    try {
      speechSynthesis.cancel();
    } catch (e) {}
    world.course(sel, true);
    menuSim();
    list();
    detail();
  }
  const pause = (v) => {
    if (st !== 'fly' && st !== 'replay') return;
    paused = v;
    $('pause').hidden = !v;
    $('tune').hidden = true;
    if (v) {
      snd.quiet();
      sndName();
      $('p-go').focus();
    } else {
      input.keys.clear();
      snd.start();
    }
  };
  // モーターを1つずつ弱める画面。プログラム飛行だけで使う
  const tune = () => {
    pause(true);
    $('pause').hidden = true;
    $('tune').hidden = false;
    tuneShow();
    $('tu-go').focus({ preventScroll: true });
  };
  const tuneShow = () =>
    DS.MOTORS.forEach((m, k) => {
      const v = Math.round(sim.eff[m.i] * 100);
      $('tu-' + k).value = v;
      $('tv-' + k).textContent = v ? v + '%' : '停止';
    });
  $('tu-m').innerHTML = DS.MOTORS.map(
    (m, k) =>
      `<label><span>${m.name}<b id="tv-${k}"></b></span><input type="range" id="tu-${k}" min="0" max="100" step="5" /></label>`,
  ).join('');
  $('tu-m').oninput = (e) => {
    sim.eff[DS.MOTORS[+e.target.id.slice(3)].i] = e.target.value / 100;
    tuneShow();
  };
  // 矢印キーは操縦に使うので、つまみの上では操縦に渡さない
  $('tu-m').onkeydown = (e) => e.key.startsWith('Arrow') && e.stopPropagation();
  $('tu-all').onclick = () => {
    sim.eff.fill(1);
    tuneShow();
  };
  $('tu-go').onclick = () => pause(false);
  $('mot').onclick = $('p-mot').onclick = tune;
  // 4つの出力。機体を上から見た並びで、プログラム飛行のときだけ出す
  $('mot').innerHTML =
    '<em>モーター %（押すと調整）</em>' +
    DS.MOTORS.map(
      (m) => `<span><small>${m.name}</small><b></b><q></q><i><u></u><s></s></i></span>`,
    ).join('');
  const motCells = [...$('mot').querySelectorAll('span')].map((e) => ({
    e,
    n: e.querySelector('b'),
    bar: e.querySelector('u'),
    want: e.querySelector('s'),
    eff: e.querySelector('q'),
  }));
  function motDraw() {
    if ($('mot').hidden) return;
    const o = sim.output;
    DS.MOTORS.forEach((m, k) => {
      const c = motCells[k],
        v = Math.round(clamp(o[m.i], 0, 1) * 100),
        e = Math.round(sim.eff[m.i] * 100),
        weak = e < 100,
        eff = weak ? (e ? `弱${e}%` : '停止') : '';
      if (c.n.textContent !== String(v)) c.n.textContent = v;
      if (c.eff.textContent !== eff) c.eff.textContent = eff;
      c.bar.style.width = v + '%';
      c.want.style.left = clamp(sim.want[m.i], 0, 1) * 100 + '%';
      c.e.classList.toggle('weak', weak);
    });
  }
  const VOL = ['なし', '小', '中', '大'],
    sndName = () => {
      $('p-snd').textContent = '音：' + VOL[set.vol];
    },
    setVol = (v) => {
      set.vol = v;
      snd.level(v);
      save();
      if (v) {
        snd.start();
        snd.beep([
          [784, 0, 0.12],
          [1046, 0.12, 0.2],
        ]);
      } else snd.quiet();
    };

  // ---- 1コマ分の計算 ----
  function arm() {
    if (demo || prog || st !== 'fly' || !sim) return;
    if (!sim.armed) {
      if (sim.crashed) return;
      if ((sim.mode === 'ANGLE' || sim.mode === 'ACRO') && input.springless && sticks.thr > -0.8)
        return toast('スロットルをいちばん下にしてから始動します', 1);
      snd.start();
      sim.arm();
      snd.beep([
        [660, 0, 0.09],
        [990, 0.1, 0.12],
      ]);
    } else if (sim.contact || sim.landed) sim.disarm();
  }
  function advance(dt) {
    if (st === 'menu') {
      for (let i = 0, n = Math.min(25, Math.round(dt / DT)); i < n; i++)
        sim.step(DT, DS.coach(sim, { x: 0, y: menuY, z: 0, yaw: -0.5, v: 0.6 }, mem, DT));
      sim.soc = 1;
      sim.events.length = 0;
      return;
    }
    if (st === 'replay') {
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
      return;
    }
    if (prog) {
      // 実行中にスティックを動かしたら、すぐ手動に代わる（実機の送信機と同じ）
      const now = input.read(dt);
      rest = rest || now;
      if (Object.keys(now).some((k) => Math.abs(now[k] - rest[k]) > 0.2))
        progEnd('手動の操縦に代わりました');
    }
    if (!prog && !demo) {
      sticks = input.read(dt);
      // ばねで戻らないスロットルは、真ん中を通るまで受け取らない。代わった瞬間に急降下しないため
      if (!caught && Math.abs(sticks.thr) < 0.12) caught = true;
      if (!caught) sticks.thr = 0;
      sim.hoverCenter = !input.springless;
      const r = input.raw(sticks);
      csc = r.lx > 0.7 && r.ly < -0.7 && r.rx < -0.7 && r.ry < -0.7 ? csc + dt : 0;
      if (csc > 0.5 && !sim.armed) {
        arm();
        csc = -1;
      }
    } else if (!sim.armed && run.p.kind === 'arm' && run.t > 1) {
      sim.arm();
    }
    acc += dt;
    let n = 0;
    while (acc >= DT && n++ < 60) {
      acc -= DT;
      if (sub % 10 === 0) guide = run.p.guide(run);
      let s = sticks;
      if (prog && sub % 10 === 0) {
        prog.tick(DT * 10);
        if (prog.over) progEnd();
      }
      if (prog) {
        run.p.aim = prog.vel || sim.direct || !prog.tg ? null : prog.tg;
        s = sticks = prog.sticks(DT);
      } else if (demo) {
        s = DS.coach(sim, guide, mem, DT);
        if (guide.off || run.over)
          s = { thr: sim.mode === 'ANGLE' || sim.mode === 'ACRO' ? -1 : 0, yaw: 0, pit: 0, rol: 0 };
        sticks = s;
      } else if (!sim.armed && !run.over && run.i === 0) s = { thr: -1, yaw: 0, pit: 0, rol: 0 };
      if (!demo && sim.mode !== 'GPS' && sim.mode !== 'ATTI' && sim.armed && !sim.hoverCenter && 0)
        s = sticks;
      sim.step(DT, s);
      if (++sub % 10 === 0) {
        run.update(0.02);
        if (run.over) sim.events.length = 0;
      }
    }
    if (!demo && set.assist > 1 && guide && !guide.off && sim.armed && !L.free) {
      hint = DS.coach(sim, guide, hm, dt);
      if (run.p.kind === 'land' && sim.landed) hint = null;
    } else hint = null;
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
    for (const e of run.ev.splice(0)) event(e);
    if (L.free) {
      if (sim.agl > 150 && !warned.h) {
        warned.h = 1;
        toast('高度150m以上を飛ぶには、国の許可が必要です', 1);
      }
      if (sim.agl < 140) warned.h = 0;
      const d = Math.hypot(sim.p[0], sim.p[2]);
      if (d > 420 && !warned.d) {
        warned.d = 1;
        toast('電波が弱くなっています。操縦者の方へ戻ってください', 1);
      }
      if (d < 380) warned.d = 0;
      if (d > 700) {
        toast('電波が切れたため、離着陸地点に戻しました', 1);
        sim.reset(0, 0, 0);
      }
      endT = sim.crashed || sim.soc <= 0 ? endT + dt : 0;
      if (endT > 2.5) {
        endT = 0;
        sim.reset(0, 0, 0);
        cp.set(0, 0, 0);
        warned = {};
        toast(
          '離着陸地点に戻しました。' +
            (L.prog ? 'もう一度実行できます' : 'もう一度モーターを始動してください'),
        );
      }
    }
    if (sim.soc < 0.2 && !warned.b) {
      warned.b = 1;
      toast('電池の残りが20%です。戻って着陸してください', 1);
      snd.beep([
        [880, 0, 0.12],
        [880, 0.2, 0.12],
      ]);
    }
    if (run.over && st === 'fly') {
      endT += dt;
      if (endT > (run.over.done ? 1.1 : 2)) finish();
    }
  }
  function event(e) {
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
      say();
      snd.beep([
        [880, 0, 0.1, 0.06],
        [1320, 0.08, 0.14, 0.06],
      ]);
      hm = {};
      mem.i = mem.i;
    } else if (e.type === 'gate') {
      say();
      snd.beep([
        [1050, 0, 0.08],
        [1570, 0.06, 0.16],
      ]);
    } else if (e.type === 'crash') {
      snd.thud();
      toast(`墜落：${e.why}`, 1);
    } else if (e.type === 'bump') snd.thud();
    else if (e.type === 'over') {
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
  function toast(t, w, pts) {
    const p = document.createElement('p');
    if (w) p.className = 'w';
    if (pts) {
      const b = document.createElement('b');
      b.textContent = '−' + pts;
      p.append(b);
    }
    p.append(t);
    $('msg').append(p);
    while ($('msg').children.length > (lite.matches ? 1 : 3)) $('msg').firstChild.remove();
    setTimeout(() => p.remove(), w ? 5200 : 4200);
  }
  let spoken = '';
  function say(first) {
    const p = run.p;
    if (run.over) return;
    $('say').textContent = p.say;
    $('how').textContent = DS.fillHow(p.how || '', set.stick, input.src === 'kb' && !demo);
    $('card').classList.toggle('alert', !!p.alert);
    if (set.voice && (first || spoken !== p.say))
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(p.say);
        u.lang = 'ja-JP';
        u.rate = 1.08;
        speechSynthesis.speak(u);
      } catch (e) {}
    spoken = p.say;
  }

  // ---- カメラ ----
  const look = new T.Vector3(),
    cp = new T.Vector3(),
    eye = new T.Vector3(),
    v1 = new T.Vector3(),
    q1 = new T.Quaternion(),
    q2 = new T.Quaternion();
  const vfov = (f) =>
    W < H
      ? Math.min(
          82,
          (2 * Math.atan(Math.tan((f * D2R) / 2) * Math.min(1.75, Math.pow(H / W, 0.72)))) / D2R,
        )
      : f;
  const onboard = (c, asp) => {
    drone.getWorldQuaternion(q1);
    c.position.copy(drone.userData.eye).applyQuaternion(q1).add(drone.position);
    if (sim.c.gimbal) {
      c.quaternion.setFromEuler(new T.Euler(gimbal * D2R, -sim.yaw, 0, 'YXZ'));
      c.fov = asp < 1 ? vfov(58) : 58;
    } else {
      q2.setFromAxisAngle(v1.set(1, 0, 0), sim.c.camTilt * D2R);
      c.quaternion.copy(q1).multiply(q2);
      c.position.addScaledVector(v1.set(0, 0, -0.07).applyQuaternion(q1), 1);
      c.fov = asp < 1 ? 100 : 88;
    }
  };
  function cameras(dt, t) {
    const P = drone.position,
      e = L.pilot || { x: 0, z: 8.5 };
    eye.set(e.x, 1.62, e.z);
    if (st === 'menu') {
      const right = W > 1180,
        d = menuFar(),
        sway = still ? 0 : 0.42 * Math.sin(t * 0.09);
      if (orbit.to) {
        const f = still ? 1 : 1 - Math.exp(-dt * 9);
        orbit.az +=
          Math.atan2(Math.sin(orbit.to[0] - orbit.az), Math.cos(orbit.to[0] - orbit.az)) * f;
        orbit.el += (orbit.to[1] - orbit.el) * f;
      }
      const a = orbit.az + (orbit.auto ? sway : 0),
        flat = d * Math.cos(orbit.el);
      cam.position.set(
        P.x + Math.sin(a) * flat,
        P.y + d * Math.sin(orbit.el) + (orbit.auto ? 0.03 * Math.sin(t * 0.13) : 0),
        P.z - Math.cos(a) * flat,
      );
      if (!lamp.parent) world.scene.add(lamp, lamp.target);
      lamp.position.copy(cam.position);
      lamp.target.position.copy(P);
      lamp.intensity = 0.6 * clamp(-orbit.el * 1.5, 0, 1);
      look.set(P.x, P.y + (right ? 0.02 : 0.05) * Math.cos(orbit.el), P.z);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
      // 機体を映す範囲（一覧の見出しの所）
      const v = { left: 0, top: 0, width: $('ttl').offsetWidth, height: $('ttl').offsetHeight },
        vh = Math.max(1, Math.min(v.height, v.width / 0.8));
      cam.aspect = W / H;
      cam.setViewOffset(W, H, W / 2 - v.left - v.width / 2, H / 2 - v.top - v.height / 2, W, H);
      cam.fov = (2 * Math.atan((Math.tan(20 * D2R) * H) / vh)) / D2R;
      cam.updateProjectionMatrix();
      return;
    }
    if (cam.view) cam.clearViewOffset();
    lamp.intensity = 0;
    cam.aspect = W / H;
    cam.up.set(0, 1, 0);
    const k = 1 - Math.exp(-dt * 7);
    if (view === 'los') {
      const d = eye.distanceTo(P);
      look.lerp(v1.set(P.x, Math.max(0.2, P.y - d * 0.075), P.z), k);
      cam.position.copy(eye);
      cam.lookAt(look);
      const z = clamp((2 * Math.atan(2.9 / d)) / D2R, 7, 50),
        f = 50 + (z - 50) * set.zoom;
      cam.fov = vfov(clamp(f, 7, 56));
    } else if (view === 'chase') {
      const y = sim.yaw,
        d = sim.c.size ? Math.max(1.5, 8.5 * sim.c.size) : sim.craft === 'cam' ? 2.1 : 1.5,
        sp = Math.min(1.4, sim.hspeed * 0.05);
      v1.set(P.x - Math.sin(y) * (d + sp), P.y + d * 0.36, P.z + Math.cos(y) * (d + sp));
      if (!cp.lengthSq()) cp.copy(v1);
      cp.lerp(v1, 1 - Math.exp(-dt * 6));
      cp.y = Math.max(0.25, cp.y);
      cam.position.copy(cp);
      look.set(P.x + Math.sin(y) * 1.2, P.y + 0.05, P.z - Math.cos(y) * 1.2);
      cam.lookAt(look);
      cam.fov = vfov(56);
    } else if (view === 'fpv') onboard(cam, W / H);
    else {
      cam.position.set(P.x, P.y + 15 + P.y * 0.3, P.z + 0.01);
      cam.up.set(0, 0, -1);
      cam.lookAt(P.x, P.y, P.z);
      cam.fov = vfov(48);
    }
    cam.updateProjectionMatrix();
  }
  function pip() {
    // 物を見つける教習の小窓は、いつも機体カメラ。画面全体が機体カメラのときは、的を隠さないよう出さない
    let m = L.vision ? (view === 'fpv' ? 'off' : 'cam') : lite.matches ? subOf() : set.pip;
    if (st === 'menu' || !PIPS[m] || m === 'off') return null;
    if (view === 'fpv' && m === 'cam') m = 'zoom';
    const el = $('pip');
    el.hidden = false;
    el.style.top = lite.matches ? '' : $('tr').getBoundingClientRect().bottom + 8 + 'px';
    const r = el.getBoundingClientRect();
    if (r.width < 40) return null;
    cam2.aspect = r.width / r.height;
    cam2.up.set(0, 1, 0);
    if (m === 'cam') onboard(cam2, 1.4);
    else {
      cam2.position.copy(eye);
      cam2.lookAt(drone.position);
      const d = eye.distanceTo(drone.position);
      cam2.fov = clamp(
        (2 * Math.atan((sim.c.size ? 1.5 * sim.c.size : sim.craft === 'cam' ? 0.34 : 0.23) / d)) /
          D2R,
        0.2,
        60,
      );
    }
    cam2.updateProjectionMatrix();
    return r;
  }
  // ---- カメラで物を見つける ----
  const cam3 = new T.PerspectiveCamera(58, 4 / 3, 0.06, 2600),
    seeing = () => L.vision && st !== 'menu';
  // 見つける計算に渡す1枚を撮る。本番の画面を描く直前に隅へ描き、写し取ったあと上から描きつぶす
  function look4(t) {
    if (!seeing()) return vision.clear();
    if (paused || !vision.due(t)) return;
    const c = gl.domElement,
      k = Math.min(1, c.width / DS.VISION_SIZE, c.height / (DS.VISION_SIZE * 0.75)),
      w = Math.floor(DS.VISION_SIZE * k),
      h = Math.floor(w * 0.75),
      off = Object.values(world.g).filter((o) => o.visible),
      a = arrow.visible;
    onboard(cam3, 4 / 3);
    cam3.updateProjectionMatrix();
    for (const o of off) o.visible = false;
    arrow.visible = false;
    gl.setViewport(0, 0, w / dpr, h / dpr);
    gl.clear();
    gl.shadowMap.autoUpdate = false;
    gl.render(world.scene, cam3);
    for (const o of off) o.visible = true;
    arrow.visible = a;
    const shot = cam3.clone();
    vision.state = 'busy';
    createImageBitmap(c, 0, c.height - h, w, h).then(
      (b) => vision.send(b, shot, t),
      () => (vision.state = 'ready'),
    );
  }
  // 撮った映像の中の点が、いまのカメラ c ではどこに見えるか。計算の間に向きが変わっても、枠がずれにくい
  const seeAt = (x, y, c) => {
    const s = vision.shot;
    v1.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(s);
    v1.sub(s.position).setLength(20).add(s.position).project(c);
    return v1.z < 1 ? [(v1.x + 1) / 2, (1 - v1.y) / 2] : null;
  };
  const seeC = $('see');
  let seeOn = false;
  function seeDraw(r) {
    const on = !!seeing();
    if (!on && !seeOn) return;
    const x = fit(seeC, W, H);
    x.clearRect(0, 0, W, H);
    seeOn = on;
    if (!on || !vision.shot) return;
    if (view === 'fpv') seeBoxes(x, cam, 0, 0, W, H, 14);
    else if (r) seeBoxes(x, cam2, r.left, r.top, r.width, r.height, 11);
  }
  function seeBoxes(x, c, X, Y, w, h, font) {
    const at = (px, py) => {
      const p = seeAt(px, py, c);
      return p && [X + p[0] * w, Y + p[1] * h];
    };
    x.save();
    x.beginPath();
    x.rect(X, Y, w, h);
    x.clip();
    x.font = `700 ${font}px "BIZ UDPGothic",sans-serif`;
    x.textBaseline = 'middle';
    for (const f of vision.found) {
      const a = at(f.x, f.y),
        b = at(f.x + f.w, f.y + f.h);
      if (!a || !b) continue;
      const s = DS.VISION_NAMES[f.k] + (font > 12 ? ` ${Math.round(f.p * 100)}%` : ''), // 小窓では名前だけ
        lh = font + 6,
        lw = x.measureText(s).width + 8,
        lx = clamp(a[0] - 1, X, Math.max(X, X + w - lw)),
        ly = Math.max(Y, a[1] - lh);
      x.lineWidth = font > 12 ? 5 : 4;
      x.strokeStyle = 'rgba(20,35,63,.75)';
      x.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      x.lineWidth = 2;
      x.strokeStyle = '#ffe14a';
      x.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      x.fillStyle = '#ffe14a';
      x.fillRect(lx, ly, lw, lh);
      x.fillStyle = '#14233f';
      x.fillText(s, lx + 4, ly + lh / 2 + 1);
    }
    x.restore();
  }
  // 見つけた物を、指示の欄に出す
  let seeT = 0;
  function seeSay(dt) {
    if ((seeT += dt) < 0.4) return;
    seeT = 0;
    const s =
        vision.state === 'fail'
          ? '見つけるAIを読み込めませんでした'
          : vision.state === 'load'
            ? '見つけるAIを読み込んでいます'
            : DS.visionSummary(vision.found) || '写っている物を探しています',
      w =
        vision.state === 'fail'
          ? '通信を確かめて、「やり直す」を押してください。'
          : sim.armed
            ? '近づいたり、向きを変えたりしてみましょう。'
            : 'モーターを始動して、人や車に近づいてみましょう。';
    if ($('say').textContent !== s) $('say').textContent = s;
    if ($('how').textContent !== w) $('how').textContent = w;
  }
  function render(dt, t) {
    drone.position.fromArray(sim.p);
    drone.quaternion.fromArray(sim.q);
    DS.animDrone(drone, sim.n, t, dt, sim.armed);
    const gm = drone.userData.gimbal;
    if (gm) {
      q1.copy(drone.quaternion).invert();
      q2.setFromEuler(new T.Euler(gimbal * D2R, -sim.yaw, 0, 'YXZ'));
      gm.quaternion.copy(q1.multiply(q2));
    }
    arrow.visible = st !== 'menu' && set.assist > 0 && view !== 'fpv';
    cameras(dt, t);
    world.focus(sim.p[0], Math.max(0, sim.p[1]), sim.p[2]);
    world.tick(t, dt, sim.env.wind, sim.env.windDir, sim.gust);
    guides(t);
    gl.setScissorTest(false);
    look4(t);
    gl.setViewport(0, 0, W, H);
    gl.clear();
    gl.shadowMap.autoUpdate = true;
    gl.render(world.scene, cam);
    const r = pip();
    $('pip').hidden = !r;
    if (r) {
      arrow.visible = false;
      for (const k of ['drop', 'post', 'trail']) world.g[k].visible = false;
      gl.shadowMap.autoUpdate = false;
      const y = H - r.bottom;
      gl.setScissorTest(true);
      gl.setScissor(r.left, y, r.width, r.height);
      gl.setViewport(r.left, y, r.width, r.height);
      gl.clear();
      const f = world.scene.fog;
      gl.render(world.scene, cam2);
      world.scene.fog = f;
      gl.setScissorTest(false);
    }
    seeDraw(r);
  }
  function guides(t) {
    const G = world.g,
      on = st === 'fly' && set.assist > 0,
      a = on && run && !run.over && run.p.aim,
      race = L.race,
      fl = sim.floor(sim.p[0], sim.p[2], sim.p[1]);
    const vis = (k, v) => (G[k].visible = v);
    vis('ring', !!a && !race);
    vis('base', !!a && !race);
    vis('post', !!a && !race && a.y > 0.1);
    if (a && !race) {
      const y = Math.max(0.05, a.y + sim.c.foot[1]);
      G.ring.position.set(a.x, y, a.z);
      G.ring.scale.setScalar(still ? 1 : 1 + 0.06 * Math.sin(t * 4));
      G.base.position.set(a.x, 0.035, a.z);
      G.post.position.set(a.x, y / 2, a.z);
      G.post.scale.y = y;
    }
    const h = sim.p[1] - fl,
      d = st !== 'menu' && set.assist > 0 && h > 0.25 && view !== 'fpv';
    vis('drop', d);
    vis('spot', d);
    if (d) {
      G.drop.position.set(sim.p[0], fl + h / 2, sim.p[2]);
      G.drop.scale.y = h;
      G.spot.position.set(sim.p[0], fl + 0.04, sim.p[2]);
    }
    if (world.gateM)
      world.gateM.forEach(
        (m, i) =>
          (m.emissiveIntensity =
            race && run && !run.over && run.p.gs && run.p.i === i
              ? 0.55 + 0.25 * Math.sin(t * 6)
              : 0),
      );
    vis('trail', (demo || st === 'replay' || L.prog) && trail.length > 1);
    if (G.trail.visible) {
      const A = G.trail.geometry.attributes.position,
        n = Math.min(900, trail.length);
      for (let i = 0; i < n; i++) A.setXYZ(i, ...trail[trail.length - n + i]);
      A.needsUpdate = true;
      G.trail.geometry.setDrawRange(0, n);
    }
  }

  // ---- 計器 ----
  const fit = (c, w, h) => {
    const r = Math.min(2, devicePixelRatio || 1),
      W0 = Math.round(w * r),
      H0 = Math.round(h * r);
    if (c.width !== W0 || c.height !== H0) {
      c.width = W0;
      c.height = H0;
    }
    const x = c.getContext('2d');
    x.setTransform(r, 0, 0, r, 0, 0);
    return x;
  };
  let ss = 140;
  // PC では、スティックのまわりにキーと動きを出す（style.css の .stk と同じ条件）
  const KEYPAD = matchMedia('(pointer: fine) and (min-width: 721px) and (min-height: 501px)');
  const CAPS = {
    l: [
      ['W', 'KeyW'],
      ['S', 'KeyS'],
      ['A', 'KeyA'],
      ['D', 'KeyD'],
    ],
    r: [
      ['↑', 'ArrowUp'],
      ['↓', 'ArrowDown'],
      ['←', 'ArrowLeft'],
      ['→', 'ArrowRight'],
    ],
  };
  // 押しているキーは白く光らせる
  function keypad(x, side, fx, fy) {
    const m = ss / 2,
      e = 17,
      at = [
        [m - 19, e, m + 17, e, WORD[fy][0]],
        [m - 19, ss - e, m + 17, ss - e, WORD[fy][1]],
        [e + 5, m - 9, e + 5, m + 14, WORD[fx][0]],
        [ss - e - 5, m - 9, ss - e - 5, m + 14, WORD[fx][1]],
      ];
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    CAPS[side].forEach(([t, code], i) => {
      const [kx, ky, wx, wy, word] = at[i],
        on = input.keys.has(code);
      if (input.src !== 'gp') {
        x.beginPath();
        x.roundRect(kx - 12, ky - 12, 24, 24, 5);
        x.fillStyle = on ? '#fff' : 'rgba(255,255,255,.14)';
        x.fill();
        x.strokeStyle = '#fff';
        x.lineWidth = 1.5;
        x.stroke();
        x.fillStyle = x.strokeStyle = on ? '#14233f' : '#fff';
        if (side === 'r') {
          // 矢印の字は、書体の中で下に寄っている。枠の真ん中に来るよう、線で描く
          const ux = [0, 0, -1, 1][i],
            uy = [-1, 1, 0, 0][i],
            p = (a, b) => [kx + ux * a - uy * b, ky + uy * a + ux * b];
          x.beginPath();
          x.moveTo(...p(-5, 0));
          x.lineTo(...p(5, 0));
          x.moveTo(...p(1, -4));
          x.lineTo(...p(5, 0));
          x.lineTo(...p(1, 4));
          x.lineWidth = 2;
          x.lineCap = x.lineJoin = 'round';
          x.stroke();
          x.lineCap = 'butt';
          x.lineJoin = 'miter';
        } else {
          // 文字は、見えている形の真ん中を枠の真ん中に合わせる
          x.font = '700 15px "BIZ UDPGothic",sans-serif';
          const b = x.measureText(t);
          x.fillText(
            t,
            kx + (b.actualBoundingBoxLeft - b.actualBoundingBoxRight) / 2,
            ky + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2,
          );
        }
      }
      x.fillStyle = '#fff';
      x.font = '700 13px "BIZ UDPGothic",sans-serif';
      x.fillText(word, wx, wy + 1);
    });
  }
  function stickSize() {
    ss = $('sl').clientWidth || 140;
    input.span = KEYPAD.matches ? 0.22 : 0.36;
  }
  const WORD = {
    thr: ['上昇', '下降'],
    pit: ['前進', '後退'],
    yaw: ['左回転', '右回転'],
    rol: ['左へ', '右へ'],
  };
  function stick(c, x0, y0, g, fx, fy) {
    const x = fit(c, ss, ss),
      m = ss / 2,
      R = ss * input.span,
      kb = KEYPAD.matches,
      dot = kb ? 9 : ss * 0.072;
    x.clearRect(0, 0, ss, ss);
    x.fillStyle = 'rgba(15,27,51,.62)';
    x.beginPath();
    if (kb) x.roundRect(0, 0, ss, ss, 14);
    else x.arc(m, m, m - 1, 0, 7);
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,.32)';
    x.lineWidth = 1;
    x.beginPath();
    x.moveTo(m - R, m);
    x.lineTo(m + R, m);
    x.moveTo(m, m - R);
    x.lineTo(m, m + R);
    x.stroke();
    x.beginPath();
    x.arc(m, m, R * 0.5, 0, 7);
    x.stroke();
    x.beginPath();
    x.arc(m, m, R, 0, 7);
    x.stroke();
    x.fillStyle = '#dbe5f6';
    x.font = '700 13px "BIZ UDPGothic",sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    // スマホでは、飛んでいる間は文字を消す（どちらへ倒すかは指示と黄色い輪で分かる）
    if (kb) keypad(x, c.id[1], fx, fy);
    else if (!lite.matches || (st === 'fly' && !sim.armed)) {
      x.fillText(WORD[fy][0], m, m - R - ss * 0.068);
      x.fillText(WORD[fx][0] === '左回転' ? '左右 回転' : '左右 移動', m, m + R + ss * 0.068);
    }
    // 黄色い輪は「ここへ倒す」のお手本。離れているときは白い丸から矢印を引き、重なったら塗る
    if (g && Math.hypot(g[0], g[1], x0, y0) > 0.08) {
      const gx = m + g[0] * R,
        gy = m - g[1] * R,
        kx = m + x0 * R,
        ky = m - y0 * R,
        d = Math.hypot(gx - kx, gy - ky),
        q = dot * 1.4;
      x.strokeStyle = x.fillStyle = '#ffb800';
      x.lineWidth = 3;
      x.beginPath();
      x.arc(gx, gy, q, 0, 7);
      if (d < R * 0.22) {
        x.globalAlpha = 0.45;
        x.fill();
        x.globalAlpha = 1;
      }
      x.stroke();
      if (d > q * 2.1) {
        const ux = (gx - kx) / d,
          uy = (gy - ky) / d,
          tx = gx - ux * (q + 2),
          ty = gy - uy * (q + 2),
          h = ss * 0.05;
        x.beginPath();
        x.moveTo(kx, ky);
        x.lineTo(tx, ty);
        x.stroke();
        x.beginPath();
        x.moveTo(tx, ty);
        x.lineTo(tx - ux * h * 1.5 - uy * h, ty - uy * h * 1.5 + ux * h);
        x.lineTo(tx - ux * h * 1.5 + uy * h, ty - uy * h * 1.5 - ux * h);
        x.closePath();
        x.fill();
      }
    }
    x.strokeStyle = 'rgba(255,255,255,.75)';
    x.lineWidth = 4;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(m, m);
    x.lineTo(m + x0 * R, m - y0 * R);
    x.stroke();
    x.fillStyle = '#fff';
    x.beginPath();
    x.arc(m + x0 * R, m - y0 * R, dot, 0, 7);
    x.fill();
    x.fillStyle = demo || prog || st === 'replay' ? '#ffb800' : '#e4491f';
    x.beginPath();
    x.arc(m + x0 * R, m - y0 * R, dot * 0.45, 0, 7);
    x.fill();
  }
  function att() {
    const c = $('att');
    if (!c.clientWidth) return;
    const w = 74,
      h = 58,
      x = fit(c, w, h),
      u = sim.up,
      y = sim.yaw,
      f = u[0] * Math.sin(y) - u[2] * Math.cos(y),
      r = u[0] * Math.cos(y) + u[2] * Math.sin(y),
      p = Math.asin(clamp(f, -1, 1)),
      b = Math.atan2(r, u[1]);
    x.save();
    x.fillStyle = '#4b8fd4';
    x.fillRect(0, 0, w, h);
    x.translate(w / 2, h / 2);
    x.rotate(-b);
    x.translate(0, (-p / D2R) * -0.0 - (p / D2R) * 0.7);
    x.fillStyle = '#7a5b38';
    x.fillRect(-90, 0, 180, 140);
    x.strokeStyle = '#fff';
    x.lineWidth = 1.5;
    x.beginPath();
    x.moveTo(-90, 0);
    x.lineTo(90, 0);
    for (const k of [-20, -10, 10, 20]) {
      x.moveTo(-7, k * 0.7);
      x.lineTo(7, k * 0.7);
    }
    x.stroke();
    x.restore();
    x.strokeStyle = '#ffb800';
    x.lineWidth = 2.5;
    x.beginPath();
    x.moveTo(w / 2 - 20, h / 2);
    x.lineTo(w / 2 - 7, h / 2);
    x.lineTo(w / 2, h / 2 + 5);
    x.lineTo(w / 2 + 7, h / 2);
    x.lineTo(w / 2 + 20, h / 2);
    x.stroke();
  }
  function mapDraw() {
    const c = $('map'),
      w = c.clientWidth;
    if (!w) return;
    const h = Math.round(w * 0.8),
      C = L.course || {},
      x = fit(c, w, h);
    c.style.height = h + 'px';
    let sc = w / 24,
      ox = 0,
      oz = 1;
    if (L.race) {
      sc = w / 62;
      ox = 45;
      oz = -12;
    } else if (C.orbit) {
      sc = w / 32;
      ox = DS.TOWER.x + 3;
      oz = DS.TOWER.z;
    } else if (L.id === 'acro') {
      sc = w / 24;
      ox = 26;
      oz = 4;
    } else if (L.free) {
      const d = Math.hypot(sim.p[0], sim.p[2] - 4);
      sc = w / clamp(d * 2.6, 40, 900);
    }
    const X = (v) => w / 2 + (v - ox) * sc,
      Z = (v) => h / 2 + (v - oz) * sc;
    x.fillStyle = 'rgba(15,27,51,.80)';
    x.fillRect(0, 0, w, h);
    if (L.free) {
      x.fillStyle = 'rgba(110,170,215,.55)';
      x.fillRect(0, Z(-114), w, 30 * sc);
      x.fillStyle = 'rgba(200,200,195,.6)';
      x.fillRect(X(36.3), Z(-130), 7.4 * sc, 62 * sc);
      x.fillRect(X(-66), Z(-51.5), 16 * sc, 11 * sc);
      x.strokeStyle = 'rgba(255,255,255,.35)';
      x.strokeRect(X(-13), Z(-9), 26 * sc, 20 * sc);
    }
    const sq = (a, b, f) => {
      x.fillStyle = f;
      x.fillRect(X(-a), Z(-b), 2 * a * sc, 2 * b * sc);
    };
    for (const d of C.draw || []) {
      if (d[0] === 'fail') {
        sq(d[1], d[2], 'rgba(222,64,44,.55)');
        sq(d[3], d[4], '#1b2946');
      } else if (d[0] === 'ded') {
        sq(d[1], d[2], 'rgba(247,196,54,.45)');
        if (d[3]) sq(d[3], d[4], '#1b2946');
      } else if (d[0] === 'dedc') {
        x.fillStyle = 'rgba(247,196,54,.45)';
        x.beginPath();
        x.arc(X(d[1]), Z(d[2]), d[3] * sc, 0, 7);
        x.fill();
      } else if (d[0] === 'ring') {
        for (const [r, f] of [
          [4, 'rgba(222,64,44,.55)'],
          [d[3], '#a08a3c'],
          [d[4], '#1b2946'],
        ]) {
          x.fillStyle = f;
          x.beginPath();
          x.arc(X(0), Z(0), r * sc, 0, 7);
          x.fill();
        }
      } else {
        x.fillStyle =
          d[0] === 'failo' ? 'rgba(222,64,44,.55)' : d[0] === 'dedo' ? '#9a8543' : '#1b2946';
        x.fillRect(X(d[1]), Z(d[2]), (d[3] - d[1]) * sc, (d[4] - d[2]) * sc);
      }
    }
    course2(x, X, Z, sc, 'rgba(255,255,255,.85)');
    if (run && run.p.aim && !run.over && st === 'fly' && !L.free) {
      const a = run.p.aim;
      x.strokeStyle = '#ffb800';
      x.lineWidth = 2;
      x.beginPath();
      x.arc(X(a.x), Z(a.z), 6, 0, 7);
      x.stroke();
    }
    x.strokeStyle = 'rgba(255,255,255,.6)';
    x.lineWidth = 1.5;
    x.beginPath();
    trail
      .slice(-160)
      .forEach((p, i) => (i ? x.lineTo(X(p[0]), Z(p[2])) : x.moveTo(X(p[0]), Z(p[2]))));
    x.stroke();
    const pl = L.pilot || { x: 0, z: 8.5 };
    x.fillStyle = '#9fd0ff';
    x.beginPath();
    x.arc(X(pl.x), Z(pl.z), 4, 0, 7);
    x.fill();
    x.save();
    x.translate(clamp(X(sim.p[0]), 6, w - 6), clamp(Z(sim.p[2]), 6, h - 6));
    x.rotate(sim.yaw);
    x.fillStyle = '#ff6a3a';
    x.strokeStyle = '#fff';
    x.lineWidth = 1.5;
    x.beginPath();
    x.moveTo(0, -9);
    x.lineTo(6, 7);
    x.lineTo(0, 4);
    x.lineTo(-6, 7);
    x.closePath();
    x.fill();
    x.stroke();
    x.restore();
  }
  function course2(x, X, Z, sc, colr) {
    const C = L.course || {};
    x.strokeStyle = colr;
    x.lineWidth = 1.5;
    if (C.line) {
      x.beginPath();
      C.line.forEach((p, i) => (i ? x.lineTo(X(p[0]), Z(p[1])) : x.moveTo(X(p[0]), Z(p[1]))));
      x.stroke();
    }
    for (const c of C.circles || []) {
      x.beginPath();
      x.arc(X(c[0]), Z(c[1]), c[2] * sc, 0, 7);
      x.stroke();
    }
    if (C.orbit) {
      x.beginPath();
      x.arc(X(DS.TOWER.x), Z(DS.TOWER.z), DS.TOWER.R * sc, 0, 7);
      x.stroke();
      x.strokeRect(X(DS.TOWER.x) - 4, Z(DS.TOWER.z) - 4, 8, 8);
    }
    if (L.race) {
      x.beginPath();
      DS.RACE.tab.forEach((p, i) => (i ? x.lineTo(X(p.x), Z(p.z)) : x.moveTo(X(p.x), Z(p.z))));
      x.closePath();
      x.globalAlpha = 0.4;
      x.stroke();
      x.globalAlpha = 1;
    }
    if (L.race || L.free)
      for (const g of DS.GATES) {
        const s = Math.max(2.2, 1.3 * sc),
          c = Math.cos(g.yaw) * s,
          q = Math.sin(g.yaw) * s;
        x.lineWidth = 3;
        x.beginPath();
        x.moveTo(X(g.x) - c, Z(g.z) - q);
        x.lineTo(X(g.x) + c, Z(g.z) + q);
        x.stroke();
      }
    x.lineWidth = 1.5;
    for (const [n, c] of Object.entries(C.cones || {})) {
      x.fillStyle = colr;
      x.beginPath();
      x.arc(X(c[0]), Z(c[1]), 2.6, 0, 7);
      x.fill();
    }
  }
  let whyK = '',
    whyT = 0;
  function whyNot(dt) {
    // うまく進まない理由が2.5秒続いたら、指示の下に出す
    const w = st === 'fly' && !demo && set.assist > 0 && !run.over ? DS.why(run) : '',
      k = w.replace(/^[\d.]+/, '');
    if (k !== whyK) {
      whyK = k;
      whyT = 0;
    } else whyT += dt;
    const t = w && whyT > 2.5 ? DS.fillHow(w, set.stick, input.src === 'kb') : '';
    if ($('fix').textContent !== t) {
      $('fix').textContent = t;
      $('card').classList.toggle('fx', !!t);
    }
  }
  let uiT = 0;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function hud(dt) {
    const mine = st === 'fly' && !demo && !prog,
      r = mine ? input.shown(sticks) : input.raw(sticks),
      h = hint && input.ring(hint),
      m = DS.STICKS[set.stick];
    stick($('sl'), r.lx, r.ly, h && [h.lx, h.ly], m.lx, m.ly);
    stick($('sr'), r.rx, r.ry, h && [h.rx, h.ry], m.rx, m.ry);
    $('go').hidden = !(st === 'fly' && !demo && !prog && !sim.armed && !sim.crashed && !run.over);
    if ((uiT += dt) < 0.08) return;
    whyNot(uiT);
    if (L.vision && !run.over) seeSay(uiT);
    uiT = 0;
    if (prog) {
      editor.update(prog);
      const t = `${prog.line}行目：${(prog.lines[prog.line - 1] || '').trim()}`;
      if ($('say').textContent !== t) $('say').textContent = t;
    }
    if (st === 'fly') {
      const q = trail[trail.length - 1];
      if (!q || Math.hypot(q[0] - sim.p[0], q[1] - sim.p[1], q[2] - sim.p[2]) > 0.08)
        trail.push([...sim.p]);
    }
    const pl = L.pilot || { x: 0, z: 8.5 },
      set1 = (id, v, u) => {
        const k = v + u;
        const e = $(id);
        if (e.k !== k) {
          e.k = k;
          e.innerHTML = `${v}<small>${u}</small>`;
        }
      };
    set1('i-a', Math.max(0, sim.p[1] - sim.c.foot[1]).toFixed(1), 'm');
    set1('i-d', Math.hypot(sim.p[0] - pl.x, sim.p[2] - pl.z).toFixed(1), 'm');
    set1('i-v', sim.hspeed.toFixed(1), 'm/s');
    set1(
      'i-c',
      (sim.v[1] >= 0.05 ? '+' : '') + (Math.abs(sim.v[1]) < 0.05 ? 0 : sim.v[1]).toFixed(1),
      'm/s',
    );
    sim.env.wind < 0.5 ? set1('i-w', 'なし', '') : set1('i-w', sim.env.wind.toFixed(0), 'm/s');
    set1('i-b', Math.round(sim.soc * 100), '%');
    if (lite.matches) {
      // 風と電池は、気にする必要があるときだけ出す
      const t = [
        `高度 ${Math.max(0, sim.p[1] - sim.c.foot[1]).toFixed(1)}m`,
        `速度 ${sim.hspeed.toFixed(1)}m/s`,
      ];
      if (sim.env.wind >= 0.5) t.push(`風 ${sim.env.wind.toFixed(0)}m/s`);
      if (sim.soc < 0.3) t.push(`電池 ${Math.round(sim.soc * 100)}%`);
      $('mini').textContent = t.join('　');
    }
    $('i-b').className = sim.soc < 0.2 ? 'low' : '';
    const vy =
      view === 'los'
        ? Math.atan2(sim.p[0] - pl.x, -(sim.p[2] - pl.z))
        : view === 'top'
          ? 0
          : sim.yaw;
    $('wa').hidden = sim.env.wind < 0.5;
    $('wa').style.transform = `rotate(${sim.env.windDir - vy}rad)`;
    if (st === 'fly') {
      $('bar').firstElementChild.style.width = (run.prog * 100).toFixed(0) + '%';
      $('hs').textContent = L.free
        ? mmss(sim.t)
        : L.race
          ? `${(run.note.time || 0).toFixed(1)}秒　${Math.min(2, (run.p.lap || 0) + 1)}周目`
          : `${run.pts}点　${mmss(Math.max(0, L.limit - run.t))}`;
    }
    att();
    mapDraw();
    motDraw();
  }
  const labels = () => {
    $('bv').innerHTML = '<span>視点：</span>' + VIEWS[view];
    $('bp').innerHTML = '<span>小窓：</span>' + PIPS[set.pip];
    const fr = !L.exam && !demo && st === 'fly';
    $('bm').textContent = DS.MODES[sim.mode].name;
    $('bm').disabled = !fr;
    $('bm').title = '飛行モード';
    $('bx').hidden = st === 'replay';
    $('br').hidden = st === 'replay' || lite.matches;
    $('bp').hidden = !!L.vision || (lite.matches && st !== 'replay');
    if (lite.matches) $('bp').innerHTML = '<span>小窓：</span>' + SUBS[subOf()];
    $('map').hidden = lite.matches && (L.vision ? view !== 'fpv' : subOf() !== 'map');
    $('mot').hidden = !L.prog || (lite.matches && subOf() !== 'mot');
    $('p-mot').hidden = !L.prog;
    $('p-pip').textContent = '小窓：' + (L.vision ? PIPS.cam : SUBS[subOf()]);
    $('p-pip').disabled = !!L.vision;
    $('p-mode').textContent = '飛行モード：' + DS.MODES[sim.mode].name;
    $('p-mode').disabled = !fr || !!L.prog;
    $('card').classList.toggle('pg', !!L.prog && !prog);
    if (L.prog) {
      // 飛行モードは変えないので、同じ場所を止めるボタンと、書く画面を開くボタンに使う
      $('bm').textContent = prog ? '止める' : 'プログラム';
      $('bm').title = '';
      $('bm').disabled = false;
      $('br').hidden = true;
    }
    $('bm').hidden = L.prog ? !prog && editor.docked : lite.matches;
    $('pip').firstElementChild.textContent = L.vision
      ? PIPS.cam
      : view === 'fpv' && set.pip === 'cam'
        ? '拡大'
        : PIPS[set.pip];
  };
  const nextView = () => {
      const k = Object.keys(VIEWS);
      view = k[(k.indexOf(view) + 1) % k.length];
      cp.set(0, 0, 0);
      labels();
    },
    nextPip = () => {
      if (L.vision) return;
      const key = lite.matches ? 'sub' : 'pip',
        k = Object.keys(lite.matches ? SUBS : PIPS).filter((q) => q !== 'mot' || L.prog);
      set[key] = k[(k.indexOf(lite.matches ? subOf() : set.pip) + 1) % k.length];
      save();
      labels();
    },
    nextMode = () => {
      if (L.exam || L.prog || demo || st !== 'fly') return;
      const k = Object.keys(DS.MODES);
      sim.mode = k[(k.indexOf(sim.mode) + 1) % k.length];
      sim.yawSp = sim.yaw;
      sim.hold = null;
      sim.altSp = null;
      sim.vsp = [sim.v[0], sim.v[2]];
      sim.iv = [0, 0];
      sim.iz = 0;
      labels();
      toast(DS.MODES[sim.mode].long);
    };

  // ---- 結果 ----
  const stamp = (ok, d) =>
    `<svg viewBox="0 0 100 100" role="img" aria-label="${ok ? '合格' : ''}" style="transform:rotate(-9deg);color:var(--shu)"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="50" cy="50" r="39" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="50" y="${d ? 53 : 60}" text-anchor="middle" font-size="${d ? 27 : 30}" font-weight="700" fill="currentColor">合格</text>${d ? `<text x="50" y="72" text-anchor="middle" font-size="14" fill="currentColor">${esc(d)}</text>` : ''}</svg>`;
  const day = () => {
    const d = new Date();
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };
  function finish() {
    const o = run.over;
    st = 'result';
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
      .map((t) => `<li>${esc(DS.fillHow(t, set.stick, input.src === 'kb'))}</li>`)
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
      sel = nx;
      set.sel = nx.id;
      save();
      menu();
    };
    $('r-rp').hidden = rec.length < 20;
    charts();
    $('res').firstElementChild.scrollTop = 0;
    $('r-re').focus({ preventScroll: true });
  }
  function charts() {
    const css = getComputedStyle($('book')),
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
    st = 'replay';
    L = last.L;
    sim = last.sim;
    rec = last.rec;
    run = last.run;
    show(last.craft);
    rpT = 0;
    rpEnd = rec[rec.length - 1][0];
    rpPlay = true;
    rpV = 1;
    $('rpx').textContent = '1倍';
    $('rpp').textContent = '一時停止';
    $('res').hidden = true;
    $('hud').hidden = false;
    $('rp').hidden = false;
    $('go').hidden = true;
    input.active = true;
    $('hn').textContent = 'リプレイ　' + L.name;
    $('hs').textContent = '';
    $('how').textContent = '';
    $('card').className = '';
    $('msg').innerHTML = '';
    trail = [];
    hint = null;
    labels();
  }
  function seek(t) {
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
    sticks = { thr: l(12), yaw: l(13), pit: l(14), rol: l(15) };
    const p = run.phases[Math.min(a[16], run.phases.length - 1)];
    if ($('say').textContent !== p.say) $('say').textContent = p.say;
    $('bar').firstElementChild.style.width = (t / rpEnd) * 100 + '%';
    $('hs').textContent = `${mmss(t)} / ${mmss(rpEnd)}`;
    trail = rec.slice(Math.max(0, lo - 880), lo + 1).map((r) => [r[1], r[2], r[3]]);
  }

  // ---- 一覧と設定 ----
  function list() {
    const done = DS.LESSONS.filter((l) => set.rec[l.id] && set.rec[l.id].pass).length,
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
              const r = set.rec[l.id] || {};
              return `<button class="row" data-id="${l.id}" aria-pressed="${l === sel}"><b>${l.name}</b><i>${l.free ? '' : l.race && r.time ? r.time.toFixed(1) + '<small>秒</small>' : r.best ? r.best + '<small>点</small>' : r.n ? '0<small>点</small>' : ''}</i>${r.pass ? `<span class="st">${stamp(1, r.pass)}</span>` : l.free ? '<span></span>' : '<span class="no" aria-label="未合格"></span>'}</button>`;
            })
            .join(''),
      )
      .join('');
  }
  const seg = (key, name, opts, note) =>
    `<fieldset><legend>${name}</legend><div class="seg">${opts.map(([v, t, off]) => `<label><input type="radio" name="s-${key}" id="s-${key}-${v || 'std'}" value="${v}" ${String(set[key]) === String(v) ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${t}</span></label>`).join('')}</div>${note ? `<p class="note">${note}</p>` : ''}</fieldset>`;
  function detail() {
    const l = sel,
      md = modeOf(l);
    $('ln').textContent = l.name;
    $('aim').textContent = l.aim;
    $('tip').textContent = DS.fillHow(l.tip, set.stick, false);
    $('demo').hidden = !!l.free;
    $('fly').textContent = l.prog ? 'プログラムを書く' : '飛ばす';
    $('cond').innerHTML = [
      ['飛行モード', DS.MODES[md].long],
      ['風', windOf(l) ? `風速${windOf(l)}m（向きは毎回変わる）` : 'なし'],
      ['合格', l.free ? '採点なし' : l.race ? '2周を完走' : `${l.pass || 70}点以上`],
      ['制限時間', l.limit ? `${Math.round(l.limit / 60)}分` : 'なし'],
    ]
      .map((r) => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`)
      .join('');
    const m = DS.STICKS[set.stick],
      F = DS.FN;
    for (const k in m) $('k-' + k).textContent = F.DO[m[k]];
    $('segs').innerHTML =
      seg('stick', 'スティックモード', [
        [1, 'モード1'],
        [2, 'モード2'],
        [3, 'モード3'],
        [4, 'モード4'],
      ]) +
      `<div id="smode"><div><b>左スティック</b>上下：${F.DO[m.ly]}<br>左右：${F.DO[m.lx]}${KEYPAD.matches ? '<br>キー：W A S D' : ''}</div><div><b>右スティック</b>上下：${F.DO[m.ry]}<br>左右：${F.DO[m.rx]}${KEYPAD.matches ? '<br>キー：矢印' : ''}</div></div><p class="note">日本のラジコンはモード1、世界の標準とDJIの初期設定はモード2です。実機で使う方に合わせます。</p>` +
      seg(
        'craft',
        '機体',
        Object.entries(DS.CRAFTS).map(([k, c]) => [k, k === 'custom' ? '部品で組む' : c.name]),
        DS.CRAFTS[craftOf(l)].note +
          (craftOf(l) !== set.craft ? '。この教習はFPV機で飛びます' : '') +
          (set.craft === 'custom'
            ? ''
            : '。部品で組み立てると、ボディ、プロペラ、モーターなどを自分で選べます'),
      ) +
      '<button type="button" class="b" id="gar-go">見た目を見ながら、部品で組み立てる</button>' +
      (set.craft === 'custom' ? DS.buildPanel(set.build) + DS.linkPanel(set) : '') +
      seg(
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
      ) +
      seg(
        'vol',
        '音',
        VOL.map((n, i) => [i, n]),
        'モーターと合図の音です。鳴らないときは、端末の音量とマナーモードを確かめてください。',
      ) +
      seg(
        'speed',
        '機体の反応',
        [
          ['', '標準'],
          ['C', 'ゆっくり', l.prog],
          ['N', 'ふつう', l.prog],
          ['S', 'スポーツ', l.prog],
        ],
        l.prog ? 'プログラム飛行では「ふつう」です。速さはプログラムで変えます。' : '',
      ) +
      seg('wind', '風', [
        ['', '標準'],
        [0, 'なし'],
        [2, '2m'],
        [5, '5m'],
        [8, '8m'],
      ]) +
      seg(
        'mode',
        '飛行モード',
        [['', '標準'], ...Object.entries(DS.MODES).map(([k, v]) => [k, v.name, l.exam || l.prog])],
        l.exam
          ? '実地試験の教習では変えられません。'
          : l.prog
            ? 'プログラム飛行は GPS だけです。'
            : '',
      ) +
      seg(
        'sky',
        '空',
        Object.entries(DS.SKIES).map(([k, s]) => [k, s.name]),
      );
    $('segq').innerHTML = seg('q', '画質（次に開いたときに変わる）', [
      ['', '自動'],
      ['L', '軽い'],
      ['M', 'ふつう'],
      ['H', 'きれい'],
    ]);
    $('o-voice').checked = set.voice;
    $('o-curve').value = set.curve;
    $('o-zoom').value = set.zoom;
    padNote();
  }
  function padNote() {
    input.poll();
    const p = input.gp;
    $('gpn').textContent = p
      ? `つながっています：${p.id.slice(0, 48)}${set.rc[p.id] ? '（割り当て済み）' : ''}`
      : input.blocked
        ? 'このページの中ではコントローラーを使えない設定です。'
        : 'まだ見つかりません。つないだあと、どれかのボタンを押すと認識します。';
    $('asg').disabled = !p;
    $('asg').style.opacity = p ? 1 : 0.45;
  }
  $('rows').addEventListener('click', (e) => {
    const b = e.target.closest('.row');
    if (!b) return;
    sel = DS.lesson(b.dataset.id);
    set.sel = sel.id;
    save();
    document.querySelectorAll('.row').forEach((r) => r.setAttribute('aria-pressed', r === b));
    world && (world.course(sel, true), menuSim());
    detail();
    $('det').scrollTop = 0;
    if (W <= 720) $('menu').scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  });
  // 機体の向き：なぞって回す。ボタンでは決まった向きへ
  {
    const el = $('ttl');
    let id = null,
      x = 0,
      y = 0;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null || e.button || e.target.closest('button')) return;
      id = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      el.setPointerCapture(id);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x,
        dy = e.clientY - y;
      if (orbit.auto || orbit.to) {
        if (Math.hypot(dx, dy) < 4) return; // 触れただけでは動かさない
        if (orbit.auto && !still) orbit.az += 0.42 * Math.sin(clock * 0.09);
        orbit.auto = false;
        orbit.to = null;
      }
      x = e.clientX;
      y = e.clientY;
      orbit.az += dx * 0.011;
      orbit.el = clamp(orbit.el + dy * 0.011, -1.5, 1.5);
    });
    for (const k of ['pointerup', 'pointercancel'])
      el.addEventListener(k, (e) => {
        if (e.pointerId === id) id = null;
      });
    el.addEventListener('click', (e) => {
      const k = e.target.dataset.turn;
      if (!k) return;
      if (orbit.auto && !still) orbit.az += 0.42 * Math.sin(clock * 0.09);
      orbit.auto = false;
      orbit.to = TURN[k] || [0.5, 0.35];
    });
  }

  const redraw = () => {
    const sc = $('det').scrollTop;
    detail();
    $('det').scrollTop = sc;
  };
  const setParts = (b) => {
    set.build = b;
    DS.setBuild(set.build);
    save();
    if (world) {
      dropCustom();
      if (!garage.on) menuSim();
    }
    if (!garage.on) redraw();
  };
  // 部品を選ぶ画面。開いているあいだは、教習場の代わりに組み立て台を描く
  let sc = 0;
  const garage = new DS.Garage(gl, {
    get: () => set.build,
    set: setParts,
    close: () => {
      $('menu').hidden = false;
      menuSim();
      redraw();
      $('det').scrollTop = sc;
      $('gar-go').focus({ preventScroll: true });
    },
    fly: () => start(sel, false),
  });
  const openGarage = () => {
    sc = $('det').scrollTop;
    set.craft = 'custom';
    save();
    $('menu').hidden = true;
    garage.open();
  };
  const setPart = (part, id) => setParts(DS.changePart(set.build, part, id));
  const link = DS.linkSheet({ set, input, save, setPart, redraw, fly: () => start(sel, false) });
  $('det').addEventListener('click', (e) => {
    if (e.target.id === 'link-go') link.open();
    if (e.target.id === 'gar-go' && world) openGarage();
  });
  $('det').addEventListener('change', (e) => {
    const n = e.target.name;
    if (e.target.id === 'link-tx') {
      set.link.tx = e.target.value;
      save();
      redraw();
      $('link-tx').focus({ preventScroll: true });
      return;
    }
    if (n && n.startsWith('s-')) {
      const k = n.slice(2),
        v = e.target.value;
      set[k] = ['stick', 'assist', 'vol'].includes(k) ? +v : v;
      save();
      if (k === 'vol') setVol(set.vol);
      if (k === 'sky' && world) world.setSky(v);
      if (['craft', 'wind'].includes(k) && world) menuSim();
      const id = e.target.id,
        sc = $('det').scrollTop;
      detail();
      $('det').scrollTop = sc;
      $(id) && $(id).focus({ preventScroll: true });
    }
  });
  $('p-snd').onclick = () => {
    setVol((set.vol + 1) % 4);
    sndName();
  };
  $('o-voice').onchange = (e) => {
    set.voice = e.target.checked;
    save();
  };
  $('o-curve').oninput = (e) => {
    set.curve = +e.target.value;
    save();
  };
  $('o-zoom').oninput = (e) => {
    set.zoom = +e.target.value;
    save();
  };
  let asg = null;
  $('asg').onclick = () => {
    $('asm').hidden = false;
    asg = new DS.Assign(
      input,
      (t) => {
        $('asm').textContent = t;
      },
      (r) => {
        asg = null;
        save();
        $('asm').textContent =
          '割り当てが終わりました。飛ばす前に、画面のスティックが同じ向きに動くか確かめてください。';
        padNote();
      },
    );
  };
  input.on.pads = padNote;
  input.on.button = (i) => {
    if (st === 'menu') return;
    if (st === 'result') {
      if (i === 0) $('r-re').click();
      return;
    }
    if (i === 9) pause(!paused);
    else if (paused) return;
    else if (i === 0) arm();
    else if (i === 3) nextView();
    else if (i === 2) nextPip();
    else if (i === 8 && st === 'fly') start(L, demo, !!prog);
    else if (i === 4) gimbal = clamp(gimbal - 5, -90, 20);
    else if (i === 5) gimbal = clamp(gimbal + 5, -90, 20);
  };
  input.on.key = (k) => {
    if (k === 'KeyP' || k === 'Escape') return pause(!paused);
    if (paused) return;
    if (k === 'Enter' || k === 'Space') st === 'replay' ? $('rpp').click() : arm();
    else if (k === 'KeyC') nextView();
    else if (k === 'KeyV') nextPip();
    else if (k === 'KeyR' && st === 'fly') start(L, demo, !!prog);
    else if (k === 'KeyM') nextMode();
    else if (k === 'BracketLeft') gimbal = clamp(gimbal - 5, -90, 20);
    else if (k === 'BracketRight') gimbal = clamp(gimbal + 5, -90, 20);
  };
  $('fly').onclick = () => start(sel, false);
  $('demo').onclick = () => start(sel, true);
  $('go').onclick = arm;
  $('bv').onclick = nextView;
  $('bp').onclick = nextPip;
  $('bm').onclick = () =>
    !L.prog ? nextMode() : prog ? progEnd('プログラムを止めました') : editor.open(true);
  $('br').onclick = () => start(L, demo);
  $('bx').onclick = () => pause(true);
  $('p-pip').onclick = nextPip;
  $('p-mode').onclick = nextMode;
  $('p-go').onclick = () => pause(false);
  $('p-re').onclick = () => (st === 'replay' ? (pause(false), replay()) : start(L, demo, !!prog));
  $('p-ex').onclick = menu;
  $('r-re').onclick = () => start(last.L, false);
  $('r-ex').onclick = menu;
  $('r-rp').onclick = replay;
  $('rpe').onclick = () => {
    $('hud').hidden = true;
    $('res').hidden = false;
    st = 'result';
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
  $('hud').addEventListener('click', (e) => {
    if (e.detail && e.target.tagName === 'BUTTON') e.target.blur();
  });
  input.bind($('sl'), 'l');
  input.bind($('sr'), 'r');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && st === 'fly' && !run.over) pause(true);
  });
  addEventListener('resize', () => {
    size();
    if (st === 'fly' || st === 'replay') labels();
    if (st === 'result') {
      charts();
      render(0, clock);
    }
  });

  // ---- ループ ----
  let prev = 0,
    slow = 0,
    cnt = 0,
    clock = 0,
    menuT = 0;
  function frame(now) {
    if (!DS.hold) requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - prev) / 1000 || 0.016);
    prev = now;
    clock += dt;
    if (st === 'menu' || st === 'result') {
      if ((menuT += dt) > 0.5) {
        menuT = 0;
        if (st === 'menu' && !asg) {
          const g = input.gp;
          input.poll();
          if (g !== input.gp) padNote();
        } else input.poll();
      }
      if (asg) {
        input.poll();
        asg.tick(dt);
      }
      if (st === 'result') {
        if (endT < 90) return;
      }
    }
    if (st === 'menu' && !garage.on && $('menu').scrollTop > $('ttl').offsetHeight) {
      slow = cnt = 0;
      return;
    } // 景色が見えないときは描かない
    if (garage.on) input.poll();
    else if (!paused && st !== 'result') advance(dt);
    else if (paused) input.poll();
    if (st === 'result') return;
    if (!DS.skip) garage.on ? garage.draw(W, H, dt, clock) : render(dt, clock);
    if (st !== 'menu') {
      hud(dt);
      const c = view === 'fpv' ? 0 : cam.position.distanceTo(drone.position),
        vr = c
          ? (sim.v[0] * (sim.p[0] - cam.position.x) +
              sim.v[1] * (sim.p[1] - cam.position.y) +
              sim.v[2] * (sim.p[2] - cam.position.z)) /
            c
          : 0;
      if (!paused) snd.set(sim, c, vr);
    }
    // 重いときは解像度を自動で下げる
    slow += dt;
    if (++cnt >= 50 || slow > 2.5) {
      const ms = (slow / cnt) * 1000;
      slow = cnt = 0;
      if (!DS.hold && !document.hidden) {
        if (ms > 27 && dpr > 0.6) {
          dpr = Math.max(0.6, dpr * 0.82);
          size();
        } else if (ms < 17.5 && dpr < Math.min(devicePixelRatio || 1, Q.dpr)) {
          dpr = Math.min(devicePixelRatio || 1, Q.dpr, dpr * 1.08);
          size();
        }
      }
    }
  }
  function boot() {
    list();
    detail();
    size();
    setTimeout(() => {
      world = new DS.World(gl, Q);
      world.setSky(set.sky in DS.SKIES ? set.sky : 'day');
      const sh = new T.Shape();
      sh.moveTo(0, 0.11);
      sh.lineTo(0.05, 0);
      sh.lineTo(0.018, 0.012);
      sh.lineTo(0.018, -0.07);
      sh.lineTo(-0.018, -0.07);
      sh.lineTo(-0.018, 0.012);
      sh.lineTo(-0.05, 0);
      arrow = new T.Mesh(
        new T.ShapeGeometry(sh),
        new T.MeshBasicMaterial({
          color: '#ff5a1f',
          side: T.DoubleSide,
          toneMapped: false,
          transparent: true,
          opacity: 0.95,
        }),
      );
      arrow.rotation.x = -PI / 2;
      arrow.position.set(0, 0.02, -0.36);
      world.course(sel, true);
      menuSim();
      $('fly').disabled = $('demo').disabled = false;
      $('lead').textContent = '河川敷の教習場で、離陸から国家試験のコース、FPVレースまで。';
      document.fonts &&
        document.fonts.ready.then(() =>
          st === 'menu' ? world.course(sel, true) : world.course(L, set.assist > 0 || L.exam),
        );
      DS.ready = true;
      if (!DS.hold) requestAnimationFrame(frame);
    }, 30);
  }
  boot();
  // 確認用：描画なしで時間を進める
  DS.dbg = {
    snd,
    start,
    menu,
    frame,
    advance: (s) => {
      for (let i = 0; i < s * 60; i++)
        if (st === 'fly' || st === 'menu') {
          advance(1 / 60);
          if (st === 'fly') {
            uiT = 1;
            const q = trail[trail.length - 1];
            if (!q || Math.hypot(q[0] - sim.p[0], q[1] - sim.p[1], q[2] - sim.p[2]) > 0.08)
              trail.push([...sim.p]);
          }
        }
    },
    settle: () => {
      drone.position.fromArray(sim.p);
      drone.quaternion.fromArray(sim.q);
      for (let i = 0; i < 40; i++) cameras(0.1, clock);
    },
    draw: () => {
      clock += 1 / 60;
      garage.on ? garage.draw(W, H, 1 / 60, clock) : render(1 / 60, clock);
      if (st !== 'menu') {
        uiT = 1;
        hud(1 / 60);
      }
    },
    get s() {
      return { st, sim, run, prog, sticks, view, L };
    },
    set view(v) {
      view = v;
      cp.set(0, 0, 0);
      labels();
    },
    set,
    input,
    garage,
    replay,
    cam,
    get world() {
      return world;
    },
  };
})();

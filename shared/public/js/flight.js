// 飛行画面。3D・カメラ・計器・スティック・設定と、1コマごとの計算。2つのアプリで共通に使う。
// それぞれのアプリだけの機能は、js/main.js から hooks で渡す（{ } の中はどれも省ける。run と list は必ず要る）。
//   cfg   … { key: 保存する名前, set: 最初の設定, load(): 保存した設定, list: 選べるもの, lead: 見出しの下の文 }
//   hooks … (F) => ({ run, list, ... })。F は、この画面の状態と道具
DS.flight = function (cfg, hooks) {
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
  const set = {
    stick: 2,
    craft: 'cam',
    speed: '',
    wind: '',
    mode: '',
    sky: 'day',
    assist: 1,
    vol: null,
    voice: false,
    curve: 0.2,
    zoom: 0.7,
    q: '',
    pip: 'zoom',
    sub: 'map',
    rc: {},
    ...cfg.set,
  };
  try {
    Object.assign(set, cfg.load ? cfg.load() : JSON.parse(localStorage.getItem(cfg.key) || '{}'));
  } catch (e) {}
  if (set.vol === null) set.vol = set.sound === false ? 0 : 2;
  delete set.sound;
  const save = () => {
    try {
      localStorage.setItem(cfg.key, JSON.stringify(set));
    } catch (e) {}
  };
  set.build = DS.fixBuild(set.build);
  if (!DS.setBuild(set.build).ok) DS.setBuild((set.build = DS.startSet(set.build.frame)));
  if (!DS.CRAFTS[set.craft]) set.craft = 'cam';
  const find = (id) => cfg.list.find((l) => l.id === id);
  let sel = find(set.sel) || cfg.list[0];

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
    W = innerWidth - (app.dock ? app.dock() : 0);
    H = innerHeight;
    gl.setPixelRatio(dpr);
    gl.setSize(W, H, false);
    stickSize();
  };
  const input = new DS.Input(set),
    snd = new DS.Sound();
  snd.level(set.vol);
  for (const k of ['pointerup', 'touchend', 'keydown'])
    addEventListener(k, () => st !== 'menu' && snd.wake(), { capture: true, passive: true });

  let world,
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
    auto = null, // 自動の操縦。{ pre(dt), sticks(dt), again(), hand }。hand はスティックで手動に代われる印。null なら手動
    caught = true, // 手動に代わったあと、スロットルを受け取ったか
    paused = false,
    acc = 0,
    sub = 0,
    mem = {},
    sticks = { thr: 0, yaw: 0, pit: 0, rol: 0 },
    hint = null,
    trail = [],
    view = 'los',
    gimbal = -5,
    endT = 0,
    csc = 0,
    warned = {},
    seed = 1;
  const VIEWS = { los: '目視', chase: '追従', fpv: '機体カメラ', top: '真上' },
    PIPS = { zoom: '拡大', cam: '機体カメラ', off: 'なし' },
    SUBS = { map: '地図', ...cfg.subs, ...PIPS }; // スマホでは、地図と小窓のどれか1つだけを出す
  const subOf = () => (SUBS[set.sub] ? set.sub : 'map');
  const mkSim = (craft, wind, l) => {
    const s = new DS.Sim(craft, {
      wind,
      windDir: (seed * 2.399) % (2 * PI),
      seed,
      boxes: app.boxes ? app.boxes(l, world.boxes) : world.boxes,
      cyls: world.cyls,
      bars: world.bars,
      h: DS.terrain.h,
      water: DS.terrain.water,
    });
    s.hoverCenter = true;
    const p = l.start || { x: 0, z: 0, yaw: 0 };
    s.reset(p.x, p.z, p.yaw);
    s.floorY = 0;
    return s;
  };
  // l.exam は飛行モードを、l.fixed は飛行モードと機体の反応を、決めたまま変えさせない
  const locked = (l) => !!(l.exam || l.fixed),
    modeOf = (l) => (locked(l) || !set.mode ? l.mode : set.mode),
    craftOf = (l) => (l.craft && !DS.CRAFTS[set.craft].fpv ? l.craft : set.craft),
    speedOf = (l) => (!l.fixed && set.speed) || l.speed || 'C',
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
  // how は 'demo'（お手本）か 'run'（プログラムの実行）。fixed は、風などを毎回同じにするときの番号
  function start(l, how = '', fixed) {
    app.reset?.();
    L = l;
    auto = null;
    seed = fixed || (Date.now() % 9973) + 1;
    const k = craftOf(l);
    sim = mkSim(k, windOf(l), l);
    sim.mode = modeOf(l);
    sim.speed = speedOf(l);
    show(k);
    run = app.run(l, sim, seed);
    mem = {};
    trail = [];
    acc = sub = endT = csc = 0;
    warned = {};
    paused = false;
    caught = true;
    st = 'fly';
    hint = null;
    look.set(sim.p[0], 1, sim.p[2]);
    cp.set(0, 0, 0);
    view = l.cam || (how !== 'run' && (view === 'fpv' || view === 'top') ? 'los' : view);
    gimbal = l.gimbal ?? -8;
    world.course(l, set.assist > 0 || l.exam);
    $('menu').hidden = $('pause').hidden = true;
    openHud();
    input.keys.clear();
    document.activeElement && document.activeElement.blur();
    $('hn').textContent = l.name;
    app.begin?.(l, how);
    say(true);
    labels();
    snd.start();
    app.ready?.(l, how);
  }
  function openHud() {
    $('hud').hidden = false;
    stickSize(); // 隠れている間は大きさを測れない。出してから測らないと、絵が引き伸ばされる
    input.active = true;
    $('msg').innerHTML = '';
    $('card').className = '';
  }
  // 自動の操縦から手動へ移す。GPS なら、手を離すとその場に止まる。すぐに上下も操縦できるなら true を返す
  function release() {
    auto = null;
    caught = !(sim.armed && !sim.landed && input.springless);
    sticks = { thr: 0, yaw: 0, pit: 0, rol: 0 };
    return caught;
  }
  function menu() {
    app.reset?.();
    app.idle?.();
    st = 'menu';
    auto = null;
    $('menu').hidden = false;
    $('hud').hidden = $('pause').hidden = true;
    input.active = false;
    input.release();
    snd.quiet();
    try {
      speechSynthesis.cancel();
    } catch (e) {}
    world.course(sel, true);
    menuSim();
    app.list();
    detail();
  }
  const pause = (v) => {
    if (st !== 'fly' && st !== 'replay') return;
    paused = v;
    $('pause').hidden = !v;
    app.paused?.();
    if (v) {
      snd.quiet();
      sndName();
      $('p-go').focus();
    } else {
      input.keys.clear();
      snd.start();
    }
  };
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
    if (auto || st !== 'fly' || !sim) return;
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
    if (app.play?.(dt)) return;
    if (auto) auto.pre(dt);
    if (!auto) {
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
    }
    acc += dt;
    let n = 0;
    while (acc >= DT && n++ < 60) {
      acc -= DT;
      if (sub % 10 === 0) app.each?.(DT * 10);
      let s = sticks;
      if (auto) s = sticks = auto.sticks(DT);
      else if (!sim.armed && !run.over && run.i === 0) s = { thr: -1, yaw: 0, pit: 0, rol: 0 };
      sim.step(DT, s);
      if (++sub % 10 === 0) {
        run.update(0.02);
        if (run.over) sim.events.length = 0;
      }
    }
    app.frame?.(dt);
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
        toast('離着陸地点に戻しました。' + (L.again || 'もう一度モーターを始動してください'));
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
    if (st === 'fly') app.after?.(dt);
  }
  function event(e) {
    if (e.type === 'crash') {
      snd.thud();
      toast(`墜落：${e.why}`, 1);
    } else if (e.type === 'bump') snd.thud();
    else app.event?.(e);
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
    $('how').textContent = DS.fillHow(p.how || '', set.stick, auto ? '' : input.by);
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
    // l.camOnly の小窓は、いつも機体カメラ。画面全体が機体カメラのときは、的を隠さないよう出さない
    let m = L.camOnly ? (view === 'fpv' ? 'off' : 'cam') : lite.matches ? subOf() : set.pip;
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
    app.shoot?.(t);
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
    app.over3d?.(r);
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
    vis('trail', (auto || st === 'replay' || L.trail) && trail.length > 1);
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
  // キーの印。書体の字は枠の中で上下左右に寄るので、真ん中が (0, 0) の線で描く
  const CAPS = {
    l: [
      ['M-6-4.5L-3 4.5 0-3.5 3 4.5 6-4.5', 'KeyW'],
      [
        'M3.5-3C2.8-4.3 1.5-5 0-5C-2-5-3.5-4-3.5-2.5C-3.5-.7-1.8-.4 0 0C1.8.4 3.5.7 3.5 2.5C3.5 4 2 5 0 5C-1.5 5-2.8 4.3-3.5 3',
        'KeyS',
      ],
      ['M-4.5 5L0-5 4.5 5M-3 1.7H3', 'KeyA'],
      ['M-4-5H-1C1.8-5 4-2.8 4 0S1.8 5-1 5H-4Z', 'KeyD'],
    ],
    r: [
      ['M0 5V-5M-4-1L0-5 4-1', 'ArrowUp'],
      ['M0-5V5M-4 1L0 5 4 1', 'ArrowDown'],
      ['M5 0H-5M-1-4L-5 0-1 4', 'ArrowLeft'],
      ['M-5 0H5M1-4L5 0 1 4', 'ArrowRight'],
    ],
  };
  for (const c of Object.values(CAPS).flat()) c[0] = new Path2D(c[0]);
  // 押しているキーは白く光らせる
  function keypad(x, side, fx, fy, g) {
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
    CAPS[side].forEach(([mark, code], i) => {
      const [kx, ky, wx, wy, word] = at[i],
        on = input.keys.has(code);
      if (!/gp|phone/.test(input.src)) {
        x.beginPath();
        x.roundRect(kx - 12, ky - 12, 24, 24, 5);
        x.fillStyle = on ? '#fff' : 'rgba(255,255,255,.14)';
        x.fill();
        x.strokeStyle = '#fff';
        x.lineWidth = 1.5;
        x.stroke();
        x.save();
        x.translate(kx, ky);
        x.strokeStyle = on ? '#14233f' : '#fff';
        x.lineWidth = 2;
        x.lineCap = x.lineJoin = 'round';
        x.stroke(mark);
        x.restore();
      }
      // 回転がボタンのときは、お手本で押す側の文字を黄色にする
      const push = g && input.by === 'button' && fx === 'yaw' && i === (g[0] < 0 ? 2 : 3);
      x.fillStyle = push && Math.abs(g[0]) > 0.1 ? '#ffb800' : '#fff';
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
    if (kb) keypad(x, c.id[1], fx, fy, g);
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
    x.fillStyle = auto || st === 'replay' ? '#ffb800' : '#e4491f';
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
  let uiT = 0;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function hud(dt) {
    const mine = st === 'fly' && !auto,
      r = mine ? input.shown(sticks) : input.raw(sticks),
      h = hint && input.ring(hint),
      m = DS.STICKS[set.stick];
    stick($('sl'), r.lx, r.ly, h && [h.lx, h.ly], m.lx, m.ly);
    stick($('sr'), r.rx, r.ry, h && [h.rx, h.ry], m.rx, m.ry);
    $('go').hidden = !(st === 'fly' && !auto && !sim.armed && !sim.crashed && !run.over);
    if ((uiT += dt) < 0.08) return;
    app.hud?.(uiT);
    uiT = 0;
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
      $('hs').textContent = L.free ? mmss(sim.t) : app.score();
    }
    att();
    mapDraw();
  }
  const labels = () => {
    $('bv').innerHTML = '<span>視点：</span>' + VIEWS[view];
    $('bp').innerHTML = '<span>小窓：</span>' + PIPS[set.pip];
    const fr = !locked(L) && !auto && st === 'fly';
    $('bm').textContent = DS.MODES[sim.mode].name;
    $('bm').disabled = !fr;
    $('bm').title = '飛行モード';
    $('bx').hidden = st === 'replay';
    $('br').hidden = st === 'replay' || lite.matches;
    $('bp').hidden = !!L.camOnly || (lite.matches && st !== 'replay');
    if (lite.matches) $('bp').innerHTML = '<span>小窓：</span>' + SUBS[subOf()];
    $('map').hidden = lite.matches && (L.camOnly ? view !== 'fpv' : subOf() !== 'map');
    $('p-pip').textContent = '小窓：' + (L.camOnly ? PIPS.cam : SUBS[subOf()]);
    $('p-pip').disabled = !!L.camOnly;
    $('p-mode').textContent = '飛行モード：' + DS.MODES[sim.mode].name;
    $('p-mode').disabled = !fr;
    $('bm').hidden = lite.matches;
    $('pip').firstElementChild.textContent = L.camOnly
      ? PIPS.cam
      : view === 'fpv' && set.pip === 'cam'
        ? '拡大'
        : PIPS[set.pip];
    app.labels?.();
  };
  const nextView = () => {
      const k = Object.keys(VIEWS);
      view = k[(k.indexOf(view) + 1) % k.length];
      cp.set(0, 0, 0);
      labels();
    },
    nextPip = () => {
      if (L.camOnly) return;
      const key = lite.matches ? 'sub' : 'pip',
        k = Object.keys(lite.matches ? SUBS : PIPS);
      set[key] = k[(k.indexOf(lite.matches ? subOf() : set.pip) + 1) % k.length];
      save();
      labels();
    },
    nextMode = () => {
      if (locked(L) || auto || st !== 'fly') return;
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

  // ---- 一覧と設定 ----
  const seg = (key, name, opts, note) =>
    `<fieldset><legend>${name}</legend><div class="seg">${opts.map(([v, t, off]) => `<label><input type="radio" name="s-${key}" id="s-${key}-${v || 'std'}" value="${v}" ${String(set[key]) === String(v) ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${t}</span></label>`).join('')}</div>${note ? `<p class="note">${note}</p>` : ''}</fieldset>`;
  // 設定の欄。どれを、どの順に出すかは、アプリが決める
  const opt = {
    stick: () => {
      const m = DS.STICKS[set.stick],
        F = DS.FN;
      return (
        seg('stick', 'スティックモード', [
          [1, 'モード1'],
          [2, 'モード2'],
          [3, 'モード3'],
          [4, 'モード4'],
        ]) +
        `<div id="smode"><div><b>左スティック</b>上下：${F.DO[m.ly]}<br>左右：${F.DO[m.lx]}${KEYPAD.matches ? '<br>キー：W A S D' : ''}</div><div><b>右スティック</b>上下：${F.DO[m.ry]}<br>左右：${F.DO[m.rx]}${KEYPAD.matches ? '<br>キー：矢印' : ''}</div></div><p class="note">日本のラジコンはモード1、世界の標準とDJIの初期設定はモード2です。実機で使う方に合わせます。</p>`
      );
    },
    craft: (l) =>
      seg(
        'craft',
        '機体',
        Object.entries(DS.CRAFTS).map(([k, c]) => [k, k === 'custom' ? '部品で組む' : c.name]),
        DS.CRAFTS[craftOf(l)].note +
          (craftOf(l) !== set.craft ? '。このコースはFPV機で飛びます' : '') +
          (set.craft === 'custom'
            ? ''
            : '。部品で組み立てると、ボディ、プロペラ、モーターなどを自分で選べます'),
      ) +
      '<button type="button" class="b" id="gar-go">見た目を見ながら、部品で組み立てる</button>' +
      (set.craft === 'custom' ? DS.buildPanel(set.build) : ''),
    vol: () =>
      seg(
        'vol',
        '音',
        VOL.map((n, i) => [i, n]),
        'モーターと合図の音です。鳴らないときは、端末の音量とマナーモードを確かめてください。',
      ),
    speed: (l) =>
      seg(
        'speed',
        '機体の反応',
        [
          ['', '標準'],
          ['C', 'ゆっくり', l.fixed],
          ['N', 'ふつう', l.fixed],
          ['S', 'スポーツ', l.fixed],
        ],
        l.speedNote,
      ),
    wind: () =>
      seg('wind', '風', [
        ['', '標準'],
        [0, 'なし'],
        [2, '2m'],
        [5, '5m'],
        [8, '8m'],
      ]),
    mode: (l) =>
      seg(
        'mode',
        '飛行モード',
        [['', '標準'], ...Object.entries(DS.MODES).map(([k, v]) => [k, v.name, locked(l)])],
        l.modeNote,
      ),
    sky: () =>
      seg(
        'sky',
        '空',
        Object.entries(DS.SKIES).map(([k, s]) => [k, s.name]),
      ),
  };
  function detail() {
    const l = sel;
    $('ln').textContent = l.name;
    $('aim').textContent = l.aim;
    $('tip').textContent = DS.fillHow(l.tip, set.stick);
    $('cond').innerHTML = [
      ['飛行モード', DS.MODES[modeOf(l)].long],
      ['風', windOf(l) ? `風速${windOf(l)}m（向きは毎回変わる）` : 'なし'],
      ...(app.cond?.(l) || []),
    ]
      .map((r) => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`)
      .join('');
    const m = DS.STICKS[set.stick];
    for (const k in m) $('k-' + k).textContent = DS.FN.DO[m[k]];
    $('segs').innerHTML = app.opts(l).join('');
    $('segq').innerHTML = seg('q', '画質（次に開いたときに変わる）', [
      ['', '自動'],
      ['L', '軽い'],
      ['M', 'ふつう'],
      ['H', 'きれい'],
    ]);
    $('o-voice').checked = set.voice;
    $('o-curve').value = set.curve;
    $('o-zoom').value = set.zoom;
    app.detail?.(l);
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
    sel = find(b.dataset.id);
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
      [orbit.az, orbit.el] = DS.dragTurn(orbit.az, orbit.el, dx, dy);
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
  // 部品を選ぶ画面。開いているあいだは、景色の代わりに組み立て台を描く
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
    fly: () => start(sel),
  });
  const openGarage = () => {
    sc = $('det').scrollTop;
    set.craft = 'custom';
    save();
    $('menu').hidden = true;
    garage.open();
  };
  const setPart = (part, id) => setParts(DS.changePart(set.build, part, id));
  $('det').addEventListener('click', (e) => {
    if (e.target.id === 'gar-go' && world) openGarage();
  });
  $('det').addEventListener('change', (e) => {
    const n = e.target.name;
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
    if (st === 'result') return app.button?.(i);
    if (i === 9) pause(!paused);
    else if (paused) return;
    else if (i === 0) arm();
    else if (i === 3) nextView();
    else if (i === 2) nextPip();
    else if (i === 8 && st === 'fly') again();
    else if (i === 4) gimbal = clamp(gimbal - 5, -90, 20);
    else if (i === 5) gimbal = clamp(gimbal + 5, -90, 20);
  };
  input.on.key = (k) => {
    if (k === 'KeyP' || k === 'Escape') return pause(!paused);
    if (paused) return;
    if (k === 'Enter' || k === 'Space') st === 'replay' ? app.toggle() : arm();
    else if (k === 'KeyC') nextView();
    else if (k === 'KeyV') nextPip();
    else if (k === 'KeyR' && st === 'fly') again();
    else if (k === 'KeyM') nextMode();
    else if (k === 'BracketLeft') gimbal = clamp(gimbal - 5, -90, 20);
    else if (k === 'BracketRight') gimbal = clamp(gimbal + 5, -90, 20);
  };
  $('fly').onclick = () => start(sel);
  $('go').onclick = arm;
  $('bv').onclick = nextView;
  $('bp').onclick = nextPip;
  $('bm').onclick = nextMode;
  $('br').onclick = again;
  $('bx').onclick = () => pause(true);
  $('p-pip').onclick = nextPip;
  $('p-mode').onclick = nextMode;
  $('p-go').onclick = () => pause(false);
  $('p-re').onclick = again;
  $('p-ex').onclick = menu;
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
    app.resize?.();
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
      if (st === 'result') return;
    }
    if (st === 'menu' && !garage.on && $('menu').scrollTop > $('ttl').offsetHeight) {
      slow = cnt = 0;
      return;
    } // 景色が見えないときは描かない
    if (garage.on) input.poll();
    else if (!paused) advance(dt);
    else input.poll();
    if (st === 'result') return; // 今のコマで終わった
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
    app.list();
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
      $('fly').disabled = false;
      $('lead').textContent = cfg.lead;
      app.boot?.();
      document.fonts &&
        document.fonts.ready.then(() =>
          st === 'menu' ? world.course(sel, true) : world.course(L, set.assist > 0 || L.exam),
        );
      DS.ready = true;
      if (!DS.hold) requestAnimationFrame(frame);
    }, 30);
  }
  // 同じ始め方で、最初からやり直す
  function again() {
    auto ? auto.again() : start(L);
  }

  // アプリに渡す状態と道具
  const F = {
    $,
    T,
    set,
    save,
    esc,
    fit,
    lite,
    input,
    snd,
    gl,
    cam,
    cam2,
    opt,
    seg,
    start,
    again,
    menu,
    pause,
    show,
    say,
    toast,
    labels,
    size,
    render: () => render(0, clock),
    detail,
    redraw,
    setPart,
    release,
    openHud,
    nextMode,
    subOf,
    onboard,
    mmss,
    course2,
    get W() {
      return W;
    },
    get H() {
      return H;
    },
    get dpr() {
      return dpr;
    },
    get world() {
      return world;
    },
    get arrow() {
      return arrow;
    },
    get drone() {
      return drone;
    },
    get paused() {
      return paused;
    },
    get view() {
      return view;
    },
    get st() {
      return st;
    },
    set st(v) {
      st = v;
    },
    get sel() {
      return sel;
    },
    set sel(l) {
      sel = l;
      set.sel = l.id;
      save();
    },
    get L() {
      return L;
    },
    set L(v) {
      L = v;
    },
    get sim() {
      return sim;
    },
    set sim(v) {
      sim = v;
    },
    get run() {
      return run;
    },
    set run(v) {
      run = v;
    },
    get auto() {
      return auto;
    },
    set auto(v) {
      auto = v;
    },
    get sticks() {
      return sticks;
    },
    set sticks(v) {
      sticks = v;
    },
    get trail() {
      return trail;
    },
    set trail(v) {
      trail = v;
    },
    set hint(v) {
      hint = v;
    },
  };
  const app = hooks(F);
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
      return { st, sim, run, auto, sticks, view, L };
    },
    set view(v) {
      view = v;
      cp.set(0, 0, 0);
      labels();
    },
    set,
    input,
    garage,
    cam,
    get world() {
      return world;
    },
    F,
  };
  Object.assign(DS.dbg, app.dbg);
};

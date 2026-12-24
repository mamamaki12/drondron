// 部品を選ぶ画面：中央に機体の3D、横に部品の一覧、もう一方に性能を出す
(function () {
  const DS = window.DS;
  if (!window.THREE) return;
  const T = THREE,
    $ = (id) => document.getElementById(id),
    P = DS.PARTS,
    X = DS.partText,
    { clamp } = DS,
    still = matchMedia('(prefers-reduced-motion:reduce)').matches,
    BG = '#142039';

  // なぞった分だけ機体を回す。最初の画面と部品を選ぶ画面で、向きと速さをそろえる。
  // 右へなぞると機体の手前が右へ、下へなぞると手前が下へ動く
  DS.dragTurn = (side, up, dx, dy) => [side + dx * 0.011, clamp(up + dy * 0.011, -1.5, 1.5)];

  // 性能。bar は棒の長さ（0〜1）で、選べる部品で組んだときのほぼ最大を1とする
  const STATS = [
    {
      name: '推進力',
      val: (q) => q.twr,
      text: (v) => [v.toFixed(1), '倍'],
      bar: (v) => v / 12,
      note: '全開の推力が、機体の重さの何倍か',
    },
    {
      name: 'コントロール性',
      short: '操縦性',
      val: (q) => q.tilt,
      text: (v) => [v.toFixed(3), '秒'],
      bar: (v) => 0.07 / v,
      note: '30度傾くまでの時間。短いほど素早く動く',
    },
    {
      name: '最高速度',
      val: (q) => q.top * 3.6,
      text: (v) => [v.toFixed(0), 'km/h'],
      bar: (v) => v / 240,
      note: '高さを保ったまま出せる速さ',
    },
    {
      name: '飛行時間',
      val: (q) => q.minutes,
      text: (v) => [v.toFixed(0), '分'],
      bar: (v) => v / 35,
      note: '電池が残り20%になるまでのホバリング',
    },
    {
      name: '重さ',
      val: (q) => q.mass * 1000,
      text: (v) => [v.toFixed(0), 'g'],
      bar: (v) => v / 1800,
      note: '電池も入れた全体の重さ',
    },
  ];
  const measure = (b) => {
    const r = DS.assemble(b);
    return { ...r.stat, ...DS.feel(r) };
  };
  const TABS = ['sample', ...X.GROUPS.flatMap((g) => g[2])];
  // 小さい部品を選んでいるときは、その部品に寄る（機体全体を1としたときの、見える範囲）
  const NEAR = { motor: 0.42, battery: 0.7, esc: 0.5, fc: 0.5, cam: 0.45, rx: 0.5, cover: 0.7 };

  // 組み立て台：1cmごとに線、10cmごとに太い線と数字のあるカッティングマット
  function mat() {
    const S = 1.2,
      N = 2048,
      k = N / 120,
      c = DS.gfx.canvas(N, N, (x) => {
        x.fillStyle = '#132645';
        x.fillRect(0, 0, N, N);
        for (let i = 0; i <= 120; i++) {
          x.strokeStyle = `rgba(214,230,255,${i % 10 ? (i % 5 ? 0.07 : 0.14) : 0.34})`;
          x.lineWidth = i % 10 ? 1.5 : 3;
          x.beginPath();
          x.moveTo(i * k, 0);
          x.lineTo(i * k, N);
          x.moveTo(0, i * k);
          x.lineTo(N, i * k);
          x.stroke();
        }
        x.fillStyle = 'rgba(224,236,255,.6)';
        x.font = '700 22px sans-serif';
        for (let i = 10; i < 120; i += 10) {
          const n = Math.abs(i - 60);
          x.fillText(n, i * k + 6, N / 2 - 7);
          if (n) x.fillText(n, N / 2 + 6, i * k - 7);
        }
        // 端は背景に溶かす
        const g = x.createRadialGradient(N / 2, N / 2, N * 0.24, N / 2, N / 2, N / 2);
        g.addColorStop(0, '#000');
        g.addColorStop(1, 'transparent');
        x.globalCompositeOperation = 'destination-in';
        x.fillStyle = g;
        x.fillRect(0, 0, N, N);
      }),
      t = DS.gfx.tex(c);
    t.anisotropy = 8;
    const m = new T.Mesh(
      new T.PlaneGeometry(S, S),
      new T.MeshStandardMaterial({
        map: t,
        roughness: 0.95,
        envMapIntensity: 0.35,
        transparent: true,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
    return m;
  }
  // 黒いカーボンにも映り込みが出るよう、四角い照明を並べた部屋を周りの映り込みに使う
  function env(gl) {
    const s = new T.Scene(),
      box = (c, i, x, y, z, w, h, d) => {
        const m = new T.Mesh(
          new T.BoxGeometry(w, h, d),
          new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide }),
        );
        m.position.set(x, y, z);
        s.add(m);
      };
    box('#33415c', 1, 0, 0, 0, 20, 12, 20);
    box('#ffffff', 5, 0, 5.4, 0, 7, 0.2, 5);
    box('#dfeaff', 6, -8, 1.5, 3, 0.2, 5, 6);
    box('#ffe6cf', 6, 7, 1.5, -6, 5, 4, 0.2);
    const pm = new T.PMREMGenerator(gl),
      t = pm.fromScene(s, 0.02).texture;
    pm.dispose();
    s.traverse((o) => {
      if (!o.geometry) return;
      o.geometry.dispose();
      o.material.dispose();
    });
    return t;
  }

  DS.Garage = class {
    constructor(gl, app) {
      this.gl = gl;
      this.app = app;
      this.on = false;
      this.tab = 'sample';
      this.past = []; // 「元に戻す」ための、前の組み合わせ
      this.also = [];
      this.pan = new Map();
      $('g-x').onclick = () => this.close();
      $('g-fly').onclick = () => {
        this.close(true);
        app.fly();
      };
      $('g-undo').onclick = () => {
        const b = this.past.pop();
        this.apply(b, [], true);
        if (!this.past.length) $('g-t').focus({ preventScroll: true });
      };
      $('g-tabs').onclick = (e) => {
        const t = e.target.closest('[data-tab]');
        if (t) this.go(t.dataset.tab);
      };
      $('g-list').onclick = (e) => {
        const t = e.target.closest('[data-id]');
        if (t) this.pick(t.dataset.id);
      };
      $('gar').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.close();
      });
      this.turn();
    }
    // 機体を回す・近づける
    turn() {
      const v = $('g-view'),
        gap = () => {
          const [a, b] = [...this.pan.values()];
          return Math.hypot(a.x - b.x, a.y - b.y);
        };
      v.addEventListener('pointerdown', (e) => {
        v.setPointerCapture(e.pointerId);
        this.pan.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.held = true;
        this.to = null;
      });
      v.addEventListener('pointermove', (e) => {
        const p = this.pan.get(e.pointerId);
        if (!p) return;
        const two = this.pan.size === 2,
          was = two && gap();
        if (!two)
          [this.yaw, this.pitch] = DS.dragTurn(
            this.yaw,
            this.pitch,
            e.clientX - p.x,
            e.clientY - p.y,
          );
        p.x = e.clientX;
        p.y = e.clientY;
        if (two && was) this.zoom = clamp((this.zoom * was) / gap(), 0.35, 1.7);
      });
      for (const k of ['pointerup', 'pointercancel'])
        v.addEventListener(k, (e) => this.pan.delete(e.pointerId));
      v.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.35, 1.7);
        },
        { passive: false },
      );
      v.addEventListener('keydown', (e) => {
        const d =
          { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.12] }[e.key] ||
          (e.key === 'ArrowDown' && [0, -0.12]);
        if (!d) return;
        e.preventDefault();
        this.held = true;
        this.to = null;
        this.yaw += d[0];
        this.pitch = clamp(this.pitch + d[1], -1.5, 1.5);
      });
      // ボタンで決まった向きへ。「ななめ」は、選んでいる部品が見える、はじめの向きに戻す
      $('g-turn').onclick = (e) => {
        const k = e.target.dataset.turn;
        if (!k) return;
        this.held = k !== 'auto';
        this.to = { top: [0.5, 1.5], side: [Math.PI / 2, 0.03], under: [0.5, -1.5] }[k] || null;
      };
    }
    scene() {
      const s = (this.sc = new T.Scene());
      s.background = new T.Color(BG);
      s.fog = new T.Fog(BG, 1, 2);
      s.environment = env(this.gl);
      s.add(mat());
      const l = new T.DirectionalLight('#fff4e6', 1.9);
      l.position.set(0.55, 1.5, -0.5);
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      Object.assign(l.shadow.camera, {
        left: -0.55,
        right: 0.55,
        top: 0.55,
        bottom: -0.55,
        near: 0.5,
        far: 3,
      });
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.002;
      l.shadow.radius = 4;
      s.add(l);
      // 後ろからの光で、黒い部品の輪郭を出す
      const rim = new T.DirectionalLight('#a9c8ff', 0.8);
      rim.position.set(-1, 0.45, 0.25);
      s.add(rim);
      // 下から見るときだけ、見ている側から照らす
      s.add((this.lamp = new T.DirectionalLight('#fff', 0)), this.lamp.target);
      this.cam = new T.PerspectiveCamera(30, 1, 0.02, 12);
    }
    open() {
      if (!this.sc) this.scene();
      this.on = true;
      this.past = [];
      this.also = [];
      this.was = null;
      this.now = measure(this.app.get());
      this.yaw = 0.62;
      this.pitch = 0.5;
      this.zoom = 1;
      this.held = false;
      this.to = null;
      this.at = null;
      this.sky = this.gl.toneMappingExposure;
      this.gl.toneMappingExposure = 1;
      $('gar').hidden = false;
      this.model();
      this.go(this.tab);
      this.side();
      $('g-t').focus({ preventScroll: true });
    }
    close(quiet) {
      this.on = false;
      $('gar').hidden = true;
      this.gl.toneMappingExposure = this.sky;
      this.pan.clear();
      if (this.g) DS.dropDrone(this.g);
      this.g = null;
      if (!quiet) this.app.close();
    }
    // 種類を切り替える。合わない部品は下にまとめ、選んでいるあいだは並びを変えない
    go(tab) {
      this.tab = tab;
      this.zoom = 1;
      const b = this.app.get();
      this.order =
        tab === 'sample'
          ? null
          : Object.keys(P[tab].items)
              .map((id) => [id, X.swap(b, tab, id).why ? 1 : 0])
              .sort((x, y) => x[1] - y[1])
              .map((v) => v[0]);
      this.list();
      $('g-tabs').innerHTML = TABS.map(
        (k) =>
          `<button type="button" data-tab="${k}" aria-pressed="${k === tab}">${k === 'sample' ? 'サンプル' : P[k].short}</button>`,
      ).join('');
      $('g-list').scrollTop = 0;
      for (const id of ['g-list', 'g-tabs']) {
        const n = $(id).querySelector('[aria-pressed="true"]');
        if (n && !(id === 'g-list' && n === $(id).querySelector('.g-it')))
          n.scrollIntoView({ block: 'nearest', inline: 'center' });
      }
      $('g-tabs').querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    }
    pick(id) {
      const b = this.app.get();
      if (this.tab === 'sample') {
        const q = DS.BUILDS.find((v) => v.id === id);
        if (!X.isBuild(q, b)) this.apply({ ...q.parts }, []);
      } else {
        const r = X.swap(b, this.tab, id);
        if (r.why || r.b[this.tab] === b[this.tab]) return;
        this.apply(r.b, this.tab === 'frame' ? [] : r.also);
      }
      $('g-list').querySelector(`[data-id="${id}"]`).focus({ preventScroll: true });
    }
    apply(b, also, back) {
      const old = this.app.get();
      if (!back) this.past.push(old);
      this.app.set(b);
      this.was = this.now;
      this.now = measure(b);
      this.also = also;
      this.model(DS.PART_KEYS.filter((k) => b[k] !== old[k]));
      this.list();
      this.side();
    }
    // 性能と、お知らせ
    side() {
      const b = this.app.get(),
        r = DS.assemble(b);
      $('g-undo').disabled = !this.past.length;
      if (!$('g-stat').firstChild)
        $('g-stat').innerHTML = STATS.map(
          (s) =>
            `<div><span>${s.short ? `<span class="g-l">${s.name}</span><span class="g-s">${s.short}</span>` : s.name}</span><b></b><div class="g-bar"><u hidden></u><i></i></div><em></em></div>`,
        ).join('');
      STATS.forEach((s, i) => {
        const el = $('g-stat').children[i],
          v = s.val(this.now),
          [n, unit] = s.text(v),
          old = this.was && s.val(this.was),
          diff = this.was && s.text(old)[0] !== n,
          bar = (x) => clamp(s.bar(x), 0.02, 1);
        el.querySelector('b').innerHTML = `${n}<small>${unit}</small>`;
        el.querySelector('i').style.transform = `scaleX(${bar(v)})`;
        const u = el.querySelector('u');
        u.hidden = !diff;
        if (diff) u.style.left = bar(old) * 100 + '%';
        el.querySelector('em').innerHTML =
          (diff ? `<strong>前は ${s.text(old).join('')}</strong>` : '') + s.note;
      });
      $('g-msg').innerHTML = [
        ...(this.also.length
          ? [
              `<p>合うように、${this.also.map((k) => `${P[k].short}を ${r.parts[k].name}`).join('、')} に替えました。</p>`,
            ]
          : []),
        ...r.warn.map((t) => `<p class="care">${t}</p>`),
      ].join('');
    }
    list() {
      const b = this.app.get(),
        k = this.tab,
        item = (id, on, name, spec, tag = '', off = false) =>
          `<button type="button" class="g-it" data-id="${id}" aria-pressed="${on}" ${off ? 'disabled' : ''}><b>${name}</b>${spec ? `<span>${spec}</span>` : ''}${tag ? `<i>${tag}</i>` : ''}</button>`;
      let html;
      if (k === 'sample')
        html =
          '<p class="g-role">まずサンプルを選んで、部品を1つずつ替えるのが簡単です。</p>' +
          DS.BUILDS.map((q) => item(q.id, X.isBuild(q, b), q.name, q.note)).join('');
      else {
        const r = DS.assemble(b),
          [need, ok] = X.NEED[k](r.parts, r.stat);
        html =
          `<p class="g-role">${X.ROLE[k]}${X.OPTION.includes(k) ? '付けなくても飛べます。' : ''}${k === 'frame' ? '替えると、ほかの部品もそのフレームに合うものに替わります。' : ''}${need ? `<b>${ok ? '条件' : '条件に合っていません'}：${need}</b>` : ''}</p>` +
          this.order
            .map((id) => {
              const p = P[k].items[id],
                on = id === b[k],
                s = X.swap(b, k, id),
                tag = s.why
                  ? `合わない：${s.why}`
                  : k !== 'frame' && s.also.length
                    ? `${s.also.map((v) => P[v].short).join('と')}も替わる`
                    : '';
              return (
                item(id, on, p.name, X.SPEC[k](p), tag, !!s.why) +
                (on && p.src
                  ? `<p class="g-src">${[p.src, p.src2]
                      .filter(Boolean)
                      .map((u) => X.link(u, '出典'))
                      .join('')}${X.shop(p)}</p>${
                      p.mhz900
                        ? '<p class="g-src">900MHz帯の海外向けの製品は、日本では使えないものがあります。買う前に技適の有無を確かめてください。</p>'
                        : ''
                    }`
                  : '')
              );
            })
            .join('');
      }
      $('g-list').innerHTML =
        html +
        `<details><summary>性能の数字の見かた</summary>${STATS.map((s) => `<p><b>${s.name}</b>：${s.note}</p>`).join('')}<p>部品の公表値から計算した目安です。最高速度は、風がなく、電池が満充電のときの計算です。棒の黄色い印は、1つ前の組み合わせの値です。</p><p>3Dの大きさは、フレーム、モーター、プロペラ、電池、ガードの公表値に合わせています。形と色、基板やカメラの大きさは目安です。モーターの側面には、型番の数字とKVを入れています。</p></details>`;
    }
    // 今の部品で機体を作り直す。替わった部品は、上から降りてきて付く
    model(changed = []) {
      if (this.g) DS.dropDrone(this.g);
      const c = DS.CRAFTS.custom,
        g = (this.g = DS.buildDrone('custom'));
      g.position.y = c.foot[1] + 0.001;
      this.sc.add(g);
      g.updateMatrixWorld(true);
      for (const l of g.userData.leds) l.scale.setScalar(0.014);
      this.fall = still ? [] : g.children.filter((o) => changed.includes(o.userData.part));
      for (const o of this.fall) o.userData.y0 = o.position.y;
      this.ft = 0;
      // 部品ごとの場所。4つある部品は、前の右側のものを見る
      this.spot = {};
      for (const o of g.children) {
        const k = o.userData.part;
        if (!k || !NEAR[k]) continue;
        if (k === 'motor' && !(o.position.x > 0 && o.position.z < 0)) continue;
        (this.spot[k] ||= new T.Box3()).expandByObject(o);
      }
    }
    draw(W, H, dt, t) {
      const { gl, cam, sc } = this,
        r = $('g-view').getBoundingClientRect(),
        c = DS.CRAFTS.custom;
      if (r.width < 10 || r.height < 10) return;
      // 降りてくる動き
      if (this.fall.length) {
        this.ft = Math.min(1, this.ft + dt / 0.4);
        const k = (1 - this.ft) ** 3 * c.size * 0.55;
        for (const o of this.fall) o.position.y = o.userData.y0 + k;
        if (this.ft === 1) this.fall = [];
      }
      DS.animDrone(this.g, [0, 0, 0, 0], t, dt, false);
      if (!this.held && !still) this.yaw += dt * 0.16;
      const box = this.spot[this.tab],
        to = box ? box.getCenter(new T.Vector3()) : new T.Vector3(0, c.foot[1] + 0.01, 0),
        size = c.size * 1.08 * (box ? NEAR[this.tab] : 1) * this.zoom;
      if (!this.at) this.at = { p: to.clone(), s: size };
      // 自分で回すまでは、選んでいる部品が見える高さから見る（板の下に付く電池などは低くから）
      if (!this.held)
        this.pitch += ((box && to.y < c.foot[1] ? 0.06 : 0.5) - this.pitch) * Math.min(1, dt * 5);
      const f = still ? 1 : 1 - Math.exp(-dt * 7);
      if (this.to) {
        const d = this.to[0] - this.yaw;
        this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * f; // 近いほうへ回る
        this.pitch += (this.to[1] - this.pitch) * f;
      }
      this.at.p.lerp(to, f);
      this.at.s += (size - this.at.s) * f;
      // 機体が枠に収まる距離。枠の外も描くので、視野角は画面全体の高さに直す
      const half = Math.tan((13 * Math.PI) / 180),
        d = this.at.s / (half * Math.min(1, r.width / r.height)),
        cp = Math.cos(this.pitch);
      cam.position.set(
        this.at.p.x + Math.sin(this.yaw) * cp * d,
        this.at.p.y + Math.sin(this.pitch) * d,
        this.at.p.z - Math.cos(this.yaw) * cp * d,
      );
      cam.lookAt(this.at.p);
      this.lamp.position.copy(cam.position);
      this.lamp.target.position.copy(this.at.p);
      this.lamp.intensity = 1.6 * clamp(-this.pitch * 1.5, 0, 1);
      cam.fov = (2 * Math.atan((half * H) / r.height) * 180) / Math.PI;
      cam.aspect = W / H;
      cam.setViewOffset(W, H, W / 2 - (r.left + r.width / 2), H / 2 - (r.top + r.height / 2), W, H);
      sc.fog.near = d + 0.15;
      sc.fog.far = d + 1.1;
      gl.setScissorTest(false);
      gl.setViewport(0, 0, W, H);
      gl.shadowMap.autoUpdate = true;
      gl.clear();
      gl.render(sc, cam);
    }
  };
})();

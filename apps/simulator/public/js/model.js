// 部品から組んだ機体の3Dモデル。前方は -z。
// 寸法はミリメートルで書き、最後にメートルへ直す。公表値のある大きさ（フレーム、モーター、プロペラ、電池、ガード）はその値、
// ほかの大きさと、形・色は目安。どの部品も、プロペラの回る範囲と、ほかの部品を避けて置く。
(function () {
  const DS = window.DS,
    T = THREE,
    PI = Math.PI,
    { canvas, tex, merge } = DS.gfx;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const { sin, cos, sqrt, min, max, abs, hypot } = Math;

  // ---- 質感 ----
  // 高さの絵（0〜1を返す関数）から、凹凸の向きの絵を作る。端はつながる
  const relief = (n, depth, h) =>
    canvas(n, n, (x) => {
      const im = x.createImageData(n, n),
        a = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = h(i / n, j / n);
      const at = (i, j) => a[((j + n) % n) * n + ((i + n) % n)];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const dx = (at(i - 1, j) - at(i + 1, j)) * depth,
            dy = (at(i, j + 1) - at(i, j - 1)) * depth,
            l = hypot(dx, dy, 1),
            k = (j * n + i) * 4;
          im.data[k] = (dx / l) * 127 + 128;
          im.data[k + 1] = (-dy / l) * 127 + 128;
          im.data[k + 2] = (1 / l) * 127 + 128;
          im.data[k + 3] = 255;
        }
      x.putImageData(im, 0, 0);
    });
  const tile = (c, mm, srgb) => tex(c, [1 / mm[0], 1 / mm[1]], srgb);
  const rnd = (i) => {
    const s = sin(i * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const phys = (color, roughness, o) => new T.MeshPhysicalMaterial({ color, roughness, ...o });

  // 使い回す質感。最初に使うときに作る
  let mats;
  function materials() {
    if (mats) return mats;
    // 3K の綾織りカーボン：2本ずつずれて上下する、幅2mmの束
    const over = (i, j) => (i + j) % 4 < 2,
      N = 256,
      k = 8;
    const weave = (u, v) => {
      const i = Math.floor(u * k),
        j = Math.floor(v * k),
        fu = u * k - i,
        fv = v * k - j,
        f = over(i, j) ? fu : fv;
      return { up: over(i, j), h: sqrt(max(0, 1 - (2 * f - 1) ** 2)), i, j, f };
    };
    const twill = canvas(N, N, (x) => {
      const im = x.createImageData(N, N);
      for (let b = 0; b < N; b++)
        for (let a = 0; a < N; a++) {
          const w = weave(a / N, b / N),
            line = rnd((w.up ? a : b) * 3.7) * 9,
            c = (w.up ? 47 : 21) + line + w.h * 9,
            q = (b * N + a) * 4;
          im.data[q] = c;
          im.data[q + 1] = c + 1;
          im.data[q + 2] = c + 3;
          im.data[q + 3] = 255;
        }
      x.putImageData(im, 0, 0);
    });
    const twillN = relief(N, 1.6, (u, v) => weave(u, v).h);
    // 布のベルト：斜めの畝
    const rib = relief(
      64,
      2.2,
      (u, v) => abs(sin((u * 4 + v * 4) * PI)) * 0.6 + abs(sin(v * 16 * PI)) * 0.4,
    );
    // 3Dプリントの積層
    const layer = relief(32, 1.6, (u, v) => abs(sin(v * 4 * PI)));
    // 樹脂のざらつき
    const grain = relief(128, 0.9, (u, v) => rnd(Math.floor(u * 128) + Math.floor(v * 128) * 131));
    // 巻いた銅線
    const wire = relief(64, 2.4, (u, v) => sqrt(max(0, 1 - (((v * 8) % 1) * 2 - 1) ** 2)));
    // ねじ山
    const thread = relief(32, 2.6, (u, v) => abs(((v * 4 + u) % 1) * 2 - 1));
    const n2 = (s) => new T.Vector2(s, s);
    const board = (seed, draw) =>
      tex(
        canvas(512, 512, (x) => {
          x.fillStyle = '#101316';
          x.fillRect(0, 0, 512, 512);
          // 配線の筋
          for (let i = 0; i < 150; i++) {
            let a = rnd(seed + i) * 512,
              b = rnd(seed + i + 0.3) * 512;
            x.strokeStyle = `rgba(${i % 3 ? '60,72,80' : '88,98,92'},.55)`;
            x.lineWidth = i % 5 ? 2 : 5;
            x.beginPath();
            x.moveTo(a, b);
            for (let s = 0; s < 3; s++) {
              const l = 20 + rnd(seed + i + s) * 60,
                d = (Math.floor(rnd(seed + i * 2 + s) * 8) * PI) / 4;
              x.lineTo((a += cos(d) * l), (b += sin(d) * l));
            }
            x.stroke();
            x.fillStyle = '#6d7276';
            x.beginPath();
            x.arc(a, b, 3, 0, 7);
            x.fill();
          }
          draw(x);
        }),
      );
    const pads = (x, list) => {
      for (const [a, b, w, h] of list) {
        x.fillStyle = '#c9a552';
        x.fillRect(a, b, w, h);
        x.fillStyle = 'rgba(255,240,200,.35)';
        x.fillRect(a, b, w, h * 0.4);
      }
    };
    mats = {
      carbon: phys('#ffffff', 0.42, {
        map: tile(twill, [16, 16]),
        normalMap: tile(twillN, [16, 16], false),
        normalScale: n2(0.55),
        clearcoat: 0.55,
        clearcoatRoughness: 0.28,
        specularIntensity: 0.9,
      }),
      edge: phys('#0d0e10', 0.75), // 切り口
      nylon: phys('#191b1e', 0.62, {
        normalMap: tile(grain, [12, 12], false),
        normalScale: n2(0.35),
      }),
      steel: phys('#c9ccd1', 0.24, { metalness: 1 }),
      screw: phys('#2b2d31', 0.36, { metalness: 0.9 }),
      hole: phys('#050506', 0.9),
      thread: phys('#a9adb3', 0.3, {
        metalness: 1,
        normalMap: tile(thread, [8, 3.2], false),
        normalScale: n2(1.2),
      }),
      alu: phys('#aeb3b9', 0.36, { metalness: 1 }),
      bell: phys('#1b1c20', 0.33, { metalness: 0.85, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
      iron: phys('#54575c', 0.45, { metalness: 0.9 }),
      copper: phys('#b4622c', 0.32, {
        metalness: 0.92,
        normalMap: tile(wire, [4, 4], false),
        normalScale: n2(1),
      }),
      magnet: phys('#8d9197', 0.3, { metalness: 1 }),
      chip: phys('#16181b', 0.5),
      jst: phys('#e6dfcb', 0.5),
      solder: phys('#c3c7cc', 0.28, { metalness: 1 }),
      rubber: phys('#17181a', 0.88),
      tpu: phys('#22252a', 0.72, { normalMap: tile(layer, [2, 2.4], false), normalScale: n2(0.5) }),
      foam: phys('#1c1d1f', 0.96, {
        normalMap: tile(grain, [20, 20], false),
        normalScale: n2(1.1),
      }),
      strap: phys('#1d2025', 0.86, {
        normalMap: tile(rib, [5, 5], false),
        normalScale: n2(1.1),
        sheen: 0.5,
        sheenRoughness: 0.6,
        sheenColor: new T.Color('#5b6675'),
      }),
      red: phys('#b3180f', 0.42, { clearcoat: 0.2 }),
      black: phys('#141517', 0.45, { clearcoat: 0.2 }),
      xt: phys('#e9b310', 0.42),
      gold: phys('#d8ac4e', 0.25, { metalness: 1 }),
      led: phys('#f4f1df', 0.3),
      glass: phys('#0a0d1c', 0.04, {
        clearcoat: 1,
        clearcoatRoughness: 0,
        iridescence: 0.8,
        iridescenceIOR: 1.6,
      }),
      white: phys('#b9bdc2', 0.55, {
        normalMap: tile(grain, [12, 12], false),
        normalScale: n2(0.3),
      }),
      redNylon: phys('#8f170f', 0.52, {
        normalMap: tile(grain, [12, 12], false),
        normalScale: n2(0.3),
      }),
      dome: phys('#c8431f', 0.28, { clearcoat: 0.8, clearcoatRoughness: 0.12, side: T.DoubleSide }),
      escTop: phys('#ffffff', 0.4, {
        map: board(3, (x) => {
          pads(
            x,
            [0, 1, 2].flatMap((i) => [
              [8, 70 + i * 58, 34, 38],
              [8, 270 + i * 58, 34, 38],
              [470, 70 + i * 58, 34, 38],
              [470, 270 + i * 58, 34, 38],
            ]),
          );
          pads(x, [
            [190, 462, 56, 44],
            [266, 462, 56, 44],
          ]);
        }),
        clearcoat: 0.5,
        clearcoatRoughness: 0.25,
      }),
      fcTop: phys('#ffffff', 0.4, {
        map: board(11, (x) => {
          pads(
            x,
            Array.from({ length: 9 }, (_, i) => [
              [100 + i * 35, 484, 20, 24],
              [6, 110 + i * 34, 24, 18],
            ]).flat(),
          );
          x.fillStyle = '#e8ecef';
          x.font = '700 26px sans-serif';
          x.fillText('FC', 372, 150);
          x.beginPath();
          x.moveTo(256, 60);
          x.lineTo(276, 92);
          x.lineTo(236, 92);
          x.fill();
        }),
        clearcoat: 0.5,
        clearcoatRoughness: 0.25,
      }),
    };
    for (const m of Object.values(mats)) m.userData.keep = true;
    return mats;
  }

  // ---- 形 ----
  const indexed = (g) => {
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    return g;
  };
  const uvScale = (g, a, b) => {
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * a, u.getY(i) * b);
    return g;
  };
  const cyl = (a, b, h, s = 28, open = false) =>
    uvScale(new T.CylinderGeometry(a, b, h, s, 1, open), 2 * PI * max(a, b), h);
  const ball = (r, s = 20) => new T.SphereGeometry(r, s, Math.ceil(s / 2));
  // 回転体。p は [半径, 高さ] を下から順に。角は折り目のまま残す
  const lathe = (p, s = 40) => {
    const gs = [];
    for (let i = 0; i < p.length - 1; i++) {
      const [r0, y0] = p[i],
        [r1, y1] = p[i + 1];
      const g = new T.CylinderGeometry(r1, r0, y1 - y0 || 1e-6, s, 1, true);
      if (y1 === y0) {
        // 水平な輪：円柱では向きが決まらないので、面を作り直す
        g.dispose();
        const q = new T.RingGeometry(min(r0, r1), max(r0, r1), s);
        q.rotateX(r1 < r0 ? -PI / 2 : PI / 2);
        q.translate(0, y0, 0);
        gs.push(uvScale(q, 2 * max(r0, r1), 2 * max(r0, r1)));
        continue;
      }
      if (y1 < y0) {
        // 内側の面（下へ戻る）は、裏返して内向きにする
        g.dispose();
        const q = new T.CylinderGeometry(r0, r1, y0 - y1, s, 1, true);
        q.index.array.reverse();
        const n = q.attributes.normal;
        for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
        q.translate(0, (y0 + y1) / 2, 0);
        gs.push(uvScale(q, 2 * PI * max(r0, r1), y0 - y1));
        continue;
      }
      g.translate(0, (y0 + y1) / 2, 0);
      gs.push(uvScale(g, 2 * PI * max(r0, r1), hypot(y1 - y0, r1 - r0)));
    }
    return merge(gs);
  };
  // 角の丸い箱
  function rbox(w, h, d, r = 1, s = 3) {
    r = min(r, w / 2, h / 2, d / 2);
    const n = 2 * s + 1,
      g = new T.BoxGeometry(2, 2, 2, n, n, n),
      p = g.attributes.position,
      q = g.attributes.normal,
      u = g.attributes.uv,
      half = [w / 2 - r, h / 2 - r, d / 2 - r];
    const part = (c) => {
      const i = Math.round(((c + 1) / 2) * n);
      return i <= s ? [-1 + i / s, -1] : [(i - s - 1) / s, 1];
    };
    for (let i = 0; i < p.count; i++) {
      const a = [p.getX(i), p.getY(i), p.getZ(i)].map(part),
        l = hypot(...a.map((v) => v[0])),
        o = a.map((v) => v[0] / l),
        e = a.map((v, k) => v[1] * half[k] + o[k] * r);
      p.setXYZ(i, ...e);
      q.setXYZ(i, ...o);
      const m = o.map(abs);
      m[1] >= m[0] && m[1] >= m[2]
        ? u.setXY(i, e[0], e[2])
        : m[0] >= m[2]
          ? u.setXY(i, e[2], e[1])
          : u.setXY(i, e[0], e[1]);
    }
    return g;
  }
  // 板：平らな面と切り口を分けて返す。形は上から見た [x, z]、厚みは y の 0〜t
  function plate(shape, t, bevel = 0.35, seg = 10) {
    const g = new T.ExtrudeGeometry(shape, {
      depth: t - 2 * bevel,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 1,
      curveSegments: seg,
    });
    g.translate(0, 0, bevel);
    g.rotateX(PI / 2); // 形の y が +z、押し出しは下向きになる
    g.translate(0, t, 0);
    const cut = (from, count) => {
      const q = new T.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) {
        const a = g.attributes[k];
        q.setAttribute(
          k,
          new T.BufferAttribute(
            a.array.slice(from * a.itemSize, (from + count) * a.itemSize),
            a.itemSize,
          ),
        );
      }
      return indexed(q);
    };
    const [a, b] = g.groups;
    return [cut(a.start, a.count), cut(b.start, b.count)];
  }
  const poly = (pts) => {
    const s = new T.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    return s;
  };
  // 角を丸めた多角形
  const soft = (pts, r, S = T.Shape) => {
    const s = new S(),
      n = pts.length;
    pts.forEach((p, i) => {
      const a = pts[(i + n - 1) % n],
        b = pts[(i + 1) % n],
        go = (q) => {
          const l = hypot(q[0] - p[0], q[1] - p[1]),
            k = min(r, l / 2) / l;
          return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
        },
        u = go(a),
        v = go(b);
      i ? s.lineTo(...u) : s.moveTo(...u);
      s.quadraticCurveTo(...p, ...v);
    });
    s.closePath();
    return s;
  };
  const rect = (x, y, w, h, r, S) =>
    soft(
      [
        [x - w / 2, y - h / 2],
        [x + w / 2, y - h / 2],
        [x + w / 2, y + h / 2],
        [x - w / 2, y + h / 2],
      ],
      r,
      S,
    );
  const dot = (x, y, r) => {
    const p = new T.Path();
    p.absarc(x, y, r, 0, 2 * PI, true);
    return p;
  };
  const tube = (pts, r, s = 8) => {
    const c = new T.CatmullRomCurve3(
      pts.map((p) => V(...p)),
      false,
      'centripetal',
    );
    return uvScale(new T.TubeGeometry(c, pts.length * 7, r, s), c.getLength(), 2 * PI * r);
  };

  // 部品と質感ごとに形をためて、最後に1つずつのメッシュへまとめる
  class Kit {
    constructor(root) {
      this.root = root;
      this.bins = new Map();
      this.part = '';
      this.m = new T.Matrix4();
    }
    // 位置と向きを変えて f の中を作る
    at(x, y, z, rot, f) {
      const old = this.m;
      this.m = old
        .clone()
        .multiply(
          new T.Matrix4().compose(
            V(x, y, z),
            new T.Quaternion().setFromEuler(new T.Euler(...(rot || [0, 0, 0]), 'YXZ')),
            V(1, 1, 1),
          ),
        );
      f();
      this.m = old;
    }
    add(mat, geo, x = 0, y = 0, z = 0, rot) {
      const g = indexed(geo),
        m = new T.Matrix4()
          .makeRotationFromEuler(new T.Euler(...(rot || [0, 0, 0]), 'YXZ'))
          .setPosition(x, y, z);
      g.applyMatrix4(m.premultiply(this.m));
      const k = this.part + '|' + mat.uuid;
      if (!this.bins.has(k)) this.bins.set(k, { part: this.part, mat, gs: [] });
      this.bins.get(k).gs.push(g);
    }
    sheet(face, side, shape, t, y, bevel) {
      const [a, b] = plate(shape, t, bevel);
      this.add(face, a, 0, y, 0);
      this.add(side, b, 0, y, 0);
    }
    done() {
      for (const { part, mat, gs } of this.bins.values()) {
        const g = merge(gs);
        g.scale(0.001, 0.001, 0.001);
        for (const q of gs) q.dispose();
        const m = new T.Mesh(g, mat);
        m.castShadow = m.receiveShadow = true;
        m.userData.part = part;
        this.root.add(m);
      }
      return this.root;
    }
  }
  // 六角穴のボタンねじ。y が座面で、dir=1 なら上向き
  const bolt = (k, r, x, y, z, dir = 1) => {
    const h = r * 1.05,
      m = materials();
    k.at(x, y, z, dir > 0 ? null : [PI, 0, 0], () => {
      k.add(
        m.screw,
        lathe(
          [
            [r * 1.85, 0],
            [r * 1.75, h * 0.5],
            [r * 1.25, h],
            [r * 0.8, h],
          ],
          18,
        ),
      );
      k.add(m.hole, cyl(r * 0.8, r * 0.8, 0.1, 6), 0, h * 0.55, 0);
    });
  };

  // ---- モーター ----
  // 固定子の大きさ st から、外側の大きさを決める（2207 で直径27.6mm、本体の高さ約18mm）
  const motorSize = (p) => {
    const [d, h] = p.st;
    return { r: d / 2 + 2.8 * min(1, d / 22), h: h + 5 + d * 0.27, base: 2.6 + d * 0.03 };
  };
  const ACCENT = ['#d8481c', '#2878c8', '#c49a3a', '#7a4fb5', '#23967c', '#b8bcc2', '#c22a44'];
  const pickOf = (id, list) =>
    list[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];
  function motor(p, id, hole) {
    const m = materials(),
      { r, h, base } = motorSize(p),
      g = new T.Group(),
      k = new Kit(g),
      sr = p.st[0] / 2,
      air = p.shaft === 'air',
      acc = phys(air ? '#b9bdc3' : pickOf(id, ACCENT), 0.32, { metalness: 0.9, clearcoat: 0.3 });
    k.part = 'motor';
    // 取り付け台：十字の足と、ねじ穴の座
    const arm = hole / 2 + 2.4,
      cross = new T.Shape();
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 2 + PI / 4;
      cross[i ? 'lineTo' : 'moveTo'](cos(a - 0.62) * sr * 0.72, sin(a - 0.62) * sr * 0.72);
      const e = [cos(a) * (arm - 2.4), sin(a) * (arm - 2.4)];
      cross.absarc(...e, 2.5, a - PI / 2, a + PI / 2, false);
      cross.lineTo(cos(a + 0.62) * sr * 0.72, sin(a + 0.62) * sr * 0.72);
    }
    cross.closePath();
    k.sheet(m.alu, m.alu, cross, base, 0, 0.3);
    k.add(m.alu, cyl(sr * 0.6, sr * 0.7, base * 0.9), 0, base * 0.95, 0);
    // 固定子と、12個の巻線
    const y0 = base + 0.8,
      wind = p.st[1] + 2.4;
    k.add(m.iron, cyl(sr * 0.42, sr * 0.42, wind, 24), 0, y0 + wind / 2, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 2 * PI,
        w = sr * 0.33;
      k.add(
        m.copper,
        rbox(sr * 0.42, wind, w, w * 0.4, 2),
        cos(a) * sr * 0.64,
        y0 + wind / 2,
        -sin(a) * sr * 0.64,
        [0, a, 0],
      );
      k.add(
        m.iron,
        new T.BoxGeometry(sr * 0.09, wind - 2, sr * 0.44),
        cos(a) * sr * 0.92,
        y0 + wind / 2,
        -sin(a) * sr * 0.92,
        [0, a, 0],
      );
    }
    // 回る外側：磁石の輪、筒、上の面の窓
    const lo = base + 1.5,
      top = h - 1.9;
    k.add(
      m.magnet,
      lathe(
        [
          [sr + 0.4, top],
          [sr + 0.4, lo + 0.4],
          [r - 0.9, lo + 0.4],
        ].map((q) => q),
        40,
      ),
    );
    k.add(
      m.bell,
      lathe(
        [
          [r - 0.9, lo],
          [r - 0.25, lo],
          [r, lo + 0.35],
          [r, top - 0.6],
        ],
        56,
      ),
    );
    k.add(
      acc,
      lathe(
        [
          [r, top - 0.6],
          [r + 0.02, top],
          [r - 0.5, top + 1.1],
          [r - 1.6, h],
        ],
        56,
      ),
    );
    const cap = new T.Shape(),
      hub = air ? 4.6 : p.shaft === 'm2' ? 3.6 : 4.8,
      out = r - 1.9,
      n = p.st[0] < 18 ? 4 : 6;
    cap.absarc(0, 0, r - 1.4, 0, 2 * PI, false);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * PI,
        b = a + (2 * PI) / n,
        gi = 1.1 / hub,
        go = 1.1 / out,
        q = new T.Path();
      q.absarc(0, 0, out - 0.6, a + go, b - go, false);
      q.absarc(0, 0, hub + 0.5, b - gi + 0.22, a + gi + 0.22, true);
      q.closePath();
      cap.holes.push(q);
    }
    k.sheet(m.bell, m.bell, cap, 1.7, h - 1.7, 0.25);
    k.add(
      acc,
      lathe(
        [
          [hub - 0.4, h - 0.1],
          [hub - 0.4, h + 0.25],
          [2.4, h + 0.25],
        ],
        32,
      ),
    );
    // 側面の刻印：型番とKV
    const [size] = p.name.match(/\d{4}/) || [`${p.st[0]}${String(p.st[1]).padStart(2, '0')}`],
      wall = top - 0.8 - lo - 0.5,
      len = 2 * PI * r,
      mark = tex(
        canvas(1024, Math.max(16, Math.round((1024 * wall) / len)), (x, w, hh) => {
          x.fillStyle = '#d5d9de';
          x.font = `700 ${Math.round(min(hh * 0.5, 44))}px sans-serif`;
          x.textBaseline = 'middle';
          for (const o of [0, 512]) {
            x.fillText(`${size}  ${p.kv}KV`, o + 24, hh / 2, 300);
            x.fillRect(o + 330, hh * 0.25, 5, hh * 0.5);
          }
        }),
      );
    mark.userData.own = true;
    k.add(
      phys('#ffffff', 0.5, {
        map: mark,
        transparent: true,
        metalness: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      new T.CylinderGeometry(r + 0.03, r + 0.03, wall, 56, 1, true),
      0,
      lo + 0.5 + wall / 2,
      0,
    );
    // 軸
    if (p.shaft === 'm5') k.add(m.thread, cyl(2.5, 2.5, 13, 20), 0, h + 6.5, 0);
    return k.done();
  }

  // ---- プロペラ ----
  // ねじれは公表のピッチどおり（1回転で進む距離から角度を出す）。断面は、厚みと反りのある翼形
  // 根元は軸の筒（半径 hr・高さ hh）の中から出し、モーターの上では筒の高さに収める
  function blade(R, pitch, wide, dir, hr, hh) {
    const n = 26,
      m = 14,
      pos = [],
      ix = [],
      root = min(R * 0.07, hr - 0.6);
    for (let i = 0; i <= n; i++) {
      const t = (i / n) ** 0.92,
        r = root + (R - root) * t,
        f =
          t < 0.45
            ? 0.42 + 0.58 * sin((t / 0.45) * PI * 0.5)
            : 1 - 0.42 * ((t - 0.45) / 0.55) ** 1.7,
        tip = t > 0.9 ? sqrt(max(0.012, 1 - ((t - 0.9) / 0.1) ** 2)) : 1,
        c = R * wide * f * tip,
        a = min(0.72, Math.atan((pitch * 25.4) / (2 * PI * r))),
        th = max(0.55, c * (0.17 - 0.1 * t)) * (0.35 + 0.65 * tip),
        back = R * 0.07 * t * t,
        low = 0.62 * c * sin(a), // 後縁の下がり
        // 半径19mm（いちばん大きいモーター）までは筒の高さ、その先はなだらかに戻す
        flat = (1 + (low / (hh / 2 + max(0, r - 19) * 0.16)) ** 4) ** -0.25;
      for (let j = 0; j < m; j++) {
        const q = (j / m) * 2 * PI,
          u = (1 - cos(q)) / 2, // 0 が前縁、1 が後縁
          half = 1.4845 * sqrt(u) - 0.63 * u - 1.758 * u * u + 1.4215 * u ** 3 - 0.5075 * u ** 4,
          y = (q <= PI ? 1 : -1) * half * th + 4 * 0.055 * c * u * (1 - u),
          z = (u - 0.38) * c;
        pos.push(r, (y * cos(a) - z * sin(a)) * flat, (z * cos(a) + y * sin(a) + back) * dir);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = i * m + j,
          b = i * m + ((j + 1) % m),
          c = a + m,
          d = b + m;
        dir > 0 ? ix.push(a, b, c, b, d, c) : ix.push(a, c, b, b, c, d);
      }
    const e = n * m;
    for (let j = 1; j < m - 1; j++)
      dir > 0 ? ix.push(e, e + j, e + j + 1) : ix.push(e, e + j + 1, e + j);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  }
  const HUB = { m2: [4.6, 4.4], m5: [6.4, 6.6], air: [6.6, 8] }; // 軸の部分の [半径, 高さ]
  const PROPC = ['#c83a10', '#0f6f8f', '#4d7a12', '#3c434b', '#b98510', '#7d1f2b'];
  function propeller(p, id, dir) {
    const m = materials(),
      R = (p.d * 25.4) / 2,
      air = p.shaft === 'air',
      [hr, hh] = HUB[p.shaft],
      col = air ? (id === 'apc1047' ? '#3d4146' : '#16181b') : pickOf(id, PROPC),
      mat = phys(col, air ? 0.5 : 0.34, {
        clearcoat: air ? 0.1 : 0.35,
        clearcoatRoughness: 0.25,
      }),
      g = new T.Group(),
      bl = new T.Group(),
      k = new Kit(bl),
      s = new Kit(g);
    for (let i = 0; i < p.n; i++)
      k.add(mat, blade(R, p.p, air ? 0.2 : p.n === 2 ? 0.2 : 0.235, dir, hr, hh), 0, 0, 0, [
        0,
        (i / p.n) * 2 * PI,
        0,
      ]);
    k.done();
    s.add(
      mat,
      lathe(
        [
          [2, -hh / 2 - 0.25],
          [hr - 0.9, -hh / 2 - 0.25], // モーターの上の面に載るところ
          [hr - 0.9, -hh / 2],
          [hr - 0.5, -hh / 2],
          [hr, -hh / 2 + 0.6],
          [hr, hh / 2 - 0.8],
          [hr - 0.9, hh / 2],
          [1.5, hh / 2],
        ],
        32,
      ),
    );
    if (p.shaft === 'm5') {
      // ゆるみ止めナット
      const nut = pickOf(id + 'n', ['#c8361c', '#2b6fc0', '#c9ccd1']);
      s.add(m.steel, cyl(4.6, 4.6, 0.7, 28), 0, hh / 2 + 0.35, 0);
      s.add(phys(nut, 0.3, { metalness: 0.95 }), cyl(4.4, 4.6, 4, 6), 0, hh / 2 + 2.7, 0);
      s.add(m.nylon, cyl(3.3, 3.6, 0.9, 20), 0, hh / 2 + 5.1, 0);
    } else if (air)
      s.add(
        m.alu,
        lathe(
          [
            [5.6, hh / 2],
            [5.6, hh / 2 + 4],
            [4.6, hh / 2 + 7.5],
            [2.4, hh / 2 + 9.6],
            [0, hh / 2 + 10],
          ],
          30,
        ),
      );
    else for (const x of [-2.5, 2.5]) bolt(s, 1, x, hh / 2, 0);
    s.done();
    g.add(bl);
    const disc = DS.propDisc(R / 1000, p.n, col);
    g.add(disc);
    g.userData = { bl, disc, dir, part: 'prop' };
    return g;
  }

  // ---- 基板 ----
  const boardShape = (s, h) => {
    const q = rect(0, 0, s, s, 3.5);
    for (const x of [-1, 1])
      for (const y of [-1, 1]) q.holes.push(dot((x * h) / 2, (y * h) / 2, 1.9));
    return q;
  };
  const boardSize = (q) => ((q.hole || 30.5) < 25 ? [29, 20] : [37, 30.5]);
  function circuit(k, face, [s, h], y, parts) {
    const m = materials(),
      [a, b] = plate(boardShape(s, h), 1.6, 0.1);
    uvScale(a, 1 / s, 1 / s);
    const u = a.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) + 0.5, u.getY(i) + 0.5);
    k.add(face, a, 0, y, 0);
    k.add(m.edge, b, 0, y, 0);
    k.at(0, y + 1.6, 0, null, () => parts(s / 37, m));
  }
  const escParts = (k) => (f, m) => {
    const n = f < 0.9 ? 4 : 6; // 小さい基板は、角のねじを避けて減らす
    for (const sx of [-1, 1])
      for (let i = 0; i < n; i++)
        k.add(
          m.chip,
          new T.BoxGeometry(4.6 * f, 1, 3.7 * f),
          sx * 11.2 * f,
          0.5,
          (i - (n - 1) / 2) * 4.4 * f,
        );
    for (const z of [-6, 6]) k.add(m.chip, new T.BoxGeometry(5 * f, 0.9, 5 * f), 0, 0.45, z * f);
    for (let i = 0; i < 6; i++)
      k.add(m.jst, new T.BoxGeometry(1.6 * f, 1.2, 1 * f), (i - 2.5) * 2.4 * f, 0.6, 0);
    k.add(m.jst, new T.BoxGeometry(9 * f, 2.6, 4 * f), 0, 1.3, -15.4 * f);
  };
  const fcParts = (k) => (f, m) => {
    k.add(m.chip, new T.BoxGeometry(9.5 * f, 1.1, 9.5 * f), 0, 0.55, 0, [0, PI / 4, 0]);
    k.add(m.chip, new T.BoxGeometry(3 * f, 0.9, 3 * f), 10 * f, 0.45, -5 * f);
    k.add(m.chip, new T.BoxGeometry(5 * f, 1, 4 * f), -10 * f, 0.5, 6 * f);
    k.add(m.steel, rbox(8.6 * f, 2.6, 6.6 * f, 1.1), 0, 1.3, -14.6 * f);
    for (const x of [-1, 1])
      k.add(m.jst, new T.BoxGeometry(3.4 * f, 2.5, 8 * f), x * 15.8 * f, 1.25, 4 * f);
    k.add(m.jst, new T.BoxGeometry(8 * f, 2.5, 3.4 * f), 0, 1.25, 15.6 * f);
    for (let i = 0; i < 7; i++)
      k.add(
        i % 2 ? m.jst : m.chip,
        new T.BoxGeometry(1.5 * f, 0.8, 0.9 * f),
        (i - 3) * 2.2 * f,
        0.4,
        9.5 * f,
      );
  };
  // 基板を留める4本の柱：ゴムの足と、上のナット
  function stack(k, h, y0, levels, end) {
    const m = materials();
    for (const x of [-h / 2, h / 2])
      for (const z of [-h / 2, h / 2]) {
        k.add(m.screw, cyl(1.4, 1.4, end - y0, 12), x, (y0 + end) / 2, z);
        for (const y of levels) {
          k.add(m.rubber, cyl(2.6, 2.6, 1.4, 16), x, y - 0.7, z);
          k.add(m.rubber, cyl(2.6, 2.6, 1.1, 16), x, y + 2.15, z);
        }
        k.add(m.nylon, cyl(2.7, 2.7, 1.8, 6), x, end - 0.6, z);
      }
  }

  // ---- 電池 ----
  const WRAP = [
    ['#15171b', '#d8481c'],
    ['#1b2a4a', '#e4b321'],
    ['#101214', '#3fa7d6'],
    ['#26282c', '#c8202f'],
    ['#17301f', '#d9d23a'],
  ];
  // 電池の中心は (0, y, 0)。rear は線の出る向き（+z）
  function battery(k, B, id, y) {
    const m = materials(),
      [l, w, h] = B.box,
      [base, acc] = pickOf(id, WRAP),
      brand = B.name.replace(/\s*\d+S.*/, ''),
      skin = phys(base, 0.36, { clearcoat: 0.45, clearcoatRoughness: 0.3 });
    k.part = 'battery';
    k.add(skin, rbox(w, h, l - 3, 3.2, 4), 0, y, 0);
    k.add(m.foam, rbox(w - 2.4, h - 2.4, l / 2, 2.4, 3), 0, y, l / 4);
    k.add(skin, rbox(w - 1, h - 1, l / 2, 5, 4), 0, y, -l / 4);
    const label = (tw, th) => {
      const t = tex(
        canvas(1024, Math.round((1024 * th) / tw), (x, a, b) => {
          x.fillStyle = base;
          x.fillRect(0, 0, a, b);
          x.fillStyle = acc;
          x.beginPath();
          x.moveTo(a * 0.6, 0);
          x.lineTo(a, 0);
          x.lineTo(a, b);
          x.lineTo(a * 0.5, b);
          x.fill();
          x.fillStyle = 'rgba(255,255,255,.14)';
          x.beginPath();
          x.moveTo(a * 0.55, 0);
          x.lineTo(a * 0.575, 0);
          x.lineTo(a * 0.475, b);
          x.lineTo(a * 0.45, b);
          x.fill();
          x.textBaseline = 'middle';
          x.fillStyle = '#fff';
          x.font = `700 ${b * 0.27}px sans-serif`;
          x.fillText(brand, a * 0.04, b * 0.25, a * 0.46);
          x.font = `700 ${b * 0.36}px sans-serif`;
          x.fillText(String(B.mah), a * 0.04, b * 0.62, a * 0.3);
          x.font = `700 ${b * 0.15}px sans-serif`;
          x.fillText('mAh', a * 0.36, b * 0.68, a * 0.12);
          x.fillText(`${(B.s * 3.7).toFixed(1)}V  LiPo`, a * 0.04, b * 0.89, a * 0.4);
          x.fillStyle = '#101214';
          x.font = `700 ${b * 0.46}px sans-serif`;
          x.fillText(`${B.s}S`, a * 0.66, b * 0.4, a * 0.28);
          x.font = `700 ${b * 0.22}px sans-serif`;
          x.fillText(`${B.c}C`, a * 0.66, b * 0.77, a * 0.28);
        }),
      );
      t.userData.own = true;
      return phys('#ffffff', 0.34, { map: t, clearcoat: 0.5, clearcoatRoughness: 0.25 });
    };
    const tl = l - 12,
      top = label(tl, w - 7),
      side = label(tl, h - 7);
    const face = (mat, a, b, x, yy, rot) => k.add(mat, new T.PlaneGeometry(a, b), x, yy, 0, rot);
    face(top, tl, w - 7, 0, y + h / 2 + 0.08, [-PI / 2, PI / 2, 0]);
    face(side, tl, h - 7, w / 2 + 0.08, y, [0, PI / 2, 0]);
    face(side, tl, h - 7, -w / 2 - 0.08, y, [0, -PI / 2, 0]);
    // 充電用の細い線と白いコネクター
    const bx = -w / 2 + 6;
    for (let i = 0; i <= min(B.s, 6); i++)
      k.add(
        i ? m.black : m.red,
        tube(
          [
            [bx + i * 1.3, y + 2, l / 2 - 1],
            [bx + i * 1.3, y + 1, l / 2 + 6],
            [bx + i * 1.3, y - h / 4, l / 2 + 8],
          ],
          0.6,
          6,
        ),
      );
    k.add(m.jst, rbox(B.s * 1.3 + 4, 7, 4.6, 0.6), bx + B.s * 0.65, y - h / 4 - 3, l / 2 + 8);
  }
  // 送信アンテナの先の形
  const STUB = [
    [0, 0],
    [1.5, 0],
    [6.5, 3],
    [7.2, 6],
    [7.2, 11],
    [5.4, 13.6],
    [0, 14.4],
  ];
  // XT60：電池側と機体側がつながったところ。長い向きは z、中心が原点
  function plug(k) {
    const m = materials();
    k.add(m.xt, rbox(8, 15.6, 15, 1.4), 0, 0, -6);
    k.add(m.xt, rbox(8.6, 16.2, 12, 1.4), 0, 0, 7);
    k.add(m.edge, new T.BoxGeometry(8.2, 15.8, 0.5), 0, 0, 1.2);
    for (const y of [-3.8, 3.8])
      k.add(y > 0 ? m.red : m.black, cyl(2.6, 2.6, 5, 14), 0, y, 14, [PI / 2, 0, 0]);
    for (const y of [-3.8, 3.8])
      k.add(y > 0 ? m.red : m.black, cyl(2.6, 2.6, 5, 14), 0, y, -14.5, [PI / 2, 0, 0]);
  }
  // 布のベルト：x=±a、y=lo〜hi を囲む輪
  function strap(k, a, lo, hi, z, w) {
    const m = materials(),
      t = 1.3,
      out = rect(0, (lo + hi) / 2, 2 * (a + t), hi - lo + 2 * t, 3.4);
    out.holes.push(rect(0, (lo + hi) / 2, 2 * a, hi - lo, 2.4, T.Path));
    const g = new T.ExtrudeGeometry(out, { depth: w, bevelEnabled: false, curveSegments: 8 });
    k.add(m.strap, g, 0, 0, z - w / 2);
    // 折り返して重なったところと、金具
    k.add(m.strap, rbox(min(26, a * 1.3), 1.2, w - 1, 0.5), -a * 0.2, hi + t + 0.5, z);
    k.add(m.steel, rbox(2.6, 2.6, w + 3, 0.9), a * 0.52, hi + t + 0.6, z);
  }

  // ---- カメラ・映像の送信機・受信機 ----
  function camera(k, tilt, s = 19) {
    const m = materials();
    k.part = 'cam';
    k.at(0, 0, 0, [tilt, 0, 0], () => {
      k.add(m.nylon, rbox(s, s, 11, 1.6), 0, 0, 0);
      k.add(m.screw, rbox(s - 3, s - 3, 2, 0.8), 0, 0, -6);
      const lens = lathe(
        [
          [7.4, 0],
          [7.4, 3.2],
          [6.6, 3.8],
          [6.6, 6.6],
          [7.1, 7],
          [7.1, 9.4],
          [5.6, 9.6],
          [5.1, 8.2],
        ],
        36,
      );
      k.add(m.bell, lens, 0, 0, -6.5, [-PI / 2, 0, 0]);
      const dome = new T.SphereGeometry(6.6, 32, 12, 0, 2 * PI, 0, 0.88);
      k.add(m.glass, dome, 0, 0, -11, [-PI / 2, 0, 0]);
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          k.add(m.steel, cyl(0.9, 0.9, 0.5, 10), x * (s / 2 - 2.6), y * (s / 2 - 2.6), -7.1, [
            PI / 2,
            0,
            0,
          ]);
    });
  }
  // 映像の送信機：放熱のひれが付いた金属の箱。原点は底の中心
  function sender(k, s) {
    const m = materials();
    k.part = 'cam';
    k.add(m.alu, rbox(s, 6, s, 1.2), 0, 3, 0);
    const n = Math.floor(s / 3.2);
    for (let i = 0; i < n; i++)
      k.add(m.alu, new T.BoxGeometry(1, 2.6, s - 4), (i - (n - 1) / 2) * 3, 7, 0);
  }
  // 受信機の大きさ [幅, 高さ, 長さ]。箱に入った大きいものは case
  const RX = {
    rp1: [11, 13],
    ep1: [10, 10],
    crossfire: [11, 18],
    rxsr: [11, 16],
    ia6b: [26, 47, 15],
    r3006sb: [25, 43, 9],
  };
  function receiver(k, id, name, hmax = 99) {
    const m = materials(),
      [w, l, h] = RX[id];
    k.part = 'rx';
    if (h) {
      const hh = min(h, hmax);
      k.add(m.nylon, rbox(w, hh, l, 1.6), 0, hh / 2, 0);
      const t = tex(
        canvas(512, 280, (x) => {
          x.fillStyle = '#e9ebee';
          x.fillRect(0, 0, 512, 280);
          x.fillStyle = '#15181c';
          x.font = '700 58px sans-serif';
          x.fillText(name.replace(/（.*/, ''), 26, 110, 460);
          x.font = '40px sans-serif';
          x.fillText('2.4GHz RECEIVER', 26, 200, 460);
        }),
      );
      t.userData.own = true;
      k.add(
        phys('#fff', 0.5, { map: t }),
        new T.PlaneGeometry(l * 0.72, w * 0.7),
        0,
        hh + 0.06,
        -3,
        [-PI / 2, PI / 2, 0],
      );
      for (let i = 0; i < 6; i++)
        k.add(m.gold, new T.BoxGeometry(6, 0.7, 0.7), 0, hh / 2, l / 2 + 0.3, [0, PI / 2, 0]);
      return hh;
    }
    k.add(m.escTop, new T.BoxGeometry(w, 1, l), 0, 0.5, 0);
    k.add(m.steel, new T.BoxGeometry(w * 0.55, 1.4, l * 0.45), 0, 1.7, -l * 0.12);
    k.add(m.chip, new T.BoxGeometry(w * 0.4, 0.8, l * 0.2), 0, 1.4, l * 0.28);
    return 2.4;
  }
  // T字のアンテナ。原点が棒の下の端で、上へ伸びる
  function dipole(k, len) {
    const m = materials();
    k.add(m.black, cyl(1.3, 1.3, len, 10), 0, len / 2, 0);
    for (const y of [0, len]) k.add(m.black, ball(1.3, 10), 0, y, 0);
    k.add(m.nylon, rbox(4, 7, 4, 1), 0, len / 2, 0);
  }

  // ---- モーターごとのESC ----
  // 長い向きは x。底が y=0
  function escBlock(k, l, w) {
    const m = materials();
    k.part = 'esc';
    k.add(m.black, rbox(l, 6.6, w, 2.4), 0, 3.3, 0);
    k.add(m.alu, new T.BoxGeometry(l * 0.55, 0.5, w * 0.6), 0, 6.7, 0);
    for (const x of [-1, 1]) k.add(m.rubber, rbox(3, 7.2, w + 0.6, 1.2), x * l * 0.36, 3.5, 0);
  }

  // ---- 機体 ----
  DS.buildCustom = (led) => {
    const g = new T.Group(),
      c = DS.CRAFTS.custom,
      {
        frame: F,
        motor: Mo,
        prop: Pr,
        battery: B,
        esc: E,
        fc: Fc,
        cam: Ca,
        rx: Rx,
        guard: Gu,
        leg: Lg,
        cover: Co,
      } = c.parts,
      ids = DS.partIds(c.parts),
      m = materials(),
      k = new Kit(g),
      S = c.lx * 1000, // モーターの x・z
      D = S * Math.SQRT2, // 中心からモーターまで
      R = (Pr.d * 25.4) / 2,
      floor = -c.foot[1] * 1000,
      ms = motorSize(Mo),
      hole = DS.holeOf(Mo),
      props = [],
      leds = [],
      fpv = F.style === 'fpv';
    const corners = [
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ];
    // モーターの線の端：取り付け台の足（幅5mm）の先に触れるところ。w は腕の中心からのずれ
    const foot = (w) => D - hole / 2 - sqrt(6.25 - w * w) + 0.3;
    // 腕の向き（x が外）で f を作る
    const arms = (f) =>
      corners.forEach(([sx, sz], i) =>
        k.at(0, 0, 0, [0, Math.atan2(-sz, sx), 0], () => f(i, sx, sz)),
      );
    let seat, eye, load; // モーターが載る高さ、カメラの位置、上に載るものの範囲

    if (fpv) {
      const big = F.prop,
        t = big < 4 ? 3.5 : big < 6 ? 5 : big < 8.5 ? 6 : 7,
        aw = (big < 4 ? 9 : big < 6 ? 13 : big < 8.5 ? 15 : 19) * (F.m > 240 ? 1.1 : 1),
        pt = big < 4 ? 1.5 : 2,
        gap = big < 4 ? 24 : big < 8 ? 28 : 32,
        mid = t / 2 + pt, // 中の板の上の面
        topY = mid + gap, // 上の板の下の面
        [bs, bh] = [E.arm ? [0, 0] : boardSize(E), Fc.gps ? [0, 0] : boardSize(Fc)].sort(
          (a, b) => b[0] - a[0],
        )[0][0]
          ? [E.arm ? [0, 0] : boardSize(E), Fc.gps ? [0, 0] : boardSize(Fc)].sort(
              (a, b) => b[0] - a[0],
            )[0]
          : [29, 20],
        wide = big < 4 ? 40 : big < 8 ? 46 : 54,
        // プロペラ（いちばん大きいもの）に触れない、中央の幅の半分
        reach = (F.prop * 25.4) / 2 + 2.5,
        half = (z) => min(wide / 2, S - sqrt(max(0, reach ** 2 - (S - abs(z)) ** 2))),
        zs = bs / 2 + 5, // 柱の位置
        zc = -(zs + 11.5), // カメラの中心
        front = zc - 1,
        acc = phys(pickOf(ids.frame, ['#b3231a', '#2a5fa8', '#9a7a2c', '#3a3d42']), 0.34, {
          metalness: 0.95,
        });
      seat = t / 2;
      // 映像の送信機が、後ろに入るいちばん大きい大きさ
      let vtx = 0;
      if (Ca.m > 15) for (vtx = 30; vtx > 14 && vtx / 2 > half(zs + 4 + vtx) - 0.6;) vtx--;
      const rear = max(zs + (vtx ? vtx + 13 : 20), (F.wb / 2) * 0.42);
      const outline = (z0, z1, inset) => {
        const a = [],
          n = 26;
        for (let i = 0; i <= n; i++) {
          const z = z0 + ((z1 - z0) * i) / n;
          a.push([half(z) - inset, z]);
        }
        return a;
      };
      const body = (z0, z1, inset = 0) => {
        const a = outline(z0, z1, inset);
        return soft([...a, ...a.map(([x, z]) => [-x, z]).reverse()], 2.4);
      };
      const slot = (s, x, z, w, l) => s.holes.push(rect(x, z, w, l, min(w, l) / 2, T.Path));

      // 腕：根元はとがらせて、4本がすき間なく突き合う
      k.part = 'frame';
      const pad = max(hole / 2 + 3.4, ms.r * 0.82),
        arm = new T.Shape(),
        nk = D - pad * 1.5;
      arm.moveTo(0.3, 0);
      arm.lineTo(aw / 2 + 0.3, -aw / 2);
      arm.lineTo(nk - 6, -aw * 0.4);
      arm.quadraticCurveTo(nk + 2, -aw * 0.42, D - pad * 0.72, -pad * 0.72);
      arm.absarc(D, 0, pad, -PI * 0.76, PI * 0.76, false);
      arm.quadraticCurveTo(nk + 2, aw * 0.42, nk - 6, aw * 0.4);
      arm.lineTo(aw / 2 + 0.3, aw / 2);
      arm.closePath();
      arm.holes.push(dot(D, 0, 2.6));
      const s0 = wide * 0.86,
        s1 = nk - 8;
      if (s1 - s0 > 14)
        arm.holes.push(rect((s0 + s1) / 2, 0, s1 - s0, aw * 0.26, aw * 0.13, T.Path));
      arms(() => {
        k.sheet(m.carbon, m.edge, arm, t, -t / 2, 0.45);
        for (let i = 0; i < 4; i++) {
          const a = (i * PI) / 2 + PI / 4;
          bolt(k, 1.3, D + (cos(a) * hole) / 2, -t / 2, (sin(a) * hole) / 2, -1);
        }
      });
      // 下の板・中の板・上の板
      const low = body(-zs - 4, zs + 4),
        deck = body(front - 5, rear);
      slot(low, 0, 0, 8, 22);
      for (const s of [-1, 1]) slot(deck, 0, s * (bs / 2 - 5), 12, 5);
      k.sheet(m.carbon, m.edge, low, pt, -t / 2 - pt);
      k.sheet(m.carbon, m.edge, deck, pt, t / 2);
      const [bl, bw, bhh] = B.box,
        load0 = max(bw / 2, Fc.gps ? 22 : 0), // 上に載るものの幅の半分
        sz = 0, // ベルトの位置
        sw = min(18, 2 * (zs - 10)),
        lid = body(front + 3, rear);
      // 筒のガードの上の面。GPSと電源のコネクターは、これより上に置く
      const wall = Gu.h > 0.015 ? seat + 3.6 + Gu.h * 1000 : 0,
        gy = max(3, wall + 1 - topY - pt),
        gz = max(bl / 2, 44) + (gy > 3 ? 34 : 28),
        tray = min(gz - 36, rear - 8); // GPSの台の前の端。電池が長くても、上の板に載せて留める
      load = { x: load0 + 2.5, y: topY, z: max(bl / 2 + 8, Fc.gps ? 43 : 0) + 3 };
      let sx = load0 + 0.5;
      const hw = half(sz);
      if (sx + 1.6 > hw - 3 && sx < hw + 0.3) sx = hw + 0.3;
      if (sx < hw) for (const s of [-1, 1]) slot(lid, s * (sx + 0.65), sz, 2.6, sw + 2);
      slot(lid, 0, -zs * 0.72, 14, 5);
      slot(lid, 0, zs * 0.72, 14, 5);
      if (rear > zs + 26) slot(lid, 0, (zs + rear) / 2 + 2, 6, rear - zs - 16);
      k.sheet(m.carbon, m.edge, lid, pt, topY);
      // 柱：アルミの六角と、上下のねじ
      const post = (x, z) => {
        k.add(
          acc,
          lathe(
            [
              [2.5, mid],
              [2.5, mid + 3],
              [2, mid + 4],
              [2, topY - 4],
              [2.5, topY - 3],
              [2.5, topY],
            ],
            18,
          ),
          x,
          0,
          z,
        );
        bolt(k, 1.5, x, topY + pt, z);
        bolt(k, 1.5, x, -t / 2 - (abs(z) < zs + 3 ? pt : -t), z, -1);
      };
      const px = (z) => half(z) - 4;
      load.post = max(17, px(zs) + 4, px(rear - 5) + 4);
      for (const s of [-1, 1]) {
        post(s * px(-zs), -zs);
        post(s * px(zs), zs);
        post(s * px(rear - 5), rear - 5);
      }

      // 中：ESC と フライトコントローラーの重なり
      const ey = mid + 4.4,
        fy = E.arm ? ey : ey + 8,
        [es, eh] = E.arm ? [bs, bh] : boardSize(E),
        edge = es / 2;
      let bed = topY + pt; // 電池が載る高さ
      k.part = 'esc';
      if (!E.arm) circuit(k, m.escTop, boardSize(E), ey, escParts(k));
      // 腕にESCを載せるときは、電源を分ける薄い基板を中の板に置く
      else k.add(m.escTop, new T.BoxGeometry(32, 0.6, 16.6), 0, mid + 0.3, 0);
      if (!Fc.gps) {
        k.part = 'fc';
        circuit(k, m.fcTop, boardSize(Fc), fy, fcParts(k));
      }
      if (!E.arm || !Fc.gps) {
        k.part = 'frame';
        const top = Fc.gps ? ey : fy;
        stack(k, bh, mid, [E.arm ? 0 : ey, Fc.gps ? 0 : fy].filter(Boolean), top + 5);
      }
      if (Co.m) {
        // 電池の下のすべり止め
        k.part = 'cover';
        k.sheet(
          m.foam,
          m.foam,
          // ベルトの内側に収め、GPSの台の手前で止める
          body(
            max(front + 6, -bl / 2),
            min(rear - 4, bl / 2, Fc.gps ? tray - 1 : 99),
            max(2, hw - sx + 0.4),
          ),
          3,
          bed,
          0.4,
        );
        bed += 3;
      } else {
        k.part = 'frame';
        k.sheet(m.rubber, m.rubber, rect(0, 0, 22, min(bl, 2 * zs + 4), 3), 1.7, bed, 0.3);
        bed += 1.7;
      }
      if (Fc.gps) {
        k.at(0, bed + 1.4, 0, null, () => autopilot(k));
        bed += 14.4;
        k.part = 'fc';
        k.at(0, topY + pt, gz, null, () => {
          const len = gz + 4 - tray;
          k.add(m.tpu, rbox(18, 3, len, 1.2), 0, 1.5, 4 - len / 2);
          if (gy > 3) k.add(m.nylon, cyl(5, 6, gy - 2), 0, gy / 2 + 1, 0);
          k.at(0, gy, 0, null, () => gps(k));
        });
      }
      const by = bed + bhh / 2 + 0.3;
      battery(k, B, ids.battery, by);
      strap(k, sx, topY - 0.6, by + bhh / 2 + 0.1, sz, sw);

      // 電源の線：ESC の横から上がり、電池の横でつなぐ
      const lx = max(bw / 2, sx) + 7.5,
        lz = sw / 2 + 4,
        r = big < 4 || bs < 30 ? 1.3 : 1.7,
        ly = max(by - bhh / 2 + 9, wall + 9),
        from = E.arm ? 10 : edge - 4,
        py = E.arm ? mid + 0.6 + r : ey + 1.6 + r;
      load.wire = [lx + r + 1.5, lz + 6, mid + 8]; // 幅の半分・奥行きの半分・下の高さ
      k.part = 'battery';
      k.at(lx, ly, lz + 19, null, () => plug(k));
      for (const q of [0, 1]) {
        const mat = q ? m.red : m.black,
          o = q ? 3.8 : -3.8;
        k.add(
          mat,
          tube(
            [
              // 基板の横の辺の真ん中から出る
              [from, py, (1 - q * 2) * (r + 0.05)],
              [edge + 1.5, py + 0.6, (1 - q * 2) * (r + (E.arm ? 0.35 : 0.7))],
              [max(lx - 1, hw + 3.8), topY - 4, lz - 0.2 - q * (2 * r + 1.4)],
              [lx + 0.6, ly + o - 2, lz - q * (2 * r + 0.8)],
              [lx, ly + o, lz + 5],
            ],
            r,
          ),
        );
        const z1 = max(lz + 40, bl / 2 + 7);
        k.add(
          mat,
          tube(
            [
              [lx, ly + o, lz + 34],
              [lx, ly + o, z1 - 3],
              [lx * 0.72 + o * (by - ly) * 0.02, by + o * 0.8, z1 + 4],
              [bw * 0.22, by + o * 0.7, bl / 2 + 3],
              [bw * 0.2, by + o * 0.7, bl / 2 - 2],
            ],
            r,
          ),
        );
      }

      // カメラと、左右から挟むカーボンの板
      const cy = mid + gap / 2;
      if (Ca.m) {
        k.at(0, cy, zc, null, () => camera(k, c.camTilt * DS.D2R));
        k.part = 'frame';
        const cheek = soft(
          [
            [-9, -gap / 2 + 0.2],
            [7, -gap / 2 + 0.2],
            [9, -4],
            [9, 4],
            [3, gap / 2 - 0.2],
            [-9, gap / 2 - 0.2],
          ],
          2,
        );
        cheek.holes.push(dot(-4.5, 7, 2), dot(-4.5, -7, 2));
        for (const s of [-1, 1]) {
          const [a, b] = plate(cheek, 1.5, 0.2);
          k.at(s * 10.25, cy, zc + 1, [0, 0, -PI / 2], () => {
            for (const [q, mat] of [
              [a, m.carbon],
              [b, m.edge],
            ]) {
              q.rotateY(PI / 2);
              k.add(mat, q, 0, -0.75, 0);
            }
          });
          k.at(s * 11, cy, zc, [0, 0, (-s * PI) / 2], () => bolt(k, 1, 0, 0, 0));
        }
      }
      const tail = max(rear, bl / 2 + 8); // アンテナは、長い電池の後ろまで出す
      eye = V(0, cy, zc - 18);
      if (vtx) {
        const vz = zs + 4 + vtx / 2;
        k.part = 'cam';
        k.add(m.foam, new T.BoxGeometry(vtx - 4, 1.2, vtx - 4), 0, mid + 0.6, vz);
        k.at(0, mid + 1.2, vz, null, () => sender(k, vtx));
        // 送信アンテナ
        const low = !!Fc.gps, // GPSの下を通すときは、まっすぐ後ろへ
          ex = low ? [5, mid + 9, tail + 20] : [5, topY + 16, tail + 13];
        k.add(
          m.black,
          tube(
            low
              ? [[0, mid + 5, vz + vtx / 2 - 2], [1, mid + 9, rear], ex]
              : [[0, mid + 5, vz + vtx / 2 - 2], [1, mid + 8, rear], [5, topY - 3, tail + 7], ex],
            1.3,
          ),
        );
        k.at(...ex, [low ? PI / 2 : 0.42, 0, 0], () => {
          k.add(m.nylon, lathe(STUB, 28));
        });
      }
      // 受信機とアンテナ
      const out = Fc.gps ? rear + 3 : tail + 8, // GPSの下では、後ろへ寝かせる
        big3 = RX[ids.rx][2];
      if (big3) {
        // 大きいものは、腹に留める
        k.at(0, -t / 2 - pt - 1.7, 0, [0, 0, PI], () => {
          k.part = 'rx';
          k.add(m.foam, new T.BoxGeometry(16, 1.7, 34), 0, -0.85, 0);
          receiver(k, ids.rx, Rx.name, -floor - t / 2 - pt - 5.1);
        });
      } else {
        k.part = 'rx';
        const [rw, rl] = RX[ids.rx];
        // 送信機があるときは、その上に載せる
        k.at(
          0,
          vtx ? mid + 10.5 : mid + 1,
          vtx ? zs + 4 + vtx / 2 : min(zs + 5 + rl / 2, rear - 8 - rl / 2),
          null,
          () => {
            k.add(m.foam, new T.BoxGeometry(rw, 1, rl), 0, -0.5, 0);
            receiver(k, ids.rx, Rx.name);
          },
        );
      }
      const al = Rx.mhz900 ? 90 : 50;
      k.add(m.tpu, rbox(7, 5, out - rear + 5, 1.4), -5, mid + 2.5, (out + rear + 1) / 2);
      k.at(-5, mid + 3, out, Fc.gps ? [PI / 2, 0, 0] : null, () => dipole(k, al));

      // モーターの線（3本）と、腕に載せるESC
      const w0 = D - ms.r * 0.75,
        w1 = wide * 0.72;
      // 柱と基板のねじを避けて、線を基板の横の辺へ寄せる。u は腕の向き、w は前後の外側が正
      const near = min(0, (zs - px(zs)) / Math.SQRT2 - 5.8);
      let lip = 60; // 線が中の板に乗るところ
      while (lip > 12 && (lip - near) / Math.SQRT2 > half((lip + near) / Math.SQRT2)) lip -= 0.5;
      arms((i, sx, sz2) => {
        const side = sx * sz2;
        const block = E.arm ? min(46, w0 - w1 - 14) : 0,
          bc = (w0 + w1) / 2 - 1;
        for (const o of [-1, 0, 1]) {
          const y = t / 2 + 0.85,
            zz = o * 1.9;
          // 柱の横を通る点と、基板の上の点（x・z は中心からの距離）
          const pass = (u, y, w = near) => [u, y, side * w + zz],
            land = (x, y, z) => [(x + z) / Math.SQRT2, y, (side * (z - x)) / Math.SQRT2];
          k.part = 'motor';
          if (block) {
            k.add(
              m.black,
              tube(
                [
                  [foot(zz), y, zz],
                  [bc + block / 2 + 3, y, zz],
                  [bc + block / 2 - 1, y + 2, zz],
                ],
                0.8,
                6,
              ),
            );
            if (o) {
              k.part = 'esc';
              k.add(
                o > 0 ? m.red : m.black,
                tube(
                  [
                    [bc - block / 2 + 1, y + 2, zz],
                    pass(lip + 3.2, mid + 1.4),
                    land(14, mid + 1.6, 6.6 + side * o * 1.6),
                  ],
                  1,
                  6,
                ),
              );
            }
          } else {
            const z0 = 2 * r + 1,
              ze = z0 + ((eh / 2 - 3.5 - z0) * (side * o + 1)) / 2;
            k.add(
              m.black,
              tube(
                [
                  [foot(zz), y, zz],
                  [(w0 + w1) / 2, y, zz],
                  pass(lip + 14, y + 0.5, near / 2),
                  pass(lip + 3.2, mid + 1.2),
                  land(edge + 1.8, ey + 2.3, ze),
                  land(edge - 1.6, ey + 2.3, ze),
                ],
                0.8,
                6,
              ),
            );
          }
        }
        if (block) k.at(bc, t / 2, 0, null, () => escBlock(k, block, min(18, aw + 3)));
        else {
          // 線を腕に留めるテープ
          k.part = 'frame';
          if (w0 - w1 > 26)
            k.add(m.strap, rbox(9, t + 3, aw * 0.9 + 1.2, 0.8), (w0 + w1) / 2, 0.9, 0);
        }
        // 足：モーターの下に付く、3Dプリントの足
        k.part = Lg.m ? 'leg' : 'frame';
        const fr = c.foot[0] * 1000 * Math.SQRT2,
          y1 = -t / 2 - 1.5;
        k.at(fr, 0, 0, null, () => {
          const a = Lg.m ? 1.25 : 1;
          k.add(
            m.tpu,
            lathe(
              [
                [0, floor],
                [2.8 * a, floor + 0.4],
                [4 * a, floor + 2.4],
                [3.6 * a, floor + 6],
                [4.6 * a, y1 - 4],
                [pad * 0.62, y1 - 0.6],
                [pad * 0.62, y1 + 1.4],
                [0, y1 + 1.4],
              ],
              26,
            ),
          );
        });
      });
      // 後ろの灯り
      k.part = 'frame';
      k.add(m.edge, new T.BoxGeometry(16, 5, 1.2), 0, topY - 2.5, rear - 0.7); // 上の板の下に付ける
      for (const s of [-1, 1]) {
        k.add(m.led, new T.BoxGeometry(4, 4, 1.2), s * 4.5, topY - 2.5, rear + 0.2);
        leds.push([s * 4.5, topY - 2.5, rear + 1.6, '#ff3020']);
      }
    } else {
      // ---- 大きい機体（F450・S500・X500） ----
      const f450 = F.style === 'f450',
        ph = f450 ? 14 : 9, // 板の内側の面の高さ
        pt = f450 ? 1.6 : 2,
        pr = f450 ? 62 : 72, // 板の半分の幅
        top = ph + pt;
      // 電池を吊るベルトの位置
      const [bl, bw, bhh] = B.box,
        a = max(bw / 2, f450 ? 0 : 29) + 0.4,
        inner = f450 && !E.arm, // 下の板に、基板を留めるねじがある
        belt = max(0.26 * min(bl, 110), inner ? 23.2 : 0);
      const deck = (up) => {
        const a0 = pr,
          b = pr * 0.52,
          s = soft(
            [
              [-b, -a0],
              [b, -a0],
              [a0, -b],
              [a0, b],
              [b, a0],
              [-b, a0],
              [-a0, b],
              [-a0, -b],
            ],
            6,
          );
        for (const x of [-1, 1]) {
          s.holes.push(rect(x * pr * 0.62, 0, 5, pr * 0.62, 2.5, T.Path));
          s.holes.push(rect(0, x * pr * 0.78, pr * 0.62, 5, 2.5, T.Path));
          if (up) s.holes.push(rect(x * pr * 0.36, 0, 3.4, 30, 1.7, T.Path));
          for (const z of [-1, 1])
            s.holes.push(
              f450 && !up
                ? rect(x * (a + 0.65), z * belt, 2.6, 18, 1.3, T.Path) // ベルトを通す穴
                : dot(x * pr * 0.42, z * pr * 0.5, 4),
            );
        }
        return s;
      };
      k.part = 'frame';
      const face = f450 ? m.nylon : m.carbon;
      k.sheet(face, m.edge, deck(true), pt, ph);
      k.sheet(face, m.edge, deck(false), pt, -ph - pt);
      if (f450) {
        // 樹脂の腕：上の面は三角の抜き、左右の側板は根元ほど高い
        seat = ph;
        const a0 = 40,
          a1 = D + 15;
        arms((i, sx, sz2) => {
          const mat = sz2 < 0 ? m.redNylon : m.white,
            y1 = ph - 0.05,
            fl = new T.Shape();
          fl.moveTo(a0, -17);
          fl.lineTo(D - 24, -11);
          fl.quadraticCurveTo(D - 14, -11, D - 10, -15);
          fl.absarc(D, 0, 17.5, -PI * 0.68, PI * 0.68, false);
          fl.quadraticCurveTo(D - 14, 11, D - 24, 11);
          fl.lineTo(a0, 17);
          fl.closePath();
          const n = 5,
            x0 = a0 + 34,
            st = (D - 28 - x0) / n;
          for (let j = 0; j < n; j++) {
            const x = x0 + j * st,
              w = 11.5 - j * 1.1;
            fl.holes.push(
              soft(
                j % 2
                  ? [
                      [x + 2, -w],
                      [x + st - 1, -w + 0.6],
                      [x + st / 2, w - 5],
                    ]
                  : [
                      [x + 2, w],
                      [x + st / 2, -w + 5],
                      [x + st - 1, w - 0.6],
                    ],
                1.5,
                T.Path,
              ),
            );
          }
          fl.holes.push(dot(D, 0, 4.5));
          k.sheet(mat, mat, fl, 3, y1 - 3, 0.5);
          for (const s of [-1, 1]) {
            const web = poly([
              [a0, -ph + 0.05],
              [a0 + 40, -ph + 0.05],
              [D - 30, 0],
              [D - 12, 3],
              [D - 12, y1 - 2],
              [a0, y1 - 2],
            ]);
            const m2 = 5;
            for (let j = 0; j < m2; j++) {
              const x = a0 + 7 + j * 21,
                lo = -ph + 3.4 + max(0, x - a0 - 34) * 0.16,
                hi = y1 - 5.5;
              if (x + 18 < D - 34)
                web.holes.push(
                  soft(
                    j % 2
                      ? [
                          [x, lo],
                          [x + 17, hi],
                          [x, hi],
                        ]
                      : [
                          [x, lo],
                          [x + 17, lo + 1.5],
                          [x + 17, hi],
                        ],
                    1.4,
                    T.Path,
                  ),
                );
            }
            const q = new T.ExtrudeGeometry(web, {
              depth: 2.4,
              bevelEnabled: true,
              bevelSize: 0.3,
              bevelThickness: 0.3,
              bevelOffset: -0.3,
              bevelSegments: 1,
            });
            // 腕の細くなり方に合わせて、側板を少し内へ向ける
            k.at(a0, 0, s * 13.2 - 1.2, [0, (s * 5.2) / (D - a0), 0], () =>
              k.add(mat, q.translate(-a0, 0, 0)),
            );
          }
          for (const x of [a0 + 9, a0 + 26]) {
            for (const z of [-9, 9]) {
              if (hypot(x, z) > pr * 1.02) continue;
              bolt(k, 1.4, x, top, z);
              bolt(k, 1.4, x, -top, z, -1);
            }
          }
        });
      } else {
        // カーボンの丸い棒と、樹脂の留め具
        seat = 12.4;
        arms(() => {
          k.add(m.carbon, cyl(8, 8, D - 30, 32, true), (D + 42) / 2, 0, 0, [0, 0, PI / 2]);
          for (const x of [44, 66]) {
            const q = rbox(11, 2 * ph - 0.1, 24, 2);
            k.add(m.nylon, q, x, 0, 0);
            if (x < 60)
              for (const z of [-9.5, 9.5]) for (const s of [-1, 1]) bolt(k, 1.4, x, s * top, z, s);
          }
          // モーター台
          const pad = max(hole / 2 + 4.5, ms.r + 1);
          k.add(m.nylon, cyl(10.6, 10.6, 34, 30), D, 0, 0, [0, 0, PI / 2]);
          k.add(
            m.nylon,
            lathe(
              [
                [7, 4],
                [pad - 1, 9],
                [pad, 10],
                [pad, seat - 0.4],
                [pad - 0.5, seat],
                [0, seat],
              ],
              36,
            ),
            D,
            0,
            0,
          );
          k.add(
            m.nylon,
            lathe(
              [
                [0, -13],
                [7.5, -13],
                [9, -11.5],
                [9, -6],
              ],
              28,
            ),
            D,
            0,
            0,
          );
          k.add(m.rubber, cyl(8.4, 8.4, 2, 28), D + 17.8, 0, 0, [0, 0, PI / 2]);
        });
      }
      // 脚
      const leg = Lg.m ? 'leg' : 'frame',
        fx = c.foot[0] * 1000;
      if (!f450 || Lg.skid) {
        k.part = leg;
        const y0 = -top,
          r = 5,
          foam = 8;
        for (const s of [-1, 1]) {
          const a = V(s * 46, y0 - 8, 0),
            b = V(s * fx, floor + foam, 0),
            d = b.clone().sub(a),
            ang = Math.atan2(d.x, -d.y);
          k.add(m.nylon, rbox(20, 5, 30, 1.6), a.x, y0 - 2.5, 0);
          for (const z of [-10, 10]) bolt(k, 1.4, a.x + s * 6, -ph + 0.1, z);
          k.at(a.x, a.y, 0, [0, 0, ang], () => {
            k.add(m.nylon, cyl(8, 7, 20, 26), 0, -4, 0);
            k.add(m.carbon, cyl(r, r, d.length(), 24), 0, -d.length() / 2, 0);
            k.add(m.nylon, cyl(7, 8, 22, 26), 0, -d.length() + 9, 0);
          });
          const L = c.foot[2] * 1000;
          k.add(m.nylon, cyl(7.6, 7.6, 30, 26), b.x, b.y, 0, [PI / 2, 0, 0]);
          k.add(m.carbon, cyl(r, r, 2 * L, 24), b.x, b.y, 0, [PI / 2, 0, 0]);
          for (const z of [-1, 1])
            k.add(m.foam, cyl(foam, foam, 46, 26), b.x, b.y, z * (L - 26), [PI / 2, 0, 0]);
          for (const z of [-1, 1])
            k.add(m.rubber, cyl(5.8, 5.8, 3, 24), b.x, b.y, z * (L + 1), [PI / 2, 0, 0]);
        }
      } else
        arms((i, sx, sz2) => {
          k.part = leg;
          const x = c.foot[0] * 1000 * Math.SQRT2,
            mat = Lg.m ? m.nylon : sz2 < 0 ? m.redNylon : m.white,
            y1 = 1.5,
            prof = soft(
              [
                [x - 13, y1],
                [x + 13, y1],
                [x + 5.5, floor + 9],
                [x + 6, floor + 1],
                [x + 3, floor],
                [x - 3, floor],
                [x - 6, floor + 1],
                [x - 5.5, floor + 9],
              ],
              2.4,
            );
          prof.holes.push(
            soft(
              [
                [x - 7, y1 - 6],
                [x + 7, y1 - 6],
                [x + 1.6, floor + 16],
                [x - 1.6, floor + 16],
              ],
              1.6,
              T.Path,
            ),
          );
          const q = new T.ExtrudeGeometry(prof, {
            depth: 8,
            bevelEnabled: true,
            bevelSize: 0.8,
            bevelThickness: 0.8,
            bevelOffset: -0.8,
            bevelSegments: 2,
            curveSegments: 6,
          });
          k.add(mat, q, 0, 0, -4);
          // 付け根：腕の左右の側板のあいだに渡す
          const w = 2 * (12 - (5.2 * (x + 10 - 40)) / (D - 40));
          k.add(mat, rbox(20, 5, w, 0.8), x, y1 - 2.5, 0);
        });

      // 電池：下の板の下に、台とベルトで吊る
      let hang = -top;
      k.part = 'frame';
      if (!f450) {
        for (const s of [-1, 1]) {
          k.add(m.carbon, cyl(4, 4, 150, 20), s * 20, hang - 6, 0, [PI / 2, 0, 0]);
          for (const z of [-46, 46]) k.add(m.nylon, rbox(12, 12, 9, 2), s * 20, hang - 6, z);
        }
        hang -= 12.2;
        k.sheet(m.carbon, m.edge, rect(0, 0, 58, 110, 6), 2, hang - 2);
        hang -= 2;
      }
      const by = hang - 0.4 - bhh / 2;
      battery(k, B, ids.battery, by);
      for (const z of [-belt, belt])
        strapUnder(k, a, by - bhh / 2 - 0.1, hang + (f450 ? pt : 2) + 0.1, z, inner ? 12 : 16);
      // 電源の線
      k.at(26, -4, pr + 16, [0.5, 0, PI / 2], () => plug(k));
      // 機体側の線の行き先：1枚のESCの後ろの端か、下の板の真ん中
      const py = -ph + (E.arm ? 1.9 : 7.3),
        pz = E.arm ? 1 : boardSize(E)[0] / 2 - 3.5;
      for (const q of [0, 1]) {
        const mat = q ? m.red : m.black,
          px = q ? -2.4 : 2.4,
          w = q ? -2.8 : 2.8,
          x = 26 + (q ? -3.8 : 3.8),
          xe = min(20.9, bw / 2 - 4) - (q ? 0 : 7.6), // 黒は赤の下を回して、内側に入れる
          ye = by - (q ? 0 : 5),
          zb = max(pr + 28, bl / 2 + 18);

        k.add(
          mat,
          tube(
            [
              [x, -10.7, pr + 28.2],
              [x, q ? -17 : -19, pr + (q ? 32 : 35)],
              [(x + xe) / 2, by + (q ? 4 : -6), zb + (q ? -4 : 3)],
              [xe, ye, bl / 2 + 7],
              [xe, ye, bl / 2 - 2],
            ],
            1.8,
          ),
        );
        k.add(
          mat,
          tube(
            [
              [x, 3.8, pr + 1.4],
              [x, 5, pr - 6],
              [16 + w, 6.4, pr - 20],
              // 映像の送信機の上を越えてから下りる
              [10 + w, 6.6, 34],
              [10 + w, 6.6, 34],
              [4 + w, 5, 24],
              [px, max(py + 2.5, 1), pz + 4],
              [px, py, pz],
            ],
            1.8,
          ),
        );
      }

      k.part = 'battery';
      for (const s of [-1, 1]) k.add(m.solder, rbox(4.4, 1.2, 5, 0.5), s * 2.4, py - 1.4, pz); // はんだ
      // 中：4つのモーター分が1枚のESC
      if (!E.arm) {
        k.part = 'esc';
        const y = -ph + 4;
        circuit(k, m.escTop, boardSize(E), y, escParts(k));
        stack(k, boardSize(E)[1], -ph, [y], y + 4);
      } else
        arms(() => {
          const x = f450 ? D * 0.56 : D * 0.5;
          k.at(x, f450 ? ph : -8, 0, f450 ? null : [PI, 0, 0], () => escBlock(k, 48, 17));
          k.part = 'motor';
          if (f450)
            for (const o of [-1, 0, 1])
              k.add(
                m.black,
                tube(
                  [
                    [foot(o * 2.4), ph + 0.85, o * 2.4],
                    [(D + x) / 2, ph + 1, o * 2.4],
                    [x + 22, ph + 3, o * 2.4],
                  ],
                  0.9,
                  6,
                ),
              );
          k.part = 'esc';
          for (const o of [-1, 1]) {
            const u = f450 ? 34 : 52,
              y = f450 ? top + 0.6 : -top - 0.6;
            k.add(m.solder, rbox(4, 1.2, 3.4, 0.5), u, y, o * 2.4);
            k.add(
              o > 0 ? m.red : m.black,
              tube(
                f450
                  ? [
                      [x - 22, ph + 3, o * 2.4],
                      [x - 30, ph + 4.4, o * 2.4],
                      [x - 44, top + 1.6, o * 2.4],
                      [34, top + 1.1, o * 2.4],
                    ]
                  : [
                      [x - 22, -11.5, o * 2.4],
                      [x - 30, -13, o * 2.4],
                      [pr * 1.02, -top - 1.6, o * 2.4],
                      [52, -top - 1.1, o * 2.4],
                    ],
                1.2,
                6,
              ),
            );
          }
        });
      // 上：フライトコントローラー
      const domeH = Co.box ? Co.box[1] * 1000 : 0;
      if (Fc.gps) {
        k.at(0, top + 1.5, 0, null, () => autopilot(k));
        k.part = 'fc';
        if (domeH) k.at(0, top + domeH + 0.2, 0, null, () => gps(k));
        else {
          const z = pr - 9;
          k.add(
            m.nylon,
            lathe(
              [
                [9, 0],
                [9, 3],
                [5, 5],
                [5, 12],
                [3, 13],
              ],
              26,
            ),
            0,
            top,
            z,
          );
          k.add(m.carbon, cyl(3, 3, 70, 18), 0, top + 38, z);
          k.add(
            m.nylon,
            lathe(
              [
                [3, 0],
                [6, 1],
                [14, 4],
                [14, 5.5],
                [0, 5.5],
              ],
              28,
            ),
            0,
            top + 70,
            z,
          );
          k.at(0, top + 75.5, z, null, () => gps(k));
          k.add(
            m.black,
            tube(
              [
                [0, top + 74.3, z - 16],
                [0, top + 60, z - 9],
                [0, top + 30, z - 5],
                [2, top + 9, z - 8],
                [4, top + 7, 42],
              ],
              1.3,
            ),
          );
        }
      } else {
        k.part = 'fc';
        const y = top + 4;
        circuit(k, m.fcTop, boardSize(Fc), y, fcParts(k));
        stack(k, boardSize(Fc)[1], top, [y], y + 5);
      }
      if (domeH) {
        k.part = 'cover';
        const r = (Co.box[0] * 1000) / 2,
          p = [
            [1, 0],
            [1, 0.05],
            [0.985, 0.2],
            [0.9, 0.55],
            [0.78, 0.8],
            [0.6, 0.95],
            [0.36, 1],
            [0, 1],
          ].map(([x, y]) => V(x * r, y * domeH, 0));
        k.add(m.dome, new T.LatheGeometry(p, 48), 0, top + 0.1, 0);
        k.add(
          m.edge,
          lathe(
            [
              [r - 0.4, 0],
              [r + 1.2, 0],
              [r + 1.2, 2.2],
              [r - 0.4, 2.2],
            ],
            48,
          ),
          0,
          top,
          0,
        );
      }
      // カメラは、板のあいだの前の端
      if (Ca.m) {
        const cs = min(19, 2 * ph);
        k.at(0, 0, -pr - 8, null, () => camera(k, 0, cs));
        k.part = 'frame';
        for (const s of [-1, 1])
          k.add(m.carbon, rbox(1.6, 2 * ph - 0.2, 22, 0.4), s * (cs / 2 + 0.8), 0, -pr - 1);
        if (Ca.m > 15) {
          const y = -ph + 1.6; // 下の板に載せる。前半分は、電池のベルトの上を通す
          k.part = 'cam';
          k.add(m.foam, new T.BoxGeometry(24, 1.6, 13), 0, -ph + 0.8, pr * 0.62 + 6.5);
          k.at(0, y, pr * 0.62, null, () => sender(k, 28));
          k.add(
            m.black,
            tube(
              [
                [-6, y + 4, pr * 0.62 + 12],
                [-8, -1, pr + 6],
                [-8, 0, pr + 22],
              ],
              1.3,
            ),
          );
          k.at(-8, 0, pr + 22, [PI / 2, 0, 0], () => k.add(m.nylon, lathe(STUB, 28)));
        }
      }
      eye = V(0, 0, -pr - 24);
      // 受信機と、下へ伸ばすアンテナ
      const [rw, rl] = RX[ids.rx];
      k.part = 'rx';
      // 板のねじの頭より高くする
      k.add(m.foam, new T.BoxGeometry(rw - 1, 1.6, min(rl - 1, 40)), -30 - rw / 2, top + 0.8, 0);
      k.at(-30 - rw / 2, top + 1.6, 0, null, () => receiver(k, ids.rx, Rx.name));
      const al = Rx.mhz900 ? 90 : 50;
      const back = domeH ? 5 : 0; // カバーの縁より後ろへ出す
      const ax = -pr * (Rx.mhz900 ? 0.46 : 0.5); // 長いアンテナの先が、ガードの輪に触れない位置
      k.add(m.tpu, rbox(8, 5, 16 + back, 1.4), ax, -top - 2.5, pr + 3 + back / 2);
      k.at(ax, max(-top - 4 - al, floor + 8), pr + 9 + back, null, () => dipole(k, al));
      for (const s of [-1, 1]) {
        k.part = 'frame';
        k.add(m.led, rbox(6, 3, 3, 0.8), s * 26, -ph + 1.4, pr - 2); // 下の板の後ろの端に載せる
        leds.push([s * 26, -ph + 1.4, pr + 1, '#28ff6a']);
      }
    }

    // ---- モーター・プロペラ・ガード ----
    const mt = motor(Mo, ids.motor, hole),
      hh = HUB[Pr.shaft][1],
      plane = seat + ms.h + 0.3 + hh / 2;
    corners.forEach(([sx, sz], i) => {
      const q = i ? mt.clone() : mt;
      q.position.set((sx * S) / 1000, seat / 1000, (sz * S) / 1000);
      q.rotation.y = Math.atan2(-sz, sx) + PI / 4;
      q.userData.part = 'motor';
      const p = propeller(Pr, ids.prop, [-1, 1, -1, 1][i]);
      p.position.set((sx * S) / 1000, plane / 1000, (sz * S) / 1000);
      p.rotation.y = 0.5 + i * 1.3;
      g.add(q, p);
      props.push(p);
    });
    if (Gu.od) {
      k.part = 'guard';
      const gr = (Gu.od * 1000) / 2,
        duct = Gu.h > 0.015,
        h = max(Gu.h * 1000, 2.4),
        lo = duct ? seat + 3.6 : plane - 5 - h / 2,
        wall = duct ? 1.6 : 3,
        mat = fpv ? m.nylon : m.white,
        // 胴体に当たるところは、輪を切り欠く
        hit = (a) => {
          const x = abs(S + cos(a) * gr),
            z = abs(-S + sin(a) * gr);
          // 大きい機体は、中央のカバーに当たるところだけ
          if (!fpv) return !!Co.box && Math.hypot(x, z) < Co.box[0] * 500 + wall + 3;
          return (
            (x < load.post && z < S + 22) ||
            (lo + h > load.y && x < load.x && z < load.z) ||
            (lo + h > load.wire[2] && x < load.wire[0] && z < load.wire[1])
          );
        };
      corners.forEach(([sx, sz]) => {
        // 右前の形で決めて、左右・前後へ写す
        let a0 = 0,
          a1 = 2 * PI;
        const n = 180,
          free = Array.from({ length: n }, (_, i) => !hit((i / n) * 2 * PI));
        if (free.includes(false)) {
          // いちばん長く続くところだけを残す
          let s = 0,
            len = 0;
          for (let i = 0; i < n; i++) {
            let j = 0;
            while (j < n && free[(i + j) % n]) j++;
            if (j > len) [s, len] = [i, j];
          }
          a0 = (s / n) * 2 * PI;
          a1 = a0 + ((len - 1) / n) * 2 * PI;
        }
        const map = (a) => Math.atan2(-sz * sin(a), sx * cos(a)),
          turn = sx * -sz; // 写したときの向き
        const start = map(turn > 0 ? a0 : a1);
        const ring = new T.Shape();
        ring.absarc(0, 0, gr, start, start + (a1 - a0), false);
        if (a1 - a0 > 6.28) ring.holes.push(dot(0, 0, gr - wall));
        else ring.absarc(0, 0, gr - wall, start + (a1 - a0), start, true);
        const [p, q] = plate(ring, h, min(0.6, wall / 3), 48);
        k.add(mat, p, sx * S, lo, sz * S);
        k.add(mat, q, sx * S, lo, sz * S);
        if (duct) {
          // 口の縁を厚くして、外側に縦の補強を入れる
          for (const y of [lo, lo + h - 2]) {
            const lip = new T.Shape();
            lip.absarc(0, 0, gr + 1.1, start, start + (a1 - a0), false);
            if (a1 - a0 > 6.28) lip.holes.push(dot(0, 0, gr - wall - 0.3));
            else lip.absarc(0, 0, gr - wall - 0.3, start + (a1 - a0), start, true);
            const [u, v] = plate(lip, 2, 0.6, 48);
            k.add(mat, u, sx * S, y, sz * S);
            k.add(mat, v, sx * S, y, sz * S);
          }
          for (let j = 1; j < 12; j++) {
            const a = start + ((a1 - a0) * j) / 12;
            k.add(
              mat,
              rbox(1.6, h - 1, 2.2, 0.6, 1),
              sx * S + cos(a) * (gr + 0.3),
              lo + h / 2,
              sz * S + sin(a) * (gr + 0.3),
              [0, -a, 0],
            );
          }
        }
        const base = seat + 1.2,
          out = Math.atan2(sz, sx);
        for (let j = 0; j < 4; j++) {
          // 腕と重ならない斜めの支え。切り欠きに出るものは作らない
          const a = out + PI / 4 + (j * PI) / 2,
            e = gr - wall / 2,
            loc = [Math.atan2(-sz * sin(a), sx * cos(a))][0],
            t = ((loc % (2 * PI)) + 2 * PI) % (2 * PI);
          if (hit(-t) && hit(t)) continue;
          if (abs(sx * S + cos(a) * e) < 17 && fpv) continue;
          const f = V(sx * S + cos(a) * ms.r * 0.9, base, sz * S + sin(a) * ms.r * 0.9),
            to = V(sx * S + cos(a) * e, duct ? lo + 1.6 : lo + h / 2, sz * S + sin(a) * e),
            d = to.clone().sub(f),
            b = rbox(d.length() + 1, 2.2, duct ? 3 : 4.4, 0.9, 2);
          b.rotateZ(Math.asin(d.y / d.length()));
          b.rotateY(-a);
          k.add(mat, b, (f.x + to.x) / 2, (f.y + to.y) / 2, (f.z + to.z) / 2);
        }
        // モーターの下に挟む座金
        k.add(
          mat,
          lathe(
            [
              [ms.r * 0.94, seat + 0.2],
              [ms.r * 1.06, seat + 0.2],
              [ms.r * 1.06, seat + 2.2],
              [ms.r * 0.94, seat + 2.2],
              [ms.r * 0.94, seat + 0.2],
            ],
            32,
          ),
          sx * S,
          0,
          sz * S,
        );
      });
    }
    k.done();
    const lamps = leds.map(([x, y, z, col]) => {
      const l = led(col, 0.045);
      l.position.set(x / 1000, y / 1000, z / 1000);
      g.add(l);
      return l;
    });
    g.userData = { props, leds: lamps, gimbal: null, eye: eye.multiplyScalar(0.001) };
    return g;
  };
  function strapUnder(k, a, lo, hi, z, w) {
    // 下から吊るベルト：strap を上下逆に使う
    k.at(0, 0, 0, [0, 0, PI], () => strap(k, a, -hi, -lo, z, w));
  }
  // Pixhawk 6C：原点は底の中心。前後にコネクター
  function autopilot(k) {
    const m = materials();
    k.part = 'fc';
    k.add(m.foam, new T.BoxGeometry(34, 1.4, 60), 0, -0.7, 0);
    k.add(m.nylon, rbox(44, 12.4, 84.8, 2.6), 0, 6.2, 0);
    const t = tex(
      canvas(512, 256, (x) => {
        x.fillStyle = '#23272c';
        x.fillRect(0, 0, 512, 256);
        x.fillStyle = '#f1f3f5';
        x.font = '700 68px sans-serif';
        x.fillText('Pixhawk 6C', 40, 120, 430);
        x.font = '34px sans-serif';
        x.fillText('PX4  AUTOPILOT', 42, 180);
        x.beginPath();
        x.moveTo(478, 60);
        x.lineTo(500, 100);
        x.lineTo(456, 100);
        x.fill();
      }),
    );
    t.userData.own = true;
    k.add(phys('#fff', 0.55, { map: t }), new T.PlaneGeometry(56, 28), 0, 12.46, 0, [
      -PI / 2,
      PI / 2,
      0,
    ]);
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        k.add(m.hole, new T.BoxGeometry(7.4, 4.4, 1), (i - 1.5) * 9.4, 6.2, s * 42.1);
        k.add(m.jst, new T.BoxGeometry(6, 3, 1), (i - 1.5) * 9.4, 6.2, s * 42.3);
      }
  }
  // GPS：直径50mmの円盤。原点は底の中心
  function gps(k) {
    const m = materials();
    k.part = 'fc';
    k.add(
      m.nylon,
      lathe(
        [
          [0, 0],
          [23, 0],
          [25, 1.6],
          [25, 10.4],
          [23.6, 13],
          [21, 14.4],
          [0, 14.4],
        ],
        48,
      ),
    );
    k.add(m.led, cyl(1.6, 1.6, 0.4, 14), 0, 14.5, -17);
    k.add(m.white, poly3(), 0, 14.45, 0);
  }
  const poly3 = () => {
    const [a] = plate(
      poly([
        [0, -11],
        [6, 5],
        [0, 1.6],
        [-6, 5],
      ]),
      0.3,
      0.05,
    );
    return a;
  };
})();

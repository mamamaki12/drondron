// カメラで見つける的：人・車・トラック・ボール・ベンチ
(function () {
  const DS = globalThis.DS,
    PI = Math.PI;

  // 置く場所。yaw は度で、0 のとき北（-z）を向く
  DS.TARGETS = [
    { kind: 'person', x: -3.2, z: -13, yaw: 165, top: '#c8342b', leg: '#26324a' },
    { kind: 'person', x: 4.6, z: -15, yaw: 200, top: '#2f6db3', leg: '#3b3a38' },
    { kind: 'car', x: 0.6, z: -20, yaw: 62, c: '#b3262a' },
    { kind: 'truck', x: -11, z: -23, yaw: 118, c: '#2c62a8' },
    { kind: 'ball', x: 1.7, z: -11, yaw: 0 },
    { kind: 'bench', x: 9.5, z: -14, yaw: 190 },
  ];
  // 当たり判定の箱 [前後のずれ, 中心の高さ, 幅, 高さ, 奥行き]
  const HIT = {
    person: [[0, 0.87, 0.5, 1.74, 0.36]],
    car: [
      [0, 0.6, 1.76, 0.8, 4.3],
      [0.2, 1.2, 1.5, 0.5, 2.2],
    ],
    truck: [
      [-2, 1.25, 1.9, 2, 1.5],
      [0.85, 1.55, 2.1, 2.5, 4.1],
    ],
    ball: [[0, 0.16, 0.3, 0.32, 0.3]],
    bench: [[0, 0.42, 1.7, 0.84, 0.55]],
  };
  const NAME = { person: '人', car: '車', truck: 'トラック', ball: 'ボール', bench: 'ベンチ' };
  DS.targetBoxes = () =>
    DS.TARGETS.flatMap((o) =>
      HIT[o.kind].map(([dz, y, w, h, d]) => {
        const a = (-o.yaw * PI) / 180;
        return DS.box(o.x + dz * Math.sin(a), y, o.z + dz * Math.cos(a), w, h, d, a, NAME[o.kind]);
      }),
    );

  if (!globalThis.THREE) return;
  const T = THREE,
    mat = (c, r = 0.8, o) =>
      new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, o)),
    add = (g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const o = new T.Mesh(geo, m);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
      return o;
    },
    box = (w, h, d) => new T.BoxGeometry(w, h, d);

  const MAKE = {
    // 前は -z。身長 1.74m
    person(g, o) {
      const skin = mat('#d9a27c', 0.65),
        top = mat(o.top, 0.9),
        leg = mat(o.leg, 0.9),
        hair = mat('#1d1613', 0.8),
        shoe = mat('#e9e9e6', 0.6);
      const limb = (m, a, b, r0, r1) => {
        const A = new T.Vector3(...a),
          B = new T.Vector3(...b),
          d = B.clone().sub(A),
          c = add(g, new T.CylinderGeometry(r1, r0, d.length(), 14), m, 0, 0, 0);
        c.position.copy(A).add(B).multiplyScalar(0.5);
        c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
        add(g, new T.SphereGeometry(r1, 14, 10), m, ...b);
      };
      for (const s of [-1, 1]) {
        limb(leg, [s * 0.1, 0.9, 0], [s * 0.12, 0.5, -0.02 * s], 0.088, 0.064);
        limb(leg, [s * 0.12, 0.5, -0.02 * s], [s * 0.125, 0.09, 0.03], 0.064, 0.047);
        const f = add(g, new T.SphereGeometry(0.06, 14, 10), shoe, s * 0.13, 0.045, -0.03);
        f.scale.set(0.8, 0.75, 2.1);
        limb(top, [s * 0.19, 1.41, 0], [s * 0.27, 1.14, 0.02], 0.058, 0.046);
        limb(skin, [s * 0.27, 1.14, 0.02], [s * 0.28, 0.88, -0.06], 0.038, 0.029);
        add(g, new T.SphereGeometry(0.045, 12, 10), skin, s * 0.28, 0.83, -0.07).scale.set(
          0.7,
          1.2,
          0.9,
        );
      }
      // 胴は、腰・腹・胸・肩の太さをつないで回す
      const t = add(
        g,
        new T.LatheGeometry(
          [
            [0.001, 0.86],
            [0.16, 0.87],
            [0.172, 0.95],
            [0.155, 1.08],
            [0.178, 1.26],
            [0.2, 1.38],
            [0.17, 1.45],
            [0.07, 1.49],
            [0.001, 1.5],
          ].map((p) => new T.Vector2(...p)),
          24,
        ),
        top,
        0,
        0,
        0,
      );
      t.scale.z = 0.62;
      add(g, new T.CylinderGeometry(0.05, 0.056, 0.12, 14), skin, 0, 1.52, 0);
      add(g, new T.SphereGeometry(0.1, 22, 18), skin, 0, 1.63, -0.005).scale.set(0.84, 1.16, 0.96);
      add(
        g,
        new T.SphereGeometry(0.108, 22, 14, 0, 2 * PI, 0, PI * 0.52),
        hair,
        0,
        1.645,
        0.012,
        0.42,
      ).scale.set(0.88, 1.1, 1);
      for (const s of [-1, 1])
        add(g, new T.SphereGeometry(0.011, 8, 6), hair, s * 0.034, 1.64, -0.094);
    },
    car(g, o) {
      const paint = mat(o.c, 0.28, { metalness: 0.35 }),
        glass = mat('#10161c', 0.08, { metalness: 0.5 }),
        black = mat('#17181a', 0.85),
        rim = mat('#c3c7ca', 0.35, { metalness: 0.7 });
      // 横から見た形を押し出す（前が -z）
      const side = (pts, w, m, bev) => {
        const s = new T.Shape(pts.map((p) => new T.Vector2(...p))),
          q = new T.ExtrudeGeometry(s, {
            depth: w - 2 * bev,
            bevelSize: bev,
            bevelThickness: bev,
            bevelSegments: 4,
          });
        q.translate(0, 0, -(w - 2 * bev) / 2);
        q.rotateY(-PI / 2);
        return add(g, q, m, 0, 0, 0);
      };
      side(
        [
          [-2.08, 0.32],
          [2.08, 0.32],
          [2.1, 0.62],
          [2.04, 0.86],
          [1.35, 0.92],
          [-0.85, 0.92],
          [-1.9, 0.78],
          [-2.1, 0.6],
        ],
        1.76,
        paint,
        0.06,
      );
      side(
        [
          [-0.95, 0.9],
          [1.72, 0.9],
          [1.12, 1.4],
          [-0.18, 1.4],
        ],
        1.5,
        glass,
        0.05,
      );
      side(
        [
          [-0.16, 1.4],
          [1.1, 1.4],
          [0.95, 1.46],
          [0, 1.46],
        ],
        1.42,
        paint,
        0.03,
      );
      // 窓の柱
      for (const s of [-1, 1])
        for (const [z, l, a] of [
          [-0.565, 0.9, 1],
          [0.45, 0.5, 0],
          [1.42, 0.76, -0.88],
        ])
          add(g, box(0.05, l, 0.07), paint, s * 0.755, 1.15, z, a);
      for (const s of [-1, 1])
        for (const z of [-1.32, 1.3]) {
          add(
            g,
            new T.CylinderGeometry(0.33, 0.33, 0.22, 28),
            black,
            s * 0.8,
            0.33,
            z,
            0,
            0,
            PI / 2,
          );
          add(
            g,
            new T.CylinderGeometry(0.21, 0.21, 0.235, 10),
            rim,
            s * 0.8,
            0.33,
            z,
            0,
            0,
            PI / 2,
          );
        }
      for (const s of [-1, 1]) {
        add(g, box(0.4, 0.13, 0.06), mat('#f4f6f2', 0.15), s * 0.62, 0.68, -2.14);
        add(g, box(0.4, 0.14, 0.06), mat('#7d0d10', 0.25), s * 0.62, 0.74, 2.13);
        add(g, box(0.16, 0.11, 0.1), paint, s * 0.98, 0.98, -0.62);
      }
      add(g, box(0.8, 0.14, 0.05), black, 0, 0.62, -2.15);
      add(g, box(1.6, 0.14, 0.05), black, 0, 0.4, -2.14);
      add(g, box(0.34, 0.17, 0.03), mat('#f3f3ee'), 0, 0.46, -2.17);
      add(g, box(0.34, 0.17, 0.03), mat('#f3f3ee'), 0, 0.6, 2.17);
    },
    truck(g, o) {
      const paint = mat(o.c, 0.35, { metalness: 0.2 }),
        body = mat('#e9ebe8', 0.55),
        glass = mat('#10161c', 0.08, { metalness: 0.5 }),
        black = mat('#1b1c1e', 0.85),
        rim = mat('#b9bdc0', 0.4, { metalness: 0.6 });
      add(g, box(1.9, 1.75, 1.5), paint, 0, 1.38, -2);
      add(g, box(1.66, 0.75, 0.05), glass, 0, 1.75, -2.76);
      add(g, box(1.93, 0.62, 0.8), glass, 0, 1.75, -2.1);
      add(g, box(1.5, 0.2, 0.05), black, 0, 1.1, -2.76);
      add(g, box(1.94, 0.26, 0.12), body, 0, 0.62, -2.78);
      add(g, box(2.1, 2.2, 4.1), body, 0, 1.95, 0.85);
      add(g, box(1.3, 0.22, 5.4), black, 0, 0.72, 0.1);
      for (const s of [-1, 1]) {
        add(g, box(0.3, 0.17, 0.05), mat('#f6f6ea', 0.2), s * 0.72, 0.86, -2.78);
        add(g, box(0.26, 0.14, 0.05), mat('#8e1013', 0.3), s * 0.8, 0.75, 2.9);
        add(g, box(0.06, 0.36, 0.2), black, s * 1.12, 1.75, -2.7);
        for (const z of [-1.95, 1.75]) {
          add(g, new T.CylinderGeometry(0.4, 0.4, 0.26, 28), black, s * 0.84, 0.4, z, 0, 0, PI / 2);
          add(
            g,
            new T.CylinderGeometry(0.22, 0.22, 0.275, 12),
            rim,
            s * 0.84,
            0.4,
            z,
            0,
            0,
            PI / 2,
          );
        }
      }
    },
    // サッカーボール。五角形は正二十面体の頂点の向きに塗る
    ball(g) {
      const c = DS.gfx.canvas(512, 256, (x, w, h) => {
        const f = (1 + Math.sqrt(5)) / 2,
          V = [];
        for (const a of [-1, 1]) for (const b of [-f, f]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
        const n = Math.hypot(1, f),
          im = x.createImageData(w, h);
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const p = (i / w) * 2 * PI,
              t = (j / h) * PI,
              d = [-Math.cos(p) * Math.sin(t), Math.cos(t), Math.sin(p) * Math.sin(t)],
              k = Math.max(...V.map((v) => (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / n)),
              q = (j * w + i) * 4;
            im.data.fill(k > 0.935 ? 24 : 242, q, q + 3);
            im.data[q + 3] = 255;
          }
        x.putImageData(im, 0, 0);
      });
      add(
        g,
        new T.SphereGeometry(0.16, 32, 20),
        mat('#fff', 0.45, { map: DS.gfx.tex(c) }),
        0,
        0.16,
        0,
      );
    },
    bench(g) {
      const wood = mat('#8a5a34', 0.75),
        iron = mat('#26292c', 0.5, { metalness: 0.5 });
      for (let i = 0; i < 4; i++) add(g, box(1.7, 0.035, 0.1), wood, 0, 0.44, -0.2 + i * 0.125);
      for (let i = 0; i < 3; i++)
        add(g, box(1.7, 0.1, 0.03), wood, 0, 0.58 + i * 0.125, 0.25 + i * 0.025, 0.2);
      for (const s of [-0.7, 0.7]) {
        add(g, box(0.05, 0.44, 0.05), iron, s, 0.22, -0.2);
        add(g, box(0.05, 0.9, 0.05), iron, s, 0.43, 0.26, 0.12);
        add(g, box(0.05, 0.04, 0.5), iron, s, 0.41, 0);
      }
    },
  };
  DS.buildTargets = () => {
    const G = new T.Group();
    for (const o of DS.TARGETS) {
      const g = new T.Group();
      MAKE[o.kind](g, o);
      g.position.set(o.x, 0, o.z);
      g.rotation.y = (-o.yaw * PI) / 180;
      G.add(g);
    }
    return G;
  };
})();

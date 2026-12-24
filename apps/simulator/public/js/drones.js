// 機体の3Dモデル（空撮機・ミニ機・FPV）。前方は -z。寸法はメートル。
(function () {
  const DS = window.DS,
    T = THREE,
    PI = Math.PI,
    { canvas, tex, merge } = DS.gfx;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  // 断面をつないだ、なめらかな殻。s = [{p:[x,y,z], w, h, n:角の丸さ(2=楕円,大きいほど四角)}]
  function loft(s, seg = 28) {
    const pos = [],
      ix = [],
      uv = [],
      P = s.map((k) => V(...k.p)),
      up0 = V(0, 1, 0);
    s.forEach((k, i) => {
      const d = P[Math.min(i + 1, s.length - 1)]
          .clone()
          .sub(P[Math.max(i - 1, 0)])
          .normalize(),
        r = V().crossVectors(d, up0).normalize(),
        u = V().crossVectors(r, d).normalize(),
        n = 2 / (k.n || 2.6);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * 2 * PI,
          c = Math.cos(a),
          q = Math.sin(a),
          x = (Math.sign(c) * Math.pow(Math.abs(c), n) * k.w) / 2,
          y = (Math.sign(q) * Math.pow(Math.abs(q), n) * k.h) / 2,
          v = P[i].clone().addScaledVector(r, x).addScaledVector(u, y);
        pos.push(v.x, v.y, v.z);
        uv.push(j / seg, i / (s.length - 1));
      }
    });
    const m = seg + 1;
    for (let i = 0; i < s.length - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = i * m + j,
          b = a + m;
        ix.push(a, a + 1, b, b, a + 1, b + 1);
      }
    for (const e of [0, s.length - 1]) {
      const c = pos.length / 3;
      pos.push(P[e].x, P[e].y, P[e].z);
      uv.push(0.5, 0.5);
      for (let j = 0; j < seg; j++) {
        const a = e * m + j;
        e ? ix.push(a, a + 1, c) : ix.push(a + 1, a, c);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    const N = g.attributes.normal;
    for (let i = 0; i < s.length; i++) {
      const a = i * m,
        b = a + seg,
        x = N.getX(a) + N.getX(b),
        y = N.getY(a) + N.getY(b),
        z = N.getZ(a) + N.getZ(b),
        l = Math.hypot(x, y, z) || 1;
      N.setXYZ(a, x / l, y / l, z / l);
      N.setXYZ(b, x / l, y / l, z / l);
    }
    return g;
  }
  const M = (c, r = 0.5, o) =>
    new T.MeshPhysicalMaterial(Object.assign({ color: c, roughness: r }, o));
  let part = ''; // 部品で組む機体で、今作っている形がどの部品か
  const add = (g, geo, m, x = 0, y = 0, z = 0) => {
    const k = new T.Mesh(geo, m);
    k.userData.part = part;
    k.position.set(x, y, z);
    k.castShadow = true;
    k.receiveShadow = true;
    g.add(k);
    return k;
  };
  const cyl = (a, b, h, s = 24) => new T.CylinderGeometry(a, b, h, s),
    box = (x, y, z) => new T.BoxGeometry(x, y, z);

  // ねじれと反りのあるプロペラ1枚
  function blade(R, chord, sweep) {
    const n = 16,
      pos = [],
      ix = [],
      uv = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        r = R * (0.07 + 0.93 * t),
        c =
          chord *
          (0.45 + 1.25 * Math.sin(Math.min(1, t * 1.25 + 0.1) * PI * 0.56)) *
          (t > 0.86 ? Math.sqrt(Math.max(0.03, 1 - Math.pow((t - 0.86) / 0.145, 2))) : 1),
        tw = 0.42 - 0.28 * t,
        sw = -sweep * R * t * t;
      for (let j = 0; j <= 4; j++) {
        const u = j / 4 - 0.4,
          a = u * c,
          cam = (0.25 - (j / 4 - 0.5) ** 2) * c * 0.28;
        pos.push(r, Math.sin(tw) * -a + cam, Math.cos(tw) * a + sw);
        uv.push(t, j / 4);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j,
          b = a + 5;
        ix.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  }
  let blur;
  function prop(R, blades, colr, tip, dir) {
    blur =
      blur ||
      [2, 3].map((b) =>
        tex(
          canvas(256, 256, (x) => {
            const im = x.createImageData(256, 256);
            for (let j = 0; j < 256; j++)
              for (let i = 0; i < 256; i++) {
                const a = Math.atan2(j - 128, i - 128),
                  r = Math.hypot(i - 128, j - 128) / 127,
                  k = (j * 256 + i) * 4;
                const w = Math.pow(Math.abs(Math.cos((a * b) / 2)), 5);
                im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
                im.data[k + 3] =
                  r > 1 || r < 0.08
                    ? 0
                    : 255 * (0.13 + 0.3 * w) * (0.55 + 0.45 * r) * (r > 0.97 ? 0.5 : 1);
              }
            x.putImageData(im, 0, 0);
          }),
        ),
      );
    const g = new T.Group(),
      bl = new T.Group(),
      m = M(colr, 0.45, { side: T.DoubleSide }),
      tm = M(tip, 0.5, { side: T.DoubleSide }),
      sh = blade(R, R * 0.155, 0.1);
    if (dir < 0) {
      sh.scale(1, 1, -1);
      sh.index.array.reverse();
      sh.computeVertexNormals();
    }
    const tg = new T.RingGeometry(R * 0.9, R * 0.995, 6, 1, -0.055, 0.11);
    tg.rotateX(-PI / 2);
    tg.translate(0, 0.0022, -0.1 * R * dir);
    for (let i = 0; i < blades; i++) {
      const k = new T.Group();
      k.rotation.y = (i / blades) * 2 * PI;
      const b = new T.Mesh(sh, m);
      b.castShadow = true;
      k.add(b);
      if (tip !== colr) k.add(new T.Mesh(tg, tm));
      bl.add(k);
    }
    g.add(bl);
    add(g, cyl(R * 0.075, R * 0.085, 0.007, 16), M('#24272b', 0.4));
    const disc = new T.Mesh(
      new T.CircleGeometry(R, 40),
      new T.MeshBasicMaterial({
        map: blur[blades - 2],
        color: colr,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        opacity: 0,
      }),
    );
    disc.rotation.x = -PI / 2;
    disc.position.y = 0.002;
    disc.renderOrder = 3;
    g.add(disc);
    g.userData = { bl, disc, dir };
    return g;
  }
  const glow = (c) =>
    tex(
      canvas(64, 64, (x) => {
        const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.18, c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 64, 64);
      }),
    );
  const led = (c, s) => {
    const p = new T.Sprite(
      new T.SpriteMaterial({
        map: glow(c),
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
      }),
    );
    p.scale.setScalar(s);
    return p;
  };
  const lens = (g, r, x, y, z) => {
    const a = add(
      g,
      cyl(r, r * 1.06, r * 0.7, 32),
      M('#15171a', 0.35, { metalness: 0.3 }),
      x,
      y,
      z,
    );
    a.rotation.x = PI / 2;
    const b = add(
      g,
      new T.SphereGeometry(r * 0.92, 28, 14, 0, 2 * PI, 0, 1.05),
      new T.MeshPhysicalMaterial({
        color: '#0b1220',
        roughness: 0.03,
        metalness: 0.2,
        clearcoat: 1,
        envMapIntensity: 2.2,
      }),
      x,
      y,
      z - r * -0.05,
    );
    b.rotation.x = -PI / 2;
    b.position.z = z + r * 0.12;
    return a;
  };

  function camera(mini) {
    const g = new T.Group(),
      c = DS.CRAFTS[mini ? 'mini' : 'cam'],
      k = mini ? 0.64 : 1,
      body = M(mini ? '#d9dcdd' : '#8f959b', 0.42, { clearcoat: 0.25, clearcoatRoughness: 0.5 }),
      dk = M('#2b2f34', 0.5),
      mid = M(mini ? '#aab0b4' : '#666c73', 0.45),
      blk = M('#141618', 0.35),
      S = (p, w, h, n) => ({ p: p.map((v) => v * k), w: w * k, h: h * k, n });
    // 胴体：機首が低く、後ろへゆるく持ち上がる形
    add(
      g,
      loft(
        [
          S([0, -0.004, -0.108], 0.03, 0.02, 2.4),
          S([0, -0.003, -0.104], 0.052, 0.036, 2.6),
          S([0, 0, -0.092], 0.068, 0.05, 2.9),
          S([0, 0.003, -0.065], 0.08, 0.061, 3.2),
          S([0, 0.005, -0.02], 0.086, 0.067, 3.5),
          S([0, 0.005, 0.035], 0.084, 0.066, 3.6),
          S([0, 0.004, 0.075], 0.078, 0.06, 3.4),
          S([0, 0.003, 0.1], 0.068, 0.05, 3),
          S([0, 0.003, 0.11], 0.052, 0.036, 2.6),
          S([0, 0.003, 0.113], 0.03, 0.018, 2.3),
        ],
        40,
      ),
      body,
    );
    const top = add(
      g,
      loft(
        [
          S([0, 0.033, -0.058], 0.03, 0.008, 3),
          S([0, 0.036, -0.04], 0.056, 0.012, 3.4),
          S([0, 0.038, 0.02], 0.06, 0.013, 3.6),
          S([0, 0.036, 0.078], 0.054, 0.011, 3.4),
          S([0, 0.032, 0.098], 0.03, 0.006, 3),
        ],
        28,
      ),
      mid,
    );
    top.castShadow = false;
    add(g, box(0.02 * k, 0.0012, 0.006 * k), M('#e9ecee', 0.4), 0, 0.0452 * k, 0.03 * k);
    for (let i = 0; i < 4; i++)
      add(
        g,
        new T.SphereGeometry(0.0017 * k, 8, 6),
        new T.MeshBasicMaterial({ color: '#b8ffd0' }),
        (-0.012 + i * 0.008) * k,
        0.0447 * k,
        0.052 * k,
      );
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++)
        add(
          g,
          box(0.002 * k, 0.018 * k, 0.0032 * k),
          dk,
          s * 0.0425 * k,
          0.004 * k,
          (0.028 + i * 0.008) * k,
        );
      const e = add(
        g,
        new T.SphereGeometry(0.0085 * k, 18, 12),
        M('#0a0c10', 0.06, { clearcoat: 1 }),
        s * 0.024 * k,
        0.01 * k,
        -0.0965 * k,
      );
      e.scale.z = 0.5;
      const e2 = add(
        g,
        new T.SphereGeometry(0.0065 * k, 16, 10),
        M('#0a0c10', 0.06, { clearcoat: 1 }),
        s * 0.02 * k,
        0.012 * k,
        0.107 * k,
      );
      e2.scale.z = 0.5;
    }
    add(g, box(0.044 * k, 0.003, 0.062 * k), dk, 0, -0.03 * k, 0.03 * k);
    const props = [];
    const ym = 0.02 * k; // 腕・モーター・脚
    [
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sz], i) => {
      const mx = sx * c.lx,
        mz = sz * c.lz,
        f = sz < 0,
        ay = f ? 0.012 * k : -0.006 * k;
      add(
        g,
        loft(
          [
            S([sx * 0.03, ay / k, sz * (f ? 0.062 : 0.07)], 0.034, 0.026, 3),
            S([sx * 0.055, ay / k + 0.001, sz * (f ? 0.075 : 0.08)], 0.024, 0.021, 3),
            S([sx * 0.09, ay / k + 0.001, sz * (f ? 0.091 : 0.093)], 0.019, 0.018, 2.8),
            S([(mx / k) * 0.93, ay / k, (mz / k) * 0.96], 0.022, 0.019, 2.6),
            S([(mx / k) * 1.02, ay / k, (mz / k) * 1.01], 0.016, 0.014, 2.4),
          ],
          20,
        ),
        body,
      );
      add(g, cyl(0.0145 * k, 0.0155 * k, 0.022 * k), dk, mx, ay + 0.004 * k, mz);
      add(
        g,
        cyl(0.015 * k, 0.015 * k, 0.011 * k),
        M('#3b4047', 0.3, { metalness: 0.7 }),
        mx,
        ay + 0.0205 * k,
        mz,
      );
      add(
        g,
        cyl(0.0152 * k, 0.0152 * k, 0.0016 * k),
        M(f ? '#ff5a1f' : '#c9ced2', 0.4),
        mx,
        ay + 0.0145 * k,
        mz,
      );
      const lh = c.foot[1] + ay - 0.006 * k;
      add(
        g,
        loft(
          [
            { p: [mx, ay - 0.004 * k, mz], w: 0.013 * k, h: 0.017 * k, n: 2.6 },
            {
              p: [mx * 0.985 + sx * 0.001, ay - lh * 0.55, mz * 0.97],
              w: 0.008 * k,
              h: 0.013 * k,
              n: 2.6,
            },
            { p: [mx * 0.97, ay - lh + 0.004 * k, mz * 0.955], w: 0.009 * k, h: 0.015 * k, n: 2.4 },
          ],
          14,
        ),
        dk,
      );
      const p = prop(c.R, 2, '#30343a', '#ff6a2a', [-1, 1, -1, 1][i]);
      p.position.set(mx, ay + 0.0275 * k, mz);
      g.add(p);
      props.push(p);
      const l = led(f ? '#ff3020' : '#28ff6a', 0.05 * k);
      l.position.set(mx * 1.05, ay - 0.008 * k, mz * 1.07);
      l.userData.blink = !f;
      g.add(l);
      props.leds = (props.leds || []).concat(l);
    });
    // ジンバルとカメラ
    const gm = new T.Group();
    gm.position.set(0, -0.022 * k, -0.103 * k);
    g.add(gm);
    add(g, box(0.03 * k, 0.01 * k, 0.018 * k), dk, 0, -0.024 * k, -0.088 * k);
    const yk = new T.Group();
    gm.add(yk);
    add(yk, box(0.005 * k, 0.026 * k, 0.012 * k), mid, 0.024 * k, -0.004 * k, 0.004 * k);
    add(yk, box(0.046 * k, 0.005 * k, 0.012 * k), mid, 0.001 * k, 0.01 * k, 0.006 * k);
    const cam = new T.Group();
    cam.position.y = -0.006 * k;
    gm.add(cam);
    add(
      cam,
      loft(
        [
          S([0, 0, -0.012], 0.032, 0.026, 5),
          S([0, 0, -0.01], 0.036, 0.03, 5),
          S([0, 0, 0.01], 0.036, 0.03, 5),
          S([0, 0, 0.013], 0.03, 0.024, 4),
        ],
        32,
      ),
      blk,
    );
    lens(cam, 0.0105 * k, -0.002 * k, 0.001 * k, -0.0145 * k);
    g.userData = { props, leds: props.leds, gimbal: cam, eye: V(0, -0.03 * k, -0.125 * k) };
    return g;
  }
  function fpv() {
    const g = new T.Group(),
      c = DS.CRAFTS.fpv;
    const weave = tex(
        canvas(64, 64, (x) => {
          for (let j = 0; j < 8; j++)
            for (let i = 0; i < 8; i++) {
              const o = (i + j) % 4 < 2;
              x.fillStyle = o ? '#2b2d30' : '#1a1b1d';
              x.fillRect(i * 8, j * 8, 8, 8);
              x.fillStyle = 'rgba(255,255,255,.05)';
              for (let k = 0; k < 4; k++)
                o ? x.fillRect(i * 8, j * 8 + k * 2, 8, 1) : x.fillRect(i * 8 + k * 2, j * 8, 1, 8);
            }
        }),
        [40, 40],
      ),
      cf = M('#ffffff', 0.35, { map: weave, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
      edge = M('#101113', 0.7),
      al = M('#ff5a1f', 0.3, { metalness: 0.85 }),
      blk = M('#17191c', 0.5),
      st = M('#c4c9ce', 0.28, { metalness: 0.9 });
    const plate = (sh, h, y) => {
      const G0 = new T.ExtrudeGeometry(sh, {
        depth: h,
        bevelEnabled: true,
        bevelSize: 0.0006,
        bevelThickness: 0.0005,
        bevelSegments: 1,
        curveSegments: 10,
      });
      G0.rotateX(PI / 2);
      G0.translate(0, y, 0);
      return add(g, G0, [cf, edge]);
    };
    for (const s of [1, -1]) {
      const L = Math.hypot(c.lx, c.lz),
        a = Math.atan2(c.lz * s, c.lx),
        sh = new T.Shape(),
        w = 0.0082,
        q = (x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
      const pts = [
        [-L - 0.013, -0.008],
        [-L + 0.004, -0.0135],
        [-L + 0.02, -w],
        [L - 0.02, -w],
        [L - 0.004, -0.0135],
        [L + 0.013, -0.008],
        [L + 0.013, 0.008],
        [L - 0.004, 0.0135],
        [L - 0.02, w],
        [-L + 0.02, w],
        [-L + 0.004, 0.0135],
        [-L - 0.013, 0.008],
      ];
      pts.forEach((p, i) => (i ? sh.lineTo(...q(...p)) : sh.moveTo(...q(...p))));
      plate(sh, 0.005, s > 0 ? -0.004 : -0.0045);
    }
    const deck = (w, l, cut) => {
      const sh = new T.Shape();
      sh.moveTo(-w * 0.55, -l / 2);
      sh.lineTo(w * 0.55, -l / 2);
      sh.lineTo(w, -l * 0.3);
      sh.lineTo(w * 0.8, 0);
      sh.lineTo(w, l * 0.3);
      sh.lineTo(w * 0.55, l / 2);
      sh.lineTo(-w * 0.55, l / 2);
      sh.lineTo(-w, l * 0.3);
      sh.lineTo(-w * 0.8, 0);
      sh.lineTo(-w, -l * 0.3);
      if (cut)
        for (const y of [-0.022, 0.022]) {
          const h = new T.Path();
          h.absellipse(0, y, w * 0.42, 0.013, 0, 2 * PI, true);
          sh.holes.push(h);
        }
      return sh;
    };
    plate(deck(0.019, 0.13), 0.0022, -0.0015);
    plate(deck(0.019, 0.138, 1), 0.002, 0.0262);
    for (const x of [-0.0145, 0.0145])
      for (const z of [-0.056, -0.03, 0.03, 0.056])
        add(g, cyl(0.0025, 0.0025, 0.026, 10), al, x, 0.0125, z);
    for (const [y, m, s] of [
      [0.002, '#12405a', 0.031],
      [0.0085, '#1a1c20', 0.033],
      [0.015, '#12405a', 0.028],
    ]) {
      add(g, box(s, 0.0016, s), M(m, 0.5), 0, y, 0.002);
      for (let i = 0; i < 7; i++)
        add(
          g,
          box(0.004 + (i % 3) * 0.001, 0.0026, 0.004),
          blk,
          -0.011 + ((i * 7) % 23) / 1000,
          y + 0.002,
          -0.008 + ((i * 5) % 19) / 1000,
        );
    }
    const cm = new T.Group();
    cm.position.set(0, 0.012, -0.06);
    cm.rotation.x = (25 * PI) / 180;
    g.add(cm);
    add(cm, box(0.019, 0.019, 0.012), blk);
    lens(cm, 0.0075, 0, 0, -0.0085);
    for (const s of [-1, 1]) add(g, box(0.0016, 0.026, 0.022), cf, s * 0.0125, 0.0125, -0.06);
    const bat = new T.Group();
    bat.position.set(0, 0.046, 0.004);
    g.add(bat);
    add(
      bat,
      loft(
        [
          [-0.039, 0.03],
          [-0.037, 0.034],
          [0.037, 0.034],
          [0.039, 0.03],
        ].map(([z, w]) => ({ p: [0, 0, z], w, h: w - 0.002, n: 6 })),
        24,
      ),
      M('#1b2230', 0.45),
    );
    add(bat, box(0.0346, 0.0326, 0.013), M('#ff5a1f', 0.8), 0, 0, -0.012);
    const lb = tex(
      canvas(128, 64, (x) => {
        x.fillStyle = '#1b2230';
        x.fillRect(0, 0, 128, 64);
        x.fillStyle = '#fff';
        x.font = 'bold 26px sans-serif';
        x.fillText('6S 1300', 8, 40);
      }),
    );
    const pl = add(
      bat,
      new T.PlaneGeometry(0.034, 0.017),
      M('#fff', 0.5, { map: lb }),
      0,
      0.0163,
      0.018,
    );
    pl.rotation.x = -PI / 2;
    add(bat, box(0.012, 0.009, 0.009), M('#e8c21a', 0.5), 0, 0.002, 0.044);
    const an = add(g, cyl(0.0016, 0.0016, 0.05, 8), blk, 0, 0.038, 0.076);
    an.rotation.x = 0.55;
    const ah = add(g, cyl(0.007, 0.007, 0.012, 18), M('#ff5a1f', 0.5), 0, 0.062, 0.0895);
    ah.rotation.x = 0.55;
    const props = [],
      leds = [];
    [
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sz], i) => {
      const x = sx * c.lx,
        z = sz * c.lz;
      add(g, cyl(0.0135, 0.0135, 0.003, 28), st, x, -0.0025, z);
      for (let j = 0; j < 9; j++) {
        const a = (j / 9) * 2 * PI;
        add(
          g,
          box(0.003, 0.009, 0.0045),
          M('#b5702f', 0.5, { metalness: 0.5 }),
          x + Math.cos(a) * 0.0085,
          0.004,
          z + Math.sin(a) * 0.0085,
        ).rotation.y = -a;
      }
      add(g, cyl(0.014, 0.014, 0.0065, 28), blk, x, 0.0085, z);
      add(g, cyl(0.0125, 0.014, 0.0022, 28), al, x, 0.0128, z);
      add(g, cyl(0.0024, 0.0024, 0.012, 10), st, x, 0.019, z);
      add(
        g,
        cyl(0.0042, 0.0034, c.foot[1] - 0.009, 10),
        M('#22252a', 0.9),
        x,
        -(c.foot[1] + 0.009) / 2,
        z,
      );
      const p = prop(c.R, 3, '#ff7a3c', '#ff7a3c', [-1, 1, -1, 1][i]);
      p.position.set(x, 0.0175, z);
      g.add(p);
      props.push(p);
      add(g, cyl(0.0038, 0.0038, 0.005, 6), al, x, 0.0235, z);
    });
    for (const s of [-1, 1]) {
      const l = led('#ff3020', 0.045);
      l.position.set(s * 0.012, 0.012, 0.068);
      g.add(l);
      leds.push(l);
    }
    g.userData = { props, leds, gimbal: null, eye: V(0, 0.02, -0.078) };
    return g;
  }
  // 部品から組んだ機体。寸法は選んだ部品の公表値に合わせる
  function custom() {
    const g = new T.Group(),
      c = DS.CRAFTS.custom,
      {
        frame: F,
        motor: Mo,
        battery: B,
        esc: E,
        fc: Fc,
        cam: Ca,
        guard: Gu,
        leg: Lg,
        cover: Co,
        rx: Rx,
      } = c.parts,
      isFpv = F.style === 'fpv',
      f450 = F.style === 'f450',
      cf = M('#24272b', 0.38, { clearcoat: 0.6, clearcoatRoughness: 0.3 }),
      blk = M('#17191c', 0.5),
      st = M('#c4c9ce', 0.28, { metalness: 0.9 }),
      al = M('#ff5a1f', 0.3, { metalness: 0.85 }),
      pcb = M('#12405a', 0.5),
      L = c.lx * Math.SQRT2,
      props = [],
      leds = [];
    // 腕（中心から斜めに4本）
    const armW = isFpv ? 0.013 : f450 ? 0.026 : 0.016,
      armH = isFpv ? 0.006 : f450 ? 0.014 : 0.016;
    [
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ].forEach(([sx, sz], i) => {
      const x = sx * c.lx,
        z = sz * c.lz,
        a = Math.atan2(-z, x);
      part = 'frame';
      const arm = add(
        g,
        F.style === 'x500' ? cyl(armW / 2, armW / 2, L, 16) : box(L, armH, armW),
        f450 ? M(sz < 0 ? '#c9301c' : '#e4e6e8', 0.5) : cf,
        x / 2,
        0,
        z / 2,
      );
      arm.rotation.order = 'YXZ';
      arm.rotation.y = a;
      if (F.style === 'x500') arm.rotation.z = PI / 2;
      // モーター：固定子の直径と高さから外側の大きさを決める
      const r = Mo.st[0] / 2000 + 0.003,
        h = Mo.st[1] / 1000 + 0.007,
        y = armH / 2;
      part = 'motor';
      add(g, cyl(r, r, 0.003, 28), st, x, y + 0.0015, z);
      for (let j = 0; j < 9; j++) {
        const b = (j / 9) * 2 * PI;
        add(
          g,
          box(0.003, h * 0.5, 0.0045),
          M('#b5702f', 0.5, { metalness: 0.5 }),
          x + Math.cos(b) * r * 0.62,
          y + 0.003 + h * 0.25,
          z + Math.sin(b) * r * 0.62,
        ).rotation.y = -b;
      }
      add(g, cyl(r, r, h * 0.6, 28), blk, x, y + 0.003 + h * 0.62, z);
      add(g, cyl(r * 0.85, r, 0.002, 28), isFpv ? al : st, x, y + 0.004 + h * 0.92, z);
      const p = prop(
        c.R,
        c.blades,
        isFpv ? '#ff7a3c' : '#30343a',
        isFpv ? '#ff7a3c' : '#e9ecee',
        [-1, 1, -1, 1][i],
      );
      p.position.set(x, y + h + 0.008, z);
      p.userData.part = 'prop';
      g.add(p);
      props.push(p);
      part = 'esc';
      if (E.arm)
        add(
          g,
          box(0.045, 0.007, 0.02),
          M('#1f6f43', 0.6),
          x * 0.5,
          -armH / 2 - 0.004,
          z * 0.5,
        ).rotation.y = a;
      if (Gu.od) {
        // ガード：プロペラの高さの輪と、モーターの根元からの支え
        part = 'guard';
        const gr = Gu.od / 2,
          gm = M(isFpv ? '#1d2126' : '#e9ecee', 0.55, { side: T.DoubleSide }),
          gh = Math.max(Gu.h, 0.004),
          gy = y + h + 0.004;
        add(g, new T.CylinderGeometry(gr, gr, gh, 48, 1, true), gm, x, gy, z);
        add(g, new T.TorusGeometry(gr, 0.0022, 8, 48), gm, x, gy + gh / 2, z).rotation.x = PI / 2;
        for (let j = 0; j < 4; j++) {
          const a1 = a + PI / 4 + (j * PI) / 2,
            from = V(x + Math.cos(a1) * r * 0.8, y, z - Math.sin(a1) * r * 0.8),
            to = V(x + Math.cos(a1) * gr, gy - gh / 2, z - Math.sin(a1) * gr),
            k = add(g, cyl(0.0018, 0.0018, from.distanceTo(to), 8), gm);
          k.position.copy(from).add(to).multiplyScalar(0.5);
          k.quaternion.setFromUnitVectors(V(0, 1, 0), to.clone().sub(from).normalize());
        }
      }
      // 脚
      if (F.style === 'x500' || Lg.skid) return;
      part = Lg.m ? 'leg' : 'frame';
      const lh = c.foot[1] - armH / 2;
      add(
        g,
        isFpv ? cyl(0.0045, 0.0035, lh, 10) : box(0.012, lh, 0.02),
        isFpv ? M('#22252a', 0.9) : M(sz < 0 ? '#c9301c' : '#e4e6e8', 0.5),
        sx * c.foot[0],
        -armH / 2 - lh / 2,
        sz * c.foot[2],
      ).rotation.y = a;
    });
    part = Lg.m ? 'leg' : 'frame';
    if (F.style === 'x500' || Lg.skid) {
      // 左右に1本ずつの支柱と、前後に長い足
      const h = c.foot[1],
        fx = c.foot[0];
      for (const s of [-1, 1]) {
        const top = V(s * 0.05, -0.012, 0),
          low = V(s * fx, -h + 0.008, 0),
          k = add(g, cyl(0.008, 0.008, top.distanceTo(low), 14), cf);
        k.position.copy(top).add(low).multiplyScalar(0.5);
        k.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(low).normalize());
        add(g, cyl(0.008, 0.008, c.foot[2] * 2, 14), cf, s * fx, -h + 0.008, 0).rotation.x = PI / 2;
      }
    }
    // 中央の板・基板・電池
    const [pw, pl] = isFpv
        ? [0.04, Math.min(0.19, L * 1.15)]
        : f450
          ? [0.12, 0.12]
          : [0.144, 0.144],
      gap = isFpv ? 0.026 : 0.028;
    const deckY = armH / 2 + 0.001,
      board = (q) => ((q.hole || 30.5) < 25 ? 0.028 : 0.037); // 基板の一辺。取り付け穴の間隔に合わせる
    part = 'frame';
    if (isFpv) {
      add(g, box(pw, 0.002, pl), cf, 0, deckY, 0);
      add(g, box(pw, 0.002, pl), cf, 0, deckY + gap, 0);
      for (const x of [-0.0155, 0.0155])
        for (const z of [-0.43, -0.2, 0.2, 0.43])
          add(g, cyl(0.0025, 0.0025, gap, 10), al, x, deckY + gap / 2, z * pl);
    } else {
      add(g, box(pw, 0.002, pl), cf, 0, deckY, 0);
      add(g, box(pw, 0.002, pl), cf, 0, -deckY, 0);
    }
    part = 'esc';
    if (!E.arm) add(g, box(board(E), 0.003, board(E)), pcb, 0, deckY + 0.005, 0.002);
    part = 'fc';
    if (Fc.gps) {
      // Pixhawk 6C の箱と、柱の上の GPS（直径 50mm）
      add(
        g,
        box(0.044, 0.0124, 0.0848),
        M('#2d3136', 0.55),
        0,
        deckY + (isFpv ? gap + 0.008 : 0.008),
        0,
      );
      const gy = deckY + (isFpv ? gap + 0.012 : 0.075),
        gz = isFpv ? pl / 2 + 0.018 : pl / 2 - 0.02;
      if (!isFpv) add(g, cyl(0.003, 0.003, 0.07, 10), cf, 0, gy - 0.036, gz);
      add(g, cyl(0.025, 0.025, 0.0144, 32), M('#1b1d20', 0.4), 0, gy, gz);
    } else add(g, box(board(Fc), 0.003, board(Fc)), pcb, 0, deckY + (isFpv ? 0.014 : 0.006), 0.002);
    // 受信機：小さい基板と、後ろに立てたT字のアンテナ（900MHz帯は波長が長いので、長くする）
    part = 'rx';
    const al2 = Rx.mhz900 ? 0.09 : 0.05,
      rz = pl / 2 - 0.004;
    add(g, box(0.012, 0.003, 0.018), M('#1f6f43', 0.6), 0, deckY + 0.004, rz - 0.008);
    add(g, cyl(0.001, 0.001, 0.034, 8), blk, 0, deckY + 0.004, rz + 0.016).rotation.x = PI / 2;
    add(g, cyl(0.0014, 0.0014, al2, 8), blk, 0, deckY + 0.004, rz + 0.033).rotation.z = PI / 2;
    part = 'battery';
    const [bl, bw, bh] = B.box.map((v) => v / 1000),
      by = isFpv ? deckY + gap + 0.002 + bh / 2 + (Fc.gps ? 0.014 : 0) : -deckY - 0.004 - bh / 2;
    add(
      g,
      loft(
        [
          [-0.5, 0.9],
          [-0.47, 1],
          [0.47, 1],
          [0.5, 0.9],
        ].map(([z, k]) => ({ p: [0, by, z * bl], w: bw * k, h: bh * k, n: 7 })),
        24,
      ),
      M('#1b2230', 0.45),
    );
    add(g, box(bw + 0.001, bh + 0.001, 0.014), M('#ff5a1f', 0.8), 0, by, -bl * 0.2);
    const lb = tex(
      canvas(256, 64, (x) => {
        x.fillStyle = '#1b2230';
        x.fillRect(0, 0, 256, 64);
        x.fillStyle = '#fff';
        x.font = 'bold 40px sans-serif';
        x.textAlign = 'center';
        x.fillText(`${B.s}S ${B.mah}`, 128, 46);
      }),
    );
    if (isFpv)
      add(
        g,
        new T.PlaneGeometry(bw * 0.95, bw * 0.24),
        M('#fff', 0.5, { map: lb }),
        0,
        by + bh / 2 + 0.0006,
        bl * 0.18,
      ).rotation.x = -PI / 2;
    else
      for (const s of [-1, 1])
        add(
          g,
          new T.PlaneGeometry(bh * 3.4, bh * 0.85),
          M('#fff', 0.5, { map: lb }),
          s * (bw / 2 + 0.0008),
          by,
          bl * 0.15,
        ).rotation.y = (s * PI) / 2;
    part = 'cover';
    if (Co.box) {
      // 六角形のカバー
      const [cw, ch] = Co.box;
      add(
        g,
        new T.CylinderGeometry(cw * 0.3, cw / 2, ch, 6),
        M('#e4572e', 0.35, { clearcoat: 0.6 }),
        0,
        deckY + 0.012 + ch / 2,
        0,
      );
    } else if (Co.m)
      add(g, box(pw + 0.004, 0.004, 0.09), M('#ff5a1f', 0.9), 0, deckY + gap + 0.003, 0);
    part = '';
    if (Ca.m) {
      const cm = new T.Group();
      cm.userData.part = 'cam';
      cm.position.set(0, deckY + gap / 2 - (isFpv ? 0 : 0.002), -pl / 2 + 0.006);
      cm.rotation.x = c.camTilt * DS.D2R;
      g.add(cm);
      add(cm, box(0.019, 0.019, 0.014), blk);
      lens(cm, 0.0075, 0, 0, -0.0095);
    }
    for (const s of [-1, 1]) {
      const l = led(f450 || F.style === 'x500' ? '#28ff6a' : '#ff3020', 0.045);
      l.position.set(s * 0.014, deckY + 0.006, pl / 2);
      g.add(l);
      leds.push(l);
    }
    g.userData = { props, leds, gimbal: null, eye: V(0, 0.02, -pl / 2 - 0.02) };
    return g;
  }
  // 作り直すとき、前の機体の形・色・絵を捨てる（プロペラの残像の絵は使い回すので残す）
  DS.dropDrone = (g) => {
    g.removeFromParent();
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (!o.material) return;
      if (o.material.map && !blur.includes(o.material.map)) o.material.map.dispose();
      o.material.dispose();
    });
  };
  DS.buildDrone = (k) => (k === 'custom' ? custom() : k === 'fpv' ? fpv() : camera(k === 'mini'));
  // プロペラの回転と灯火
  DS.animDrone = (g, n, t, dt, armed) => {
    const U = g.userData;
    U.props.forEach((p, i) => {
      const u = p.userData,
        v = n[i];
      u.a = (u.a || 0) + u.dir * Math.min(v * 900, 62) * dt;
      u.bl.rotation.y = u.a;
      const f = Math.min(1, Math.max(0, (v - 0.1) / 0.16));
      u.disc.material.opacity = f;
      u.disc.rotation.z = u.a * 1.7;
      u.bl.visible = f < 0.9;
    });
    U.leds.forEach((l) => {
      l.material.opacity = armed
        ? l.userData.blink
          ? t % 1.1 < 0.16
            ? 1
            : 0.12
          : 0.9
        : t % 1.6 < 0.8
          ? 0.5
          : 0.15;
    });
  };

  // 音：モーター4つの回転数から合成する
  DS.Sound = class {
    constructor() {
      this.level(2);
    }
    level(n) {
      this.on = n > 0;
      this.vol = [0, 0.28, 0.7, 1.3][n] ?? 0.7;
      if (!n)
        try {
          if (navigator.audioSession) navigator.audioSession.type = 'auto';
        } catch (e) {}
    }
    // iPhoneはマナーモードだとWeb Audioを消す。「再生」の音だと伝えて、鳴るようにする（ボタンを押したときに呼ぶ）
    unlock() {
      try {
        const s = navigator.audioSession;
        if (s) {
          s.type = 'playback';
          return;
        }
        if (
          !/iP(hone|ad|od)/.test(navigator.userAgent) &&
          !(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
        )
          return;
        if (!this.el) {
          const n = 4000,
            b = new Uint8Array(44 + n).fill(128),
            d = new DataView(b.buffer),
            w = (o, t) => [...t].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
          w(0, 'RIFF');
          d.setUint32(4, 36 + n, true);
          w(8, 'WAVEfmt ');
          d.setUint32(16, 16, true);
          d.setUint16(20, 1, true);
          d.setUint16(22, 1, true);
          d.setUint32(24, 8000, true);
          d.setUint32(28, 8000, true);
          d.setUint16(32, 1, true);
          d.setUint16(34, 8, true);
          w(36, 'data');
          d.setUint32(40, n, true);
          this.el = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
          this.el.loop = true;
        }
        this.el.play().catch(() => {});
      } catch (e) {}
    }
    wake() {
      if (this.on && this.a && this.a.state !== 'running') this.a.resume().catch(() => {});
    } // 着信やアプリの切り替えで止まった音を戻す
    start() {
      if (!this.on) return;
      this.unlock();
      try {
        const A = (this.a = this.a || new (window.AudioContext || window.webkitAudioContext)());
        A.resume().catch(() => {});
        if (this.m) return;
        this.out = A.createDynamicsCompressor();
        this.out.threshold.value = -10;
        this.out.ratio.value = 8;
        const eq = A.createBiquadFilter();
        eq.type = 'peaking';
        eq.frequency.value = 1100;
        eq.Q.value = 0.5;
        eq.gain.value = matchMedia('(pointer:coarse)').matches ? 10 : 0;
        /* 小さいスピーカーは低い音が出ないので、中くらいの高さを持ち上げる */ eq.connect(this.out);
        this.out.connect(A.destination);
        this.m = A.createGain();
        this.m.gain.value = 0;
        this.lp = A.createBiquadFilter();
        this.lp.type = 'lowpass';
        this.lp.frequency.value = 3500;
        this.lp.connect(this.m);
        this.m.connect(eq);
        this.o = [0, 1, 2, 3].map((i) => {
          const o = A.createOscillator(),
            h = A.createOscillator(),
            g = A.createGain(),
            k = A.createGain();
          o.type = 'sawtooth';
          h.type = 'triangle';
          g.gain.value = 0.1;
          k.gain.value = 0.07;
          o.connect(g);
          h.connect(k);
          g.connect(this.lp);
          k.connect(this.lp);
          o.start();
          h.start();
          return { o, h };
        });
        const b = A.createBuffer(1, A.sampleRate * 2, A.sampleRate),
          d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const s = A.createBufferSource();
        s.buffer = b;
        s.loop = true;
        this.nf = A.createBiquadFilter();
        this.nf.type = 'bandpass';
        this.nf.Q.value = 0.7;
        this.ng = A.createGain();
        this.ng.gain.value = 0;
        s.connect(this.nf);
        this.nf.connect(this.ng);
        this.ng.connect(this.lp);
        s.start();
      } catch (e) {
        this.a = null;
      }
    }
    set(sim, dist, vr) {
      if (!this.a || !this.m) return;
      const t = this.a.currentTime,
        c = sim.c,
        dop = 340 / (340 + DS.clamp(vr, -60, 60));
      let s = 0;
      this.o.forEach((k, i) => {
        const f = Math.max(20, c.tone * 1.75 * sim.n[i] * dop * (1 + 0.006 * i));
        k.o.frequency.setTargetAtTime(f, t, 0.02);
        k.h.frequency.setTargetAtTime(f * 2.01, t, 0.02);
        s += sim.n[i] / 4;
      });
      const g = this.on
        ? this.vol * Math.min(1, s * 1.6) * Math.min(1, 3.2 / (1.4 + dist * 0.55))
        : 0;
      this.m.gain.setTargetAtTime(g, t, 0.04);
      this.lp.frequency.setTargetAtTime(700 + 5200 / (1 + dist * 0.06), t, 0.1);
      this.nf.frequency.setTargetAtTime(500 + 1900 * s, t, 0.05);
      this.ng.gain.setTargetAtTime(0.1 * s + 0.3 * sim.vrs * s, t, 0.05);
    }
    beep(list) {
      if (!this.a || !this.on) return;
      const A = this.a;
      list.forEach(([f, at, d, v]) => {
        const o = A.createOscillator(),
          g = A.createGain(),
          t = A.currentTime + at;
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime((v || 0.1) * this.vol * 2, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t + d);
        o.connect(g);
        g.connect(this.out);
        o.start(t);
        o.stop(t + d + 0.05);
      });
    }
    thud() {
      if (!this.a || !this.on) return;
      const A = this.a,
        t = A.currentTime,
        b = A.createBuffer(1, A.sampleRate * 0.4, A.sampleRate),
        d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++)
        d[i] = (Math.random() * 2 - 1) * Math.exp((-i / A.sampleRate) * 16);
      const s = A.createBufferSource(),
        g = A.createGain(),
        f = A.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1100;
      s.buffer = b;
      g.gain.value = 0.5 * this.vol;
      s.connect(f);
      f.connect(g);
      g.connect(this.out);
      s.start(t);
    }
    quiet() {
      if (this.m) this.m.gain.setTargetAtTime(0, this.a.currentTime, 0.05);
      if (this.el) this.el.pause();
    }
  };
})();

// 教習の内容と採点。二等・一等のコース寸法、制限時間、合格点は国土交通省の実地試験実施細則
// （回転翼航空機マルチローター、2026年6月5日から適用の版）に合わせている。
(function (g) {
  const DS = g.DS,
    { clamp, wrap, D2R, G } = DS,
    hyp = Math.hypot,
    PI = Math.PI;
  const N = 0,
    E = PI / 2,
    S = PI,
    W = -PI / 2;
  const adiff = (a, b) => Math.abs(wrap(a - b)) / D2R;

  // ---- 手順の部品 ----
  const P = {
    arm: () => ({
      kind: 'arm',
      say: 'モーターを始動してください',
      how: '画面の「モーター始動」か、両方のスティックを内側の下へ倒します。キーボードは Enter です。',
      step: (r) => r.s.armed,
      guide: (r) => ({ off: 1, x: r.s.p[0], z: r.s.p[2], y: 0, yaw: r.s.yaw }),
    }),
    hover: (x, z, alt, yaw, sec, o = {}) =>
      Object.assign(
        {
          kind: 'hover',
          x,
          z,
          alt,
          yaw,
          sec,
          r: 1,
          first: false,
          say: `高度${alt}メートルで${sec}秒間ホバリングしてください`,
          how: '動き出す前に、逆へ少しだけ当てるつもりで小さく直します。',
          c: 0,
          step(r, dt) {
            const s = r.s,
              d = hyp(s.p[0] - x, s.p[2] - z),
              a = Math.abs(r.alt - alt),
              ok = d < this.r && a < 0.5 && adiff(s.yaw, yaw) < 25;
            if (ok) {
              this.c += dt;
              if (this.c > 0.8) this.in = 1;
            } else this.c = Math.max(0, this.c - 2 * dt);
            if (this.in && d > this.r)
              r.dock('hoverOut', 5, '飛行経路逸脱', 'ホバリング中に円の外へ出た', 6);
            if (this.in && s.hspeed > 0.8)
              r.dock('wob', 1, 'ふらつき', 'ホバリング中に大きく動いた', 4);
            r.prog = clamp(this.c / sec, 0, 1);
            return this.c >= sec;
          },
          guide: () => ({ x, z, y: alt, yaw, v: 1 }),
          aim: { x, z, y: alt },
        },
        o,
      ),
    turn: (x, z, alt, yaw, o = {}) =>
      Object.assign(
        {
          kind: 'turn',
          x,
          z,
          alt,
          yaw,
          c: 0,
          say: '機首の向きを変えてください',
          how: '{Y}でその場旋回。位置がずれたら{P}と{R}で止めます。',
          step(r, dt) {
            const s = r.s,
              e = adiff(s.yaw, yaw);
            this.c = e < 12 && s.hspeed < 0.7 ? this.c + dt : 0;
            r.prog = clamp(1 - e / 180, 0, 1);
            return this.c > 0.5;
          },
          guide: () => ({ x, z, y: alt, yaw, v: 1, yr: 40 }),
          aim: { x, z, y: alt },
        },
        o,
      ),
    line: (a, b, yaw, o = {}) => {
      const L = hyp(b.x - a.x, b.z - a.z) || 1e-6,
        ux = (b.x - a.x) / L,
        uz = (b.z - a.z) / L;
      const along = (s) => clamp((s.p[0] - a.x) * ux + (s.p[2] - a.z) * uz, 0, L),
        altAt = (k) => a.y + ((b.y - a.y) * k) / L;
      return Object.assign(
        {
          kind: 'line',
          a,
          b,
          yaw,
          zone: 1,
          say: '移動してください',
          how: '小さく倒して一定の速さで進み、着く前に戻し始めます。',
          tol: 0.6,
          v: 1.1,
          alt: altAt(0),
          step(r) {
            const s = r.s,
              k = along(s);
            this.alt = altAt(k);
            r.prog = k / L;
            r.off = Math.abs((s.p[0] - a.x) * uz - (s.p[2] - a.z) * ux);
            return (
              hyp(s.p[0] - b.x, s.p[2] - b.z) < this.tol &&
              s.hspeed < 0.8 &&
              Math.abs(r.alt - b.y) < 0.6
            );
          },
          guide(r) {
            const k = Math.min(L, along(r.s) + 1.1);
            return { x: a.x + ux * k, z: a.z + uz * k, y: altAt(k), yaw, v: this.v };
          },
          aim: { x: b.x, z: b.z, y: b.y },
        },
        o,
      );
    },
    // 曲線：at(s) → {x,z,yaw,k:曲率(右回り正)}
    path: (at, len, alt, o = {}) =>
      Object.assign(
        {
          kind: 'path',
          at,
          len,
          alt,
          k: 0,
          zone: 1,
          v: 1.0,
          nose: 1,
          step(r) {
            const s = r.s;
            let bk = this.k,
              bd = 1e9;
            for (let d = -0.4; d <= 1.6; d += 0.05) {
              const q = at(this.k + d),
                e = hyp(q.x - s.p[0], q.z - s.p[2]);
              if (e < bd) {
                bd = e;
                bk = this.k + d;
              }
            }
            this.k = Math.max(this.k, bk);
            r.off = bd;
            const q = at(this.k);
            if (this.nose) this.yaw = q.yaw;
            r.prog = clamp(this.k / len, 0, 1);
            this.pos = q;
            return this.k >= len - 0.15;
          },
          guide() {
            const q = at(this.k + 0.12),
              v = this.v;
            return {
              x: q.x,
              z: q.z,
              y: alt,
              yaw: q.yaw,
              v: 1,
              vx: Math.sin(q.dir ?? q.yaw) * v,
              vz: -Math.cos(q.dir ?? q.yaw) * v,
              yf: (q.yk ?? q.k) * v,
            };
          },
          get aim() {
            const q = at(this.k + 1.2);
            return { x: q.x, z: q.z, y: alt };
          },
        },
        o,
      ),
    pirouette: (x, z, alt, dir) => ({
      kind: 'pirouette',
      x,
      z,
      alt,
      dir,
      acc: 0,
      zone: 1,
      say: `${dir > 0 ? '右' : '左'}回りに、20秒くらいで1回転してください`,
      how: '{Y}を一定の倒し量のまま保ち、流れた分は{P}と{R}で止めます。向きが変わるほど直す方向も回ります。',
      step(r, dt) {
        const y = r.s.yaw;
        if (this.last !== undefined) {
          const d = wrap(y - this.last) * dir;
          this.acc += d;
          if (this.acc > 0.12) {
            this.t0 = this.t0 ?? r.t;
          }
        }
        this.last = y;
        r.prog = clamp(this.acc / (2 * PI), 0, 1);
        if (this.acc < 2 * PI - 0.06) return false;
        const T = r.t - this.t0;
        r.note.spin = T;
        if (T < 16 || T >= 26)
          r.dock(
            'spin',
            5,
            '指示と異なる飛行',
            `1回転が${T.toFixed(0)}秒（16秒以上26秒未満が基準）`,
            0,
          );
        return true;
      },
      guide(r) {
        return { x, z, y: alt, yaw: r.s.yaw, yf: dir * 18 * D2R, v: 1 };
      },
      aim: { x, z, y: alt },
    }),
    alarm: () => ({
      kind: 'alarm',
      say: '緊急事態発生。その場でホバリングしてください',
      how: 'まず速度を消します。進んでいる向きの逆へ短く当てて止めます。',
      c: 0,
      alert: 1,
      zone: 1,
      step(r, dt) {
        const s = r.s;
        if (!this.p) {
          this.p = [s.p[0], s.p[2]];
          this.alt = r.alt;
          this.yaw = r.lastYaw;
        }
        this.c = s.hspeed < 0.5 ? this.c + dt : 0;
        r.prog = clamp(this.c / 1.5, 0, 1);
        return this.c > 1.5;
      },
      guide(r) {
        const s = r.s;
        this.g = this.g || [s.p[0] + s.v[0] * 0.8, s.p[2] + s.v[2] * 0.8];
        return { x: this.g[0], z: this.g[1], y: this.alt ?? r.alt, yaw: this.yaw ?? s.yaw, v: 1 };
      },
    }),
    toLand: (x, z, alt, o = {}) =>
      Object.assign(
        {
          kind: 'toLand',
          x,
          z,
          alt,
          say: '緊急着陸を行います。高度を保ったまま、最短の経路で着陸地点へ移動してください',
          how: '機首の向きは変えず、{P}と{R}を同時に使って斜めに寄せます。',
          failOnly: 1,
          step(r) {
            const s = r.s,
              d = hyp(s.p[0] - x, s.p[2] - z);
            this.d0 = this.d0 || d;
            r.prog = clamp(1 - d / this.d0, 0, 1);
            return d < 0.7 && s.hspeed < 0.7;
          },
          guide(r) {
            return { x, z, y: alt, yaw: this.yaw ?? (this.yaw = r.s.yaw), v: 1 };
          },
          aim: { x, z, y: alt },
        },
        o,
      ),
    land: (x, z, o = {}) =>
      Object.assign(
        {
          kind: 'land',
          x,
          z,
          r: 1,
          say: '着陸してください',
          how: '{t}をゆっくり下へ。接地するまで横の動きを止め続けます。',
          c: 0,
          noAlt: 1,
          step(r, dt) {
            const s = r.s;
            r.prog = clamp(1 - r.alt / 3.5, 0, 1);
            const man = s.mode === 'ANGLE' || s.mode === 'ACRO';
            const on = man
              ? s.contact > 1 && Math.abs(s.v[1]) < 0.2 && s.hspeed < 0.2
              : s.landed || !s.armed;
            this.c = on ? this.c + dt : 0;
            if (this.c < 0.6) return false;
            const d = hyp(s.p[0] - x, s.p[2] - z);
            r.note.land = d;
            if (d > this.r)
              r.dock('landOut', 5, '飛行経路逸脱', `着陸が円の中心から${d.toFixed(1)}mずれた`, 0);
            return true;
          },
          guide(r) {
            const d = hyp(r.s.p[0] - x, r.s.p[2] - z);
            return {
              x,
              z,
              y: 0,
              yaw: this.yaw ?? (this.yaw = r.s.yaw),
              v: 0.8,
              land: d < 0.8 || r.s.agl < 0.4,
            };
          },
          aim: { x, z, y: 0 },
        },
        o,
      ),
    gates: (gs, laps, curve) => ({
      kind: 'gates',
      gs,
      laps,
      i: 0,
      lap: 0,
      get say() {
        return `${gs[this.i].n}番のゲートをくぐってください`;
      },
      how: '次のゲートを早めに見て、曲がる前に傾け始めます。',
      free: 1,
      k: 0,
      step(r) {
        const s = r.s,
          g0 = gs[this.i];
        if (this.t0 === undefined && s.hspeed > 1) this.t0 = r.t;
        const dx = s.p[0] - g0.x,
          dz = s.p[2] - g0.z,
          f = dx * Math.sin(g0.yaw) - dz * Math.cos(g0.yaw),
          side = dx * Math.cos(g0.yaw) + dz * Math.sin(g0.yaw);
        if (
          this.f !== undefined &&
          this.f < 0 &&
          f >= 0 &&
          f < 2 &&
          Math.abs(side) < g0.w / 2 &&
          Math.abs(s.p[1] - g0.y) < g0.h / 2
        ) {
          this.i++;
          this.f = undefined;
          r.ev.push({ type: 'gate' });
          if (this.i >= gs.length) {
            this.i = 0;
            this.lap++;
          }
        } else this.f = f;
        gs.forEach((g, i) => {
          if (i === this.i) return;
          const a = s.p[0] - g.x,
            b = s.p[2] - g.z,
            f = a * Math.sin(g.yaw) - b * Math.cos(g.yaw),
            was = this.o ? this.o[i] : f;
          (this.o = this.o || [])[i] = f;
          if (
            was * f < 0 &&
            Math.abs(f) < 2 &&
            i !== (this.i + gs.length - 1) % gs.length &&
            hyp(a, b, s.p[1] - g.y) < 1.4
          )
            r.ev.push({ type: 'warn', text: `順番が違います。次は${gs[this.i].n}番のゲートです` });
        });
        r.prog = (this.lap * gs.length + this.i) / (laps * gs.length);
        r.note.time = this.t0 === undefined ? 0 : r.t - this.t0;
        return this.lap >= laps;
      },
      guide(r) {
        const s = r.s;
        let bk = this.k,
          bd = 1e9;
        for (let d = -0.5; d <= 3; d += 0.1) {
          const q = curve.at(this.k + d),
            e = hyp(q.x - s.p[0], q.z - s.p[2], (q.y - s.p[1]) * 0.7);
          if (e < bd) {
            bd = e;
            bk = this.k + d;
          }
        }
        this.k = bk;
        const q = curve.at(bk + 0.3),
          f = curve.at(bk + 2.2),
          h = curve.at(bk + 3.2),
          v = 6,
          k = wrap(h.yaw - f.yaw) * v * v; // 少し先の曲がり具合だけ、先に傾ける
        return {
          x: q.x,
          z: q.z,
          y: f.y,
          yaw: f.yaw,
          v: 3,
          kp: 2,
          kv: 2.4,
          vx: Math.sin(q.yaw) * v,
          vz: -Math.cos(q.yaw) * v,
          ax: Math.cos(q.yaw) * k,
          az: Math.sin(q.yaw) * k,
          lean: 45,
          yr: 170,
          vu: 3,
          vd: 2,
        };
      },
      get aim() {
        const q = gs[this.i];
        return { x: q.x, z: q.z, y: q.y };
      },
    }),
    keep: (x, z, rad, lo, hi, sec, o = {}) =>
      Object.assign(
        {
          kind: 'keep',
          x,
          z,
          rad,
          lo,
          hi,
          sec,
          c: 0,
          free: 1,
          say: `半径${rad}メートル、高さ${lo}〜${hi}メートルの空間に${sec}秒とどまってください`,
          how: 'アクロは手を離しても傾きが戻りません。傾けたら、同じだけ逆に打って水平へ戻します。',
          step(r, dt) {
            const s = r.s,
              d = hyp(s.p[0] - x, s.p[2] - z),
              ok = d < rad && r.alt > lo && r.alt < hi;
            if (ok) this.c += dt;
            else {
              if (this.c > 1 && this.was)
                r.dock('keep', 5, '飛行経路逸脱', '決められた空間から出た', 3);
            }
            this.was = ok;
            r.prog = clamp(this.c / sec, 0, 1);
            return this.c >= sec;
          },
          guide: () => ({ x, z, y: (lo + hi) / 2, yaw: 0, v: 1.5 }),
          aim: { x, z, y: (lo + hi) / 2 },
        },
        o,
      ),
  };
  const pt = (x, z, y) => ({ x, z, y });
  // 8の字：Hから前進し、右の円を時計回り、左の円を反時計回り
  const eight = (s) => {
    const R = 2.5,
      C = 2 * PI * R;
    let u = ((s % (2 * C)) + 2 * C) % (2 * C);
    const right = u < C,
      a = (right ? u : u - C) / R;
    return right
      ? { x: R - R * Math.cos(a), z: -R * Math.sin(a), yaw: wrap(a), k: 1 / R }
      : { x: -R + R * Math.cos(a), z: -R * Math.sin(a), yaw: wrap(-a), k: -1 / R };
  };
  const orbit = (cx, cz, R, a0, dir) => (s) => {
    const a = a0 + (dir * s) / R; // a：中心から見た機体の方位（北0・時計回り）
    return {
      x: cx + R * Math.sin(a),
      z: cz - R * Math.cos(a),
      yaw: wrap(a + PI),
      dir: wrap(a + (dir * PI) / 2),
      k: dir / R,
      yk: dir / R,
    };
  };
  const spline = (pts) => {
    const n = pts.length,
      seg = 40,
      tab = [];
    let L = 0;
    const h = (a, b, ma, mb, t) => {
      const t2 = t * t,
        t3 = t2 * t;
      return (
        (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb
      );
    };
    for (let i = 0; i < n; i++) {
      const a = pts[i],
        b = pts[(i + 1) % n],
        m = hyp(b.x - a.x, b.z - a.z) * 0.95;
      for (let j = 0; j < seg; j++) {
        const t = j / seg;
        tab.push({
          x: h(a.x, b.x, Math.sin(a.yaw) * m, Math.sin(b.yaw) * m, t),
          z: h(a.z, b.z, -Math.cos(a.yaw) * m, -Math.cos(b.yaw) * m, t),
          y: h(a.y, b.y, 0, 0, t),
        });
      }
    }
    for (let i = 0; i < tab.length; i++) {
      const p = tab[i],
        q = tab[(i + 1) % tab.length];
      p.s = L;
      L += hyp(q.x - p.x, q.z - p.z);
      p.yaw = Math.atan2(q.x - p.x, -(q.z - p.z));
    }
    return {
      len: L,
      tab,
      at(s) {
        s = ((s % L) + L) % L;
        let lo = 0,
          hi = tab.length - 1;
        while (lo < hi) {
          const m = (lo + hi + 1) >> 1;
          tab[m].s <= s ? (lo = m) : (hi = m - 1);
        }
        const p = tab[lo],
          q = tab[(lo + 1) % tab.length],
          d = (q.s || L) - p.s || 1,
          t = (s - p.s) / d;
        return {
          x: p.x + (q.x - p.x) * t,
          z: p.z + (q.z - p.z) * t,
          y: p.y + (q.y - p.y) * t,
          yaw: wrap(p.yaw + wrap(q.yaw - p.yaw) * t),
        };
      },
    };
  };

  DS.GATES = [
    [26, -8, 0, 1.6],
    [33, -27, 55, 1.6],
    [51, -33, 105, 3.0],
    [65, -19, 170, 1.6],
    [61, 1, 215, 1.6],
    [46, 9, 272, 2.6],
    [31, 6, 300, 1.6],
  ].map(([x, z, d, y], i) => ({ x, z, y, yaw: wrap(d * D2R), w: 2.4, h: 2.4, n: i + 1 }));
  DS.RACE = spline(DS.GATES);
  DS.TOWER = { x: -34, z: -16, R: 10 };

  // ---- コースの区画（H が原点） ----
  const sq = {
    deduct: (x, z, r) =>
      Math.abs(x) > 8 || Math.abs(z) > 4 || (!r.p.inner && Math.abs(x) < 5 && Math.abs(z) < 1),
    fail: (x, z) => Math.abs(x) > 9 || Math.abs(z) > 5,
    draw: [
      ['fail', 10.5, 6.5, 9, 5],
      ['ded', 9, 5, 8, 4],
      ['ded', 5, 1],
    ],
    line: [
      [0, 0],
      [0, 2.5],
      [6.5, 2.5],
      [6.5, -2.5],
      [-6.5, -2.5],
      [-6.5, 2.5],
      [0, 2.5],
    ],
    cones: { A: [0, 2.5], B: [6.5, 2.5], C: [6.5, -2.5], D: [-6.5, -2.5], E: [-6.5, 2.5] },
  };
  const fig8 = {
    deduct: (x, z) => Math.abs(x) > 6.5 || Math.abs(z) > 4 || hyp(Math.abs(x) - 2.5, z) < 1,
    fail: (x, z) => Math.abs(x) > 7.5 || Math.abs(z) > 5,
    draw: [
      ['fail', 9, 6.5, 7.5, 5],
      ['ded', 7.5, 5, 6.5, 4],
      ['dedc', 2.5, 0, 1],
      ['dedc', -2.5, 0, 1],
    ],
    circles: [
      [2.5, 0, 2.5],
      [-2.5, 0, 2.5],
    ],
    cones: { 右: [2.5, 0], 左: [-2.5, 0] },
  };
  const ab = {
    deduct: (x, z) => Math.abs(x) > 8 || z > 4 || z < 1,
    fail: (x, z) => Math.abs(x) > 9 || z > 5 || z < -1,
    draw: [
      ['failo', -10.5, -1.5, 10.5, 6.5],
      ['dedo', -9, 0, 9, 5],
      ['clear', -8, 1, 8, 4],
    ],
    line: [
      [-6.5, 2.5],
      [6.5, 2.5],
    ],
    cones: { A: [0, 2.5], B: [6.5, 2.5], E: [-6.5, 2.5] },
  };
  const pir = {
    deduct: (x, z) => hyp(x, z) > 1.5,
    fail: (x, z) => hyp(x, z) > 2.5,
    draw: [['ring', 0, 0, 2.5, 1.5]],
  };
  const box5 = { draw: [], cones: { 前: [0, -5], 右: [5, 0], 後: [0, 5], 左: [-5, 0] } };

  const squarePhases = (hi) => {
    const lo = hi ? 1.5 : 3.5,
      A = pt(0, 2.5, lo),
      B = pt(6.5, 2.5, lo),
      C = pt(6.5, -2.5, 3.5),
      D = pt(-6.5, -2.5, 3.5),
      E1 = pt(-6.5, 2.5, lo),
      H = pt(0, 0, lo);
    const go = (a, b, y, name, o) => [
      P.turn(a.x, a.z, a.y, y, { say: `機首を${name}に向けてください` }),
      P.line(
        a,
        b,
        y,
        Object.assign(
          {
            say:
              b.y !== a.y
                ? `${name}へ、高度${b.y}メートルまで${b.y > a.y ? '上げ' : '下げ'}ながら移動してください`
                : `${name}へ移動してください`,
          },
          b.y !== a.y && { how: '{P}で前へ進みながら、{T}で高度を一定の割合で変えます。' },
          o,
        ),
      ),
    ];
    return [
      P.arm(),
      P.hover(0, 0, lo, N, 5, {
        say: `離陸し、高度${lo}メートルで5秒間ホバリングしてください`,
        how: '{t}を上へ。高度が近づいたら真ん中へ戻します。',
      }),
      ...go(H, A, S, 'A地点', { inner: 1 }),
      ...go(A, B, E, 'B地点'),
      ...go(B, C, N, 'C地点'),
      ...go(C, D, W, 'D地点'),
      ...go(D, E1, S, 'E地点'),
      ...go(E1, A, E, 'A地点'),
      ...go(A, H, N, '離着陸地点', { inner: 1 }),
      P.land(0, 0),
    ];
  };

  const pilot = (z) => ({ x: 0, z });
  DS.CHAPTERS = {
    base: '基礎',
    two: '二等 実地試験',
    one: '一等 実地試験',
    app: '応用',
    free: '自由飛行',
  };
  DS.LESSONS = [
    {
      id: 'hover',
      ch: 'base',
      name: '離陸・ホバリング・着陸',
      aim: '高さ1.5mで10秒静止し、円の中へ降ろす',
      mode: 'GPS',
      pilot: pilot(8.5),
      limit: 180,
      tip: '手を離せばその場に止まるモードです。まず{T}だけで高さを合わせる感覚をつかみます。',
      build: () => [
        P.arm(),
        P.hover(0, 0, 1.5, N, 10, {
          say: '離陸し、高度1.5メートルで10秒間ホバリングしてください',
          how: '{t}を上へ。高度が近づいたら真ん中へ戻します。',
        }),
        P.land(0, 0),
      ],
    },
    {
      id: 'cross',
      ch: 'base',
      name: '前後左右と上下の移動',
      aim: '機首を前に向けたまま、5m先の目印を往復する',
      mode: 'GPS',
      pilot: pilot(9.5),
      limit: 300,
      course: box5,
      tip: '{P}が前後、{R}が左右です。倒す量で速さが決まるので、小さく倒して早めに戻します。',
      build: () => {
        const O = pt(0, 0, 1.5),
          go = (x, z, n) => [
            P.line(O, pt(x, z, 1.5), N, { say: `${n}の目印へ移動してください`, zone: 0 }),
            P.hover(x, z, 1.5, N, 2, { say: '2秒止まってください' }),
            P.line(pt(x, z, 1.5), O, N, { say: '中央へ戻ってください', zone: 0 }),
          ];
        return [
          P.arm(),
          P.hover(0, 0, 1.5, N, 3, {
            say: '離陸し、高度1.5メートルで3秒間ホバリングしてください',
            how: '{t}を上へ。',
          }),
          ...go(0, -5, '前'),
          ...go(5, 0, '右'),
          ...go(0, 5, '後ろ'),
          ...go(-5, 0, '左'),
          P.hover(0, 0, 4, N, 3, {
            say: '高度4メートルまで上げて、3秒間ホバリングしてください',
            how: '{T}だけを使い、位置は動かさないようにします。',
          }),
          P.hover(0, 0, 1.5, N, 2, {
            say: '高度1.5メートルまで下げてください',
            how: '{t}をゆっくり下へ。',
          }),
          P.land(0, 0),
        ];
      },
    },
    {
      id: 'four',
      ch: 'base',
      name: '四面ホバリング',
      aim: '前・右・手前・左を向いて、それぞれ5秒静止する',
      mode: 'ATTI',
      pilot: pilot(8.5),
      limit: 300,
      wind: 1,
      tip: '位置を保つ機能が切れています。機体がどちらを向いても、流れを止める向きへすぐ当てられるようにする練習です。',
      build: () => {
        const f = (y, n) => [
          P.turn(0, 0, 2, y, { say: `機首を${n}に向けてください` }),
          P.hover(0, 0, 2, y, 5, {
            r: 1.5,
            say: `${n}を向いたまま5秒間ホバリングしてください`,
            how:
              n === '手前'
                ? '対面では{R}と{P}が見た目と逆になります。流れる側へ機体を起こすつもりで直します。'
                : '機首の向きを前と考えて、{P}と{R}で流れを止めます。',
          }),
        ];
        return [
          P.arm(),
          P.hover(0, 0, 2, N, 5, {
            r: 1.5,
            say: '離陸し、高度2メートルで5秒間ホバリングしてください',
            how: '{T}で高さを、{P}と{R}で位置を保ちます。',
          }),
          ...f(E, '右'),
          ...f(S, '手前'),
          ...f(W, '左'),
          ...f(N, '前'),
          P.land(0, 0),
        ];
      },
    },
    {
      id: 'face',
      ch: 'base',
      name: '対面での移動',
      aim: '機首を自分に向けたまま、左右前後の目印へ動かす',
      mode: 'GPS',
      pilot: pilot(9.5),
      limit: 300,
      course: box5,
      tip: '対面では左右と前後が見た目と逆です。頭で考えずに手が動くまで繰り返します。',
      build: () => {
        const O = pt(0, 0, 2),
          go = (x, z, n) => [
            P.line(O, pt(x, z, 2), S, {
              say: `機首はそのまま、自分から見て${n}の目印へ移動してください`,
              zone: 0,
              how: '機体の右は自分の左。{R}と{P}を見た目と逆に倒します。',
            }),
            P.line(pt(x, z, 2), O, S, {
              say: '中央へ戻ってください',
              zone: 0,
              how: '来たときと反対へ、同じ量だけ倒します。',
            }),
          ];
        return [
          P.arm(),
          P.hover(0, 0, 2, N, 3, {
            say: '離陸し、高度2メートルで3秒間ホバリングしてください',
            how: '{t}を上へ。',
          }),
          P.turn(0, 0, 2, S, { say: '機首を手前（自分の方）に向けてください' }),
          ...go(5, 0, '右'),
          ...go(-5, 0, '左'),
          ...go(0, 5, '手前'),
          ...go(0, -5, '奥'),
          P.turn(0, 0, 2, N, { say: '機首を前に戻してください' }),
          P.land(0, 0),
        ];
      },
    },

    {
      id: 'sq2',
      ch: 'two',
      name: 'スクエア飛行',
      aim: '高度3.5m。機首を進む向きに合わせて13m×5mを一周',
      mode: 'GPS',
      pilot: pilot(8.5),
      limit: 480,
      pass: 70,
      exam: 1,
      course: sq,
      tip: '角では「止まる・機首を回す・進む」を分けます。手前の辺より奥の辺の方が、ずれに気づきにくいので注意します。',
      build: () => squarePhases(false),
    },
    {
      id: 'eight2',
      ch: 'two',
      name: '8の字飛行',
      aim: '高度1.5m。直径5mの円2つを、機首を進む向きのまま2周',
      mode: 'GPS',
      pilot: pilot(6.5),
      limit: 480,
      pass: 70,
      exam: 1,
      course: fig8,
      tip: '{P}を一定に保ち、{Y}の倒し量で円の大きさを決めます。円の境目で{Y}をゆっくり逆へ入れ替えます。',
      build: () => [
        P.arm(),
        P.hover(0, 0, 1.5, N, 5, {
          say: '離陸し、高度1.5メートルで5秒間ホバリングしてください',
          how: '{t}を上へ。',
        }),
        P.path(eight, 2 * 10 * PI, 1.5, {
          say: '右の円から、8の字を連続で2周してください',
          how: '{p}を軽く前へ倒したまま、{Y}で曲がります。',
        }),
        P.hover(0, 0, 1.5, N, 2, {
          say: '離着陸地点の上で止まってください',
          how: '{P}を戻し、機首を前へ合わせます。',
        }),
        P.land(0, 0),
      ],
    },
    {
      id: 'emg2',
      ch: 'two',
      name: '異常事態における飛行',
      aim: '高度3.5m・ATTI。横移動の途中で緊急着陸の指示に従う',
      mode: 'ATTI',
      pilot: pilot(8.5),
      limit: 360,
      pass: 70,
      exam: 1,
      course: ab,
      wind: 1,
      tip: '手を離しても止まりません。止めたい場所の手前で逆へ当てて、速度を消します。機首はずっと前向きです。',
      build: (rnd) => {
        const y = 3.5,
          A = pt(0, 2.5, y),
          B = pt(6.5, 2.5, y),
          E1 = pt(-6.5, 2.5, y),
          how = '{R}で横へ動き、{P}で前後のずれを止めます。';
        const mv = (a, b, n) =>
            P.line(a, b, N, { say: `機首は前のまま、${n}へ移動してください`, how, v: 0.9 }),
          last = rnd() < 0.5 ? [B, E1, 'E地点'] : [E1, B, 'B地点'];
        const ph = [
          P.arm(),
          P.hover(0, 0, y, N, 5, {
            say: '位置を保つ機能は切れています。離陸し、高度3.5メートルで5秒間ホバリングしてください',
            how: '{t}を上へ。流れたら{P}と{R}ですぐ止めます。',
          }),
          P.line(pt(0, 0, y), A, N, {
            say: '機首は前のまま、A地点へ移動してください',
            how: '{p}を少し手前へ。',
            inner: 1,
            zone: 0,
          }),
          mv(A, B, 'B地点'),
          mv(B, E1, 'E地点'),
        ];
        if (last[0] === E1) {
        } else ph.push(mv(E1, B, 'B地点'));
        const cut = 0.3 + 0.45 * rnd(),
          l = mv(last[0], last[1], last[2]),
          st = l.step;
        l.step = function (r, dt) {
          return st.call(this, r, dt) || r.prog > cut;
        };
        ph.push(l, P.alarm(), P.toLand(0, 0, y, { yaw: N }), P.land(0, 0));
        return ph;
      },
    },

    {
      id: 'sq1',
      ch: 'one',
      name: '高度変化を伴うスクエア飛行',
      aim: 'ATTI。B→Cで3.5mへ上げ、D→Eで1.5mへ下げる',
      mode: 'ATTI',
      pilot: pilot(8.5),
      limit: 360,
      pass: 80,
      exam: 1,
      course: sq,
      wind: 1,
      tip: '前進と高度の変化を同時に、どちらも一定の割合で行います。角で止めてから機首を回します。',
      build: () => squarePhases(true),
    },
    {
      id: 'pir1',
      ch: 'one',
      name: 'ピルエットホバリング',
      aim: '高度3.5m・ATTI。半径1.5mの中で、約20秒かけて1回転',
      mode: 'ATTI',
      pilot: pilot(6.5),
      limit: 180,
      pass: 80,
      exam: 1,
      course: pir,
      wind: 1,
      tip: '四面ホバリングを連続でつなげた動きです。風の来る方向を覚えておき、当てる向きを機首に合わせて回していきます。',
      build: (rnd) => [
        P.arm(),
        P.hover(0, 0, 3.5, N, 5, {
          say: '離陸し、高度3.5メートルで5秒間ホバリングしてください',
          how: '{t}を上へ。流れたら{P}と{R}ですぐ止めます。',
        }),
        P.pirouette(0, 0, 3.5, rnd() < 0.5 ? 1 : -1),
        P.land(0, 0),
      ],
    },
    {
      id: 'eight1',
      ch: 'one',
      name: '緊急着陸を伴う8の字飛行',
      aim: '高度1.5m・ATTI。8の字の途中で緊急着陸の指示に従う',
      mode: 'ATTI',
      pilot: pilot(6.5),
      limit: 300,
      pass: 80,
      exam: 1,
      course: fig8,
      wind: 1,
      tip: '円の外へふくらみやすいので、曲がる側へ{R}を少し足します。速くしすぎないのがいちばんのコツです。',
      build: (rnd) => {
        const len = 10 * PI * (1.15 + 0.7 * rnd());
        return [
          P.arm(),
          P.hover(0, 0, 1.5, N, 5, {
            say: '離陸し、高度1.5メートルで5秒間ホバリングしてください',
            how: '{t}を上へ。',
          }),
          P.path(eight, len, 1.5, {
            v: 0.8,
            say: '右の円から、8の字を連続で飛行してください',
            how: '{p}を軽く前へ倒し、{Y}で曲がります。ふくらむ分は{R}で内側へ。',
          }),
          P.alarm(),
          P.toLand(0, 0, 1.5),
          P.land(0, 0),
        ];
      },
    },

    {
      id: 'wind',
      ch: 'app',
      name: '風の中の着陸',
      aim: '風速4m・ATTI。流されずに10秒静止して円へ降ろす',
      mode: 'ATTI',
      speed: 'N',
      pilot: pilot(8.5),
      limit: 180,
      wind: 4,
      tip: '風上へ少し傾けたままにすると止まります。吹き流しと機体の傾きで風を読みます。',
      build: () => [
        P.arm(),
        P.hover(0, 0, 2.5, N, 10, {
          r: 1.5,
          say: '離陸し、高度2.5メートルで10秒間ホバリングしてください',
          how: '{t}を上へ。風上へ傾けて位置を保ちます。',
        }),
        P.land(0, 0),
      ],
    },
    {
      id: 'orbit',
      ch: 'app',
      name: 'ノーズインサークル',
      aim: '火の見やぐらを画面の中央に置いて、半径10mで一周',
      mode: 'GPS',
      pilot: { x: -21, z: 2 },
      start: { x: -24, z: -16, yaw: W },
      limit: 240,
      cam: 'fpv',
      course: { orbit: 1 },
      tip: '{R}で横へ動きながら、{Y}を逆へ入れて被写体を中央に保ちます。空撮の基本の動きです。',
      build: () => {
        const t = DS.TOWER;
        return [
          P.arm(),
          P.hover(-24, -16, 5, W, 3, {
            r: 1.5,
            say: '離陸し、高度5メートルで3秒間ホバリングしてください',
            how: '{t}を上へ。やぐらが画面の中央に来ているか確かめます。',
          }),
          P.path(orbit(t.x, t.z, t.R, E, -1), 2 * PI * t.R, 5, {
            zone: 0,
            v: 1.6,
            wide: 1.5,
            say: 'やぐらを中央に映したまま、右へ動いて一周してください',
            how: '{r}を右へ、{y}を左へ。両方を一定に保ちます。',
          }),
          P.land(-24, -16, { r: 1.5 }),
        ];
      },
    },
    {
      id: 'acro',
      ch: 'app',
      name: 'アクロの基礎',
      aim: '水平に戻る機能なし。半径5mの空間に30秒とどまる',
      mode: 'ACRO',
      craft: 'fpv',
      speed: 'N',
      pilot: { x: 26, z: 14 },
      start: { x: 26, z: 2, yaw: N },
      limit: 180,
      cam: 'fpv',
      tip: 'スティックは「傾き」ではなく「傾ける速さ」です。倒したら必ず逆へ同じだけ打って止めます。',
      build: () => [
        P.arm(),
        P.keep(26, 2, 5, 1, 8, 30, { how: '{T}で高さを保ち、{P}と{R}は短く打ってすぐ戻します。' }),
        P.land(26, 2, { r: 3 }),
      ],
    },
    {
      id: 'race',
      ch: 'app',
      name: 'ゲートレース',
      aim: 'FPVで7つのゲートを2周。タイムを縮める',
      mode: 'ANGLE',
      craft: 'fpv',
      speed: 'N',
      pilot: { x: 26, z: 16 },
      start: { x: 25, z: 4, yaw: N },
      limit: 300,
      cam: 'fpv',
      race: 1,
      course: { gates: 1 },
      tip: 'まずは遅くてよいので全部くぐります。慣れたら設定でアクロに変えて同じコースを飛びます。',
      build: () => [P.arm(), P.gates(DS.GATES, 2, DS.RACE)],
    },

    {
      id: 'free',
      ch: 'free',
      name: '自由飛行',
      aim: '河川敷の全体を好きに飛ぶ。橋・廃ビル・ゲートもある',
      mode: 'GPS',
      speed: 'N',
      pilot: pilot(8.5),
      limit: 0,
      free: 1,
      tip: '機体・モード・風を自由に組み合わせて飛べます。',
      build: () => [
        {
          kind: 'free',
          free: 1,
          say: '自由に飛んでください',
          how: '',
          step: (r) => {
            r.prog = 0;
            return false;
          },
          guide: (r) => ({ x: 0, z: 0, y: 3, yaw: 0, v: 2 }),
        },
      ],
    },
    {
      id: 'vision',
      ch: 'free',
      name: 'カメラで物を見つける',
      aim: '機体カメラの映像からAI（YOLOX）が人や車を見つけ、枠と名前を出す',
      mode: 'GPS',
      speed: 'N',
      pilot: pilot(8.5),
      cam: 'fpv',
      limit: 0,
      free: 1,
      vision: 1,
      tip: '最初に約7MBを読み込みます。映像は、この端末の中だけで調べます。写真で学習したモデルなので、見落としや見間違いがあります。近づいたり、向きを変えたりして、見つけやすさの違いを試せます。',
      build: () => [
        {
          kind: 'free',
          free: 1,
          say: '見つけるAIを読み込んでいます',
          how: '',
          step: () => false,
          guide: () => ({ x: 0, z: 0, y: 3, yaw: 0, v: 2 }),
        },
      ],
    },
    {
      id: 'prog',
      ch: 'free',
      name: 'プログラム飛行',
      aim: 'Python の書き方で命令を書いて、そのとおりに飛ばす。途中から自分でも操縦できる',
      mode: 'GPS',
      speed: 'N',
      pilot: pilot(8.5),
      limit: 0,
      free: 1,
      prog: 1,
      tip: '離陸・前進・回転などの命令を上から順に実行します。見本を開いて、数字を変えるところから始められます。機体は手動のときと同じ物理演算で飛ぶので、風に流され、急には止まれません。',
      build: () => [
        {
          kind: 'free',
          free: 1,
          say: 'プログラムを書いて「実行」を押します',
          how: 'モーターを始動すれば、自分の操作でも飛べます。実行中にスティックを動かすと、手動に代わります。',
          step: () => false,
          guide: () => ({ x: 0, z: 0, y: 3, yaw: 0, v: 2 }),
        },
      ],
    },
  ];
  DS.lesson = (id) => DS.LESSONS.find((l) => l.id === id);

  // ---- 教習の進行と採点 ----
  class Run {
    constructor(L, sim, seed) {
      this.L = L;
      this.s = sim;
      this.rnd = DS.rng(seed || 1);
      this.phases = L.build(this.rnd);
      this.i = 0;
      this.t = 0;
      this.ded = [];
      this.pts = 100;
      this.cool = {};
      this.note = {};
      this.ev = [];
      this.log = [];
      this.prog = 0;
      this.off = 0;
      this.tm = {};
      this.zone = { in: 0, t: 0, n: 0 };
      this.phaseT = 0;
      this.over = null;
      this.lastYaw = sim.yaw;
      this.lt = 0;
    }
    get p() {
      return this.phases[Math.min(this.i, this.phases.length - 1)];
    }
    get alt() {
      return this.s.p[1] - this.s.c.foot[1];
    }
    dock(key, pts, name, text, cool) {
      // 減点。同じ種類は cool 秒あける
      if (this.over || (this.cool[key] !== undefined && this.t - this.cool[key] < cool)) return;
      this.cool[key] = this.t;
      this.pts = Math.max(0, this.pts - pts);
      const d = { t: this.t, pts, name, text, x: this.s.p[0], z: this.s.p[2] };
      this.ded.push(d);
      this.ev.push({ type: 'dock', d });
    }
    fail(name, text) {
      if (this.over) return;
      this.ded.push({ t: this.t, pts: null, name, text, x: this.s.p[0], z: this.s.p[2] });
      this.end(false, text);
    }
    end(done, why) {
      if (this.over) return;
      const pass = done && this.pts >= (this.L.pass || 70);
      this.over = { done, pass, why, pts: done ? this.pts : 0 };
      this.ev.push({ type: 'over' });
    }
    held(key, cond, dt) {
      return (this.tm[key] = cond ? (this.tm[key] || 0) + dt : 0);
    }
    update(dt) {
      if (this.over) return;
      const s = this.s,
        L = this.L,
        p = this.p;
      this.t += dt;
      this.phaseT += dt;
      for (const e of s.events.splice(0)) {
        this.ev.push(e);
        if (e.type === 'crash') {
          if (L.free) continue;
          return this.fail('墜落・衝突', e.why);
        }
        if (e.type === 'empty' && !L.free) return this.fail('制御不能', '電池が切れた');
        if (L.free || p.free) continue;
        if (e.type === 'touch') {
          if (e.v > 1.3)
            this.dock('hard', 5, '離着陸不良', `秒速${e.v.toFixed(1)}mで強く接地した`, 2);
          if (e.side > 0.5) this.dock('slide', 1, 'ふらつき', '機体を滑らせながら接地した', 2);
        }
        if (e.type === 'bump') this.dock('bump', 5, '接触', '物に軽く触れた', 2);
      }
      const done = p.step(this, dt),
        fly = s.armed && !s.landed,
        judged = !L.free && !p.free && fly;
      if (p.yaw !== undefined) this.lastYaw = p.yaw;
      if (judged) {
        const x = s.p[0],
          z = s.p[2],
          c = L.course,
          zo = this.zone;
        if (c && c.fail && (p.zone || p.failOnly) && c.fail(x, z, this))
          return this.fail('飛行空域逸脱', '不合格区画に入った');
        const bad = !!(c && c.deduct && p.zone && p.kind !== 'hover' && c.deduct(x, z, this));
        if (bad) {
          if (!zo.in) {
            zo.in = 1;
            zo.t = 0;
            zo.n++;
            zo.paid = 0;
            if (zo.n === 1)
              this.ev.push({ type: 'warn', text: '減点区画に入りました。経路に戻ってください' });
          }
          zo.t += dt;
          if (!zo.paid && (zo.n > 1 || zo.t > 2)) {
            zo.paid = 1;
            this.dock('zone', 5, '飛行経路逸脱', '減点区画に入った', 0);
          }
        } else zo.in = 0;
        if (p.wide && this.held('wide', this.off > p.wide, dt) > 1.5)
          this.dock('wide', 5, '飛行経路逸脱', `経路から${this.off.toFixed(1)}m離れた`, 6);
        if (p.alt !== undefined && p.kind !== 'hover' && !p.noAlt) {
          const a = Math.abs(this.alt - p.alt);
          if (this.held('alt5', a > 1, dt) > 1.5)
            this.dock('alt5', 5, '指示と異なる飛行', `高度が${a.toFixed(1)}mずれた`, 8);
          else if (this.held('alt1', a > 0.6, dt) > 1)
            this.dock('alt1', 1, 'ふらつき', `高度が${a.toFixed(1)}mずれた`, 4);
        }
        if (p.yaw !== undefined && (p.kind === 'line' || p.kind === 'path')) {
          const a = adiff(s.yaw, p.yaw),
            lim = p.wide ? 15 : 25;
          if (this.held('yaw5', a > 50, dt) > 3)
            this.dock('yaw5', 5, '指示と異なる飛行', '機首が違う方向のまま飛んだ', 8);
          else if (this.held('yaw1', a > lim, dt) > 1)
            this.dock('yaw1', 1, '機首方向不良', `機首が${a.toFixed(0)}度ずれた`, 4);
        }
        if (L.exam && s.hspeed >= 5) return this.fail('危険な飛行', '秒速5m以上で飛んだ');
        const ah = hyp(s.acc[0], s.acc[2]);
        if (this.held('jerk', ah > 3.1, dt) > 0.12)
          this.dock('jerk', 1, '不円滑', '急に加速・減速した', 3);
      }
      if (L.limit && this.t > L.limit)
        return this.fail('制限時間超過', `制限時間${Math.round(L.limit / 60)}分を超えた`);
      if ((this.lt += dt) > 0.1) {
        this.lt = 0;
        this.log.push([
          this.t,
          s.p[0],
          this.alt,
          s.p[2],
          s.yaw,
          s.hspeed,
          this.i,
          this.off,
          p.alt ?? null,
        ]);
      }
      if (done) {
        this.ev.push({ type: 'step' });
        this.i++;
        this.phaseT = 0;
        this.prog = 0;
        this.off = 0;
        this.tm = {};
        this.zone = { in: 0, t: 0, n: 0 };
        if (this.i >= this.phases.length) this.end(true);
      }
    }
  }
  DS.Run = Run;

  // 飛び方の数字と助言
  // 数えられない・次へ進めない理由。{T}などは操作の名前に置きかわる
  DS.why = (run) => {
    const p = run.p,
      s = run.s;
    if (!s.armed || s.landed || !['hover', 'line'].includes(p.kind)) return '';
    const turn = wrap(s.yaw - p.yaw) / D2R,
      g = p.kind === 'hover' ? p : p.b,
      d = hyp(s.p[0] - g.x, s.p[2] - g.z),
      e = run.alt - (p.kind === 'hover' ? p.alt : p.b.y);
    if (p.kind === 'line' && d > 1.2)
      return Math.abs(turn) > 25
        ? `機首が${turn > 0 ? '右' : '左'}へずれています。{y}を${turn > 0 ? '左' : '右'}へ倒して戻します`
        : '';
    if (Math.abs(turn) >= 25)
      return `機首が${turn > 0 ? '右' : '左'}へずれています。{y}を${turn > 0 ? '左' : '右'}へ倒して戻します`;
    if (Math.abs(e) >= 0.5)
      return `${Math.abs(e).toFixed(1)}メートル${e > 0 ? '高い' : '低い'}です。{t}を${e > 0 ? '下' : '上'}へ倒します`;
    if (p.kind === 'hover' && d >= p.r) return '目標の輪から離れています。{P}と{R}で戻します';
    return '';
  };
  DS.review = function (run, sticks) {
    const L = run.L,
      lg = run.log.filter((r) => r[2] > 0.3),
      m = {},
      tips = [];
    if (lg.length < 5)
      return {
        m,
        tips:
          run.over && !run.over.done
            ? ['離陸できていません。{t}をゆっくり上へ倒すところから始めます。']
            : [],
      };
    const rms = (a) => (a.length ? Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) : 0);
    const al = lg
      .filter(
        (r) =>
          r[8] !== null &&
          ['line', 'path', 'turn', 'alarm', 'toLand', 'pirouette'].includes(
            run.phases[Math.min(r[6], run.phases.length - 1)].kind,
          ),
      )
      .map((r) => r[2] - r[8]);
    m.alt = rms(al);
    m.off = rms(
      lg
        .filter((r) =>
          ['line', 'path'].includes(run.phases[Math.min(r[6], run.phases.length - 1)].kind),
        )
        .map((r) => r[7]),
    );
    const hv = lg
      .filter(
        (r) =>
          run.phases[Math.min(r[6], run.phases.length - 1)].kind === 'hover' &&
          run.phases[r[6]].alt !== undefined,
      )
      .map((r) => {
        const p = run.phases[r[6]];
        return hyp(r[1] - p.x, r[3] - p.z);
      })
      .filter((d) => d < 3);
    m.hover = rms(hv);
    m.speed = lg.reduce((s, r) => s + r[5], 0) / lg.length;
    m.max = Math.max(...lg.map((r) => r[5]));
    if (sticks && sticks.length > 20) {
      let j = 0,
        full = 0;
      for (let i = 1; i < sticks.length; i++) {
        let d = 0,
          a = 0;
        for (const k of ['thr', 'yaw', 'pit', 'rol']) {
          d += Math.abs(sticks[i][k] - sticks[i - 1][k]);
          a = Math.max(a, Math.abs(sticks[i][k]));
        }
        j += d;
        if (a > 0.9) full++;
      }
      m.jerk = j / (sticks.length / 30);
      m.full = full / sticks.length;
      m.smooth = Math.round(100 * Math.exp(-m.jerk / 3.2));
    }
    const has = (n) => run.ded.filter((d) => d.name === n).length,
      why = (run.over && run.over.why) || '';
    if (/ぶつかった|当たった|落ちた/.test(why))
      tips.push(
        'まず{P}と{R}を離して水平に戻し、{T}で高度を取ると立て直せます。低い所で大きく倒さないようにします。',
      );
    if (why.includes('不合格区画'))
      tips.push('行き過ぎる前に止める練習が先です。目印の2m手前で{P}や{R}を戻し始めます。');
    if (why.includes('秒速5m'))
      tips.push(
        '倒し量を半分にします。設定の「機体の反応」を「ゆっくり」にすると秒速3mまでに抑えられます。',
      );
    if (has('飛行経路逸脱'))
      tips.push(
        L.mode === 'ATTI'
          ? 'ずれてから直すのでは遅れます。流れ始めの傾きを見て、短く逆へ当てます。'
          : '経路の先を見て、ずれが50cmのうちに小さく直します。',
      );
    if (has('機首方向不良') + has('指示と異なる飛行') && L.course && L.course.circles)
      tips.push(
        '円では{Y}を止めずに一定に入れ続けます。真上のコースの円より、機首が内側に入りすぎていないか見ます。',
      );
    else if (has('機首方向不良'))
      tips.push('進み出す前に、機首が合っているかをひと呼吸おいて確かめます。');
    if (has('不円滑') || m.smooth < 45)
      tips.push('スティックを離すときも、指で支えながらゆっくり真ん中へ戻します。');
    if (m.alt > 0.35)
      tips.push('前後左右に傾けると高度も変わります。2秒に1回は高度の数字を見る癖をつけます。');
    if (m.hover > 0.5 && !tips.length)
      tips.push('ホバリングでは、機体そのものより影と円の位置関係を見るとずれに早く気づけます。');
    if (!tips.length)
      tips.push(
        run.over && run.over.pts >= 95
          ? 'とても安定しています。風を強くするか、機体の反応を「ふつう」に上げて同じ教習に挑みましょう。'
          : '大きな崩れはありません。減点の出た場所を航跡で確かめて、もう一度飛びましょう。',
      );
    return { m, tips: tips.slice(0, 3) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

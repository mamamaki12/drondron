// 飛行物理。三次元の剛体・モーター・風・地面効果・電池・制御（GPS / ATTI / アングル / アクロ）。
// 座標：x=東(右)、y=上、z=南(手前)。機首方位 yaw は北(-z)が0で時計回りが正。機体前方は -z。
(function (g) {
  const DS = (g.DS = g.DS || {});
  const G = 9.81,
    RHO = 1.225,
    D2R = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => {
    a = (a + Math.PI) % (2 * Math.PI);
    if (a < 0) a += 2 * Math.PI;
    return a - Math.PI;
  };
  const hyp = Math.hypot;
  const rng = (s) => () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const expo = (x, e) => x * (1 - e) + e * x * x * x;
  const invExpo = (y, e) => {
    const s = Math.sign(y);
    y = Math.min(1, Math.abs(y));
    let x = y;
    for (let i = 0; i < 8; i++) x = clamp(x - (expo(x, e) - y) / (1 - e + 3 * e * x * x), 0, 1);
    return s * x;
  };
  Object.assign(DS, { G, D2R, clamp, wrap, rng, expo, invExpo });

  // 機体の諸元。値は同じ大きさの市販機に近づけた目安。
  DS.CRAFTS = {
    cam: {
      name: '空撮機',
      note: '900 g。安定していて、最初に飛ばすのに向く',
      mass: 0.9,
      I: [0.0085, 0.015, 0.0095],
      lx: 0.125,
      lz: 0.105,
      Tmax: 5.0,
      km: 0.017,
      tau: 0.045,
      R: 0.115,
      dl: 0.2,
      dq: 0.004,
      foot: [0.1, 0.085, 0.1],
      clear: 0.055,
      wh: 58,
      bump: 1.0,
      rate: { c: 150, m: 420 },
      camTilt: 0,
      gimbal: true,
      blades: 2,
      tone: 172,
    },
    mini: {
      name: 'ミニ機',
      note: '249 g。軽くて風に流されやすい',
      mass: 0.249,
      I: [0.00052, 0.0009, 0.00058],
      lx: 0.085,
      lz: 0.07,
      Tmax: 1.36,
      km: 0.014,
      tau: 0.035,
      R: 0.062,
      dl: 0.072,
      dq: 0.0016,
      foot: [0.055, 0.042, 0.06],
      clear: 0.03,
      wh: 18,
      bump: 0.9,
      rate: { c: 160, m: 460 },
      camTilt: 0,
      gimbal: true,
      blades: 2,
      tone: 260,
    },
    fpv: {
      name: 'FPV 5インチ',
      note: '650 g。重さの7倍の推力。アクロ向き',
      mass: 0.65,
      I: [0.0034, 0.0058, 0.003],
      lx: 0.08,
      lz: 0.074,
      Tmax: 11.4,
      km: 0.015,
      tau: 0.025,
      R: 0.0635,
      dl: 0.22,
      dq: 0.0095,
      foot: [0.075, 0.024, 0.07],
      clear: 0.03,
      wh: 24,
      bump: 3.2,
      rate: { c: 200, m: 670 },
      camTilt: 25,
      gimbal: false,
      fpv: true,
      blades: 3,
      tone: 330,
    },
  };
  // 機体の反応（スティックをいっぱいに倒したときの上限）
  DS.SPEEDS = {
    C: { name: 'ゆっくり', v: 3, up: 1.5, dn: 1.2, tilt: 14, atti: 8, yaw: 55, acc: 2.0 },
    N: { name: 'ふつう', v: 8, up: 3, dn: 2.5, tilt: 25, atti: 18, yaw: 95, acc: 4.0 },
    S: { name: 'スポーツ', v: 16, up: 6, dn: 4, tilt: 35, atti: 32, yaw: 150, acc: 7.0 },
  };
  DS.MODES = {
    GPS: { name: 'GPS', long: 'GPS（手を離すと止まる）' },
    ATTI: { name: 'ATTI', long: 'ATTI（高度だけ保つ。風に流される）' },
    ANGLE: { name: 'アングル', long: 'アングル（水平に戻る。高度は手動）' },
    ACRO: { name: 'アクロ', long: 'アクロ（傾きも高度も手動）' },
  };

  // 4つのモーター。画面とプログラムに出す順番と、計算の中での番号 i
  DS.MOTORS = [
    { i: 1, name: '左前' },
    { i: 0, name: '右前' },
    { i: 2, name: '左後ろ' },
    { i: 3, name: '右後ろ' },
  ];

  const rot = (q, x, y, z) => {
    // ベクトルを機体→世界へ
    const [qx, qy, qz, qw] = q;
    const tx = 2 * (qy * z - qz * y),
      ty = 2 * (qz * x - qx * z),
      tz = 2 * (qx * y - qy * x);
    return [
      x + qw * tx + qy * tz - qz * ty,
      y + qw * ty + qz * tx - qx * tz,
      z + qw * tz + qx * ty - qy * tx,
    ];
  };
  const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qYaw = (yaw) => [0, Math.sin(-yaw / 2), 0, Math.cos(-yaw / 2)];
  const qFromUp = (up, yaw) => {
    // 上向きベクトルと機首方位から姿勢を作る
    const n = hyp(up[0], up[1], up[2]),
      u = [up[0] / n, up[1] / n, up[2] / n];
    const w = 1 + u[1],
      m = Math.sqrt(w * w + u[2] * u[2] + u[0] * u[0]) || 1;
    return qmul([u[2] / m, 0, -u[0] / m, w / m], qYaw(yaw));
  };
  Object.assign(DS, { rot, qinv: inv, qmul, qYaw, qFromUp });

  const rateCurve = (x, r) => {
    const a = Math.abs(x);
    return (x * r.c + (r.m - r.c) * x * (0.5 * a * a * a * a * a + 0.5 * a)) * D2R;
  };
  const invRate = (w, r) => {
    let lo = 0,
      hi = 1;
    const t = Math.abs(w);
    for (let i = 0; i < 14; i++) {
      const m = (lo + hi) / 2;
      rateCurve(m, r) < t ? (lo = m) : (hi = m);
    }
    return (Math.sign(w) * (lo + hi)) / 2;
  };
  // 手動スロットル：hoverCenter なら真ん中がホバリングの出力になる
  const thrCurve = (s, hov, center) =>
    center ? (s < 0 ? hov * (1 + s) : hov + (1 - hov) * s) : (s + 1) / 2;
  const invThr = (u, hov, center) =>
    clamp(center ? (u < hov ? u / hov - 1 : (u - hov) / (1 - hov)) : u * 2 - 1, -1, 1);

  class Sim {
    constructor(craft, env) {
      this.c = DS.CRAFTS[craft];
      this.craft = craft;
      this.env = Object.assign(
        { wind: 0, windDir: 0, gust: 0.25, boxes: [], cyls: [], bars: [], top: null, water: null },
        env,
      );
      this.rand = rng((env && env.seed) || 7);
      this.g2 = null;
      this.mode = 'GPS';
      this.speed = 'C';
      this.hoverCenter = true;
      this.hov = Math.sqrt((this.c.mass * G) / (4 * this.c.Tmax));
      this.eff = [1, 1, 1, 1]; // モーターごとの効き。0.8 なら、命令の80%の推力しか出ない
      this.reset(0, 0, 0);
    }
    gauss() {
      if (this.g2 !== null) {
        const v = this.g2;
        this.g2 = null;
        return v;
      }
      const u = Math.sqrt(-2 * Math.log(1 - this.rand())),
        v = 2 * Math.PI * this.rand();
      this.g2 = u * Math.sin(v);
      return u * Math.cos(v);
    }
    reset(x, z, yaw, y) {
      this.p = [x, (y || 0) + this.c.foot[1] - 0.001, z];
      this.v = [0, 0, 0];
      this.w = [0, 0, 0];
      this.q = qYaw(yaw);
      this.n = [0, 0, 0, 0];
      this.want = [0, 0, 0, 0]; // 制御が出そうとしている推力（0〜1）
      this.direct = null; // プログラムが決めた4つの推力（0〜1）。null なら自動の制御が決める
      this.vb = this.c.ph ? this.c.ph.S * this.c.ph.cellV(1) : 0;
      this.peak = { A: 0, V: this.vb, W: 0 };
      this.yawSp = yaw;
      this.armed = false;
      this.landed = true;
      this.crashed = false;
      this.t = 0;
      this.soc = 1;
      this.volt = 1;
      this.power = 0;
      this.gust = [0, 0, 0];
      this.drift = [0, 0, 0];
      this.twist = [0, 0, 0];
      this.vsp = [0, 0];
      this.hold = null;
      this.altSp = null;
      this.iv = [0, 0];
      this.iz = 0;
      this.iw = [0, 0, 0];
      this.pw = [0, 0, 0];
      this.contact = 0;
      this.landT = 0;
      this.offT = 0;
      this.vrs = 0;
      this.ge = 1;
      this.events = [];
      this.acc = [0, 0, 0];
    }
    arm() {
      if (!this.crashed && !this.armed && this.soc > 0.02) {
        this.armed = true;
        this.landed = true;
        this.idle = true;
        this.canOff = false;
        this.landT = 0;
        this.offT = 0;
        this.yawSp = this.yaw;
      }
    }
    disarm() {
      this.armed = false;
    }
    // 4つの推力を直接決めるのをやめて、今の動きから自動の制御に引き継ぐ
    release() {
      if (!this.direct) return;
      this.direct = null;
      this.yawSp = this.yaw;
      this.hold = null;
      this.altSp = null;
      this.vsp = [this.v[0], this.v[2]];
      this.iv = [0, 0];
      this.iz = 0;
      this.iw = [0, 0, 0];
      this.pw = [...this.w];
      this.landT = this.offT = 0;
      this.idle = this.landed;
    }
    get yaw() {
      const f = rot(this.q, 0, 0, -1);
      return Math.atan2(f[0], -f[2]);
    }
    get up() {
      return rot(this.q, 0, 1, 0);
    }
    get tilt() {
      return Math.acos(clamp(this.up[1], -1, 1));
    }
    get agl() {
      return this.p[1] - this.c.foot[1] - this.floor(this.p[0], this.p[2], this.p[1]);
    }
    get hspeed() {
      return hyp(this.v[0], this.v[2]);
    }
    floor(x, z, y) {
      let h = this.env.h ? this.env.h(x, z) : 0;
      for (const b of this.env.boxes) {
        const t = b.y + b.hy;
        if (y < t - 0.12 || t <= h) continue;
        const dx = x - b.x,
          dz = z - b.z,
          c = b.c,
          s = b.s;
        if (Math.abs(dx * c - dz * s) <= b.hx && Math.abs(dx * s + dz * c) <= b.hz) h = t;
      }
      return h;
    }
    windAt(y) {
      const e = this.env,
        k = Math.pow(clamp(y, 0.5, 60) / 10, 0.16) * e.wind;
      return [
        Math.sin(e.windDir) * k + this.gust[0],
        this.gust[1],
        -Math.cos(e.windDir) * k + this.gust[2],
      ];
    }
    crash(why) {
      if (this.crashed) return;
      this.crashed = true;
      this.armed = false;
      this.events.push({ type: 'crash', why });
    }

    // 各モーターの今の出力。全開の推力を1とする
    get output() {
      return this.n.map((n) => n * n);
    }

    // 制御：スティック → 欲しい推力と機体の回転加速度
    control(st, dt) {
      const c = this.c,
        sp = DS.SPEEDS[this.speed],
        m = this.mode,
        yaw = this.yaw;
      const fx = Math.sin(yaw),
        fz = -Math.cos(yaw),
        rx = Math.cos(yaw),
        rz = Math.sin(yaw);
      const auto = m === 'GPS' || m === 'ATTI';
      let T,
        wdes,
        up = null;
      if (auto) {
        // 着地の判定と、離陸・モーター停止
        if (this.landed) {
          if (st.thr > 0.2) {
            this.landed = false;
            this.altSp = null;
            this.iz = 0;
            this.landT = 0;
            this.offT = 0;
            this.yawSp = yaw;
          } else {
            if (st.thr > -0.5) this.canOff = true;
            this.offT = st.thr < -0.7 && this.canOff ? this.offT + dt : 0;
            if (this.offT > 1) {
              this.disarm();
              this.events.push({ type: 'off' });
            }
            this.hold = null;
            this.vsp = [0, 0];
            this.iv = [0, 0];
            this.iw = [0, 0, 0];
            return { T: c.mass * G * 0.12, a: null };
          }
        }
        const thr = Math.abs(st.thr) < 0.04 ? 0 : st.thr;
        let vz;
        if (thr) {
          vz = expo(thr, 0.3) * (thr > 0 ? sp.up : sp.dn);
          this.altSp = null;
        } else {
          if (this.altSp === null) {
            this.altSp = this.p[1] + this.v[1] * 0.25;
          }
          vz = clamp(1.5 * (this.altSp - this.p[1] - this.drift[1]), -sp.dn, sp.up);
        }
        if (thr < 0 && this.agl < 1.2) vz = Math.max(vz, -0.35 - 0.75 * Math.max(0, this.agl)); // 地面が近いと自動で減速
        const ez = vz - this.v[1];
        this.iz = clamp(this.iz + ez * 2.2 * dt, -3, 5);
        const az = clamp(4.5 * ez + this.iz, -5, 7);
        T = (c.mass * (G + az)) / Math.max(0.6, this.up[1]);
        if (this.contact > 1 && vz <= 0 && Math.abs(this.v[1]) < 0.15) {
          this.landT += dt;
          if (this.landT > 0.25) {
            this.landed = true;
            this.canOff = true;
            this.offT = 0;
            this.events.push({ type: 'landed' });
          }
        } else this.landT = 0;

        let ax, az2;
        const lim = G * Math.tan(sp.tilt * D2R);
        if (m === 'GPS') {
          const cf = expo(st.pit, 0.3) * sp.v,
            cr = expo(st.rol, 0.3) * sp.v,
            act = hyp(st.pit, st.rol) > 0.02;
          const tx = act ? fx * cf + rx * cr : 0,
            tz = act ? fz * cf + rz * cr : 0;
          const dx = tx - this.vsp[0],
            dz = tz - this.vsp[1],
            d = hyp(dx, dz),
            k = Math.min(1, (sp.acc * dt) / (d || 1));
          this.vsp[0] += dx * k;
          this.vsp[1] += dz * k;
          const ex0 = this.p[0] + this.drift[0],
            ez0 = this.p[2] + this.drift[2];
          if (act) this.hold = null;
          else if (!this.hold && hyp(this.vsp[0], this.vsp[1]) < 0.05 && this.hspeed < 0.5)
            this.hold = [ex0 + this.v[0] * 0.3, ez0 + this.v[2] * 0.3];
          let vx = this.vsp[0],
            vzz = this.vsp[1];
          if (this.hold) {
            vx += clamp(1.1 * (this.hold[0] - ex0), -1.5, 1.5);
            vzz += clamp(1.1 * (this.hold[1] - ez0), -1.5, 1.5);
          }
          const ex = vx - this.v[0],
            ezz = vzz - this.v[2];
          this.iv[0] = clamp(this.iv[0] + ex * 0.9 * dt, -5, 5);
          this.iv[1] = clamp(this.iv[1] + ezz * 0.9 * dt, -5, 5);
          ax = 2.3 * ex + this.iv[0];
          az2 = 2.3 * ezz + this.iv[1];
        } else {
          const tm = sp.atti * D2R,
            a = G * Math.tan(expo(st.pit, 0.25) * tm),
            b = G * Math.tan(expo(st.rol, 0.25) * tm);
          ax = fx * a + rx * b;
          az2 = fz * a + rz * b;
        }
        const am = hyp(ax, az2);
        if (am > lim && m === 'GPS') {
          ax *= lim / am;
          az2 *= lim / am;
        }
        up = [ax, G, az2];
        this.yawSp = wrap(this.yawSp + expo(st.yaw, 0.35) * sp.yaw * D2R * dt);
      } else {
        const u = thrCurve(clamp(st.thr, -1, 1), this.hov, this.hoverCenter);
        T = 4 * c.Tmax * Math.max(0.012, u * u);
        if (this.hoverCenter && this.idle) {
          if (st.thr > 0.06) this.idle = false;
          else {
            this.landed = true;
            this.iw = [0, 0, 0];
            this.yawSp = yaw;
            return { T: c.mass * G * 0.12, a: null };
          }
        }
        this.landT =
          this.contact > 1 && Math.abs(this.v[1]) < 0.15 && st.thr < 0.06 ? this.landT + dt : 0;
        if (this.landT > 0.25) this.idle = true;
        this.landed = this.contact > 1 && u < this.hov * 0.8;
        if (this.landed) {
          this.iw = [0, 0, 0];
          this.yawSp = yaw;
          return { T: Math.min(T, c.mass * G * 0.7), a: null };
        }
        if (m === 'ANGLE') {
          const tm = 45 * D2R,
            a = Math.tan(expo(st.pit, 0.3) * tm),
            b = Math.tan(expo(st.rol, 0.3) * tm);
          up = [fx * a + rx * b, 1, fz * a + rz * b];
          this.yawSp = wrap(this.yawSp + expo(st.yaw, 0.35) * 200 * D2R * dt);
        }
      }
      if (up) {
        const e = qmul(inv(this.q), qFromUp(up, this.yawSp)),
          s = e[3] < 0 ? -2 : 2,
          k = m === 'ANGLE' ? 9 : 6.5;
        wdes = [
          clamp(k * s * e[0], -5, 5),
          clamp(3.2 * s * e[1], -3, 3),
          clamp(k * s * e[2], -5, 5),
        ];
      } else
        wdes = [
          -rateCurve(st.pit, c.rate),
          -rateCurve(st.yaw, { c: 160, m: 480 }),
          -rateCurve(st.rol, c.rate),
        ];
      const a = [0, 0, 0],
        kp = [1 / c.tau, 9, 1 / c.tau];
      for (let i = 0; i < 3; i++) {
        const e = wdes[i] - this.w[i];
        this.iw[i] = clamp(this.iw[i] + e * kp[i] * 1.6 * dt, -25, 25);
        const dw = (this.w[i] - this.pw[i]) / dt;
        this.pw[i] = this.w[i];
        a[i] = kp[i] * e + this.iw[i] - (i === 1 ? 0 : 0.6) * clamp(dw, -400, 400);
      }
      return { T, a };
    }

    step(dt, st) {
      const c = this.c,
        I = c.I,
        e = this.env;
      this.t += dt;
      // 風の乱れ・測位のずれ（ゆっくり変わる乱数）
      const sg = e.wind * e.gust,
        k1 = Math.exp(-dt / 1.4),
        s1 = Math.sqrt(1 - k1 * k1);
      for (let i = 0; i < 3; i++)
        this.gust[i] = this.gust[i] * k1 + s1 * sg * (i === 1 ? 0.35 : 1) * this.gauss();
      const low = this.p[1] < 8,
        k2 = Math.exp(-dt / 9),
        s2 = Math.sqrt(1 - k2 * k2);
      for (let i = 0; i < 3; i++)
        this.drift[i] =
          this.drift[i] * k2 + s2 * (i === 1 ? 0.05 : low ? 0.06 : 0.35) * this.gauss();

      const u = this.up,
        W = this.windAt(this.p[1]);
      const rv = [this.v[0] - W[0], this.v[1] - W[1], this.v[2] - W[2]],
        rs = hyp(rv[0], rv[1], rv[2]);
      let cmd = { T: 0, a: null };
      if (this.armed && !this.direct) cmd = this.control(st, dt);
      // ミキサー：推力と回転 → 4つのモーター
      const sx = [1, -1, -1, 1],
        sz = [-1, -1, 1, 1],
        sy = [-1, 1, -1, 1],
        t = [0, 0, 0, 0];
      if (this.armed && this.direct) {
        // プログラムが決めた値を、姿勢の制御もミキサーも通さずに使う
        let sum = 0;
        for (let i = 0; i < 4; i++) {
          sum += this.direct[i];
          t[i] = Math.sqrt(this.direct[i]);
        }
        this.landed = this.contact > 1 && sum * c.Tmax < c.mass * G * 0.8;
      } else if (this.armed) {
        let base = cmd.T / 4;
        const rp = [0, 0, 0, 0],
          y = [0, 0, 0, 0];
        if (cmd.a) {
          const tx = (cmd.a[0] * I[0]) / (4 * c.lz),
            tz = (cmd.a[2] * I[2]) / (4 * c.lx),
            ty = clamp((cmd.a[1] * I[1]) / (4 * c.km), -0.35 * c.Tmax, 0.35 * c.Tmax);
          for (let i = 0; i < 4; i++) {
            rp[i] = -sz[i] * tx + sx[i] * tz;
            y[i] = sy[i] * ty;
          }
          let mx = Math.max(...rp.map(Math.abs)),
            k = Math.min(1, (0.5 * c.Tmax) / (mx || 1));
          for (let i = 0; i < 4; i++) rp[i] *= k;
          const room = Math.max(0.08 * c.Tmax, Math.min(base, c.Tmax - base) - mx * k);
          k = Math.min(1, room / (Math.abs(ty) || 1));
          let lo = 1e9,
            hi = -1e9;
          for (let i = 0; i < 4; i++) {
            rp[i] += y[i] * k;
            lo = Math.min(lo, rp[i]);
            hi = Math.max(hi, rp[i]);
          }
          base = clamp(base, 0.012 * c.Tmax - lo, Math.max(0.012 * c.Tmax - lo, c.Tmax - hi));
        }
        for (let i = 0; i < 4; i++)
          t[i] = Math.sqrt(clamp(base + rp[i], 0.008 * c.Tmax, c.Tmax) / c.Tmax);
      }
      this.want = t.map((v) => v * v);
      for (let i = 0; i < 4; i++) t[i] *= Math.sqrt(this.eff[i]);
      const km = 1 - Math.exp(-dt / c.tau),
        ks = 1 - Math.exp(-dt / 0.35);
      if (!c.ph)
        for (let i = 0; i < 4; i++) this.n[i] += (t[i] - this.n[i]) * (this.armed ? km : ks);

      // 推力に効く要素：電圧・上下の気流・地面効果・ボルテックスリング
      const vax = rv[0] * u[0] + rv[1] * u[1] + rv[2] * u[2],
        vlat = Math.sqrt(Math.max(0, rs * rs - vax * vax));
      const A = Math.PI * c.R * c.R,
        vh = Math.sqrt((c.mass * G) / 4 / (2 * RHO * A)),
        dn = -vax / vh;
      this.vrs =
        this.armed && !this.landed
          ? clamp((dn - 0.55) / 0.45, 0, 1) *
            clamp((1.9 - dn) / 0.4, 0, 1) *
            clamp(1.3 - vlat / vh, 0, 1)
          : 0;
      const hg = Math.max(0.6 * c.R, this.p[1] - this.floor(this.p[0], this.p[2], this.p[1]));
      this.ge = u[1] > 0.6 ? Math.min(1.22, 1 / (1 - Math.pow((1.7 * c.R) / (4 * hg), 2))) : 1;
      const vtip = 9 * vh,
        kf =
          this.volt *
          this.volt *
          clamp(1 - (0.55 * vax) / vtip, 0.5, 1.25) *
          this.ge *
          (1 - 0.28 * this.vrs) *
          (1 + 0.012 * Math.min(vlat, 10));
      let T = 0,
        tx = 0,
        ty = 0,
        tz = 0;
      const ro = c.ph && this.rotors(dt, t, vax);
      for (let i = 0; i < 4; i++) {
        const f = ro
          ? ro.T[i] * this.ge * (1 - 0.28 * this.vrs) * (1 + 0.012 * Math.min(vlat, 10))
          : c.Tmax * this.n[i] * this.n[i] * kf;
        T += f;
        tx += -sz[i] * c.lz * f;
        tz += sx[i] * c.lx * f;
        ty += sy[i] * (ro ? ro.Q[i] : c.km * f);
      }
      // 乱れによる揺れ
      const kt = Math.exp(-dt / 0.12),
        st2 = Math.sqrt(1 - kt * kt),
        amp = this.armed && !this.landed ? 0.16 + 0.05 * rs + (this.ge - 1) * 5 + 9 * this.vrs : 0;
      for (let i = 0; i < 3; i++)
        this.twist[i] = this.twist[i] * kt + st2 * amp * (i === 1 ? 0.3 : 1) * this.gauss();
      tx += this.twist[0] * I[0];
      ty += this.twist[1] * I[1];
      tz += this.twist[2] * I[2];
      const w = this.w;
      tx -= 0.0006 * w[0] * c.mass;
      ty -= 0.0009 * w[1] * c.mass;
      tz -= 0.0006 * w[2] * c.mass;

      const F = [
        u[0] * T - (c.dl + c.dq * rs) * rv[0],
        u[1] * T - c.mass * G - (c.dl * 0.6 + c.dq * rs) * rv[1],
        u[2] * T - (c.dl + c.dq * rs) * rv[2],
      ];

      // 地面・屋根との接触（足4点、墜落後はプロペラの先も）
      this.contact = 0;
      const m = c.mass,
        kk = (m * 1800) / 4,
        cc = (m * 60) / 4;
      const pts = [];
      for (let i = 0; i < 4; i++) pts.push([sx[i] * c.foot[0], -c.foot[1], sz[i] * c.foot[2], 0]);
      for (let i = 0; i < 4; i++)
        pts.push([sx[i] * (c.lx + c.R * 0.7), 0.02, sz[i] * (c.lz + c.R * 0.7), 1]);
      let hit = null;
      if (this.p[1] < 1 || e.boxes.length)
        for (const b of pts) {
          const r = rot(this.q, b[0], b[1], b[2]),
            px = this.p[0] + r[0],
            py = this.p[1] + r[1],
            pz = this.p[2] + r[2];
          if (py > 1 && !e.boxes.length) continue;
          const pen = this.floor(px, pz, py) - py;
          if (pen <= 0) continue;
          if (e.water && py < 0.05 && e.water(px, pz)) {
            this.crash('川に落ちた');
          }
          const wr = rot(
            this.q,
            ...[w[1] * b[2] - w[2] * b[1], w[2] * b[0] - w[0] * b[2], w[0] * b[1] - w[1] * b[0]],
          );
          const vx = this.v[0] + wr[0],
            vy = this.v[1] + wr[1],
            vz = this.v[2] + wr[2];
          if (b[3]) {
            // ガードがあれば、軽く触れただけでは止まらない
            if (this.armed && (!c.guard || vy < -1.5 || u[1] < 0.3))
              hit = 'プロペラが地面に当たった';
          } else {
            this.contact++;
            if (this.airT > 0.15 && vy < -0.2) {
              this.events.push({ type: 'touch', v: -vy, side: hyp(vx, vz) });
              if (-vy > 3) hit = '地面に強く当たった';
            }
          }
          const N = Math.max(0, kk * Math.min(pen, 0.06) - cc * vy),
            vt = hyp(vx, vz),
            fr = Math.min(0.75 * N, cc * 1.5 * vt) / (vt || 1);
          const f = [-vx * fr, N, -vz * fr];
          for (let i = 0; i < 3; i++) F[i] += f[i];
          const q = rot(
            inv(this.q),
            r[1] * f[2] - r[2] * f[1],
            r[2] * f[0] - r[0] * f[2],
            r[0] * f[1] - r[1] * f[0],
          );
          tx += q[0];
          ty += q[1];
          tz += q[2];
        }
      this.airT = this.contact ? 0 : (this.airT || 0) + dt;
      if (hit) this.crash(hit);

      // 運動の積分
      for (let i = 0; i < 3; i++) {
        const a = F[i] / m;
        this.acc[i] += (a - this.acc[i]) * Math.min(1, dt / 0.12);
        this.v[i] += a * dt;
        this.p[i] += this.v[i] * dt;
      }
      w[0] += ((tx - (w[1] * I[2] * w[2] - w[2] * I[1] * w[1])) / I[0]) * dt;
      w[1] += ((ty - (w[2] * I[0] * w[0] - w[0] * I[2] * w[2])) / I[1]) * dt;
      w[2] += ((tz - (w[0] * I[1] * w[1] - w[1] * I[0] * w[0])) / I[2]) * dt;
      for (let i = 0; i < 3; i++) w[i] = clamp(w[i], -40, 40);
      const dq = qmul(this.q, [w[0], w[1], w[2], 0]);
      let nn = 0;
      for (let i = 0; i < 4; i++) {
        this.q[i] += 0.5 * dq[i] * dt;
        nn += this.q[i] * this.q[i];
      }
      nn = Math.sqrt(nn);
      for (let i = 0; i < 4; i++) this.q[i] /= nn;
      if (this.p[1] < -0.4) {
        const h = this.floor(this.p[0], this.p[2], this.p[1]);
        if (this.p[1] < h - 0.4) this.p[1] = h + 0.1;
      }

      this.obstacles(dt);

      // 電池
      if (c.ph) {
        this.soc = Math.max(0, this.soc - ((this.amp * dt) / 3600 / c.ph.Ah) * (e.drain || 1));
        if (this.soc <= 0 && this.armed) {
          this.disarm();
          this.events.push({ type: 'empty' });
        }
        return;
      }
      this.power =
        Math.pow(Math.max(0, T), 1.5) / Math.sqrt(2 * RHO * 4 * A) / 0.55 + (this.armed ? 6 : 0);
      this.soc = Math.max(0, this.soc - ((this.power * dt) / 3600 / c.wh) * (e.drain || 1));
      const ocv =
        this.soc > 0.15 ? 0.9 + (0.1 * (this.soc - 0.15)) / 0.85 : 0.74 + (0.16 * this.soc) / 0.15;
      const pmax = Math.pow(4 * c.Tmax, 1.5) / Math.sqrt(2 * RHO * 4 * A) / 0.55;
      this.volt += (ocv - (0.13 * this.power) / pmax - this.volt) * Math.min(1, dt / 0.15);
      if (this.soc <= 0 && this.armed) {
        this.disarm();
        this.events.push({ type: 'empty' });
      }
    }

    // 部品から組んだ機体のモーター・プロペラ・電池。t は欲しい回転数（全開を1とする）
    rotors(dt, t, vax) {
      const h = this.c.ph,
        E = h.S * h.cellV(this.soc),
        d = [0, 0, 0, 0],
        T = [0, 0, 0, 0],
        Q = [0, 0, 0, 0];
      // フライトコントローラー：欲しい回転数に要る電圧を、測った電池の電圧で割って出力を決める
      let dd = 0,
        de = 0;
      for (let i = 0; i < 4; i++) {
        const w = t[i] * h.w;
        if (this.armed)
          d[i] = clamp((h.kt * w + h.R * ((h.kQ * w * w) / h.kt + h.i0)) / this.vb, 0, 1);
        dd += d[i] * d[i];
        de += d[i] * h.kt * this.n[i] * h.w;
      }
      // 電池の電圧：起電力 − 内部抵抗 × 電流（モーターの電流も電圧で変わるので、連立して解く）
      const k = h.Rp / h.R,
        V = Math.max(0, (E + k * de - (h.Rp * h.aux) / E) / (1 + k * dd));
      let A = h.aux / E;
      for (let i = 0; i < 4; i++) {
        const w = this.n[i] * h.w,
          I = this.armed ? (d[i] * V - h.kt * w) / h.R : 0;
        A += d[i] * I;
        // 前から風を受けるほど羽根の迎え角が減り、推力とトルクが落ちる（J：進行率）
        const j = w > 1 ? (vax * 2 * Math.PI) / (w * h.D) / h.J0 : 0,
          q = h.kQ * w * w * (j > 0 ? Math.max(0.25, 1 - 0.75 * j * j) : 1),
          drag = w > 0 ? h.kt * h.i0 : 0,
          nw = Math.max(0, w + ((h.kt * I - drag - q) / h.J) * dt);
        T[i] = h.kT * w * w * clamp(1 - j, 0, 1.25);
        // 機体が受ける反作用は、モーターが回転子に与えたトルク
        Q[i] = q + (h.J * (nw - w)) / dt;
        this.n[i] = nw / h.w;
      }
      this.amp = Math.max(0, A);
      this.power = V * this.amp;
      this.vb += (V - this.vb) * Math.min(1, dt / 0.05);
      this.volt = this.vb / (h.S * h.cellV(1));
      if (this.armed) {
        this.peak.A = Math.max(this.peak.A, this.amp);
        this.peak.V = Math.min(this.peak.V, this.vb);
        this.peak.W = Math.max(this.peak.W, this.power);
      }
      return { T, Q };
    }

    // 建物・柱・ゲートとの衝突（機体は球で近似）
    obstacles() {
      const c = this.c,
        r = (c.lx + Math.max(c.R, c.guard || 0)) * 0.92,
        p = this.p;
      let n = null,
        pen = 0,
        who = null;
      const test = (nx, ny, nz, d, o) => {
        if (d > pen) {
          pen = d;
          n = [nx, ny, nz];
          who = o;
        }
      };
      for (const b of this.env.boxes) {
        if (Math.abs(p[1] - b.y) > b.hy + r) continue;
        const dx = p[0] - b.x,
          dz = p[2] - b.z;
        if (Math.abs(dx) + Math.abs(dz) > (b.hx + b.hz) * 1.5 + r) continue;
        const lx = dx * b.c - dz * b.s,
          lz = dx * b.s + dz * b.c,
          ly = p[1] - b.y;
        const qx = clamp(lx, -b.hx, b.hx),
          qy = clamp(ly, -b.hy, b.hy),
          qz = clamp(lz, -b.hz, b.hz);
        let ex = lx - qx,
          ey = ly - qy,
          ez = lz - qz,
          d = hyp(ex, ey, ez);
        if (d >= r) continue;
        if (ly >= b.hy && ey > 0.8 * d) continue; // 上面は足の接触で扱う
        if (d < 1e-5) {
          const ox = b.hx - Math.abs(lx),
            oz = b.hz - Math.abs(lz);
          if (ox < oz) {
            ex = Math.sign(lx) || 1;
            ez = 0;
            d = 1;
            ey = 0;
            test(ex * b.c, 0, -ex * b.s, ox + r, b);
          } else {
            ez = Math.sign(lz) || 1;
            test(ez * b.s, 0, ez * b.c, oz + r, b);
          }
          continue;
        }
        ex /= d;
        ey /= d;
        ez /= d;
        test(ex * b.c + ez * b.s, ey, -ex * b.s + ez * b.c, r - d, b);
      }
      for (const y of this.env.cyls) {
        if (p[1] > y.y1 + r * 0.4 || p[1] < y.y0 - r * 0.4) continue;
        const dx = p[0] - y.x,
          dz = p[2] - y.z,
          d = hyp(dx, dz);
        if (d < y.r + r) test(dx / (d || 1), 0, dz / (d || 1), y.r + r - d, y);
      }
      // 鉄骨などの棒：線分との距離で見るので、棒と棒の間は通れる
      for (const s of this.env.bars) {
        const { a, b } = s,
          m = r + s.r;
        if (
          [0, 1, 2].some((i) => p[i] < Math.min(a[i], b[i]) - m || p[i] > Math.max(a[i], b[i]) + m)
        )
          continue;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          k = clamp(
            ((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1] + (p[2] - a[2]) * u[2]) /
              (u[0] * u[0] + u[1] * u[1] + u[2] * u[2]),
            0,
            1,
          ),
          e = [0, 1, 2].map((i) => p[i] - a[i] - u[i] * k),
          d = hyp(...e);
        if (d < m) test(e[0] / (d || 1), e[1] / (d || 1), e[2] / (d || 1), m - d, s);
      }
      if (!n) return;
      const vn = this.v[0] * n[0] + this.v[1] * n[1] + this.v[2] * n[2];
      for (let i = 0; i < 3; i++) p[i] += n[i] * pen;
      if (vn < 0) {
        for (let i = 0; i < 3; i++) this.v[i] -= n[i] * vn * 1.35;
        this.w[0] += vn * 0.9 * n[2];
        this.w[2] -= vn * 0.9 * n[0];
        if (-vn > c.bump * (who.soft || 1)) this.crash((who.name || '障害物') + 'にぶつかった');
        else if (-vn > 0.15) this.events.push({ type: 'bump', v: -vn });
      }
    }
  }
  DS.Sim = Sim;

  // お手本の操縦：目標の位置・向きに向かうスティック操作を計算する。
  // tg = {x,y,z,yaw, v:速さの上限, vx,vz:目標の動く速度(任意)}
  DS.coach = function (s, tg, mem, dt) {
    const sp = DS.SPEEDS[s.speed],
      c = s.c,
      yaw = s.yaw,
      m = s.mode;
    const fx = Math.sin(yaw),
      fz = -Math.cos(yaw),
      rx = Math.cos(yaw),
      rz = Math.sin(yaw);
    const out = { thr: 0, yaw: 0, pit: 0, rol: 0 };
    let ex = tg.x - s.p[0],
      ez = tg.z - s.p[2];
    const ey = tg.y - (s.p[1] - c.foot[1]),
      vl = tg.v || 1.2,
      d = hyp(ex, ez);
    let kp = tg.kp || (m === 'GPS' ? 1.0 : 0.9),
      vx = kp * ex,
      vz = kp * ez;
    const n = hyp(vx, vz);
    if (n > vl) {
      vx *= vl / n;
      vz *= vl / n;
    }
    vx += tg.vx || 0;
    vz += tg.vz || 0;
    const ye = wrap(tg.yaw - yaw),
      yl = (tg.yr || 45) * D2R;
    let yr = clamp(1.8 * ye, -yl, yl) + (tg.yf || 0);
    const man = m === 'ANGLE' || m === 'ACRO',
      vy =
        tg.land && man
          ? -clamp(0.22 + 0.4 * s.agl, 0.2, 0.9)
          : clamp(1.3 * ey, -(tg.vd || 0.8), tg.vu || 1);
    if (m === 'GPS' || m === 'ATTI') {
      out.yaw = invExpo(yr / (sp.yaw * D2R), 0.35);
      out.thr =
        Math.abs(ey) < 0.06 && Math.abs(vy) < 0.1 ? 0 : invExpo(vy / (vy > 0 ? sp.up : sp.dn), 0.3);
      if (tg.land)
        out.thr = s.landed ? -1 : s.agl < 0.25 ? -0.75 : clamp(-0.25 - 0.28 * s.agl, -0.8, 0);
    }
    if (m === 'GPS') {
      if (d < 0.12 && !tg.vx && !tg.vz) {
        vx = vz = 0;
      }
      out.pit = invExpo((vx * fx + vz * fz) / sp.v, 0.3);
      out.rol = invExpo((vx * rx + vz * rz) / sp.v, 0.3);
    } else {
      mem.i = mem.i || [0, 0];
      const al = m === 'ATTI' ? G * Math.tan(sp.atti * D2R) : G * Math.tan((tg.lean || 35) * D2R);
      let dx = vx - s.v[0],
        dz = vz - s.v[2];
      mem.i[0] = clamp(mem.i[0] + dx * 0.5 * dt, -3, 3);
      mem.i[1] = clamp(mem.i[1] + dz * 0.5 * dt, -3, 3);
      const kv = tg.kv || 1.7;
      let ax = kv * dx + mem.i[0] + (tg.ax || 0),
        az = kv * dz + mem.i[1] + (tg.az || 0);
      const am = hyp(ax, az);
      if (am > al) {
        ax *= al / am;
        az *= al / am;
      }
      if (tg.land && s.landed) ax = az = 0;
      const af = ax * fx + az * fz,
        ar = ax * rx + az * rz;
      if (m === 'ATTI') {
        const tm = sp.atti * D2R;
        out.pit = invExpo(Math.atan(af / G) / tm, 0.25);
        out.rol = invExpo(Math.atan(ar / G) / tm, 0.25);
      } else {
        mem.z = clamp((mem.z || 0) + (vy - s.v[1]) * 1.5 * dt, -3, 6);
        const T =
          (c.mass * (G + clamp(4 * (vy - s.v[1]) + mem.z, -7, 14))) / Math.max(0.45, s.up[1]);
        out.thr =
          tg.land && s.landed
            ? -1
            : invThr(Math.sqrt(clamp(T / (4 * c.Tmax), 0, 1)), s.hov, s.hoverCenter);
        if (tg.land && s.agl < 0.035) out.thr = -1;
        if (m === 'ANGLE') {
          const tm = 45 * D2R;
          out.pit = invExpo(Math.atan(af / G) / tm, 0.3);
          out.rol = invExpo(Math.atan(ar / G) / tm, 0.3);
          out.yaw = invExpo(yr / (200 * D2R), 0.35);
        } else {
          const e = qmul(inv(s.q), qFromUp([ax, G, az], yaw)),
            sg = e[3] < 0 ? -2 : 2;
          out.pit = invRate(-6 * sg * e[0], c.rate);
          out.rol = invRate(-6 * sg * e[2], c.rate);
          out.yaw = invRate(yr, { c: 160, m: 480 });
        }
      }
    }
    if (tg.off) return { thr: -1, yaw: 0, pit: 0, rol: 0 };
    for (const k in out) out[k] = clamp(out[k], -1, 1);
    // 人の手のように少しなめらかにする
    const a = Math.min(1, dt / (m === 'ACRO' ? 0.03 : 0.09));
    mem.o = mem.o || { thr: 0, yaw: 0, pit: 0, rol: 0 };
    for (const k in out) mem.o[k] += (out[k] - mem.o[k]) * a;
    return Object.assign({}, mem.o);
  };
  DS.box = (x, y, z, w, h, d, yaw, name) => ({
    x,
    y,
    z,
    hx: w / 2,
    hy: h / 2,
    hz: d / 2,
    c: Math.cos(yaw || 0),
    s: Math.sin(yaw || 0),
    yaw: yaw || 0,
    name,
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);

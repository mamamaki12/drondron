// 入力：送信機やゲームパッド、画面のスティック、キーボードを、4つの舵にそろえる。
(function () {
  const DS = window.DS,
    { clamp, wrap } = DS;
  // スティックモード。lx=左の左右、ly=左の上下、rx=右の左右、ry=右の上下
  const MAP = {
    1: { lx: 'yaw', ly: 'pit', rx: 'rol', ry: 'thr' },
    2: { lx: 'yaw', ly: 'thr', rx: 'rol', ry: 'pit' },
    3: { lx: 'rol', ly: 'pit', rx: 'yaw', ry: 'thr' },
    4: { lx: 'rol', ly: 'thr', rx: 'yaw', ry: 'pit' },
  };
  const JP = { thr: 'スロットル', yaw: 'ラダー', pit: 'エレベーター', rol: 'エルロン' },
    DO = { thr: '上昇・下降', yaw: '機首の回転', pit: '前進・後退', rol: '左右の移動' };
  // キーは DJI のシミュレーターと同じ置き方：WASD が左スティック、矢印が右スティック
  const KEY = { lx: 'A・D', ly: 'W・S', rx: '←・→', ry: '↑・↓' };
  DS.STICKS = MAP;
  DS.FN = { JP, DO, KEY };
  // by は操縦に使っているもの。'kb'（キーボード）、'button'（回転だけボタンのスマホ）、ほかはスティック
  DS.where = (fn, mode, by) => {
    const k = Object.keys(MAP[mode]).find((k) => MAP[mode][k] === fn);
    if (by === 'button' && fn === 'yaw') return '回転ボタン';
    if (by === 'kb') return `${JP[fn]}（${KEY[k]}キー）`;
    return `${k[0] === 'l' ? '左' : '右'}スティックの${k[1] === 'x' ? '左右' : '上下'}`;
  };
  const FNK = { T: 'thr', Y: 'yaw', P: 'pit', R: 'rol' }; // {T}=「左スティックの上下」、{t}=「左スティック」
  DS.fillHow = (t, mode, by) =>
    t
      .replace(/\{([TYPR])\}/gi, (_, c) => {
        const w = DS.where(FNK[c.toUpperCase()], mode, by);
        return c > 'Z' && by !== 'kb' ? w.slice(0, 6) : w;
      })
      // スティックを倒す言い方を、ボタンを押す言い方に替える
      .replace(/回転ボタンを([左右])へ倒して/g, '$1の回転ボタンを押して')
      .replace(/回転ボタンを([左右])へ。/g, '$1の回転ボタンも押します。')
      .replace(
        /回転ボタンを(?:一定の倒し量のまま保ち|止めずに一定に入れ続け)/g,
        '回転ボタンを押し続け',
      )
      .replace(/([左右]スティック)の(上下|左右)([とや])\1の(上下|左右)/g, '$1');

  DS.Input = class {
    constructor(set) {
      this.set = set;
      this.keys = new Set();
      this.kb = { thr: 0, yaw: 0, pit: 0, rol: 0 };
      this.held = { thr: 0, yaw: 0, pit: 0, rol: 0 };
      this.dir = {};
      this.touch = { lx: 0, ly: 0, rx: 0, ry: 0 };
      this.phone = { ...this.touch }; // スマホのコントローラーのスティック（つなぐ画面が差し替える）
      this.turn = false; // スマホで、回転を左右のボタンにしているか
      this.span = 0.36; // 真ん中から、いっぱいに倒した所まで（スティックの幅を1とする）
      this.down = { l: null, r: null };
      this.src = matchMedia('(pointer:coarse)').matches ? 'touch' : 'kb';
      this.gp = null;
      this.btn = {};
      this.on = {};
      this.last = { lx: 0, ly: 0, rx: 0, ry: 0 };
      const code = (e) => e.code;
      addEventListener('keydown', (e) => {
        if (
          /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) &&
          e.target.type !== 'range' &&
          e.target.type !== 'checkbox' &&
          e.target.type !== 'radio'
        )
          return;
        if (!this.active) return;
        if (/^(Arrow|Space|Key[WASDCVRPHM]$|Enter|Escape|Bracket)/.test(code(e))) {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (/^(Enter|Space)$/.test(e.code) && e.target.tagName === 'BUTTON') return;
          e.preventDefault();
        }
        if (!e.repeat) {
          this.keys.add(code(e));
          this.on.key && this.on.key(code(e));
        }
      });
      addEventListener('keyup', (e) => this.keys.delete(code(e)));
      addEventListener('blur', () => {
        this.keys.clear();
        this.release();
      });
      addEventListener('gamepadconnected', () => this.on.pads && this.on.pads());
      addEventListener('gamepaddisconnected', () => this.on.pads && this.on.pads());
    }
    release() {
      for (const s of 'lr') {
        this.down[s] = null;
        this.touch[s + 'x'] = this.touch[s + 'y'] = 0;
      }
    }
    bind(el, s) {
      // 画面のスティック
      const mv = (e) => {
        const r = el.getBoundingClientRect(),
          R = r.width * this.span,
          x = (e.clientX - r.left - r.width / 2) / R,
          y = -(e.clientY - r.top - r.height / 2) / R;
        this.touch[s + 'x'] = clamp(x, -1, 1);
        this.touch[s + 'y'] = clamp(y, -1, 1);
        this.src = 'touch';
      };
      let finger = false; // 指で触れている（マウスは、触れている指の一覧に出ない）
      const rest = () => {
        this.down[s] = null;
        this.touch[s + 'x'] = this.touch[s + 'y'] = 0;
      };
      DS.letGo(el, () => finger && this.down[s] !== null && rest());
      el.addEventListener('pointerdown', (e) => {
        if (!this.active) return;
        e.preventDefault();
        finger = e.pointerType === 'touch';
        this.down[s] = e.pointerId;
        try {
          el.setPointerCapture(e.pointerId);
        } catch (_) {}
        mv(e);
      });
      el.addEventListener('pointermove', (e) => {
        if (this.down[s] === e.pointerId) mv(e);
      });
      const up = (e) => this.down[s] === e.pointerId && rest();
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
        el.addEventListener(k, up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      // これがないと、スティックを離した直後にボタンを押しても、1回目が効かないことがある
      el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    }
    pads() {
      try {
        return [...(navigator.getGamepads() || [])].filter(
          (p) => p && p.connected && p.axes.length >= 3,
        );
      } catch (e) {
        this.blocked = true;
        return [];
      }
    }
    poll() {
      const ps = this.pads();
      let p = ps.find((q) => q.index === this.gpi) || ps[0];
      for (const q of ps) {
        const prev = this.ax && this.ax[q.index];
        if (prev && q.axes.some((v, i) => Math.abs(v - prev[i]) > 0.12)) {
          p = q;
          this.gpi = q.index;
          if (this.gpSeen) this.src = 'gp';
        }
      }
      this.ax = this.ax || {};
      for (const q of ps) {
        if (!this.ax[q.index] || this.axT > 0.25) this.ax[q.index] = [...q.axes];
      }
      this.axT = (this.axT > 0.25 ? 0 : this.axT || 0) + 0.016;
      this.gpSeen = ps.length > 0;
      this.gp = p || null;
      if (!p && this.src === 'gp') this.src = 'kb';
      if (p) {
        const b = this.btn;
        p.buttons.forEach((k, i) => {
          const d = k.pressed;
          if (d && !b[i]) this.on.button && this.on.button(i);
          b[i] = d;
        });
      }
    }
    rc() {
      return this.gp && this.set.rc[this.gp.id];
    }
    read(dt) {
      // → 舵 {thr,yaw,pit,rol}（-1〜1）。this.last は画面に出すスティックの位置
      this.poll();
      const m = MAP[this.set.stick],
        K = this.keys,
        f = { thr: 0, yaw: 0, pit: 0, rol: 0 };
      const kd = (a, b) => (K.has(a) ? 1 : 0) - (K.has(b) ? 1 : 0),
        full = K.has('ShiftLeft') || K.has('ShiftRight');
      const want = {
        [m.ly]: kd('KeyW', 'KeyS'),
        [m.lx]: kd('KeyD', 'KeyA'),
        [m.ry]: kd('ArrowUp', 'ArrowDown'),
        [m.rx]: kd('ArrowRight', 'ArrowLeft'),
      };
      let any = false;
      // 短く押すと少しだけ、押し続けると大きく倒れる。Shift を足すといっぱいまで倒れる
      for (const k in want) {
        const w = want[k];
        if (w) any = true;
        this.held[k] = w && w === this.dir[k] ? this.held[k] + dt : 0;
        this.dir[k] = w;
        const t = w * (full ? 1 : 0.34 + 0.46 * clamp((this.held[k] - 0.25) / 1.1, 0, 1)),
          d = t - this.kb[k],
          v = (!w ? 5 : w * this.kb[k] < 0 ? 7 : full ? 4 : 2.4) * dt;
        this.kb[k] += clamp(d, -v, v);
      }
      if (any) this.src = 'kb';
      if (this.down.l !== null || this.down.r !== null) this.src = 'touch';
      if (this.src === 'gp' && this.gp) {
        const a = this.gp.axes,
          rc = this.rc(),
          db = (v) => {
            const d = rc ? 0.02 : 0.06;
            return Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);
          };
        if (rc)
          for (const k in f) {
            const [i, s, lo, hi, ce] = rc[k];
            const v = a[i] ?? 0,
              c = ce ?? 0;
            f[k] = clamp(db((s * (v - c)) / Math.max(0.2, s * (v - c) > 0 ? hi : lo)), -1, 1);
          }
        else {
          const h = { lx: db(a[0]), ly: db(-a[1]), rx: db(a[2] ?? 0), ry: db(-(a[3] ?? 0)) };
          for (const k in m) f[m[k]] = clamp(h[k], -1, 1);
        }
      } else if (this.finger) {
        for (const k in m) {
          const v = this.finger[k];
          f[m[k]] = Math.abs(v) < 0.06 ? 0 : (v - Math.sign(v) * 0.06) / 0.94;
        }
        // 親指で上下に動かすと左右にも少しずれる。機首が勝手に回らないよう、小さいほうの向きを弱める
        const o = Object.keys(m).find((k) => m[k] === 'yaw')[0] === 'l' ? m.ly : m.ry,
          y = f.yaw,
          q = f[o],
          cut = (a, b) =>
            (Math.sign(a) * Math.max(0, Math.abs(a) - 0.25 * Math.abs(b))) /
            (1 - 0.25 * Math.abs(b));
        f.yaw = cut(y, q);
        f[o] = cut(q, y);
      } else Object.assign(f, this.kb);
      const e = this.set.curve;
      for (const k in f) f[k] = DS.expo(f[k], k === 'thr' ? e * 0.5 : e);
      return f;
    }
    raw(f) {
      const m = MAP[this.set.stick],
        o = {},
        e = this.set.curve;
      for (const k in m) o[k] = DS.invExpo(f[m[k]], m[k] === 'thr' ? e * 0.5 : e);
      return o;
    } // 舵 → スティックの見た目の位置
    shown(f) {
      return this.finger || this.raw(f);
    } // 画面に描く白い丸の位置。タッチのときは指の位置そのもの
    ring(f) {
      const o = this.raw(f);
      if (this.finger)
        for (const k in o) o[k] = Math.abs(o[k]) < 0.02 ? 0 : o[k] * 0.94 + Math.sign(o[k]) * 0.06;
      return o;
    } // 黄色い輪（お手本）の位置
    // 指で動かしているスティックの位置（画面か、スマホ）。ほかの操作なら null
    get finger() {
      return { touch: this.touch, phone: this.phone }[this.src] || null;
    }
    // 操作の説明の言い方（DS.fillHow に渡す）
    get by() {
      return this.src === 'phone' ? (this.turn ? 'button' : '') : this.src;
    }
    get springless() {
      const r = this.src === 'gp' && this.rc();
      return !!(r && r.free);
    }
  };

  // 自動の操縦の間に、人がスティックを動かしたかを見る
  DS.Grab = class {
    constructor(input) {
      this.in = input;
      this.rest = null; // 始めたときの位置。ばねで戻らない送信機は、真ん中とは限らない
      this.src = null;
    }
    moved(dt) {
      const now = this.in.read(dt),
        src = this.in.src,
        idle = Object.values(now).every((v) => !v);
      // スマホをつないだだけ、切り離しただけで代わらないよう、触れていないものに替わったら覚え直す
      if (!this.rest || (src !== this.src && idle)) this.rest = now;
      this.src = src;
      return Object.keys(now).some((k) => Math.abs(now[k] - this.rest[k]) > 0.2);
    }
  };

  // 送信機の割り当て。1つずつ動かしてもらい、いちばん動いた軸を覚える
  DS.Assign = class {
    constructor(input, show, done) {
      this.in = input;
      this.show = show;
      this.done = done;
      this.steps = [
        ['thr', '上', 'スロットルをいちばん上まで動かして、そのまま止めてください'],
        ['yaw', '右', 'ラダー（機首の回転）を右いっぱいに倒してください'],
        ['pit', '前', 'エレベーター（前進）を前いっぱいに倒してください'],
        ['rol', '右', 'エルロン（左右の移動）を右いっぱいに倒してください'],
      ];
      this.i = -1;
      this.map = {};
      this.hold = 0;
      this.wait = 1;
      show(
        'すべてのスティックを真ん中（スロットルがばねで戻らない送信機は、いちばん下）にして、1秒待ってください',
      );
    }
    tick(dt) {
      const p = this.in.gp;
      if (!p) {
        this.show('コントローラーが見つかりません。USBでつないで、どれかのボタンを押してください');
        return;
      }
      const a = [...p.axes];
      if (this.i < 0) {
        if (this.b && a.some((v, k) => Math.abs(v - this.b[k]) > 0.04)) this.wait = 1;
        this.b = a;
        if ((this.wait -= dt) < 0) {
          this.i = 0;
          this.base = a;
          this.show(this.steps[0][2]);
        }
        return;
      }
      if (this.rest) {
        if (
          a.every(
            (v, k) =>
              Math.abs(v - this.base[k]) < 0.2 ||
              Object.values(this.map).some((m) => m[0] === k && m[5]),
          )
        ) {
          this.rest = 0;
          this.show(this.steps[this.i][2]);
        }
        return;
      }
      let k = -1,
        best = 0.45;
      a.forEach((v, i) => {
        if (Object.values(this.map).some((m) => m[0] === i)) return;
        const d = Math.abs(v - this.base[i]);
        if (d > best) {
          best = d;
          k = i;
        }
      });
      if (k < 0) {
        this.hold = 0;
        return;
      }
      this.hold = this.k === k && Math.abs(a[k] - (this.pv ?? 9)) < 0.03 ? this.hold + dt : 0;
      this.k = k;
      this.pv = a[k];
      if (this.hold > 0.5) {
        const fn = this.steps[this.i][0],
          s = Math.sign(a[k] - this.base[k]),
          low = fn === 'thr' && Math.abs(this.base[k]) > 0.6;
        const ce = low ? (this.base[k] + a[k]) / 2 : this.base[k],
          hi = Math.abs(a[k] - ce);
        this.map[fn] = [k, s, hi, hi, ce, low];
        if (low) this.map.free = true;
        this.hold = 0;
        this.i++;
        if (this.i >= 4) {
          const r = {};
          for (const q of ['thr', 'yaw', 'pit', 'rol']) r[q] = this.map[q].slice(0, 5);
          r.free = !!this.map.free;
          this.in.set.rc[p.id] = r;
          this.done(r);
        } else {
          this.rest = 1;
          this.show('覚えました。スティックを戻してください');
        }
      }
    }
  };
})();

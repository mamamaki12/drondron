// ドローン自律飛行。プログラム飛行（モーターの出力と調整を含む）と、カメラで物を見つける飛行。
// 飛行画面は shared/js/flight.js
{
  const KEY = 'drone-auto-1',
    OLD = 'drone-school-1'; // 2つのアプリに分ける前の保存先。いまは、操縦の練習のアプリだけが使う

  // はじめて開いたときは、分ける前に書いたプログラムと、機体・操縦の設定を写す。元の保存は変えない
  const load = () => {
    const own = localStorage.getItem(KEY);
    if (own) return JSON.parse(own);
    const old = JSON.parse(localStorage.getItem(OLD) || '{}'),
      keep =
        'stick craft build speed wind mode sky sound vol voice curve zoom q pip sub rc sel code codeBefore'.split(
          ' ',
        );
    return {
      ...Object.fromEntries(keep.filter((k) => k in old).map((k) => [k, old[k]])),
      assist: old.assist === 0 ? 0 : 1,
    };
  };

  // 飛んでいる間の記録。採点はしない
  class Flight {
    constructor(l, sim) {
      this.s = sim;
      this.p = { say: l.say, how: l.how };
      this.i = this.t = this.prog = 0;
      this.ev = [];
      this.over = null;
    }
    update(dt) {
      this.t += dt;
      this.ev.push(...this.s.events.splice(0));
    }
  }

  DS.flight(
    {
      key: KEY,
      load,
      set: { sel: 'prog' },
      list: DS.FLIGHTS,
      subs: { mot: 'モーター' },
      lead: 'プログラムやAIのカメラで、ドローンを飛ばします。',
    },
    (F) => {
      const { $, T, set, save, fit, lite, input, gl, cam, cam2 } = F,
        { clamp } = DS;

      // ---- プログラム飛行 ----
      let prog = null, // 実行中のプログラム
        grab = null, // 実行中に、人がスティックを動かしたかを見る
        was = null; // 前に飛んだときの { l, sim }
      const editor = new DS.Editor(set, save, {
        run: () => F.start(F.L, 'run'),
        stop: () => progEnd('プログラムを止めました'),
        resize: () => {
          if (!F.world) return;
          F.size();
          F.labels();
        },
      });
      const auto = {
        hand: true,
        again: () => F.start(F.L, 'run'),
        // 実行中にスティックを動かしたら、すぐ手動に代わる（実機の送信機と同じ）
        pre(dt) {
          if (grab.moved(dt)) progEnd('手動の操縦に代わりました');
        },
        sticks(dt) {
          F.run.p.aim = prog.vel || F.sim.direct || !prog.tg ? null : prog.tg;
          return prog.sticks(dt);
        },
      };
      function progStart() {
        editor.start();
        grab = new DS.Grab(input);
        prog = new DS.Program(set.code, F.sim);
        if (prog.over) return progEnd();
        F.auto = auto;
        if (!editor.docked) editor.open(false);
        F.labels();
      }
      // プログラムの終わり。飛んでいれば、そのまま手動の操縦に移る
      function progEnd(why) {
        const { sim, run } = F,
          p = prog,
          o = p.over || {},
          air = sim.armed && !sim.landed;
        prog = null;
        sim.release();
        const caught = F.release(),
          head = why ?? (o.error ? `${o.line}行目：${o.error}` : 'プログラムが終わりました');
        editor.end(p, head);
        Object.assign(run.p, {
          aim: null,
          say: head,
          how: air
            ? caught
              ? 'まだ飛んでいます。ここからは自分で操縦できます。'
              : 'まだ飛んでいます。スロットルを真ん中に合わせると、上下も操縦できます。'
            : o.error
              ? 'プログラムを直して、もう一度実行します。'
              : '',
          alert: !!o.error,
        });
        F.say();
        F.labels();
      }

      // ---- モーターの出力と調整 ----
      // モーターを1つずつ弱める画面
      const tune = () => {
        F.pause(true);
        $('pause').hidden = true;
        $('tune').hidden = false;
        tuneShow();
        $('tu-go').focus({ preventScroll: true });
      };
      const tuneShow = () =>
        DS.MOTORS.forEach((m, k) => {
          const v = Math.round(F.sim.eff[m.i] * 100);
          $('tu-' + k).value = v;
          $('tv-' + k).textContent = v ? v + '%' : '停止';
        });
      $('tu-m').innerHTML = DS.MOTORS.map(
        (m, k) =>
          `<label><span>${m.name}<b id="tv-${k}"></b></span><input type="range" id="tu-${k}" min="0" max="100" step="5" /></label>`,
      ).join('');
      $('tu-m').oninput = (e) => {
        F.sim.eff[DS.MOTORS[+e.target.id.slice(3)].i] = e.target.value / 100;
        tuneShow();
      };
      // 矢印キーは操縦に使うので、つまみの上では操縦に渡さない
      $('tu-m').onkeydown = (e) => e.key.startsWith('Arrow') && e.stopPropagation();
      $('tu-all').onclick = () => {
        F.sim.eff.fill(1);
        tuneShow();
      };
      $('tu-go').onclick = () => F.pause(false);
      $('mot').onclick = $('p-mot').onclick = tune;
      // 4つの出力。機体を上から見た並び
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
        const { sim } = F,
          o = sim.output;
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
      // ---- カメラで物を見つける ----
      const vision = new DS.Vision();
      let targets = null; // カメラで見つける的
      const v1 = new T.Vector3(),
        cam3 = new T.PerspectiveCamera(58, 4 / 3, 0.06, 2600),
        seeing = () => F.L.vision && F.st !== 'menu';
      // 見つける計算に渡す1枚を撮る。本番の画面を描く直前に隅へ描き、写し取ったあと上から描きつぶす
      function shoot(t) {
        if (!seeing()) return vision.clear();
        if (F.paused || !vision.due(t)) return;
        const { world, arrow, dpr } = F,
          c = gl.domElement,
          k = Math.min(1, c.width / DS.VISION_SIZE, c.height / (DS.VISION_SIZE * 0.75)),
          w = Math.floor(DS.VISION_SIZE * k),
          h = Math.floor(w * 0.75),
          off = Object.values(world.g).filter((o) => o.visible),
          a = arrow.visible;
        F.onboard(cam3, 4 / 3);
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
        const { W, H } = F,
          x = fit(seeC, W, H);
        x.clearRect(0, 0, W, H);
        seeOn = on;
        if (!on || !vision.shot) return;
        if (F.view === 'fpv') seeBoxes(x, cam, 0, 0, W, H, 14);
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
              : F.sim.armed
                ? '近づいたり、向きを変えたりしてみましょう。'
                : 'モーターを始動して、人や車に近づいてみましょう。';
        if ($('say').textContent !== s) $('say').textContent = s;
        if ($('how').textContent !== w) $('how').textContent = w;
      }
      // 飛行モードのボタンは、プログラム飛行では使わない。止めるボタンと、書く画面を開くボタンにする
      $('bm').onclick = () =>
        !F.L.prog ? F.nextMode() : prog ? progEnd('プログラムを止めました') : editor.open(true);

      // ---- スマホをコントローラーにする ----
      // プログラム飛行だけ、真ん中のボタンが違う。飛んでいる間は、押しまちがえて最初に戻らないよう「実行」を出さない
      const phone = DS.phonePad(F, {
        now: () =>
          prog && !F.paused && 'プログラムを実行中です。スティックを動かすと、手動に代わります',
        go() {
          const { sim } = F;
          if (!F.L.prog) return null;
          if (prog) return [['プログラムを止める', { act: 'stop' }]];
          if (sim.armed && !sim.landed && !sim.contact) return [];
          return [
            ['プログラムを実行', { act: 'run' }],
            [sim.armed ? 'モーター停止' : 'モーター始動', { act: 'arm' }],
          ];
        },
        act(name) {
          if (!F.L.prog) return;
          if (name === 'run' && !prog) F.start(F.L, 'run');
          else if (name === 'stop' && prog) progEnd('プログラムを止めました');
          else if (name === 'arm' && !prog) {
            if (!editor.docked) editor.open(false); // 狭い画面では、書く画面が飛行を隠している
            input.on.button(0);
          }
        },
      });

      return {
        run: (l, sim) => new Flight(l, sim),
        list() {
          $('rows').innerHTML = DS.FLIGHTS.map(
            (l) =>
              `<button class="row" data-id="${l.id}" aria-pressed="${l === F.sel}"><b>${l.name}</b></button>`,
          ).join('');
        },
        opts: (l) => [
          F.opt.stick(),
          F.opt.craft(l),
          F.seg(
            'assist',
            '目印',
            [
              [1, 'あり'],
              [0, 'なし'],
            ],
            '機首の向きの矢印と、機体の真下の印を出します。',
          ),
          F.opt.vol(),
          F.opt.speed(l),
          F.opt.wind(),
          F.opt.mode(l),
          F.opt.sky(),
        ],
        detail: (l) => ($('fly').textContent = l.prog ? 'プログラムを書く' : '飛ばす'),
        boxes: (l, boxes) => (l.vision ? boxes.concat(DS.targetBoxes()) : boxes),
        dock: () => (editor.docked ? $('code').offsetWidth : 0),
        reset: () => prog && progEnd(''),
        begin(l) {
          // 弱めたモーターは、プログラム飛行を続ける間だけ残す
          if (l.prog && was?.l === l) F.sim.eff = was.sim.eff;
          was = { l, sim: F.sim };
          vision.clear();
          if (l.vision) {
            vision.load();
            if (!targets) F.world.scene.add((targets = DS.buildTargets()));
          }
          if (targets) targets.visible = !!l.vision;
        },
        ready(l, how) {
          if (how === 'run') progStart();
          else if (l.prog) editor.open(true);
        },
        idle() {
          was = null;
          editor.open(false);
          vision.clear();
          if (targets) targets.visible = false;
        },
        each(dt) {
          if (!prog) return;
          prog.tick(dt);
          if (prog.over) progEnd();
        },
        paused: () => ($('tune').hidden = true),
        shoot,
        over3d: seeDraw,
        hud(dt) {
          if (F.L.vision) seeSay(dt);
          motDraw();
          if (!prog) return;
          editor.update(prog);
          const t = `${prog.line}行目：${(prog.lines[prog.line - 1] || '').trim()}`;
          if ($('say').textContent !== t) $('say').textContent = t;
        },
        labels() {
          const on = !!F.L.prog;
          $('mot').hidden = !on || (lite.matches && F.subOf() !== 'mot');
          $('p-mot').hidden = !on;
          $('card').classList.toggle('pg', on && !prog);
          if (!on) return;
          $('bm').textContent = prog ? '止める' : 'プログラム';
          $('bm').title = '';
          $('bm').disabled = false;
          $('bm').hidden = !prog && editor.docked;
          $('br').hidden = true;
        },
        dbg: { vision, phone },
      };
    },
  );
}

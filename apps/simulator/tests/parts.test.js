const test = require('node:test');
const assert = require('node:assert/strict');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/lessons.js');
require('../../../shared/public/js/parts.js');
const { flyLesson, check } = require('./fly.js');

const { DS } = globalThis;
const dt = 1 / 500;
const { MOTOR, PROP } = DS.PART_FIT;
const near = (value, expected, rate, name) =>
  assert.ok(Math.abs(value / expected - 1) <= rate, `${name}：${value}（公表値 ${expected}）`);

test('モーターとプロペラの計算が、メーカーの推力試験と合う', () => {
  let rows = 0;
  for (const [id, motor] of Object.entries(DS.PARTS.motor.items)) {
    for (const [prop, out, volt, amp, rpm, gram] of motor.test) {
      const p = PROP[prop];
      if (!p || !out || !rpm) continue; // 選べないプロペラの行と、公表が足りない行
      rows++;
      const m = MOTOR[id];
      const small = prop === 'gf3016'; // 3インチは、公表値どうしのばらつきが大きい
      const w = Math.sqrt(((gram / 1000) * DS.G) / p.kT);
      const current = (p.kQ * w * w) / m.kt + m.i0;
      const watt = current * (m.kt * w + m.R * current);
      near((w * 30) / Math.PI, rpm, small ? 0.1 : 0.05, `${id} ${prop} ${out}% の回転数`);
      near(
        watt,
        volt * amp,
        out < 100 ? 0.28 : small ? 0.25 : 0.15,
        `${id} ${prop} ${out}% の電力`,
      );
    }
  }
  assert.ok(rows > 50);
});

test('回転数の公表がない行も、全開の推力と電流が公表値と合う', () => {
  for (const [id, motor] of Object.entries(DS.PARTS.motor.items))
    for (const [prop, out, volt, amp, rpm, gram] of motor.test) {
      if (rpm || out !== 100) continue;
      const { kt, R, i0 } = MOTOR[id];
      const p = PROP[prop] || PROP.t5143s; // 一覧に無い5インチは、大きさの近い T5143S で比べる
      let w = 0;
      let current = 0;
      for (let i = 0; i < 500; i++) {
        current = (p.kQ * w * w) / kt + i0;
        w += ((volt - R * current) / kt - w) * 0.1;
      }
      near(((p.kT * w * w) / DS.G) * 1000, gram, 0.15, `${id} ${prop} の推力`);
      near(current, amp, PROP[prop] ? 0.1 : 0.3, `${id} ${prop} の電流`);
    }
});

test('プロペラの効率が、理論の上限（1）を超えない', () => {
  for (const [id, p] of Object.entries(PROP)) {
    const area = (Math.PI * p.D * p.D) / 4;
    const merit = p.kT ** 1.5 / Math.sqrt(2 * 1.225 * area) / p.kQ;
    assert.ok(merit > 0.4 && merit < 0.8, `${id}：${merit.toFixed(2)}`);
  }
});

test('X500 V2 の計算が、公表のホバリング約18分（5000mAh）から3割以内', () => {
  const { stat } = DS.assemble(DS.startSet('x500'));
  near(stat.minutes * (5000 / 5200), 18, 0.3, 'ホバリング時間');
});

test('組み方のサンプルは、警告なしで組めて、対象の教習に合格する', () => {
  assert.ok(DS.BUILDS.length >= 5);
  for (const { id, parts } of DS.BUILDS) {
    assert.deepEqual(DS.fixBuild(parts), parts, `${id}：部品のidが正しい`);
    const { err, warn, craft } = DS.setBuild(parts);
    assert.deepEqual([...err, ...warn], [], id);
    for (const lesson of DS.LESSONS.filter((l) => ['hover', 'wind', 'race'].includes(l.id)))
      if (!lesson.craft || craft.fpv)
        for (const seed of [1, 2]) check(flyLesson(lesson, 'custom', seed), `${lesson.id} ${id}`);
  }
});

test('どの部品にも、重さと公表値の出典がある', () => {
  for (const [key, kind] of Object.entries(DS.PARTS))
    for (const [id, part] of Object.entries(kind.items)) {
      if (id === 'none') continue; // 付けない
      assert.ok(part.m > 0, `${key} ${id} の重さ`);
      assert.match(part.src, /^https:/, `${key} ${id} の出典`);
    }
});

test('合わない部品の組み合わせには、理由を出す', () => {
  const five = DS.startSet('source5');
  const errorOf = (change) => DS.assemble({ ...five, ...change }).err.join();
  assert.equal(errorOf({}), '');
  assert.match(errorOf({ prop: 'hq7043' }), /入りません/);
  assert.match(errorOf({ prop: 't1045' }), /軸/);
  assert.match(errorOf({ esc: 'air20' }), /6S/);
  assert.match(errorOf({ frame: 'mark4_10', prop: 'hq1050' }), /重すぎます/);
  assert.match(errorOf({ motor: 'v3115_640' }), /取り付け穴/);
  assert.deepEqual(DS.fixBuild({ frame: 'なし', motor: 'constructor' }), five);
});

test('部品を替えると、合わなくなる部品も一緒に替わる', () => {
  const s500 = DS.startSet('s500');
  const next = DS.fitPart(s500, 'motor', 'v3115_640');
  assert.equal(next.motor, 'v3115_640');
  assert.equal(DS.PARTS.prop.items[next.prop].shaft, 'm5');
  assert.equal(DS.fitPart(DS.startSet('mark4_5'), 'prop', 'hq7043'), null);
  for (const frame of Object.keys(DS.PARTS.frame.items)) {
    const build = DS.startSet(frame);
    for (const key of DS.PART_KEYS)
      for (const id of Object.keys(DS.PARTS[key].items)) {
        const to = DS.fitPart(build, key, id);
        if (!to) continue;
        assert.equal(to[key], id);
        assert.ok(DS.assemble(to).ok, `${frame} ${key} ${id}`);
        if (key !== 'frame') assert.equal(to.frame, frame);
      }
  }
});

test('ボディの部品は、重さ・傾きにくさ・空気抵抗に効く', () => {
  const plain = DS.assemble(DS.startSet('f450'));
  for (const change of [{ guard: 'f450wide' }, { leg: 'cf200' }, { cover: 'tl2852' }]) {
    const [[key, id]] = Object.entries(change);
    const { ok, craft, stat } = DS.assemble({ ...DS.startSet('f450'), ...change });
    assert.ok(ok, id);
    near(craft.mass - plain.craft.mass, DS.PARTS[key].items[id].m / 1000, 1e-6, `${id} の重さ`);
    assert.ok(craft.I[0] > plain.craft.I[0] && craft.dq > plain.craft.dq, id);
    assert.ok(stat.minutes < plain.stat.minutes, id);
  }
  // 付かないものは止め、プロペラやフレームを替えたら外す
  const five = { ...DS.startSet('mark4_5'), guard: 'hk5' };
  assert.ok(DS.assemble(five).ok);
  assert.match(DS.assemble({ ...five, guard: 'f450slim' }).err.join(), /フレームの形/);
  assert.equal(DS.fitPart(five, 'frame', 'mark4_7').guard, 'none');
  assert.equal(DS.fitPart(five, 'guard', 'stan3'), null);
  // 前の版で保存した組み合わせには、ボディの部品が無い
  const { guard, leg, cover, ...old } = DS.startSet('x500');
  assert.deepEqual(DS.fixBuild(old), { ...old, guard: 'none', leg: 'none', cover: 'none' });
});

test('ボディの部品を付けても、お手本が教習に合格する', () => {
  for (const [frame, change] of [
    ['martian3', { guard: 'stan3' }],
    ['mark4_5', { guard: 'hk5', leg: 'tpu43' }],
    ['f450', { guard: 'f450wide', leg: 'cf200', cover: 'tl2852' }],
  ]) {
    const { craft } = DS.setBuild({ ...DS.startSet(frame), ...change });
    for (const lesson of DS.LESSONS.filter((l) => ['hover', 'wind', 'race'].includes(l.id)))
      if (!lesson.craft || craft.fpv)
        check(flyLesson(lesson, 'custom', 1), `${lesson.id} ${frame}`);
  }
});

for (const frame of Object.keys(DS.PARTS.frame.items)) {
  const build = DS.startSet(frame);

  test(`${frame}：出発点の組み合わせに、警告が出ない`, () => {
    const { err, warn } = DS.assemble(build);
    assert.deepEqual([...err, ...warn], []);
  });

  test(`${frame}：飛行中の電流と電圧が、つり合いの計算と合う`, () => {
    const { stat } = DS.setBuild(build);
    const sim = new DS.Sim('custom', {});
    const memory = {};
    sim.arm();
    for (let i = 0; i < 20 / dt; i++)
      sim.step(dt, DS.coach(sim, { x: 0, y: 4, z: 0, yaw: 0 }, memory, dt));
    const want = DS.draw(sim.c.ph, sim.soc, (stat.mass * DS.G) / 4);
    near(sim.amp, want.A, 0.1, 'ホバリングの電流');
    near(sim.vb, want.V, 0.02, 'ホバリングの電圧');
  });

  for (const mode of ['GPS', 'ATTI', 'ANGLE', 'ACRO']) {
    test(`${frame}・${mode}：風の中でホバリング、移動、着陸ができる`, () => {
      DS.setBuild(build);
      const sim = new DS.Sim('custom', { wind: mode === 'GPS' ? 4 : 2, windDir: 1 });
      const memory = {};
      const fly = (seconds, target) => {
        for (let i = 0; i < seconds / dt; i++) sim.step(dt, DS.coach(sim, target, memory, dt));
      };
      sim.mode = mode;
      sim.speed = 'N';
      sim.arm();
      fly(35, { x: 0, y: 2, z: 0, yaw: 0, v: 2 });
      assert.ok(Math.hypot(sim.p[0], sim.p[2]) < 0.4, 'ホバリングのずれ');
      fly(12, { x: 6, y: 3, z: -4, yaw: 1.5, v: 3 });
      const miss = Math.hypot(sim.p[0] - 6, sim.p[1] - 3 - sim.c.foot[1], sim.p[2] + 4);
      assert.ok(miss < 0.5, `目標とのずれ ${miss.toFixed(2)}m`);
      fly(20, { x: 6, y: 0, z: -4, yaw: 1.5, v: 2, land: true });
      assert.ok(!sim.crashed && sim.agl < 0.1, `着陸後の高さ ${sim.agl.toFixed(2)}m`);
    });
  }
}

// 組んだ機体でも、教習をお手本どおりに飛べる
test('お手本が、組んだ機体で全教習に合格する', () => {
  for (const frame of Object.keys(DS.PARTS.frame.items)) {
    const { craft } = DS.setBuild(DS.startSet(frame));
    for (const lesson of DS.LESSONS.filter((l) => !l.free && (!l.craft || craft.fpv)))
      check(flyLesson(lesson, 'custom', 1), `${lesson.id} ${frame}`);
  }
});

test('性能の目安が、シミュレーターで飛ばした結果と合う', () => {
  for (const id of ['mini', 'race', 'hover']) {
    const r = DS.assemble(DS.BUILDS.find((b) => b.id === id).parts);
    const { tilt, top } = DS.feel(r);
    DS.CRAFTS.custom = r.craft;
    const sim = new DS.Sim('custom', { wind: 0, gust: 0, seed: 1, h: () => -1e6 });
    // 最高速度：つり合う傾きのまま、全開で飛ばし続ける
    const angle = Math.atan(((r.craft.dl + r.craft.dq * top) * top) / (r.craft.mass * 9.81));
    const speed = (v) => {
      sim.arm();
      sim.landed = false;
      sim.p = [0, 5000, 0];
      sim.v = [0, 0, -v];
      for (let i = 0; i < 20 / dt; i++) {
        sim.q = [-Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
        sim.w = [0, 0, 0];
        sim.soc = 1;
        sim.mode = 'ACRO';
        sim.step(dt, { thr: 1, yaw: 0, pit: 0, rol: 0 });
      }
      return Math.hypot(sim.v[0], sim.v[2]);
    };
    near(speed(top * 0.8), top, 0.08, `${id} の最高速度`);
    assert.ok(tilt > 0.05 && tilt < 0.2, `${id} の傾く時間：${tilt}`);
  }
  // 空気抵抗が大きいと最高速度が落ち、傾きにくい（慣性が大きい）と反応が遅れる
  const { craft } = DS.assemble(DS.startSet('x500'));
  const base = DS.feel({ craft });
  assert.ok(DS.feel({ craft: { ...craft, dq: craft.dq * 1.3 } }).top < base.top);
  assert.ok(DS.feel({ craft: { ...craft, I: craft.I.map((v) => v * 1.3) } }).tilt > base.tilt);
});

const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/js/physics.js');
require('../public/js/lessons.js');
require('../public/js/parts.js');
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
      if (!p) continue; // 選べないプロペラの行は、モーターの抵抗を求めるときだけ使う
      rows++;
      const m = MOTOR[id];
      const w = Math.sqrt(((gram / 1000) * DS.G) / p.kT);
      const current = (p.kQ * w * w) / m.kt + m.i0;
      const watt = current * (m.kt * w + m.R * current);
      near((w * 30) / Math.PI, rpm, 0.05, `${id} ${prop} ${out}% の回転数`);
      near(watt, volt * amp, out === 100 ? 0.08 : 0.25, `${id} ${prop} ${out}% の電力`);
    }
  }
  assert.ok(rows > 20);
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
      if (key === 'cam' && id === 'none') continue;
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
  assert.deepEqual(DS.fixBuild({ frame: 'なし', motor: 'constructor' }), five);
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

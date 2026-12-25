const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/lessons.js');
require('../../../shared/public/js/phone.js');
// input.js は画面のページで動く。使う分だけをまねる
globalThis.window ??= globalThis;
globalThis.matchMedia ??= () => ({ matches: false });
globalThis.addEventListener ??= () => {};
require('../../../shared/public/js/input.js');

const { DS } = globalThis;
const P = DS.phone;
const dt = 1 / 500;

test('教習の説明に、回転ボタンを「倒す」ような言い方が残っていない', () => {
  const say = (t) => DS.fillHow(t, 2, 'button');
  // tip は一覧の説明で、いつもスティックの言い方
  const text = readFileSync(join(__dirname, '../public/js/lessons.js'), 'utf8');
  for (const [, t] of text
    .replace(/^ *tip: .*$/gm, '')
    .matchAll(/['`]([^'`\n]*\{[Yy]\}[^'`\n]*)['`]/g))
    assert.doesNotMatch(say(t), /回転ボタン[^。、]*(倒|入れ)/, say(t));
});

// 人がスマホで飛ばすまね：お手本より遅れて動かし（lag は1回0.02秒）、回転は左右のボタンを押すか離すかだけ。
// 左の親指は1本なので、回転のボタンを押している間は、上昇・下降のスティックに触れない
function flyByPhone(lesson, seed, lag) {
  const craft = lesson.craft || 'cam';
  const sim = new DS.Sim(craft, { wind: lesson.wind || 0, windDir: seed * 2.1, seed });
  const start = lesson.start || { x: 0, z: 0, yaw: 0 };
  sim.mode = lesson.mode;
  sim.speed = lesson.speed || 'C';
  sim.hoverCenter = true;
  sim.reset(start.x, start.z, start.yaw);
  const input = new DS.Input({ stick: 2, curve: 0.2, rc: {} });
  input.src = 'phone';
  const run = new DS.Run(lesson, sim, seed);
  const memory = {};
  const turn = new P.Turn();
  const past = [];
  let dir = 0;
  while (!run.over && run.t < (lesson.limit || 600) + 5) {
    if (!sim.armed && sim.landed && run.i === 0 && run.t > 0.5) sim.arm();
    const target = run.p.guide(run);
    let sticks;
    for (let i = 0; i < 10; i++) {
      if (i === 0) {
        past.push(input.raw(DS.coach(sim, target, memory, 0.02)));
        const want = past.length > lag ? past.shift() : P.ZERO;
        // 回す向きは、押した強さの平均がお手本に近づくように、押したり離したりする
        const miss = want.lx - turn.v;
        if (dir === 0 && Math.abs(want.lx) > 0.12 && want.lx * miss > 0) dir = Math.sign(want.lx);
        else if (dir && (want.lx * dir < 0.05 || turn.v * dir > want.lx * dir + 0.12)) dir = 0;
        input.phone = { ...want, lx: turn.tick(0.02, dir), ly: dir ? 0 : want.ly };
        sticks = target.off ? { thr: 0, yaw: 0, pit: 0, rol: 0 } : input.read(0.02);
      }
      sim.step(dt, sticks);
    }
    run.update(0.02);
    run.ev.length = 0;
  }
  return run.over || { why: '時間内に終わらない' };
}

for (const lesson of DS.LESSONS.filter((l) => !l.free))
  test(`回転がボタンでも合格できる：${lesson.id}`, () => {
    // レースは速いので、0.2秒遅れるとスティックで回しても間に合わない。0.1秒で確かめる
    for (const seed of [1, 2, 3]) {
      const r = flyByPhone(lesson, seed, lesson.race ? 5 : 10);
      assert.ok(r.pass, `風${seed}：${r.why || r.pts + '点'}`);
    }
  });

test('読んだQRコードがコントローラーの画面のときだけ、鍵を取り出す', () => {
  const key = '0123456789abcdef'.repeat(2);
  assert.equal(P.keyFrom(`https://mamamaki12.github.io/drondron/phone.html#${key}`), key);
  assert.equal(P.keyFrom(`http://192.168.0.2:3000/auto/phone.html#${key}`), key);
  assert.equal(P.keyFrom(`https://example.com/#${key}`), null);
  assert.equal(P.keyFrom(`javascript:alert(1)//phone.html#${key}`), null);
  assert.equal(P.keyFrom(`https://example.com/phone.html#${key}0`), null);
});

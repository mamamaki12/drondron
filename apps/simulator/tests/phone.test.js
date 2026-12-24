const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/lessons.js');
require('../public/js/phone.js');
// input.js は画面のページで動く。使う分だけをまねる
globalThis.window ??= globalThis;
globalThis.matchMedia ??= () => ({ matches: false });
globalThis.addEventListener ??= () => {};
require('../../../shared/public/js/input.js');

const { DS } = globalThis;
const P = DS.phone;
const dt = 1 / 500;
const packet = (o) => P.unpack(P.pack({ seq: 1, time: 0, rtt: 0, touch: true, axes: {}, ...o }));

test('スティックの1通を、送って読み戻せる', () => {
  const axes = { lx: -1, ly: 0.5, rx: 0, ry: 1 };
  const p = packet({ seq: 7, time: 123456, rtt: 12.3, axes });
  assert.deepEqual([p.seq, p.time, p.rtt, p.touch], [7, 123456, 12.3, true]);
  for (const k in axes) assert.ok(Math.abs(p.axes[k] - axes[k]) < 1e-4, k);
  for (const bad of ['文字', new ArrayBuffer(3), new ArrayBuffer(20)])
    assert.equal(P.unpack(bad), null);
});

test('追い越されて遅れて届いた操作は使わない', () => {
  const box = new P.Inbox(0);
  assert.ok(box.push(packet({ seq: 5, axes: { ly: 1 } }), 10));
  assert.ok(!box.push(packet({ seq: 4, axes: { ly: -1 } }), 11));
  assert.ok(!box.push(packet({ seq: 5, axes: { ly: -1 } }), 12));
  assert.equal(box.axes(13).ly, 1);
  // 番号が一周しても続けて読める
  const long = new P.Inbox(0);
  assert.ok(long.push(packet({ seq: 0xffffffff }), 1));
  assert.ok(long.push(packet({ seq: 0 }), 2));
});

test('操作が途切れたら、スティックを真ん中に戻し、切れたと知らせる', () => {
  const box = new P.Inbox(0);
  box.push(packet({ axes: { ry: 1 } }), 100);
  assert.equal(box.axes(100 + P.WEAK).ry, 1);
  assert.equal(box.axes(101 + P.WEAK).ry, 0);
  assert.equal(box.state(101 + P.WEAK), 'weak');
  assert.equal(box.state(101 + P.LOST), 'lost');
  // スマホの画面が閉じたと知らせが来たら、待たずに戻す
  box.push(packet({ seq: 2, axes: { ry: 1 } }), 5000);
  box.away = true;
  assert.equal(box.state(5001), 'lost');
  assert.equal(box.axes(5001).ry, 0);
});

test('中継での名前から鍵は分からず、鍵ごとに違う', async () => {
  const [a, b] = [P.random(16), P.random(16)];
  const [x, y, again] = await Promise.all([a, b, a].map(P.names));
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(x.pc, y.pc);
  assert.deepEqual(x, again);
  assert.ok(!x.pc.includes(a.slice(0, 8)) && !x.token.includes(a.slice(0, 8)));
});

test('phone.html が読み込むファイルと、pad.js が使う id がそろっている', () => {
  const dir = join(__dirname, '../public');
  const html = readFileSync(join(dir, 'phone.html'), 'utf8');
  for (const [, file] of html.matchAll(/(?:src|href)="([^"]+)"/g))
    assert.ok(existsSync(join(dir, file)), file);
  for (const [, id] of readFileSync(join(dir, 'js/pad.js'), 'utf8').matchAll(/\$\('([\w-]+)'\)/g))
    assert.ok(html.includes(`id="${id}"`), id);
});

test('スマホの操作は、画面のスティックと同じ効き方になる', () => {
  const input = new DS.Input({ stick: 2, curve: 0.2, rc: {} });
  const axes = { lx: 0, ly: 0.8, rx: -0.5, ry: 0.3 };
  input.touch = axes;
  input.src = 'touch';
  const want = input.read(0.016);
  input.touch = { ...P.ZERO };
  input.phone = axes;
  input.src = 'phone';
  assert.deepEqual(input.read(0.016), want);
  assert.deepEqual(input.shown(want), axes);
  // キーを押したら、キーボードに代わる
  input.keys.add('KeyW');
  input.read(0.016);
  assert.equal(input.src, 'kb');
});

test('回転がボタンのとき、説明もボタンを押す言い方になる', () => {
  const say = (t) => DS.fillHow(t, 2, 'button');
  assert.equal(say('{y}を左へ倒して戻します'), '左の回転ボタンを押して戻します');
  assert.equal(
    say('{r}を右へ、{y}を左へ。両方を一定に保ちます。'),
    '右スティックを右へ、左の回転ボタンも押します。両方を一定に保ちます。',
  );
  assert.equal(say('{Y}を一定の倒し量のまま保ち、'), '回転ボタンを押し続け、');
  assert.equal(say('{T}で上がります'), '左スティックの上下で上がります');
  assert.match(DS.fillHow('{Y}で回る', 2, 'kb'), /A・Dキー/);
  // 飛行中の説明に、「回転ボタンを倒す」のような言い方が残っていない（tip は一覧の説明で、いつもスティックの言い方）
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

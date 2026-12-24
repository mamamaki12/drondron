const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/js/physics.js');
require('../public/js/phone.js');
// input.js は画面のページで動く。使う分だけをまねる
globalThis.window ??= globalThis;
globalThis.matchMedia ??= () => ({ matches: false });
globalThis.addEventListener ??= () => {};
require('../public/js/input.js');

const { DS } = globalThis;
const P = DS.phone;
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
});

// 自動の操縦（プログラムの実行など）の間のスマホ。src は、始めたときに使っていたもの
const grab = (src) => {
  const input = new DS.Input({ stick: 2, curve: 0.2, rc: {} });
  input.src = src;
  const g = new DS.Grab(input);
  assert.ok(!g.moved(0.016));
  return { input, moved: () => g.moved(0.016) };
};

test('自動の操縦は、スマホのスティックか回転ボタンを動かしたときだけ手動に代わる', () => {
  for (const axes of [{ ly: 0.5 }, { ry: -0.5 }, { lx: 0.6 }]) {
    const { input, moved } = grab('phone');
    for (let i = 0; i < 100; i++) assert.ok(!moved());
    input.phone = { ...P.ZERO, ry: 0.08 }; // 触れたときの小さなずれ
    assert.ok(!moved());
    input.phone = { ...P.ZERO, ...axes };
    assert.ok(moved(), JSON.stringify(axes));
  }
});

test('自動の操縦の間にスマホをつないだり切ったりしても、それだけでは手動に代わらない', () => {
  const { input, moved } = grab('kb');
  input.src = 'phone';
  assert.ok(!moved());
  input.phone = { ...P.ZERO };
  assert.ok(!moved());
  input.src = 'kb';
  assert.ok(!moved());
  // つないだあとに動かせば代わる
  input.src = 'phone';
  assert.ok(!moved());
  input.phone = { ...P.ZERO, ly: 0.7 };
  assert.ok(moved());
});

test('スロットルが下で止まる送信機で始めたあと、スマホをつないでも手動に代わらない', () => {
  const input = new DS.Input({ stick: 2, curve: 0, rc: {} });
  input.src = 'gp';
  const pad = { id: 'x', index: 0, connected: true, axes: [0, 1, 0, 0], buttons: [] };
  input.pads = () => [pad];
  const g = new DS.Grab(input);
  assert.ok(!g.moved(0.016));
  assert.ok(input.read(0.016).thr < -0.9);
  input.src = 'phone';
  assert.ok(!g.moved(0.016));
});

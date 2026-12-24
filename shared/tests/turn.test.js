// 最初の画面と部品を選ぶ画面で、なぞったときに機体が同じ向きへ回ることを確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');

const read = (name) => readFileSync(join(__dirname, '../public/js', name), 'utf8');

// 画面の部品の代わり。登録された処理を、あとから呼べるようにする
const els = {};
const el = (id) =>
  (els[id] ??= {
    on: {},
    addEventListener(name, f) {
      this.on[name] = f;
    },
    setPointerCapture() {},
  });
const box = {
  THREE: {},
  document: { getElementById: el },
  matchMedia: () => ({ matches: false }),
};
box.window = box;
createContext(box);
for (const name of ['physics.js', 'parts.js', 'build.js', 'garage.js'])
  runInContext(read(name), box, { filename: name });
const { DS } = box;

const open = () => Object.assign(new DS.Garage({}, {}), { yaw: 0.62, pitch: 0.5, zoom: 1 });
const send = (name, x, y, pointerId = 1) =>
  els['g-view'].on[name]({ pointerId, clientX: x, clientY: y });
const drag = (dx, dy) => {
  const g = open();
  send('pointerdown', 100, 100);
  send('pointermove', 100 + dx, 100 + dy);
  send('pointerup', 100 + dx, 100 + dy);
  return g;
};

test('部品を選ぶ画面は、なぞった向きに機体の手前が動く', () => {
  assert.ok(drag(50, 0).yaw > 0.62);
  assert.ok(drag(-50, 0).yaw < 0.62);
  assert.ok(drag(0, 50).pitch > 0.5);
  assert.ok(drag(0, -50).pitch < 0.5);
});

test('部品を選ぶ画面の回り方は、最初の画面と同じ計算を使う', () => {
  for (const [dx, dy] of [
    [50, 0],
    [-30, 20],
    [10, -400],
  ]) {
    const g = drag(dx, dy);
    assert.deepEqual([g.yaw, g.pitch], [...DS.dragTurn(0.62, 0.5, dx, dy)]);
  }
  assert.match(
    read('flight.js'),
    /\[orbit\.az, orbit\.el\] = DS\.dragTurn\(orbit\.az, orbit\.el, dx, dy\)/,
  );
});

test('2本の指では回さずに、近づけたり離したりする', () => {
  const g = open();
  send('pointerdown', 100, 100, 1);
  send('pointerdown', 200, 100, 2);
  send('pointermove', 250, 100, 2);
  assert.deepEqual([g.yaw, g.pitch], [0.62, 0.5]);
  assert.ok(g.zoom < 1);
});

test('なぞったあとでも、上・横・下のボタンは決まった向きを指す', () => {
  const g = drag(80, 30);
  const press = (turn) => els['g-turn'].onclick({ target: { dataset: { turn } } });
  press('top');
  assert.deepEqual([...g.to], [0.5, 1.5]);
  press('side');
  assert.deepEqual([...g.to], [Math.PI / 2, 0.03]);
  press('under');
  assert.deepEqual([...g.to], [0.5, -1.5]);
  press('auto');
  assert.equal(g.to, null);
  assert.equal(g.held, false);
});

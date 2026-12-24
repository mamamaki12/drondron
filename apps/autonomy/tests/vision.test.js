const test = require('node:test');
const assert = require('node:assert/strict');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/targets.js');
require('../public/js/vision.js');

const { DS } = globalThis;
const cells = 52 * 52 + 26 * 26 + 13 * 13;

// モデルの出力と同じ形に、枠を1つ書き込む（いちばん粗い 13×13 のマス）
function put(out, gx, gy, { k, p, w, h }) {
  const i = (52 * 52 + 26 * 26 + gy * 13 + gx) * 85;
  out.set([0.5, 0.5, Math.log(w / 32), Math.log(h / 32), 1], i);
  out[i + 5 + k] = p;
}

test('モデルの出力を、映像の中の枠に直す', () => {
  const out = new Float32Array(cells * 85);
  put(out, 3, 4, { k: 0, p: 0.9, w: 40, h: 100 });
  const [f, ...rest] = DS.visionDecode(out);
  assert.equal(rest.length, 0);
  assert.equal(DS.VISION_NAMES[f.k], '人');
  for (const [key, want] of Object.entries({ p: 0.9, x: 92, y: 94, w: 40, h: 100 }))
    assert.ok(Math.abs(f[key] - want) < 0.01, `${key}：${f[key]}`);
});

test('同じ物に重なった枠は1つにし、離れた物と確からしさの低い物は分ける', () => {
  const out = new Float32Array(cells * 85);
  put(out, 3, 4, { k: 2, p: 0.8, w: 160, h: 90 });
  put(out, 4, 4, { k: 7, p: 0.6, w: 160, h: 90 }); // 同じ車をトラックとも見た
  put(out, 10, 4, { k: 0, p: 0.7, w: 40, h: 90 });
  put(out, 10, 10, { k: 0, p: 0.3, w: 40, h: 90 });
  const found = DS.visionDecode(out);
  assert.deepEqual(
    found.map((f) => DS.VISION_NAMES[f.k]),
    ['車', '人'],
  );
  assert.equal(DS.visionSummary(found), '人 1　車 1');
});

test('種類の名前が80個そろっている', () => {
  assert.equal(new Set(DS.VISION_NAMES).size, 80);
});

test('的には当たり判定があり、離陸する場所をふさがない', () => {
  const boxes = DS.targetBoxes();
  for (const o of DS.TARGETS) {
    const near = boxes.filter((b) => Math.hypot(b.x - o.x, b.z - o.z) < 2.5);
    assert.ok(near.length, `${o.kind} の当たり判定がない`);
  }
  for (const b of boxes) assert.ok(Math.hypot(b.x, b.z) > 8, `${b.name} が近すぎる`);
});

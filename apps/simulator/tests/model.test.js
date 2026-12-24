// 機体の3Dモデルで、線の両端が相手の部品に触れ、線どうしが重ならないことを確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInThisContext } = require('node:vm');

const js = join(__dirname, '../public/js');
const load = (name) => runInThisContext(readFileSync(join(js, name), 'utf8'), { filename: name });

// 絵を描く処理は形に関係しないので、何もしない画布で済ませる
const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
const pen = new Proxy(function () {}, {
  get: (_, key) =>
    key === 'createImageData'
      ? pixels
      : key === 'getImageData'
        ? (x, y, w, h) => pixels(w, h)
        : key === 'measureText'
          ? () => ({ width: 10 })
          : key === Symbol.toPrimitive
            ? () => 0
            : pen,
  apply: () => pen,
  set: () => true,
});
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.document = {
  createElement: () => ({ style: {}, getContext: () => pen, addEventListener() {} }),
  getElementById: () => null,
  addEventListener() {},
};
for (const name of [
  'three.min.js',
  'physics.js',
  'parts.js',
  'lessons.js',
  'world.js',
  'drones.js',
])
  load(name);
load('model.js');
load('build.js');

const { DS, THREE: T } = globalThis;
const near = 0.05; // 触れているとみなすすき間（mm）

// 部品を置くとき（applyMatrix4）の位置を写し取る。形はミリメートル
let solids;
const place = T.BufferGeometry.prototype.applyMatrix4;
T.BufferGeometry.prototype.applyMatrix4 = function (m) {
  const out = place.call(this, m);
  if (solids && this.index) {
    const s = { p: this.attributes.position.array, ix: this.index.array, ends: null };
    if (this.type === 'TubeGeometry') {
      s.mid = this.parameters.path.getSpacedPoints(100).map((p) => p.applyMatrix4(m));
      s.ends = [s.mid[0], s.mid[100]];
    }
    s.r = this.parameters?.radius;
    solids.push(s);
  }
  return out;
};

const tri = new T.Triangle(),
  hit = new T.Vector3();
// 点から立体の表面までの距離。立体の中なら0
function reach(s, at, limit) {
  if (!s.box) s.box = new T.Box3().setFromArray(s.p);
  if (s.box.distanceToPoint(at) > limit) return Infinity;
  const inside = s.box.containsPoint(at);
  let best = Infinity,
    turn = 0;
  for (let i = 0; i < s.ix.length; i += 3) {
    tri.a.fromArray(s.p, s.ix[i] * 3);
    tri.b.fromArray(s.p, s.ix[i + 1] * 3);
    tri.c.fromArray(s.p, s.ix[i + 2] * 3);
    best = Math.min(best, tri.closestPointToPoint(at, hit).distanceTo(at));
    if (inside) {
      // 点を囲む立体角の合計で、中か外かを決める
      const a = tri.a.sub(at),
        b = tri.b.sub(at),
        c = tri.c.sub(at),
        [x, y, z] = [a.length(), b.length(), c.length()];
      turn += Math.atan2(
        hit.crossVectors(b, c).dot(a),
        x * y * z + a.dot(b) * z + b.dot(c) * x + c.dot(a) * y,
      );
    }
  }
  return Math.abs(turn) > Math.PI ? 0 : best;
}

// 線どうしが重なっているところ。束ねて並べる細い線（モーターの3本、電池の充電用）どうしは見ない
const crossed = (wires) =>
  wires.flatMap((a, i) =>
    wires
      .slice(i + 1)
      .filter(
        (b) => a.r + b.r > 1.7 && a.mid.some((p) => b.mid.some((q) => p.distanceTo(q) < a.r + b.r)),
      )
      .map((b) => [a.ends[0], b.ends[0]].map((p) => p.toArray().map((v) => +v.toFixed(1)))),
  );

// 線の端のうち、どの部品にも触れていないもの
function loose(parts) {
  DS.setBuild(parts);
  solids = [];
  DS.dropDrone(DS.buildDrone('custom'));
  const all = solids,
    body = all.filter((s) => !s.ends),
    wires = all.filter((s) => s.ends);
  solids = null;
  const bad = [];
  for (const w of wires)
    for (const end of w.ends)
      if (!body.some((s) => reach(s, end, w.r + near) <= w.r + near))
        bad.push(end.toArray().map((v) => +v.toFixed(1)));
  return { wires: wires.length, bad, cross: crossed(wires) };
}

test('線の両端が相手の部品に触れ、線どうしが重ならない', () => {
  const builds = new Map();
  // 形が同じになる組み合わせは、1回だけ調べる
  const shape = (b) => {
    const get = (kind) => DS.PARTS[kind].items[b[kind]];
    const { st, shaft } = get('motor'),
      { arm, hole } = get('esc'),
      { gps, hole: h } = get('fc'),
      { m } = get('cam');
    return JSON.stringify([
      b.frame,
      [st, shaft, DS.holeOf(get('motor'))],
      get('battery').box,
      [!!arm, hole],
      [!!gps, h],
      [m > 15, !!m],
      [b.prop, b.rx, b.guard, b.leg, b.cover],
    ]);
  };
  const add = (parts) => builds.has(shape(parts)) || builds.set(shape(parts), parts);
  for (const frame of Object.keys(DS.PARTS.frame.items)) {
    const base = DS.startSet(frame);
    add(base);
    // 線の通り道を変える部品を、1つずつ替える
    for (const kind of ['battery', 'esc', 'fc', 'cam', 'motor'])
      for (const id of Object.keys(DS.PARTS[kind].items)) {
        const next = DS.fitPart(base, kind, id);
        if (next?.[kind] === id) add(next);
      }
  }
  assert.ok(builds.size > 100);
  if (process.env.SHOW) console.log(builds.size);
  for (const parts of builds.values()) {
    const key = Object.values(parts).join(' ');
    const { wires, bad, cross } = loose(parts);
    assert.ok(wires > 5, key);
    assert.deepEqual(bad, [], `宙で終わる線の端（mm）：${key}`);
    assert.deepEqual(cross, [], `重なっている線の始まり（mm）：${key}`);
  }
});

test('途切れた線を見つけられる', () => {
  const add = T.CatmullRomCurve3;
  // すべての線を20mm上へずらすと、端が部品から離れる
  T.CatmullRomCurve3 = class extends add {
    constructor(points, ...rest) {
      super(
        points.map((p) => p.clone().setY(p.y + 20)),
        ...rest,
      );
    }
  };
  try {
    assert.ok(loose(DS.startSet('f450')).bad.length > 0);
  } finally {
    T.CatmullRomCurve3 = add;
  }
});

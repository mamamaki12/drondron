const test = require('node:test');
const assert = require('node:assert/strict');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');

const { DS } = globalThis;
const t = DS.TOWER;

// 高さ y でやぐらの外から反対側まで、まっすぐ通したときの結果
function cross(craft, x, y) {
  const sim = new DS.Sim(craft, { bars: DS.towerBars() });
  sim.reset(x, t.z + 3, 0);
  sim.p[1] = y;
  for (let z = t.z + 3; z > t.z - 3; z -= 0.005) {
    sim.p = [x, y, z];
    sim.v = [0, 0, -2.5];
    sim.obstacles();
    if (sim.crashed || Math.abs(sim.p[2] - z) > 1e-9) return false;
  }
  return true;
}

test('火の見やぐら：枠の間はくぐれる', () => {
  // 高さ7.5mの、柱と斜材に囲まれた三角形のすき間
  for (const craft of ['mini', 'fpv', 'cam']) assert.ok(cross(craft, t.x - 0.5, 7.5), craft);
});

test('火の見やぐら：柱と横材には当たる', () => {
  assert.ok(!cross('fpv', t.x + 0.9, 7.5), '柱');
  assert.ok(!cross('fpv', t.x - 0.5, 5), '横材');
});

const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/js/physics.js');

const { DS } = globalThis;
const dt = 1 / 500;

function fly(sim, seconds, target, memory, each) {
  for (let i = 0; i < seconds / dt; i++) {
    sim.step(dt, DS.coach(sim, target, memory, dt));
    if (each) each();
  }
}

for (const craft of ['cam', 'mini', 'fpv']) {
  for (const mode of ['GPS', 'ATTI', 'ANGLE', 'ACRO']) {
    test(`${craft}・${mode}：風の中でホバリング、移動、着陸ができる`, () => {
      const sim = new DS.Sim(craft, { wind: mode === 'GPS' ? 4 : 2, windDir: 1 });
      const memory = {};
      sim.mode = mode;
      sim.speed = 'N';
      sim.arm();

      const hover = { x: 0, y: 2, z: 0, yaw: 0, v: 2 };
      let drift = 0;
      fly(sim, 25, hover, memory);
      fly(sim, 10, hover, memory, () => {
        drift = Math.max(drift, Math.hypot(sim.p[0], sim.p[2]));
      });
      assert.ok(drift < 0.4, `ホバリングのずれ ${drift.toFixed(2)}m`);

      fly(sim, 12, { x: 6, y: 3, z: -4, yaw: 1.5, v: 3 }, memory);
      const miss = Math.hypot(sim.p[0] - 6, sim.p[1] - 3, sim.p[2] + 4);
      assert.ok(miss < 0.4, `目標とのずれ ${miss.toFixed(2)}m`);
      assert.ok(Math.abs(sim.yaw - 1.5) < 0.1, `機首の向き ${sim.yaw.toFixed(2)}`);

      fly(sim, 20, { x: 6, y: 0, z: -4, yaw: 1.5, v: 2, land: true }, memory);
      assert.ok(!sim.crashed && sim.p[1] < 0.15, `着陸後の高さ ${sim.p[1].toFixed(2)}m`);
    });
  }
}

// 高さ3mでホバリングさせてから、左前のモーターを弱める
function weaken(craft, power) {
  const sim = new DS.Sim(craft, { seed: 3 });
  const memory = {};
  const hover = { x: 0, y: 3, z: 0, yaw: 0, v: 2 };
  sim.speed = 'N';
  sim.arm();
  fly(sim, 10, hover, memory);
  const i = DS.MOTORS.find((m) => m.name === '左前').i;
  sim.eff[i] = power;
  let tilt = 0;
  fly(sim, 6, hover, memory, () => {
    tilt = Math.max(tilt, sim.tilt);
  });
  return { sim, tilt, want: sim.want[i], output: sim.output[i] };
}

test('モーターを1つ弱めると傾き、制御が指示を強めて立て直す', () => {
  for (const craft of ['cam', 'mini', 'fpv']) {
    const full = weaken(craft, 1);
    const weak = weaken(craft, 0.6);
    assert.ok(weak.tilt > full.tilt + 0.005, `${craft}：傾き ${full.tilt} → ${weak.tilt}`);
    assert.ok(Math.abs(weak.sim.p[1] - 3) < 0.2, `${craft}：高さ ${weak.sim.p[1]}`);
    assert.ok(weak.want > full.want * 1.1, `${craft}：指示 ${full.want} → ${weak.want}`);
    assert.ok(Math.abs(weak.output / weak.want - 0.6) < 0.05, `${craft}：出力 ${weak.output}`);
  }
});

test('モーターが1つ止まると、水平を保てずに落ちる', () => {
  for (const craft of ['cam', 'mini', 'fpv']) assert.ok(weaken(craft, 0).sim.crashed, craft);
});

test('新しく飛び始めると、4つのモーターは100%に戻っている', () => {
  weaken('cam', 0.5);
  assert.deepEqual(new DS.Sim('cam', {}).eff, [1, 1, 1, 1]);
});

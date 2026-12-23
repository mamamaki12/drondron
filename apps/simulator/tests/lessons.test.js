const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/js/physics.js');
require('../public/js/lessons.js');

const { DS } = globalThis;
const dt = 1 / 500;

// お手本の自動操縦で教習を最後まで飛ばし、結果を返す
function flyLesson(lesson, craft, seed, { mode = lesson.mode, speed = lesson.speed || 'C' } = {}) {
  const sim = new DS.Sim(craft, { wind: lesson.wind || 0, windDir: seed * 2.1, seed });
  const start = lesson.start || { x: 0, z: 0, yaw: 0 };
  sim.mode = mode;
  sim.speed = speed;
  sim.reset(start.x, start.z, start.yaw);

  const run = new DS.Run(lesson, sim, seed);
  const memory = {};
  const manual = mode === 'ANGLE' || mode === 'ACRO';
  while (!run.over && run.t < (lesson.limit || 600) + 5) {
    if (!sim.armed && sim.landed && run.i === 0 && run.t > 0.5) sim.arm();
    const target = run.p.guide(run);
    for (let i = 0; i < 10; i++) {
      const sticks = DS.coach(sim, target, memory, dt);
      sim.step(dt, target.off ? { thr: manual ? -1 : 0, yaw: 0, pit: 0, rol: 0 } : sticks);
    }
    run.update(0.02);
    run.ev.length = 0;
  }
  return run.over || { why: '時間内に終わらない' };
}

function check(result, name) {
  assert.ok(result.pass, `${name}：${result.why || '不合格'}`);
  assert.ok(result.pts >= 90, `${name}：${result.pts}点`);
}

for (const lesson of DS.LESSONS.filter((l) => !l.free)) {
  test(`お手本が合格する：${lesson.id}`, () => {
    for (const craft of lesson.craft ? [lesson.craft] : ['cam', 'mini', 'fpv']) {
      for (const seed of [1, 2, 3]) {
        const speed = lesson.speed || (seed === 3 ? 'N' : 'C');
        check(flyLesson(lesson, craft, seed, { speed }), `${craft} 風${seed}`);
      }
    }
  });
}

test('お手本が合格する：レースをアクロモードで飛ぶ', () => {
  check(flyLesson(DS.lesson('race'), 'fpv', 1, { mode: 'ACRO', speed: 'N' }), 'race ACRO');
});

const test = require('node:test');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/lessons.js');
const { flyLesson, check } = require('./fly.js');

const { DS } = globalThis;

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

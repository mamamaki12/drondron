const test = require('node:test');
const assert = require('node:assert/strict');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/places.js');
require('../public/js/program.js');

const { DS } = globalThis;
const dt = 1 / 500;

// flight.js と同じ順番で、プログラムを最後まで動かす
function fly(src, { craft = 'cam', wind = 0, seed = 1, limit = 300, env = {} } = {}) {
  const sim = new DS.Sim(craft, { wind, windDir: seed * 2.1, seed, ...env });
  sim.mode = 'GPS';
  sim.speed = 'N';
  sim.reset(0, 0, 0);
  const program = new DS.Program(src, sim);
  const path = [];
  let sub = 0;
  while (!program.over && sim.t < limit) {
    if (sub++ % 10 === 0) program.tick(0.02);
    sim.step(dt, program.sticks(dt));
    if (sub % 50 === 0) path.push([sim.p[0], -sim.p[2], program.alt, sim.yaw]);
  }
  return { sim, program, path, over: program.over, out: program.out.map((o) => o.t) };
}
const run = (src) => fly(src, { limit: 5 });
const near = (a, b, tolerance, name) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${name}：${a.toFixed(2)}（目標 ${b}）`);

for (const { name, src } of DS.PROGRAM_SAMPLES)
  test(`見本が、どの機体でも風があっても最後まで飛んで着陸する：${name}`, () => {
    for (const craft of ['cam', 'mini', 'fpv'])
      for (const wind of [0, 5]) {
        const r = fly(src, { craft, wind });
        const label = `${craft} 風${wind}m`;
        assert.ok(r.over, `${label}：終わらない`);
        assert.equal(r.over.error, null, `${label}：${r.over.line}行目 ${r.over.error}`);
        assert.ok(!r.sim.armed && r.sim.landed && !r.sim.crashed, `${label}：着陸していない`);
        near(Math.hypot(r.sim.p[0], r.sim.p[2]), 0, 0.6, `${label} 着陸のずれ`);
      }
  });

const sample = (name) => DS.PROGRAM_SAMPLES.find((s) => s.name === name).src;

test('見本「レースのゲートをくぐる」が、7つのゲートの内側を通る', () => {
  for (const wind of [0, 5]) {
    const { path } = fly(sample('レースのゲートをくぐる'), { wind });
    for (const g of DS.GATES) {
      const c = Math.cos(g.yaw);
      const s = Math.sin(g.yaw);
      // ゲートから見た、前後・左右・上下の位置
      const seen = path.map(([x, y, h]) => {
        const dx = x - g.x;
        const dy = y + g.z;
        return [dx * s + dy * c, dx * c - dy * s, h - g.y];
      });
      const through = seen.some(
        (p, i) =>
          i && seen[i - 1][0] < 0 && p[0] >= 0 && Math.abs(p[1]) < 0.8 && Math.abs(p[2]) < 0.8,
      );
      assert.ok(through, `風${wind}m：ゲート${g.n}`);
    }
  }
});

test('見本「建物を見ながら一周する」が、機首を建物に向けたまま一周する', () => {
  const { x, z } = DS.TOWER;
  const around = fly(sample('建物を見ながら一周する'), { wind: 5 }).path.filter(
    (p) => Math.abs(Math.hypot(p[0] - x, p[1] + z) - 10) < 1,
  );
  const sides = new Set(
    around.map(([px, py]) => Math.round(Math.atan2(x - px, -z - py) / (Math.PI / 4))),
  );
  assert.ok(sides.size >= 8, `見た向きは ${sides.size} 方向`);
  const off = around.map(([px, py, , yaw]) => Math.abs(DS.wrap(Math.atan2(x - px, -z - py) - yaw)));
  const good = off.filter((a) => a < 0.2).length / off.length;
  assert.ok(good > 0.9, `建物を向いていた割合 ${good.toFixed(2)}`);
});

test('移動・上下・回転が、書いた量だけ動く', () => {
  const at = (body) => {
    const r = fly(`drone.takeoff(2)\n${body}`);
    assert.equal(r.over.error, null, body);
    return [r.sim.p[0], -r.sim.p[2], r.program.alt, r.sim.yaw * (180 / Math.PI)];
  };
  for (const [body, want] of [
    ['drone.forward(5)', [0, 5, 2, 0]],
    ['drone.back(3)', [0, -3, 2, 0]],
    ['drone.right(3)', [3, 0, 2, 0]],
    ['drone.left(3)', [-3, 0, 2, 0]],
    ['drone.up(2)', [0, 0, 4, 0]],
    ['drone.down(1)', [0, 0, 1, 0]],
    ['drone.turn_right(90)\ndrone.forward(4)', [4, 0, 2, 90]],
    ['drone.turn_left(450)', [0, 0, 2, -90]],
    ['drone.goto(3, -4, 5, speed=6)', [3, -4, 5, 0]],
    ['drone.velocity(forward=2)\ndrone.hover(0)\ndrone.goto(1, 1)', [1, 1, 2, 0]],
  ]) {
    const got = at(body);
    [0.3, 0.3, 0.2, 3].forEach((tol, i) => near(got[i], want[i], tol, `${body} [${i}]`));
  }
});

test('velocity は、書いた速さで飛び続ける', () => {
  const r = fly(
    'import time\ndrone.takeoff(2)\ndrone.velocity(forward=3, up=0.5)\ntime.sleep(4)\na = drone.y\nh = drone.height\ntime.sleep(2)\nprint(drone.y - a)\nprint(drone.height - h)',
  );
  near(+r.out[0], 6, 0.5, '前へ進んだ距離');
  near(+r.out[1], 1, 0.2, '上がった高さ');
});

test('motors は、自動の制御を通さずに4つの出力を決める', () => {
  // 浮かない強さにして、地面の上で比べる。0 より小さい値と 100 より大きい値は端にそろえる
  const r = run('drone.motors(20, 21, 22, 23)\nimport time\ntime.sleep(1)\nprint(drone.output)');
  assert.equal(r.over.error, null);
  assert.deepEqual(
    JSON.parse(r.out[0]).map((v) => Math.round(v)),
    [20, 21, 22, 23],
  );
  assert.ok(r.sim.landed, '浮いている');
  const c = run('import time\ndrone.motors(-5, 0, 0, 0)\ntime.sleep(0.5)\nprint(drone.output[0])');
  assert.equal(c.out[0], '0');
});

test('motors で左右の出力に差をつけると、弱いほうへ傾く', () => {
  const at = (motors, value) =>
    +fly(
      `import time\ndrone.takeoff(5)\ndrone.motors(${motors})\ntime.sleep(0.2)\nprint(drone.${value})`,
    ).out[0];
  assert.ok(at('50, 45, 50, 45', 'roll') > 1, '左が強いと、右が下がる');
  assert.ok(at('50, 50, 45, 45', 'pitch') > 1, '前が強いと、機首が上がる');
  assert.ok(at('45, 55, 55, 45', 'turn_rate') > 1, '右前と左後ろが強いと、右に回る');
});

test('motors のあとに自動の命令を呼ぶと、制御に戻って飛べる', () => {
  for (const back of ['hover(3)', 'velocity(forward=1)\nimport time\ntime.sleep(3)', 'up(1)']) {
    const r = fly(
      `import time\ndrone.takeoff(4)\ndrone.motors(55, 50, 50, 50)\ntime.sleep(0.3)\ndrone.${back}\nprint(drone.roll, drone.pitch, drone.height)\ndrone.goto(0, 0)\ndrone.land()`,
    );
    assert.equal(r.over.error, null, `${back}：${r.over.error}`);
    assert.ok(!r.sim.crashed && r.sim.landed && !r.sim.direct, back);
  }
  // 途中で終わっても、直接の指定は残らない
  assert.equal(fly('drone.takeoff(2)\ndrone.motors(50, 50, 50, 50)').sim.direct, null);
});

test('motors だけで浮いて、下りたあとに land で止められる', () => {
  const r = fly(
    'import time\ndrone.motors(55, 55, 55, 55)\ntime.sleep(0.2)\nprint(drone.height)\ndrone.motors(30, 30, 30, 30)\ntime.sleep(0.6)\ndrone.land()',
  );
  assert.equal(r.over.error, null);
  assert.ok(+r.out[0] > 0.01, `浮いた高さ ${r.out[0]}`);
  assert.ok(!r.sim.armed && !r.sim.crashed, '止まっていない');
});

test('物理演算で動く：機体は傾いて加速し、瞬間移動しない', () => {
  const sim = fly('drone.takeoff(2)').sim;
  const program = new DS.Program('drone.takeoff(2)\ndrone.forward(10, speed=5)', sim);
  sim.reset(0, 0, 0);
  let tilt = 0;
  let speed = 0;
  let jump = 0;
  for (let i = 0; !program.over && i < 60 * 500; i++) {
    if (i % 10 === 0) program.tick(0.02);
    const before = [...sim.p];
    sim.step(dt, program.sticks(dt));
    jump = Math.max(jump, Math.hypot(...sim.p.map((v, k) => v - before[k])));
    tilt = Math.max(tilt, sim.tilt);
    speed = Math.max(speed, sim.hspeed);
  }
  assert.equal(program.over.error, null);
  assert.ok(tilt > 0.1, `傾き ${tilt}`);
  near(speed, 5, 0.8, '最高速度');
  assert.ok(jump < 0.02, `1コマで ${jump}m 動いた`);
});

test('障害物に当たると、墜落として止まる', () => {
  const r = fly('drone.takeoff(1.5)\ndrone.forward(20, speed=6)\nprint("着いた")', {
    env: { boxes: [DS.box(0, 5, -8, 10, 10, 1, 0, '壁')] },
  });
  assert.equal(r.over.error, '墜落しました');
  assert.equal(r.over.line, 2);
  assert.deepEqual(r.out, []);
});

test('計算と制御の文が、Python と同じ結果になる', () => {
  for (const [src, want] of [
    ['print(1 + 2 * 3 ** 2, -2 ** 2, 7 // 2, -7 // 2, -7 % 3)', '19 -4 3 -4 2'],
    ['print(0.1 + 0.2, 1 / 4, round(2.5), round(3.14159, 2))', '0.3 0.25 2 3.14'],
    ['print(1 < 2 < 3, 1 == 1 and not False, None or "x", 3 in [1, 3])', 'True True x True'],
    ['a, b = 1, 2\na, b = b, a\nprint(a, b)', '2 1'],
    [
      's = 0\nfor i in range(10):\n    if i == 2: continue\n    if i > 4: break\n    s += i\nprint(s)',
      '8',
    ],
    ['n = 0\nwhile True:\n    n += 1\n    if n >= 5:\n        break\nprint(n)', '5'],
    ['def f(n):\n    if n < 2:\n        return 1\n    return n * f(n - 1)\nprint(f(5))', '120'],
    ['def f(a, b=2, c=3):\n    return a + b + c\nprint(f(1), f(1, c=0))', '6 3'],
    [
      'x = 1\ndef f():\n    x = 5\ndef g():\n    global x\n    x = 7\nf()\nprint(x)\ng()\nprint(x)',
      '1\n7',
    ],
    [
      'a = [1, 2]\na.append(3)\na[0] = 9\nprint(a, a[-1], len(a), a.pop(), sum(a))',
      '[9, 2] 3 3 3 11',
    ],
    ['h = 1.256\nprint(f"高さ {h:.1f}m {{x}} {h + 1}")', '高さ 1.3m {x} 2.256'],
    ['import math\nprint(round(math.sin(math.radians(30)), 3))', '0.5'],
    ['if 0:\n    print(1)\nelif 1:\n    print(2)\nelse:\n    print(3)', '2'],
    ['print("大" if 5 > 3 else "小")  # メモ', '大'],
    ['x = (1 +\n     2)\nprint(x)\n\n\n', '3'],
    ['高さ = 3\nprint(高さ * 2)', '6'],
    ['for i in range(3, 0, -1): print(i)', '3\n2\n1'],
  ]) {
    const r = run(src);
    assert.equal(r.over && r.over.error, null, src);
    assert.equal(r.out.join('\n'), want, src);
  }
});

test('まちがいは、行番号と直し方を出して止まる', () => {
  for (const [src, line, text] of [
    ['drone.forward(1)', 1, /takeoff/],
    ['drone.takeoff(1)\ndrone.foward(1)', 2, /drone\.forward のことですか/],
    ['drone.takeoff（1）', 1, /全角の「（」/],
    ['x = 1\n　y = 2', 2, /全角の空白/],
    ['for i in range(3)\n    print(i)', 1, /: が必要/],
    ['for i in range(3):\nprint(i)', 1, /字下げ/],
    ['  print(1)', 1, /字下げ/],
    ['print(1', 1, /かっこ/],
    ['if x = 1:\n    pass', 1, /==/],
    ['print(yy)', 1, /yy という名前/],
    ['drone.takeoff', 1, /\( \) が必要/],
    ['drone.takeoff()\nprint(drone.height())', 2, /\( \) を付けません/],
    ['drone.takeoff(0.1)', 1, /0\.5〜100/],
    ['drone.takeoff(1)\ndrone.down(3)', 2, /land/],
    ['drone.takeoff(1)\ndrone.goto(999, 0)', 2, /300m/],
    ['drone.takeoff(1)\ndrone.forward("a")', 2, /数が必要/],
    ['drone.takeoff(1)\ndrone.forward(1, speed=99)', 2, /0\.2〜8/],
    ['drone.takeoff(1)\ndrone.takeoff(1)', 2, /もう飛んで/],
    ['print(1 / 0)', 1, /0 で割って/],
    ['print("高さ" + 1)', 1, /つなげません/],
    ['import os', 1, /time と math/],
    ['class A:\n    pass', 1, /使えません/],
    ['time.sleep(1)', 1, /import time/],
    ['def f():\n    f()\nf()', 2, /深すぎます/],
    ['a = [1]\nprint(a[3])', 2, /0 から数えます/],
    ['drone.x = 3', 1, /書きかえられません/],
    ['drone.motors(50, 50, 50)', 1, /右後ろが必要/],
    ['drone.motors("a", 50, 50, 50)', 1, /左前 には数が必要/],
  ]) {
    const r = fly(src, { limit: 30 });
    assert.ok(r.over && r.over.error, `止まらない：${src}`);
    assert.match(r.over.error, text, src);
    assert.equal(r.over.line, line, `${src} → ${r.over.error}`);
  }
});

test('終わらないくり返しでも、画面とシミュレーションは止まらない', () => {
  for (const src of [
    'while True:\n    pass',
    'while True:\n    print(1)',
    's = "a"\nwhile True:\n    s = s + s',
    'a = [1]\nwhile True:\n    a = a + a',
    'x = ' + '('.repeat(20000) + '1' + ')'.repeat(20000),
  ]) {
    const start = Date.now();
    run(src);
    assert.ok(Date.now() - start < 3000, src.slice(0, 40));
  }
});

test('ブラウザの機能には、プログラムから触れない', () => {
  for (const src of [
    'print(window)',
    'print(constructor)',
    'print(drone.constructor)',
    'print([].constructor)',
    'print("".constructor)',
    'print(print.constructor)',
    'print(drone.__proto__)',
    'import constructor',
  ])
    assert.ok(run(src).over.error, src);
});

test('使える命令のすべてで、中身のコードを出せる', () => {
  for (const [help] of DS.PROGRAM_HELP) {
    const parts = DS.programCode(help);
    assert.ok(parts.length, help);
    for (const p of parts) assert.ok(p.title && p.note && p.code.length > 10, `${help} ${p.title}`);
  }
  const forward = DS.programCode('drone.forward(2)');
  assert.match(forward[0].code, /const move = [\s\S]*p\.go\(/);
  assert.match(forward.at(-1).code, /^step\(dt, st\)/);
});

test('命令の動きをモーターだけで書いた Python が、そのまま飛んで着陸する', () => {
  for (const [help] of DS.PROGRAM_HELP) {
    const py = DS.motorPython(help);
    if (!py) continue;
    const r = fly(py.code);
    assert.equal(r.over.error, null, help);
    assert.ok(!r.sim.crashed && r.sim.p[1] < 0.2, help);
  }
  const yaw = fly(DS.motorPython('drone.turn_right(90)').code).sim.yaw;
  near(yaw * (180 / Math.PI), 90, 3, '右回りの角度');
});

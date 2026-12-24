const test = require('node:test');
const assert = require('node:assert/strict');
require('../../../shared/public/js/physics.js');
require('../../../shared/public/js/parts.js');
require('../public/js/link.js');

const { DS } = globalThis;
const RX = DS.PARTS.rx.items;
const build = (rx, frame = 'source5') => ({ ...DS.startSet(frame), rx });
const rxFor = (tx) => Object.keys(RX).find((k) => RX[k].proto === DS.TX[tx].proto);

test('プロポは5種類で、どれにも同じ方式の受信機と出典がある', () => {
  assert.equal(Object.keys(DS.TX).length, 5);
  for (const [id, tx] of Object.entries(DS.TX)) {
    assert.ok(rxFor(id), id);
    assert.match(tx.src, /^https:/);
  }
});

test('方式が違うとつながらず、替える受信機を示す', () => {
  const plan = DS.linkPlan('pocket', build('rxsr'));
  assert.equal(plan.ok, false);
  assert.equal(plan.fix, 'rp1');
});

for (const [fc, item] of Object.entries(DS.PARTS.fc.items))
  for (const rx of Object.keys(RX))
    test(`配線と設定に正解がある：${rx}・${fc}`, () => {
      const tx = Object.keys(DS.TX).find((k) => DS.TX[k].proto === RX[rx].proto);
      const plan = DS.linkPlan(tx, { ...build(rx), fc });
      if (item.fw === 'PX4' && rx === 'ia6b') return assert.match(plan.why, /i-BUS/);
      assert.ok(plan.ok);
      assert.match(plan.src, /^https:/);
      for (const pad of Object.keys(plan.pads))
        assert.ok(
          plan.fc.some((f) => plan.wire(pad, f) === ''),
          pad,
        );
      for (const c of plan.conf) assert.ok(c.opts.includes(c.ans), c.id);
    });

test('SBUSの端子がないボードでは、S.BUSをR2につなぐ', () => {
  const sbus = (fc) => DS.linkPlan('x9dp', { ...build('rxsr'), fc });
  assert.ok(!sbus('f7v3').fc.includes('SBUS'));
  assert.equal(sbus('f7v3').wire('TX', 'R2'), '');
  assert.match(sbus('f7v3').wire('TX', 'T2'), /R2の端子/);
  assert.equal(sbus('f405mini').wire('TX', 'SBUS'), '');
  assert.match(sbus('f405mini').wire('TX', 'R2'), /SBUSの端子/);
});

test('配線のまちがいを止める', () => {
  const elrs = DS.linkPlan('pocket', build('rp1'));
  assert.match(elrs.wire('TX', 'T2'), /交差/);
  assert.match(elrs.wire('V', 'R2'), /壊れ/);
  assert.equal(elrs.wire('TX', 'R2'), '');
  assert.equal(elrs.wire('V', '4V5'), '');
  // 下限4.6Vの受信機は、4.5Vの端子では足りない
  assert.match(DS.linkPlan('t10j', build('r3006sb')).wire('V', '4V5'), /4\.6V/);
});

// 画面の「今やること」に従って操作する
const run = (b, s) => {
  for (let i = 0; i < s * 50; i++) b.tick(0.02);
};
const FOLLOW = {
  ELRS24: [(b) => (b.rxPower(), run(b, 0.5), b.rxPower()), 'rxPower', 'txPower', 'txBtn'],
  CRSF: ['txPower', 'txBtn', 'rxPower'],
  FRSKY: [
    'txPower',
    'txBtn',
    (b) => (b.rxHold(), b.rxPower(), b.rxHold()),
    'txBtn',
    'rxPower',
    'txBtn',
    'rxPower',
    'txBtn',
  ],
  AFHDS2A: [
    'rxHold',
    'rxPower',
    'txBtn',
    (b) => (b.rxPower(), b.txPower(), b.rxHold()),
    (b) => (b.txPower(), b.rxPower()),
  ],
  TFHSS: ['txPower', 'txBtn', 'rxPower'],
};
for (const [proto, acts] of Object.entries(FOLLOW))
  test(`画面の手順どおりでバインドできる：${proto}`, () => {
    const b = new DS.Bind(proto);
    assert.equal(acts.length, b.steps.length);
    for (let k = 0; k < 20 && !b.done; k++) {
      const a = acts[b.next()];
      typeof a === 'string' ? b[a]() : a(b);
      run(b, 2);
      assert.equal(b.say || '', '', `${k}回目：${b.say}`);
    }
    assert.ok(b.done);
    // 次からは、電源を入れるだけでつながる
    b.rxPower();
    b.txPower();
    b.txPower();
    b.rxPower();
    run(b, 0.1);
    assert.ok(b.done, '入れ直し');
  });

test('でたらめに操作しても止まらず、そのあと手順どおりにすればつながる', () => {
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 16807) % 2147483647), seed % n);
  for (const [proto, acts] of Object.entries(FOLLOW))
    for (let n = 0; n < 200; n++) {
      const b = new DS.Bind(proto);
      const all = ['rxPower', 'txPower', 'txBtn', ...(b.holdName ? ['rxHold'] : [])];
      for (let k = 0; k < 15; k++) (b[all[rnd(all.length)]](), run(b, rnd(3) * 0.5));
      // 全部の電源を切って、ボタンとプラグを戻してからやり直す
      if (b.hold) b.rxHold();
      if (b.rx !== 'off') b.rxPower();
      if (b.tx !== 'off') b.txPower();
      for (let k = 0; k < 25 && !b.done; k++) {
        const a = acts[b.next()];
        typeof a === 'string' ? b[a]() : a(b);
        run(b, 2);
      }
      assert.ok(b.done, `${proto} ${n}回目：手順${b.next()} rx=${b.rx} tx=${b.tx}`);
    }
});

test('スティックの確認は、違う舵と逆向きを見分ける', () => {
  const ch = (o) => DS.channels({ rol: 0, pit: 0, thr: -1, yaw: 0, ...o });
  assert.ok(DS.checkStick(0, ch({ rol: 1 })).ok);
  assert.match(DS.checkStick(0, ch({ rol: -1 })).why, /逆/);
  assert.match(DS.checkStick(0, ch({ pit: 1 })).why, /CH2/);
  assert.equal(DS.checkStick(0, ch({})).why, '');
});

test('スロットルが上がっているとアームできず、電波が切れて1.5秒で止まる', () => {
  const a = new DS.Arm();
  a.flip(1500, true);
  assert.ok(!a.armed && a.say);
  a.flip(1500, true);
  a.flip(1000, true);
  a.step(0.02, 1400, true);
  assert.ok(a.armed && a.motor > 0.3);
  for (let i = 0; i < 70; i++) a.step(0.02, 1400, false);
  assert.ok(a.armed && a.motor < 0.1);
  for (let i = 0; i < 10; i++) a.step(0.02, 1400, false);
  assert.ok(!a.armed && a.dropped && a.motor === 0);
  // 電波が戻っても、スイッチを切るまでは回らない
  a.step(0.02, 1000, true);
  assert.ok(!a.armed && !a.back);
  a.flip(1000, true);
  a.step(0.02, 1000, true);
  assert.ok(a.back);
});

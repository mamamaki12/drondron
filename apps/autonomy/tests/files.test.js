const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

// 自律飛行のアプリに、操縦の練習の機能を混ぜない
require('../../../shared/tests/site.js')(
  'autonomy',
  /教習|採点|減点|合格|お手本|実地試験|国家試験|リプレイ|DS\.(LESSONS|Run|review|linkSheet)/,
);

test('物を見つける計算のファイルがそろっている', () => {
  for (const file of [
    'js/vision-worker.js',
    'vision/ort.wasm.min.js',
    'vision/ort-wasm-simd-threaded.mjs',
    'vision/ort-wasm-simd-threaded.wasm',
    'vision/yolox_nano.onnx',
    'vision/LICENSE-onnxruntime.txt',
    'vision/LICENSE-yolox.txt',
  ])
    assert.ok(existsSync(join(__dirname, '../public', file)), `${file} がない`);
});

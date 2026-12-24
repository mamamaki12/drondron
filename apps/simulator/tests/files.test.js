const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..', 'public');
const html = readFileSync(join(root, 'index.html'), 'utf8');

test('index.html が読み込むファイルがそろっている', () => {
  const files = [...html.matchAll(/(?:src|href)="(?!https?:|#)([^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.length >= 9, `見つかったのは ${files.length} 件`);
  for (const file of files) {
    // 先頭の / は、/drondron/ の下で公開したときに読めなくなる
    assert.ok(!file.startsWith('/'), `${file} は相対パスにする`);
    assert.ok(existsSync(join(root, file)), `${file} がない`);
  }
});

test('マニフェストのアイコンがそろっている', () => {
  const { icons } = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  for (const { src, sizes } of icons) {
    const png = readFileSync(join(root, src));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});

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
    assert.ok(existsSync(join(root, file)), `${file} がない`);
});

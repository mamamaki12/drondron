// アプリの画面を組み立てて、ファイルのそろい方と、もう一方のアプリの機能が混ざっていないことを確かめる。
// 2つのアプリの tests/files.test.js から使う
const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { page, publicOf, shared } = require('../../tools/site.js');

// foreign は、このアプリで見えてはいけない言葉
module.exports = (name, foreign) => {
  const html = page(name);
  const find = (file) =>
    [publicOf(name), shared].map((dir) => join(dir, file)).find((path) => existsSync(path));
  const files = [...html.matchAll(/(?:src|href)="(?!https?:|#)([^"]+)"/g)].map((m) => m[1]);
  // コメントを除いた中身
  const code = files
    .filter((file) => /\.js$/.test(file) && !file.endsWith('three.min.js'))
    .map((file) => [
      file,
      readFileSync(find(file), 'utf8').replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, ''),
    ]);

  test('index.html が読み込むファイルがそろっている', () => {
    assert.ok(!html.includes('@include'), '組み立てていない所がある');
    assert.ok(files.length >= 9, `見つかったのは ${files.length} 件`);
    for (const file of files) {
      // 先頭の / は、/drondron/ の下で公開したときに読めなくなる
      assert.ok(!file.startsWith('/'), `${file} は相対パスにする`);
      assert.ok(find(file), `${file} がない`);
    }
  });

  test('マニフェストのアイコンがそろっている', () => {
    const { icons } = JSON.parse(readFileSync(find('manifest.webmanifest'), 'utf8'));
    for (const { src, sizes } of icons) {
      const png = readFileSync(find(src));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
    }
  });

  test('スクリプトが使う id が、画面か、スクリプトの作る所にある', () => {
    const all = html + code.map(([, text]) => text).join('\n');
    for (const [file, text] of code)
      for (const [, id] of text.matchAll(/\$\('([\w-]+)'\)/g))
        assert.ok(all.includes(`id="${id}"`), `${file} の ${id} がない`);
  });

  test('スマホのコントローラーの画面が読み込むファイルと、使う id がそろっている', () => {
    const phone = readFileSync(find('phone.html'), 'utf8');
    for (const [, file] of phone.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert.ok(!file.startsWith('/'), `${file} は相対パスにする`); // /auto/ の下では、そのアプリの分を開く
      assert.ok(find(file), `${file} がない`);
    }
    const pad = readFileSync(find('js/pad.js'), 'utf8');
    for (const [, id] of pad.matchAll(/\$\('([\w-]+)'\)/g))
      assert.ok(phone.includes(`id="${id}"`), id);
    for (const text of [phone, pad]) assert.doesNotMatch(text, foreign);
  });

  test('もう一方のアプリの言葉が、画面にもスクリプトにも出てこない', () => {
    for (const [file, text] of [['index.html', html], ...code])
      assert.doesNotMatch(text, foreign, file);
  });
};

// `node --test` は対象が0件でも成功になるので、自分で集めて0件なら失敗にする。
// 呼び出したパッケージの tests/ を動かす
const { readdirSync } = require('node:fs');
const { join } = require('node:path');

const dir = join(process.cwd(), 'tests');
const files = readdirSync(dir).filter((name) => name.endsWith('.test.js'));
if (!files.length) throw new Error('テストが1件もありません');
for (const file of files) require(join(dir, file));

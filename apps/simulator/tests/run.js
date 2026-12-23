// `node --test` は対象が0件でも成功になるので、自分で集めて0件なら失敗にする
const { readdirSync } = require('node:fs');

const files = readdirSync(__dirname).filter((name) => name.endsWith('.test.js'));
if (!files.length) throw new Error('テストが1件もありません');
for (const file of files) require(`./${file}`);

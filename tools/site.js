// 公開するサイトの組み立てと、手元で開くサーバー。
//   node tools/site.js build  … dist/ に作る
//   node tools/site.js dev    … 作らずに、元のファイルをそのまま開く（直したら読み直すだけでよい）
//   node tools/site.js start  … dist/ を開く
// どのアプリも、shared/public の上に apps/<名前>/public を重ねた形になる。
const { cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { extname, join, normalize } = require('node:path');

const root = join(__dirname, '..');
const shared = join(root, 'shared/public');
const dist = join(root, 'dist');
// アプリと、公開先（/drondron/ の下）での置き場所
const APPS = [
  { name: 'simulator', at: '' },
  { name: 'autonomy', at: 'auto/' },
];
const publicOf = (name) => join(root, 'apps', name, 'public');

// index.html の <!-- @include 名前.html --> を、shared/html の中身に替える
const page = (name) =>
  readFileSync(join(publicOf(name), 'index.html'), 'utf8').replace(
    /<!-- @include (\S+) -->/g,
    (_, file) => readFileSync(join(root, 'shared/html', file), 'utf8').trim(),
  );

function build() {
  rmSync(dist, { recursive: true, force: true });
  for (const { name, at } of APPS) {
    const to = join(dist, at);
    cpSync(shared, to, { recursive: true });
    cpSync(publicOf(name), to, { recursive: true });
    writeFileSync(join(to, 'index.html'), page(name));
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};
const isFile = (path) => existsSync(path) && statSync(path).isFile();

// 元のファイルから、公開版と同じ住所の中身を返す
function source(path) {
  const app = APPS.findLast(({ at }) => path.startsWith(at));
  const file = path.slice(app.at.length);
  if (file === 'index.html') return page(app.name);
  const found = [publicOf(app.name), shared].map((dir) => join(dir, file)).find(isFile);
  return found && readFileSync(found);
}

function serve(read) {
  createServer((req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    path = path.replaceAll('\\', '/').replace(/^\/+/, '');
    if (APPS.some(({ at }) => at && at === `${path}/`))
      return res.writeHead(302, { location: `/${path}/` }).end();
    if (!path || path.endsWith('/')) path += 'index.html';
    const body = path.split('/').includes('..') ? null : read(path);
    if (!body) return res.writeHead(404).end();
    const type = TYPES[extname(path)] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  }).listen(3000, '127.0.0.1', () =>
    console.log(APPS.map(({ at }) => `http://localhost:3000/${at}`).join('\n')),
  );
}

if (require.main === module) {
  const command = process.argv[2];
  if (command === 'build') build();
  else if (command === 'dev') serve(source);
  else if (command === 'start')
    serve((path) => isFile(join(dist, path)) && readFileSync(join(dist, path)));
  else throw new Error('build・dev・start のどれかを付けてください');
}

module.exports = { APPS, page, publicOf, shared };

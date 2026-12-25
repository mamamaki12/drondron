// デスクトップアプリ。公開サイトと同じもの（dist/）を、アプリの中の住所 app://drondron/ で開く。
// file:// では fetch と別スレッドが使えず、カメラで物を見つける飛行が動かないため。
const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');

const site = app.isPackaged
  ? join(process.resourcesPath, 'site')
  : resolve(__dirname, '../../dist');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function serve(request) {
  let path = decodeURIComponent(new URL(request.url).pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = join(site, path);
  if (!file.startsWith(site + sep)) return new Response(null, { status: 404 });
  return net.fetch(pathToFileURL(file).href);
}

// 部品の出典や AliExpress などの外のページは、いつものブラウザで開く
const openOutside = (url) => url.startsWith('https://') && shell.openExternal(url);

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 667,
    minHeight: 420,
    backgroundColor: '#0f2038',
    icon: join(site, 'icon-512.png'),
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('app://drondron/')) return;
    event.preventDefault();
    openOutside(url);
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11') return;
    event.preventDefault();
    win.setFullScreen(!win.isFullScreen());
  });
  win.loadURL('app://drondron/');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    // ブラウザ向けのメニュー（再読み込みなど）は、ゲームには要らない
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    protocol.handle('app', serve);
    createWindow();
    app.on('activate', () => BrowserWindow.getAllWindows().length || createWindow());
  });
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
}

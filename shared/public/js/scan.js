// このスマホをコントローラーにする：パソコンに出たQRコードをカメラで読み、コントローラーの画面を開く。
// iPhone には QR を読む標準の部品がないので、同梱の jsQR を、押されたときに読み込んで使う。
(function () {
  const $ = (id) => document.getElementById(id),
    sheet = $('scan'),
    video = $('sc-v'),
    canvas = document.createElement('canvas');
  let stream = null,
    turn = 0; // 閉じたあとに届いた返事を捨てる

  const say = (t) => ($('sc-m').textContent = t);
  const load = () =>
    window.jsQR
      ? Promise.resolve()
      : new Promise((done, fail) => {
          const s = document.createElement('script');
          s.src = 'js/jsqr.js';
          s.onload = done;
          s.onerror = () => (s.remove(), fail(new Error('load')));
          document.head.append(s);
        });
  const stop = () => {
    turn++;
    stream?.getTracks().forEach((t) => t.stop());
    stream = video.srcObject = null;
  };
  const close = () => {
    stop();
    sheet.hidden = true;
    $('ph-scan').focus({ preventScroll: true });
  };

  function look(no) {
    if (no !== turn) return;
    const w = video.videoWidth,
      h = video.videoHeight;
    if (w) {
      const z = Math.min(1, 640 / Math.max(w, h));
      canvas.width = Math.round(w * z);
      canvas.height = Math.round(h * z);
      const x = canvas.getContext('2d', { willReadFrequently: true });
      x.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data } = x.getImageData(0, 0, canvas.width, canvas.height),
        found = window.jsQR(data, canvas.width, canvas.height);
      if (found?.data) {
        const key = DS.phone.keyFrom(found.data);
        if (key) {
          close();
          // 読んだ住所へは飛ばず、鍵だけを取り出して、このサイトの画面を開く
          location.href = `phone.html#${key}`;
          return;
        }
        say('このQRコードではありません。パソコンのドローンの画面に出るものを映してください。');
      }
    }
    setTimeout(() => look(no), 150);
  }

  async function open() {
    stop();
    const no = turn;
    sheet.hidden = false;
    $('sc-t').focus({ preventScroll: true });
    say('カメラを準備しています…');
    try {
      const got = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (no !== turn) return got.getTracks().forEach((t) => t.stop());
      stream = video.srcObject = got;
      await video.play();
      await load();
    } catch (e) {
      if (no !== turn) return;
      stop();
      say(
        e.message === 'load'
          ? '読み取る部品を読み込めませんでした。通信を確かめて、もう一度押してください。'
          : 'カメラを使えませんでした。カメラの使用を許可するか、スマホの標準のカメラでQRコードを読んでください。',
      );
      return;
    }
    if (no !== turn) return;
    say('');
    look(no);
  }

  $('ph-scan').onclick = open;
  $('sc-x').onclick = close;
  sheet.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  // 画面を離れたら、カメラを止める
  addEventListener('pagehide', close);
  document.addEventListener('visibilitychange', () => document.hidden && !sheet.hidden && close());
})();

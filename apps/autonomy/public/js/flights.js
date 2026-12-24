// 自律飛行のアプリで選べる飛び方。項目の意味は shared/js/flight.js と同じ
(function (g) {
  const DS = g.DS;
  DS.SITE = { sign: 'ドローン自律飛行', house: '管理棟' };
  DS.FLIGHTS = [
    {
      id: 'prog',
      name: 'プログラム飛行',
      aim: 'Python の書き方で命令を書いて、そのとおりに飛ばす。途中から自分でも操縦できる',
      mode: 'GPS',
      speed: 'N',
      free: 1,
      fixed: 1,
      trail: 1,
      prog: 1,
      modeNote: 'プログラム飛行は GPS だけです。',
      speedNote: 'プログラム飛行では「ふつう」です。速さはプログラムで変えます。',
      again: 'もう一度実行できます',
      tip: '離陸・前進・回転などの命令を上から順に実行します。見本を開いて、数字を変えるところから始められます。機体は手動のときと同じ物理演算で飛ぶので、風に流され、急には止まれません。',
      say: 'プログラムを書いて「実行」を押します',
      how: 'モーターを始動すれば、自分の操作でも飛べます。実行中にスティックを動かすと、手動に代わります。',
    },
    {
      id: 'vision',
      name: 'カメラで物を見つける',
      aim: '機体カメラの映像からAI（YOLOX）が人や車を見つけ、枠と名前を出す',
      mode: 'GPS',
      speed: 'N',
      cam: 'fpv',
      free: 1,
      camOnly: 1,
      vision: 1,
      tip: '最初に約7MBを読み込みます。映像は、この端末の中だけで調べます。写真で学習したモデルなので、見落としや見間違いがあります。近づいたり、向きを変えたりして、見つけやすさの違いを試せます。',
      say: '見つけるAIを読み込んでいます',
      how: '',
    },
  ];
})(typeof globalThis !== 'undefined' ? globalThis : window);

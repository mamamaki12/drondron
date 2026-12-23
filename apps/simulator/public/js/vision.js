// 機体カメラの映像から物を見つける。計算は vision-worker.js（別スレッド）で行う
(function () {
  const DS = (globalThis.DS = globalThis.DS || {});

  // モデルに入れる画像の大きさと、枠を出す確からしさの下限
  const SIZE = (DS.VISION_SIZE = 416),
    MIN = 0.4;
  // モデル（COCO）の80種類。並び順はモデルの出力の順
  DS.VISION_NAMES =
    '人 自転車 車 バイク 飛行機 バス 電車 トラック 船 信号機 消火栓 停止標識 駐車メーター ベンチ 鳥 猫 犬 馬 羊 牛 象 熊 シマウマ キリン リュック 傘 ハンドバッグ ネクタイ スーツケース フリスビー スキー スノーボード ボール 凧 バット グローブ スケートボード サーフボード ラケット ボトル ワイングラス カップ フォーク ナイフ スプーン ボウル バナナ リンゴ サンドイッチ オレンジ ブロッコリー ニンジン ホットドッグ ピザ ドーナツ ケーキ 椅子 ソファ 鉢植え ベッド テーブル トイレ テレビ ノートPC マウス リモコン キーボード スマホ 電子レンジ オーブン トースター 流し台 冷蔵庫 本 時計 花瓶 はさみ ぬいぐるみ ドライヤー 歯ブラシ'.split(
      ' ',
    );

  const overlap = (a, b) => {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x),
      h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (w <= 0 || h <= 0) return 0;
    return (w * h) / (a.w * a.h + b.w * b.h - w * h);
  };
  // モデルの出力を枠に直す。1行は [中心x, 中心y, 幅, 高さ, 物らしさ, 種類ごとの確からしさ×80]
  DS.visionDecode = (out, min = MIN) => {
    const found = [];
    let i = 0;
    for (const step of [8, 16, 32]) {
      const n = SIZE / step;
      for (let gy = 0; gy < n; gy++)
        for (let gx = 0; gx < n; gx++, i += 85) {
          if (out[i + 4] < min) continue;
          let k = 0;
          for (let j = 1; j < 80; j++) if (out[i + 5 + j] > out[i + 5 + k]) k = j;
          const p = out[i + 4] * out[i + 5 + k];
          if (p < min) continue;
          const w = Math.exp(out[i + 2]) * step,
            h = Math.exp(out[i + 3]) * step;
          found.push({
            k,
            p,
            x: (out[i] + gx) * step - w / 2,
            y: (out[i + 1] + gy) * step - h / 2,
            w,
            h,
          });
        }
    }
    // 同じ物に重なった枠は、いちばん確かなものだけ残す（車とトラックの両方が出ることもある）
    const keep = [];
    for (const f of found.sort((a, b) => b.p - a.p))
      if (!keep.some((q) => overlap(f, q) > 0.5)) keep.push(f);
    return keep;
  };
  // 「人 2　車 1」の形にまとめる
  DS.visionSummary = (found) => {
    const n = new Map();
    for (const f of found) n.set(f.k, (n.get(f.k) || 0) + 1);
    return [...n]
      .sort((a, b) => a[0] - b[0])
      .map(([k, c]) => `${DS.VISION_NAMES[k]} ${c}`)
      .join('　');
  };

  DS.Vision = class {
    constructor() {
      this.state = 'load'; // load → ready → busy → ready …、失敗したら fail
      this.found = [];
      this.shot = null; // found を撮ったときのカメラ
      this.last = 0;
    }
    load() {
      if (this.worker) return;
      this.state = 'load';
      const worker = (this.worker = new Worker('js/vision-worker.js'));
      const fail = () => {
        worker.terminate();
        if (this.worker !== worker) return;
        this.state = 'fail';
        this.found = [];
        this.worker = null; // 次に開いたときに読み込み直す
      };
      this.worker.onerror = fail;
      this.worker.onmessage = ({ data }) => {
        if (data.error) return fail();
        this.state = 'ready';
        if (!data.found) return;
        // 撮ってから結果が出るまでに、止めたり開き直したりした分は捨てる
        if (this.next) {
          this.found = data.found;
          this.shot = this.next;
        }
        this.ms = data.ms;
      };
      // 別スレッドからはファイルを読めない環境があるので、ここで読んで渡す
      const read = async (file) => {
        const r = await fetch('vision/' + file);
        if (!r.ok) throw new Error(`${file}：${r.status}`);
        return r.arrayBuffer();
      };
      Promise.all([read('ort-wasm-simd-threaded.wasm'), read('yolox_nano.onnx')]).then(
        (files) => worker.postMessage({ files }, files),
        fail,
      );
    }
    clear() {
      this.found = [];
      this.shot = this.next = null;
    }
    // 重くならないよう、前の計算が終わり、0.12秒以上あいたときだけ撮る
    due(now) {
      return this.state === 'ready' && now - this.last > 0.12;
    }
    // bitmap は、カメラの映像。cam は、撮ったときのカメラの写し
    send(bitmap, cam, now) {
      if (!this.worker) return bitmap.close();
      this.state = 'busy';
      this.last = now;
      this.next = cam;
      this.worker.postMessage({ bitmap }, [bitmap]);
    }
  };
})();

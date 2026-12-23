// 物を見つける計算。画面が止まらないよう、別スレッドで動かす
importScripts('vision.js', '../vision/ort.wasm.min.js');

const { DS } = self,
  SIZE = DS.VISION_SIZE;
// GitHub Pages では複数スレッドの計算に必要な設定ができないので、1つで動かす
self.ort.env.wasm.numThreads = 1;

const canvas = new OffscreenCanvas(SIZE, SIZE),
  ctx = canvas.getContext('2d', { willReadFrequently: true }),
  input = new Float32Array(3 * SIZE * SIZE);
let session;

// 最初に、計算の部品とモデルを受け取る
async function open([wasm, model]) {
  self.ort.env.wasm.wasmBinary = wasm;
  self.ort.env.wasm.wasmPaths = {
    mjs: new URL('../vision/ort-wasm-simd-threaded.mjs', self.location.href).href,
  };
  session = await self.ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ['wasm'],
  });
  postMessage({ ready: true });
}

onmessage = async ({ data: { files, bitmap } }) => {
  try {
    if (files) return await open(files);
    const t = performance.now(),
      scale = SIZE / Math.max(bitmap.width, bitmap.height),
      w = Math.round(bitmap.width * scale),
      h = Math.round(bitmap.height * scale);
    ctx.fillStyle = 'rgb(114,114,114)'; // 余白の色は学習のときと同じにする
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const px = ctx.getImageData(0, 0, SIZE, SIZE).data,
      n = SIZE * SIZE;
    // このモデルの色の順は、青・緑・赤
    for (let i = 0; i < n; i++) {
      input[i] = px[i * 4 + 2];
      input[n + i] = px[i * 4 + 1];
      input[2 * n + i] = px[i * 4];
    }
    const res = await session.run({
      [session.inputNames[0]]: new self.ort.Tensor('float32', input, [1, 3, SIZE, SIZE]),
    });
    // 枠は、映像の幅と高さを1とした割合で返す
    const found = DS.visionDecode(res[session.outputNames[0]].data).map((f) => ({
      k: f.k,
      p: f.p,
      x: f.x / w,
      y: f.y / h,
      w: f.w / w,
      h: f.h / h,
    }));
    postMessage({ found, ms: performance.now() - t });
  } catch (e) {
    postMessage({ error: String(e) });
  }
};

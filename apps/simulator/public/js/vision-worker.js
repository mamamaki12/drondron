// 物を見つける計算。画面が止まらないよう、別スレッドで動かす
importScripts('vision.js', '../vision/ort.wasm.min.js');

const { DS } = self,
  SIZE = DS.VISION_SIZE,
  root = new URL('../vision/', self.location.href).href;
// GitHub Pages では複数スレッドの計算に必要な設定ができないので、1つで動かす
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = root;

const canvas = new OffscreenCanvas(SIZE, SIZE),
  ctx = canvas.getContext('2d', { willReadFrequently: true }),
  input = new Float32Array(3 * SIZE * SIZE);
const model = ort.InferenceSession.create(root + 'yolox_nano.onnx', {
  executionProviders: ['wasm'],
});
model.then(
  () => postMessage({ ready: true }),
  (e) => postMessage({ error: String(e) }),
);

onmessage = async ({ data: bitmap }) => {
  try {
    const t = performance.now(),
      session = await model,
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
      [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]),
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

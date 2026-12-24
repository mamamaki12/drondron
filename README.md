# ドローン教習場・ドローン自律飛行

ブラウザで動く、ドローンの3Dフライトシミュレーターです。使い道ごとに、2つのアプリに分かれています。

| アプリ               | できること                                                                                                            | 公開先                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **ドローン教習場**   | 操縦の練習。離陸・ホバリングから、国家試験（二等・一等）の実技に合わせたコース、FPVレースまで、14種類の教習と自由飛行 | https://mamamaki12.github.io/drondron/      |
| **ドローン自律飛行** | プログラム飛行と、カメラで物を見つける飛行                                                                            | https://mamamaki12.github.io/drondron/auto/ |

## できること

### ドローン教習場（`apps/simulator`）

- 教習を飛ぶと、100点からの減点で採点します。先へ進めないときは、理由と直し方を画面に出します。
- 自動操縦のお手本を見られます。飛んだあとは、リプレイと航跡で振り返れます。
- 組んだ機体の受信機と、実在のプロポ5種類から選んだものを接続する手順（配線、設定、バインド、スティックと電波切れの確認）を練習できます。本物の機体には何も送りません。
- スマホをコントローラーにできます。パソコンに出るQRコードをスマホで読むと、スマホにはスティックとボタンだけが出て、パソコンの画面の機体が動きます。同じWi-Fiで使います。最初の設定では、左のスティックは上昇と下降だけで、回転は左右のボタンです（スマホの画面で、スティックで回す形にも替えられます）。スマホが切れたり画面が閉じたりすると、スティックが真ん中に戻り、一時停止します。

スマホと相手を見つける最初のやり取りだけ、[PeerJS](https://peerjs.com/) の無料の中継と、Google の STUN サーバー（自分のネットワークの住所を調べるもの）を使います。どちらも登録は要りません。渡るのは、つなぐための情報（IPアドレスなど）だけで、操作は端末どうしで直接、暗号化して送ります。つなぐための鍵はQRコードの中だけにあり、読んでいない人はつなげません。中継が止まっている間は、新しくつなげません。

採点の「大きくふらつく」など、資料に数値の決まりがないものは、このシミュレーターで決めた目安で判定します。実際の試験の合否を保証するものではありません。

### ドローン自律飛行（`apps/autonomy`）

- 「プログラム飛行」では、Python の書き方で命令を書くと、そのとおりに飛びます。機体は手動のときと同じ物理演算で動きます。実行中にスティックを動かすと、手動の操縦に代わります。
- プログラム飛行では、4つのモーターの出力を1つずつ画面に出します（スマホでは、一時停止の画面で小窓を「モーター」に替えます）。表示を押すと、モーターを1つずつ弱めたり止めたりして、傾き方や故障したときの動きを試せます。弱めた設定は、一覧に戻ると元に戻ります。
- 「カメラで物を見つける」では、機体カメラの映像からAIが人・車・トラックなどを見つけ、枠と名前を出します（試作）。計算は使っている端末の中だけで行い、映像はどこにも送りません。写真で学習した公開モデルなので、見落としや見間違いがあります。

### 2つのアプリで共通（`shared`）

- 最初の画面のボタンで、もう一方のアプリを開けます。
- タッチ、キーボード、ゲームパッド、USBでつないだRC送信機で操縦できます。キーボードは WASD が左スティック、矢印が右スティックで、PCでは画面のスティックのまわりにキーを表示します。
- 中央の3Dの機体を見ながら、横の一覧で部品を選べます。部品を替えると、見た目と、推進力・コントロール性・最高速度・飛行時間・重さがすぐ変わります。
- 実在するフレーム・プロペラ・モーター・電池や、プロペラガード・脚・カバーを選んで、機体を組めます。部品は92種類で、AliExpressで探すリンクを付けています。部品ごとに必要な条件と、ほかに買うものの一覧も出ます。目的別の組み方のサンプルを10個用意しています。推力、電流、電池の電圧、機体の傾きやすさは、メーカーの公表値から物理で計算します。公表値のないもの（電池の内部抵抗など）は推定です。
- 目視・追従・機体カメラの視点と、GPS・ATTI・手動の飛行モードを切り替えられます（プログラム飛行は GPS だけです）。
- 設定と成績は、使っているブラウザの中だけに、アプリごとに分けて保存します。自律飛行をはじめて開いたときは、1つのアプリだったころに書いたプログラムと、機体・操縦の設定を写します。

## プログラム飛行

「ドローン自律飛行」の一覧にある「プログラム飛行」を開きます。長さは m、角度は度、速さは m/秒です。

```python
drone.takeoff(1.5)
for i in range(4):
    drone.forward(4)
    drone.turn_right(90)
drone.land()
```

`drone.motors(左前, 右前, 左後ろ, 右後ろ)` では、4つのモーターの出力（0〜100%）を自分で決められます。呼んだあとは水平を保つ制御が止まるので、`drone.roll`・`drone.pitch` などで傾きを読み、`time.sleep(0.02)` を挟んで出力を直し続けます。`drone.hover()` や `drone.goto()` を呼ぶと、自動の制御に戻ります。見本「4つの出力で水平を保つ」から始められます。

使えるのは Python の一部です（`if`・`while`・`for`・`def`・リスト・f文字列と、`time`・`math` の一部）。使える命令は、書く画面の「使える命令」に出ます。見本は16本あり、離陸だけの短いものから、建物の周りの一周やレースのゲートくぐりまで選べます。強い風の中では、目標に着けずに止まることがあります。

## 必要なもの

- Node 24（`.nvmrc` と同じ）
- WebGL が使えるブラウザ

データベース、Docker、環境変数は使いません。

## セットアップと起動

```bash
git clone https://github.com/mamamaki12/drondron.git
```

```bash
cd drondron
```

```bash
npm install
```

```bash
npm run dev
```

http://localhost:3000/ に教習場、http://localhost:3000/auto/ に自律飛行が開きます。止めるときは、起動した画面で Ctrl+C を押します。

## コマンド

| コマンド         | 内容                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------- |
| `npm run dev`    | 元のファイルを、公開版と同じ住所の形で開く                                                |
| `npm test`       | 物理の計算、お手本の合格、プログラム飛行、2つのアプリの機能が混ざっていないことを確かめる |
| `npm run lint`   | 整形がそろっているかを確かめる                                                            |
| `npm run format` | 整形する                                                                                  |
| `npm run build`  | 公開するファイルを `dist/`（自律飛行は `dist/auto/`）に作る                               |
| `npm start`      | `dist/` を開く（`build` のあと）                                                          |

## ファイル

npm の workspaces を使ったモノレポです。アプリは `apps/` の下に1つずつ置き、2つのアプリで使うものは `shared/` に1つだけ置きます。公開するときに、`shared/public/` の上に `apps/<名前>/public/` を重ねて、それぞれのアプリを作ります。

| 場所                                                         | 内容                                                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/site.js`                                              | 公開するファイルの組み立てと、手元で開くサーバー                                                                                            |
| **共通**                                                     |                                                                                                                                             |
| `shared/public/js/flight.js`                                 | 飛行画面（3D、カメラ、計器、スティック、設定）。アプリだけの機能は、それぞれの `main.js` から渡す                                           |
| `shared/public/js/physics.js`                                | 機体の動き、風、電池、自動操縦                                                                                                              |
| `shared/public/js/parts.js`                                  | 部品の公表値（出典つき）と、機体の諸元の計算                                                                                                |
| `shared/public/js/build.js`                                  | 部品の説明と、組んだ機体のまとめ                                                                                                            |
| `shared/public/js/garage.js`                                 | 部品を選ぶ画面（3Dの機体・部品の一覧・性能）                                                                                                |
| `shared/public/js/places.js`                                 | ゲートと火の見やぐらの場所                                                                                                                  |
| `shared/public/js/world.js`                                  | 河川敷の景色とコース                                                                                                                        |
| `shared/public/js/drones.js`                                 | 機体の形と音                                                                                                                                |
| `shared/public/js/model.js`                                  | 部品で組む機体の3Dの形と質感                                                                                                                |
| `shared/public/js/input.js`                                  | タッチ、キーボード、コントローラー                                                                                                          |
| `shared/public/js/three.min.js`                              | 3D表示の部品（three.js r160）                                                                                                               |
| `shared/html/`                                               | 2つの `index.html` に差し込む、共通の画面                                                                                                   |
| **ドローン教習場**                                           |                                                                                                                                             |
| `apps/simulator/public/js/main.js`                           | 教習の一覧、お手本、採点の結果、リプレイ                                                                                                    |
| `apps/simulator/public/js/lessons.js`                        | 教習の手順、採点、進めない理由の文                                                                                                          |
| `apps/simulator/public/js/link.js`                           | プロポの公表値、配線・設定の正解、バインドと電波切れの動き                                                                                  |
| `apps/simulator/public/js/linkui.js`                         | プロポと受信機を接続する画面                                                                                                                |
| `apps/simulator/public/js/phone.js`                          | スマホとパソコンの接続（中継、直接の通信、鍵の確認）                                                                                        |
| `apps/simulator/public/js/phoneui.js`                        | スマホをつなぐ画面と、つながり具合の表示（パソコン側）                                                                                      |
| `apps/simulator/public/phone.html`・`phone.css`・`js/pad.js` | スマホのコントローラーの画面                                                                                                                |
| `apps/simulator/public/js/qrcode.js`                         | QRコードを作る部品                                                                                                                          |
| `apps/simulator/icon/render.html`                            | ホーム画面用アイコンの元（開くと3Dで描く。大きさを変えた画像は `public/` に置く。自律飛行のものは、地の色を緑に替えて黄色い枠を足した画像） |
| `apps/*/public/tab-icon.svg`                                 | タブ用アイコンの元。`tab-icon.png` は、SVG を使えないブラウザ向けの同じ絵                                                                   |
| **ドローン自律飛行**                                         |                                                                                                                                             |
| `apps/autonomy/public/js/main.js`                            | プログラムの実行、モーターの出力と調整、見つけた物の枠                                                                                      |
| `apps/autonomy/public/js/flights.js`                         | 選べる飛び方                                                                                                                                |
| `apps/autonomy/public/js/program.js`                         | プログラム飛行の命令と実行、見本                                                                                                            |
| `apps/autonomy/public/js/editor.js`                          | プログラムを書く画面                                                                                                                        |
| `apps/autonomy/public/js/targets.js`                         | カメラで見つける的（人・車など）の形と置く場所                                                                                              |
| `apps/autonomy/public/js/vision.js`                          | 物を見つける計算の受け渡しと、結果を枠に直す処理                                                                                            |
| `apps/autonomy/public/js/vision-worker.js`                   | 物を見つける計算（別スレッド）                                                                                                              |
| `apps/autonomy/public/vision/`                               | 学習済みモデル（YOLOX-Nano）と、動かす部品（ONNX Runtime Web 1.31.1）                                                                       |

テストは、それぞれの `tests/` にあります。

## デプロイ

`main` を取り込むプルリクエストを `prd` にマージすると、GitHub Actions がテストのあと、2つのアプリをまとめて GitHub Pages に公開します。`main` に push しただけでは公開されません。

初めて公開するときは、GitHub の Settings → Environments → `github-pages` の Deployment branches で `prd` を許可します。

## 利用について

無断転載・再配布不可。ただし、同梱の次の部品は、それぞれのライセンスに従います。

- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4：MIT（表示は `apps/simulator/public/js/qrcode.js` の先頭）
- three.js：MIT（表示は `shared/public/js/three.min.js` の先頭）
- ONNX Runtime Web：MIT（`apps/autonomy/public/vision/LICENSE-onnxruntime.txt`）
- 学習済みモデル [YOLOX-Nano](https://github.com/Megvii-BaseDetection/YOLOX)：Apache-2.0（`apps/autonomy/public/vision/LICENSE-yolox.txt`）。配布元のファイルをそのまま使っています。

採点とコースのもとにした資料：国土交通省の実地試験実施細則 [二等](https://www.mlit.go.jp/koku/content/001971375.pdf)・[一等](https://www.mlit.go.jp/koku/content/001971374.pdf)（マルチローター）

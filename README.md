# ドローン教習場

ドローンの操縦を練習する、ブラウザで動く3Dフライトシミュレーターです。離陸・ホバリングから、国家試験（二等・一等）の実技に合わせたコース、FPVレースまで、14種類の教習と自由飛行があります。

公開先：https://mamamaki12.github.io/drondron/

## できること

- 教習を飛ぶと、100点からの減点で採点します。先へ進めないときは、理由と直し方を画面に出します。
- 「プログラム飛行」では、Python の書き方で命令を書くと、そのとおりに飛びます。機体は手動のときと同じ物理演算で動きます。実行中にスティックを動かすと、手動の操縦に代わります。
- 自動操縦のお手本を見られます。飛んだあとは、リプレイと航跡で振り返れます。
- タッチ、キーボード、ゲームパッド、USBでつないだRC送信機で操縦できます。
- 実在するフレーム・プロペラ・モーター・電池や、プロペラガード・脚・カバーを選んで、機体を組めます。部品は92種類で、AliExpressで探すリンクを付けています。部品ごとに必要な条件と、ほかに買うものの一覧も出ます。目的別の組み方のサンプルを10個用意しています。推力、電流、電池の電圧、機体の傾きやすさは、メーカーの公表値から物理で計算します。公表値のないもの（電池の内部抵抗など）は推定です。
- 組んだ機体の受信機と、実在のプロポ5種類から選んだものを接続する手順（配線、設定、バインド、スティックと電波切れの確認）を練習できます。本物の機体には何も送りません。
- 目視・追従・機体カメラの視点と、GPS・ATTI・手動の飛行モードを切り替えられます。
- 設定と成績は、使っているブラウザの中だけに保存します。

採点の「大きくふらつく」など、資料に数値の決まりがないものは、このシミュレーターで決めた目安で判定します。実際の試験の合否を保証するものではありません。

## プログラム飛行

一覧の「自由飛行」にある「プログラム飛行」を開きます。長さは m、角度は度、速さは m/秒です。

```python
drone.takeoff(1.5)
for i in range(4):
    drone.forward(4)
    drone.turn_right(90)
drone.land()
```

使えるのは Python の一部です（`if`・`while`・`for`・`def`・リスト・f文字列と、`time`・`math` の一部）。使える命令は、書く画面の「使える命令」に出ます。見本は15本あり、離陸だけの短いものから、建物の周りの一周やレースのゲートくぐりまで選べます。強い風の中では、目標に着けずに止まることがあります。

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

http://localhost:3000 を開きます。止めるときは、起動した画面で Ctrl+C を押します。

## コマンド

| コマンド         | 内容                                                            |
| ---------------- | --------------------------------------------------------------- |
| `npm run dev`    | `apps/simulator/public/` を http://localhost:3000 で開く        |
| `npm test`       | 物理の計算、お手本の合格、プログラム飛行を確かめる              |
| `npm run lint`   | 整形がそろっているかを確かめる                                  |
| `npm run format` | 整形する                                                        |
| `npm run build`  | 公開するファイルを `apps/simulator/dist/` に作る                |
| `npm start`      | `apps/simulator/dist/` を公開版と同じ形で開く（`build` のあと） |

## ファイル

npm の workspaces を使ったモノレポです。アプリは `apps/` の下に1つずつ置きます。上のコマンドは、リポジトリのいちばん上で実行します。

| 場所                                    | 内容                                                       |
| --------------------------------------- | ---------------------------------------------------------- |
| `apps/simulator/public/js/physics.js`   | 機体の動き、風、電池、お手本の自動操縦                     |
| `apps/simulator/public/js/parts.js`     | 部品の公表値（出典つき）と、機体の諸元の計算               |
| `apps/simulator/public/js/build.js`     | 部品を選ぶ画面                                             |
| `apps/simulator/public/js/link.js`      | プロポの公表値、配線・設定の正解、バインドと電波切れの動き |
| `apps/simulator/public/js/linkui.js`    | プロポと受信機を接続する画面                               |
| `apps/simulator/public/js/lessons.js`   | 教習の手順、採点、進めない理由の文                         |
| `apps/simulator/public/js/world.js`     | 河川敷の景色とコース                                       |
| `apps/simulator/public/js/drones.js`    | 機体の形と音                                               |
| `apps/simulator/public/js/input.js`     | タッチ、キーボード、コントローラー                         |
| `apps/simulator/public/js/program.js`   | プログラム飛行の命令と実行、見本                           |
| `apps/simulator/public/js/editor.js`    | プログラムを書く画面                                       |
| `apps/simulator/public/js/main.js`      | 画面、視点、リプレイ、設定                                 |
| `apps/simulator/public/js/three.min.js` | 3D表示の部品（three.js r160）                              |
| `apps/simulator/tests/`                 | テスト                                                     |

## デプロイ

`main` を取り込むプルリクエストを `prd` にマージすると、GitHub Actions がテストのあと GitHub Pages に公開します。`main` に push しただけでは公開されません。

初めて公開するときは、GitHub の Settings → Environments → `github-pages` の Deployment branches で `prd` を許可します。

## 利用について

無断転載・再配布不可。ただし、同梱の three.js は MIT ライセンスです（表示は `apps/simulator/public/js/three.min.js` の先頭にあります）。

採点とコースのもとにした資料：国土交通省の実地試験実施細則 [二等](https://www.mlit.go.jp/koku/content/001971375.pdf)・[一等](https://www.mlit.go.jp/koku/content/001971374.pdf)（マルチローター）

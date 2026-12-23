# ドローン教習場

ドローンの操縦を練習する、ブラウザで動く3Dフライトシミュレーターです。離陸・ホバリングから、国家試験（二等・一等）の実技に合わせたコース、FPVレースまで、14種類の教習と自由飛行があります。

公開先：https://mamamaki12.github.io/drondron/

## できること

- 教習を飛ぶと、100点からの減点で採点します。先へ進めないときは、理由と直し方を画面に出します。
- 自動操縦のお手本を見られます。飛んだあとは、リプレイと航跡で振り返れます。
- タッチ、キーボード、ゲームパッド、USBでつないだRC送信機で操縦できます。
- 目視・追従・機体カメラの視点と、GPS・ATTI・手動の飛行モードを切り替えられます。
- 設定と成績は、使っているブラウザの中だけに保存します。

採点の「大きくふらつく」など、資料に数値の決まりがないものは、このシミュレーターで決めた目安で判定します。実際の試験の合否を保証するものではありません。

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
| `npm test`       | 物理の計算と、お手本が全教習に合格するかを確かめる              |
| `npm run lint`   | 整形がそろっているかを確かめる                                  |
| `npm run format` | 整形する                                                        |
| `npm run build`  | 公開するファイルを `apps/simulator/dist/` に作る                |
| `npm start`      | `apps/simulator/dist/` を公開版と同じ形で開く（`build` のあと） |

## ファイル

npm の workspaces を使ったモノレポです。アプリは `apps/` の下に1つずつ置きます。上のコマンドは、リポジトリのいちばん上で実行します。

| 場所                                    | 内容                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `apps/simulator/public/js/physics.js`   | 機体の動き、風、電池、お手本の自動操縦                                      |
| `apps/simulator/public/js/lessons.js`   | 教習の手順、採点、進めない理由の文                                          |
| `apps/simulator/public/js/world.js`     | 河川敷の景色とコース                                                        |
| `apps/simulator/public/js/drones.js`    | 機体の形と音                                                                |
| `apps/simulator/public/js/input.js`     | タッチ、キーボード、コントローラー                                          |
| `apps/simulator/public/js/main.js`      | 画面、視点、リプレイ、設定                                                  |
| `apps/simulator/public/js/three.min.js` | 3D表示の部品（three.js r160）                                               |
| `apps/simulator/tests/`                 | テスト                                                                      |
| `apps/simulator/icon/render.html`       | アプリアイコンの元（開くと3Dで描く。大きさを変えた画像は `public/` に置く） |

## デプロイ

`main` を取り込むプルリクエストを `prd` にマージすると、GitHub Actions がテストのあと GitHub Pages に公開します。`main` に push しただけでは公開されません。

初めて公開するときは、GitHub の Settings → Environments → `github-pages` の Deployment branches で `prd` を許可します。

## 利用について

無断転載・再配布不可。ただし、同梱の three.js は MIT ライセンスです（表示は `apps/simulator/public/js/three.min.js` の先頭にあります）。

採点とコースのもとにした資料：国土交通省の実地試験実施細則 [二等](https://www.mlit.go.jp/koku/content/001971375.pdf)・[一等](https://www.mlit.go.jp/koku/content/001971374.pdf)（マルチローター）

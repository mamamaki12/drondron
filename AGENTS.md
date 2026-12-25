# ドローン教習場（drondron）の作業ルール

## アプリの概要

ドローンの3Dフライトシミュレーター。使い道ごとに、2つのアプリに完全に分けてある。機能とファイルの一覧は `README.md`。

- ドローン教習場（`apps/simulator`、https://mamamaki12.github.io/drondron/ ）：操縦の練習。目的は、使う人の操縦がうまくなること。
- ドローン自律飛行（`apps/autonomy`、https://mamamaki12.github.io/drondron/auto/ ）：プログラム飛行と、カメラで物を見つける飛行（YOLOX）。

教習場にプログラム飛行やカメラの画面・ボタン・命令を、自律飛行に教習や採点を出さない（`tests/files.test.js` で確かめる）。例外は、最初の画面にある、もう一方のアプリを開くボタン（`.to`）だけ。

## 技術構成

- npm の workspaces を使ったモノレポ。アプリは `apps/<名前>/` に置き、それぞれに `package.json` を持たせる。整形の設定と CI は、いちばん上で共通にする。
- 両方のアプリで使うものは `shared/` に1つだけ置き、コピーを作らない。`tools/site.js` が、`shared/public/` の上に `apps/<名前>/public/` を重ねて `dist/` を作る。飛行画面は `shared/public/js/flight.js` で、アプリだけの機能は、それぞれの `main.js` から渡す。
- どちらも、HTML・CSS・素の JavaScript と、同梱の three.js r160。バンドルはしない。各ファイルは `<script>` で順に読み込み、グローバルの `DS` でつながる。
- Node 24（`.nvmrc`）。Node はテスト・整形・開発サーバーだけに使う。
- 静的なサイトなので、公開は GitHub Pages。`/drondron/` と `/drondron/auto/` の下で動くよう、パスは相対で書く。
- 物理は 500Hz。`DS.coach` がお手本の自動操縦で、黄色い輪はその操縦のスティック位置を示す。

## コマンド

すべてリポジトリのいちばん上で実行する。`build` と `test` は、全アプリ分をまとめて動かす。

- セットアップ：`npm install`
- 起動：`npm run dev`（http://localhost:3000/ と http://localhost:3000/auto/ ）
- 確認：`npm test`・`npm run lint`・`npm run build`
- 整形：`npm run format`
- デスクトップアプリ（`apps/desktop`、Electron。`dist/` をそのまま開くので、画面の機能はここに書かない）：`npm run desktop`・`npm run desktop:dist`

## ブランチ・コミット・PR

1. `main` から作業ブランチを作る。名前は `feat/`・`fix/`・`docs/`・`chore/` と短い説明（AIツール名の接頭辞は使わない）。
2. コミット文は日本語で、先頭に種類を付ける（例：`fix: ○○を直す`）。
3. push して `main` 向けの PR を作る。本文は `.github/pull_request_template.md` の見出しに合わせ、修正前と修正後のスクリーンショットを付ける。
4. 公開するときは、`main` を取り込む PR を `prd` 向けに作り、マージコミットで取り込む。`prd` へ直接 push しない。

PR を作るのとマージするのは、頼まれたときだけ。

## push する前に確かめること

- 上の「確認」のコマンドを通す。
- ブラウザで開き、変えた画面を操作して、エラーが出ないことを見る。`shared/` を変えたら、2つのアプリの両方で見る。
- 画面を変えたら、次の大きさで重なりとはみ出しが無いことを見る：594×242 と 320×585（スマホのアプリ内表示）、667×375、390×700、1280×720。
- 音は、実物の iPhone（マナーモード）で鳴るかを確かめるまで「確認済み」と書かない。

## My海馬

作業の最初に `mamamaki12/my-kaiba-ai` の `AGENTS.md` を読み、「アプリのリポジトリから使うとき」に従う。読めない環境では、記録なしで作業し、最後にそう伝える。

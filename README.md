# ボードゲーム大全 ONLINE

いろいろなボードゲームをブラウザで遊べるWebアプリ（アソビ大全風の3Dテーブル）。
現在遊べるゲーム：**TAGIRON**（2〜4人）・**YOMEN**（2人）・**ナナ カードゲーム**（2〜6人）・**アルゴ**（2〜4人・タッグバトル）。モアイロンリは準備中。

## ファイル構成
```
index.html                 タイトル（ゲーム一覧）・ロビー
css/style.css              全体のスタイル
js/app.js                  ハブ：タイトル → ルーム（ゲーム選択・CPU追加・観戦）→ ゲーム
js/core/room.js            ルーム機構（OnlineRoom=Firebase / LocalRoom=ひとりで遊ぶ）
js/core/intro.js           共通の準備演出（バナー・先攻決めルーレット）
js/core/table3d.js         共通3Dテーブル（フェルト・カメラ・影・アニメ）
js/core/ui.js              モーダル・トースト・アバター
js/core/sfx.js             効果音
js/games/registry.js       ゲーム一覧（ここに追加するとタイトルに並ぶ）
js/games/tagiron/          TAGIRON（rules / cpu / textures / index）
js/games/yomen/            YOMEN（rules / cpu / index）
js/games/nana/             ナナ カードゲーム（ナナ/TRIO SIMPLE/SPICY・クリスマス・タッグマッチ）
js/games/algo/             アルゴ（2〜4人・タッグバトル）
js/firebase-config.js      Firebase 設定（各自用意。sample をコピー）
database.rules.json        Realtime Database ルール例
```

## 動かし方
ES Modules を使うので、GitHub Pages かローカルサーバーで開いてください（ダブルクリックでは動きません）。
```
npx serve .     または    python -m http.server 8000
```

## オンライン
1. `js/firebase-config.sample.js` を `js/firebase-config.js` にコピーして設定値を貼る（無ければCPU戦のみ）
2. Firebase で匿名ログインを有効化、Realtime Database に `database.rules.json` のルールを追加
3. 承認済みドメインに GitHub Pages のドメインを追加

ルームは `DB_ROOT/rooms/{コード}` に保存され、`gameKey` でどのゲームの部屋かを判別します。
招待リンク（`?room=ABCD`）を送ると参加欄にコードが入ります。

## 遊ぶ流れ
タイトルで「ルームをつくる / 参加 / ひとりで遊ぶ」→ ルームでホストがゲームを選び、CPUを追加 → 開始。
ゲーム中に入った人は観戦になります（ルーム内で「観戦にまわる」も可）。CPUはホストの端末が動かします。

## 新しいゲームを追加するとき
`js/games/○○/index.js` に `createGame / applyAction / normalize / mount / rulesHTML` を用意し、
`registry.js` に1項目追加します。

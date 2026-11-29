# Nostr Advent Tree

Nostrユーザーが1日1回ガチャを引いてオーナメントを飾り、みんなで1本のクリスマスツリーを育てるWeb企画。
サーバーは持たず、データはすべてNostrのリレーに保存する。

- 2026: https://petansayu.github.io/nostr-advent-tree/2026/
- テスト用の設定: `?test=1&date=2026-12-10`（dタグ・tタグがテスト用になり、本番のデータと混ざらない）

## 開発

```
npm install
npm run dev      # http://localhost:5173/nostr-advent-tree/2026/
npm test         # ガチャ・判定などのテスト
npm run build
node scripts/check-relays.mjs [tタグ]   # 各リレーに保存されているか確かめる
```

## 年ごとの設定

`src/config/<年>.ts` に、期間・タグ・ガチャの文字列・オーナメント一覧・成長演出をまとめている。
来年は設定ファイルと `<年>/index.html`、`src/years/<年>.ts` を足し、`vite.config.ts` の input に追加する。
**公開済みの年の設定（特にオーナメントの並び順とガチャの文字列）は変えない。**

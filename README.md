# 将棋AI

Vercel Function 上で [YaneuraOu](https://github.com/yaneurao/YaneuraOu) の WebAssembly 版
（`@mizarjp/yaneuraou.k-p`、NNUE KP256）を動かし、`/api/move` 経由で対局できる将棋AIです。
端末側の SharedArrayBuffer 対応に依存しません。

## 機能

- 先手・後手の選択
- 強さ5段階（SkillLevel と思考時間で調整）
- 合法手ハイライト、持ち駒、成り選択
- 評価値・探索深さ・局面数・読み筋の表示
- 待った、投了、千日手・詰み判定
- USI棋譜のコピー
- 初心者向けの駒の動きガイド（駒を選ぶと動きを表示）

## 開発

```sh
npm install
npm run dev
```

YaneuraOu WASM は `SharedArrayBuffer` を使うため、COOP/COEP ヘッダーが必要です。
開発・プレビューサーバーと Vercel 用の `vercel.json` には設定済みです。

```sh
npm run build
npm run preview
```

## ライセンス

このプロジェクトは GPL-3.0-only です。YaneuraOu および
`@mizarjp/yaneuraou.k-p` も GPL-3.0 で配布されています。
将棋ルール処理には MIT ライセンスの [tsshogi](https://github.com/sunfish-shogi/tsshogi) を使っています。

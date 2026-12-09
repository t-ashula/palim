# ADR-0076: Window のセッション履歴

## ステータス

accepted

## コンテキスト

palim の Window は現在の Document とその URL を提供している。HTML Standard の History は、同じ Document を表示したままセッション履歴と URL を変更できる。

履歴による URL の変更は Document や Location を読むスクリプトにも観測される。Window が管理する現在の文書とブラウジングコンテキストに対応したセッション履歴を扱う方針が必要である。

## 決定

- `@palim/window` がブラウジングコンテキストごとのセッション履歴と History を提供する
- 同一文書の履歴更新には、HTML Standard の URL 書き換え制約を適用する
- `@palim/scripting` が History を page realm に公開し、履歴 state に関する ECMAScript 値の変換を担当する

## 影響

- page script は同一文書のセッション履歴を更新できる
- Document と Location は同じ履歴更新を反映する

## 代替案

### Document の URL だけを変更する

セッション履歴と state が保存されず、History の動作を提供できないため採用しない。

## 参考資料

- [HTML Standard の History interface](https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-history-interface)

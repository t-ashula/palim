# ADR-0073: HTMLElement の rendered text

## ステータス

accepted

## コンテキスト

palim は `HTMLElement.innerText` と `HTMLElement.outerText` を公開しているが、現在の getter は DOM の `textContent` をそのまま返し、setter は入力全体を単一の Text node として扱う。

`innerText` と `outerText` の getter は、DOM tree だけでなく、element が生成する CSS box、`display`、`visibility`、`white-space`、text transformation、line break、および置換要素を使用して rendered text を返す。
一方、render されていない element では DOM の descendant text を返す。
Setter は入力内の改行を `br` と Text node へ変換し、`innerText` では子を置換し、`outerText` では対象 element を置換して隣接 Text node を結合する。

ADR-0072 は DOM object と HTMLElement API を `@palim/core`、CSS box、line box、text measurement、および box fragment を `@palim/layout` の担当としている。
`@palim/core` から `@palim/layout` への依存を追加せず、HTMLElement API が現在の layout 結果を使って rendered text を取得する方法を決める必要がある。

## 決定

- `@palim/core` は `HTMLElement.innerText` と `HTMLElement.outerText` の DOM API、setter による node 生成と tree mutation、および layout を利用できない場合の descendant text を提供する
- `@palim/layout` は CSS box、line box、computed value、および box fragment から rendered text を生成する
- `@palim/layout` は Document に対応する rendered text 取得処理を `@palim/core` へ提供し、`@palim/core` は `@palim/layout` を import しない
- `@palim/window` は active Document と viewport を layout へ渡す既存処理によって rendered text 取得処理を利用可能にする
- getter は element が rendered text を持つ場合に layout の結果を返し、render されていない場合または layout を利用できない場合に descendant text を返す
- `innerText` setter は改行を `br` と Text node へ変換して element の子を置換する
- `outerText` setter は改行を `br` と Text node へ変換して element 自身を置換し、置換位置の隣接 Text node を結合する
- page realm binding は文字列変換、`@palim/core` の HTMLElement API の呼び出し、および戻り値・例外の page realm への変換だけを行う

## 影響

- `innerText` と `outerText` の getter は DOM 順の文字列ではなく、現在の CSS box と line break を反映する
- `display: none` など box を生成しない subtree と、browsing context を持たない Document では descendant text を返す
- `@palim/layout` の line box と text fragment は element geometry と rendered text で共有される
- style、stylesheet、DOM、viewport、および font metrics の変更後は、次の getter 呼び出しで新しい layout 結果を使用する
- `@palim/core`、`@palim/layout`、`@palim/window` の依存方向は ADR-0072 から変わらない

## 代替案

### `@palim/core` で CSS box を再計算する

CSS box、line wrapping、および `white-space` の処理が `@palim/layout` と重複し、element geometry と rendered text が異なる layout 結果を使うため採用しない。

### `@palim/core` から `@palim/layout` を import する

ADR-0072 が決定した package 依存と逆向きの依存が生じるため採用しない。

### `@palim/window` だけに `innerText` と `outerText` を実装する

HTMLElement API の DOM mutation と例外条件が Window ごとの wrapper へ分散し、`@palim/core` の HTMLElement と page realm の HTMLElement で異なる処理になるため採用しない。

## 参考資料

- [ADR-0025](./0025-dom-interface-binding-implementation.md)
- [ADR-0041](./0041-web-idl-realm-binding-boundary.md)
- [ADR-0056](./0056-element-geometry-css-box-layout.md)
- [ADR-0072](./0072-css-processing-and-layout-package.md)
- [Design log](../design-log/0073-html-element-rendered-text.md)
- [HTML Living Standard: The innerText and outerText properties](https://html.spec.whatwg.org/multipage/dom.html#the-innertext-idl-attribute)

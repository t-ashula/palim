# ADR-0072: CSS 処理と layout package の分担

## ステータス

accepted

## コンテキスト

palim は CSS syntax、property の検証、style declaration、stylesheet、CSS rule、cascade、computed value、および CSS box layout を複数の package で処理している。
現在の `@palim/core` は CSSOM object と DOM および HTML の状態に加えて、CSS tokenization、property の検証、declaration の解析、および stylesheet の解析を提供している。
`@palim/css` は `@palim/core` の DOM object と CSSOM object を直接参照し、cascade、computed value、CSS box の生成、および配置を提供している。

CSS text の解析、property 定義、cascade、および computed value は、DOM object を直接操作しなくても処理できる。
これらが `Document`、`Element`、`ShadowRoot`、HTML element class、および CSSOM object を直接参照すると、CSS の仕様に従う処理を単独で検証できず、DOM および HTML の変更が CSS parser と値計算へ波及する。

一方、`CSSStyleDeclaration`、`CSSStyleSheet`、CSS rule、style attribute、および stylesheet owner node は、page script が参照する object identity と DOM の状態を維持する必要がある。
CSS box の生成と配置は、DOM tree、computed value、viewport、および font metrics を使用し、box fragment、使用寸法、および座標を生成する。
CSS の仕様に従う処理、DOM と CSSOM の状態、および box layout の担当を分ける必要がある。

## 決定

- `@palim/css` は DOM object と HTML element class に依存しない CSS 処理を所有する
- `@palim/css` は CSS syntax、property、descriptor、keyword、value grammar、declaration、stylesheet syntax、selector syntax、cascade、custom property、および computed value を提供する
- `@palim/css` が使用する property、descriptor、keyword、および value grammar の定義は、参照する CSS 仕様から生成できる形で保持する
- `@palim/css` は CSSOM object を生成または保持しない
- `@palim/core` は DOM object、HTML element、CSSOM object、style attribute、および stylesheet state を所有する
- `@palim/core` は DOM、HTML、および CSSOM の現在状態と `@palim/css` のCSS処理を組み合わせる
- `@palim/core` は page script が参照する `CSSStyleDeclaration`、`CSSStyleSheet`、各 CSS rule、および readonly computed declaration の object identity を維持する
- CSS box の生成、used value、box fragment の配置、element geometry、および hit testing は `@palim/layout` が所有する
- `@palim/layout` は `@palim/core` が提供する DOM object と computed value を使用し、CSS syntax、property 検証、declaration、stylesheet syntax、cascade、および computed value を重複して提供しない
- `@palim/css` は `@palim/core` と `@palim/layout` に依存しない
- `@palim/core` は `@palim/css` に依存し、`@palim/layout` に依存しない
- `@palim/layout` は `@palim/core` に依存する
- `@palim/window` は active Document と viewport の寸法を所有し、layout に使用する Document と viewport を `@palim/layout` へ渡す
- layout の寸法が必要な resolved value と element geometry は、`@palim/layout` が生成した同じ box fragment と used value を参照する

## 影響

- CSS syntax、property 定義、declaration、stylesheet syntax、selector syntax、cascade、および computed value を DOM や HTML parser を使わずに検証できる
- `@palim/core` の CSSOM object は `@palim/css` の解析結果を使用し、DOM および HTML の状態だけを直接更新する
- `@palim/css` の property 定義を declaration の検証、cascade、および computed value で共有できる
- `Window.getComputedStyle()` は `@palim/core` が保持する DOM および CSSOM state と `@palim/css` の computed value処理を使用する
- `@palim/layout` の公開機能は box layout、used value、geometry、および hit testing に限定される
- CSS property の追加は `@palim/layout` の変更を必須とせず、box layout に影響する property だけが layout の追加対応を必要とする
- `@palim/core` にある CSS parser と property 定義を `@palim/css` へ移し、現在の `@palim/css` にある DOM および CSSOM の走査を `@palim/core` へ移す必要がある
- 現在の `@palim/css` にある box layout を `@palim/layout` へ分離する必要がある
- ADR-0056 の `@palim/css` が DOM object を直接使用して cascade、computed value、および layout を提供する決定を置き換える

## 代替案

### CSS の解析、cascade、および computed value を `@palim/core` が所有する

DOM object を必要としない CSS 処理まで DOM、HTML、および CSSOM の実装と同じ package に置かれ、CSS 仕様に従う処理を単独で利用または検証できないため採用しない。

### `@palim/css` が DOM object と CSSOM object を直接操作する

CSS 処理が `@palim/core` の具象 class と状態更新に依存し、CSS parser、cascade、および computed value を DOM と切り離して検証できないため採用しない。

### CSSOM object を `@palim/css` へ移す

CSSOM object は DOM object、HTML element の `style` 属性、stylesheet owner node、および page realm への公開と同じ object identity を維持する必要があるため採用しない。

### CSS 処理と box layout を単一の `@palim/css` に置く

CSS text と property を処理する機能が DOM tree、viewport、font metrics、および geometry を必要とする layout に依存するため採用しない。

### layout package を `@palim/rendering` とする

今回の package は painting、compositing、および画像出力を提供せず、CSS box とその配置を扱うため採用しない。

## 参考資料

- [ADR-0041](./0041-web-idl-realm-binding-boundary.md)
- [ADR-0046](./0046-multi-package-capability-boundaries.md)
- [ADR-0056](./0056-element-geometry-css-box-layout.md)
- [ADR-0059](./0059-cssom-stylesheet-objects.md)
- [ADR-0066](./0066-css-namespace.md)
- [ADR-0070](./0070-css-rule-object-model.md)
- [ADR-0071](./0071-css-declaration-state.md)
- [Design log](../design-log/0072-css-processing-and-layout-package.md)
- [CSS Syntax Module](https://drafts.csswg.org/css-syntax/)
- [CSS Object Model](https://drafts.csswg.org/cssom/)
- [CSS Cascading and Inheritance](https://drafts.csswg.org/css-cascade/)
- [CSS Values and Units](https://drafts.csswg.org/css-values/)
- [CSS Display Module](https://drafts.csswg.org/css-display/)
- [CSSOM View Module](https://drafts.csswg.org/cssom-view/)

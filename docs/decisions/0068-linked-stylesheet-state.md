# ADR-0068: link element の stylesheet state

## ステータス

accepted

## コンテキスト

palim は `style` element に関連する stylesheet を CSSOM と computed value に使用しているが、`link` element が取得した external stylesheet は resource の取得後に保持していない。

HTML Standard は stylesheet link に disabled 属性とは別の explicitly enabled state を定め、disabled 属性の除去、DOM tree からの切断と再接続、clone、および rel 属性の変更に対する状態を規定している。CSSOM は link element に関連する stylesheet を Document の stylesheet collection に含め、stylesheet の disabled state に応じて style rule の適用を制御する。

このため、link element が取得した stylesheet、HTML が定める explicitly enabled state、および CSSOM と computed value が参照する stylesheet state の所有を定める必要がある。

## 決定

- `@palim/core` は `HTMLLinkElement` の explicitly enabled state と、link element に関連する `CSSStyleSheet` を所有する
- disabled 属性が除去された link element は explicitly enabled state を保持する
- explicitly enabled state は同じ link element の切断と再接続、および rel 属性の変更では保持し、clone には複製しない
- `@palim/window` は stylesheet resource を取得し、取得した CSS から link element に関連する stylesheet を作成または除去する
- Document は `style` element と link element に関連する stylesheet を tree order で公開する
- `HTMLLinkElement.sheet` と Document の stylesheet collection は同じ stylesheet を公開する
- alternate stylesheet は取得した stylesheet を CSSOM へ公開し、explicitly enabled state と stylesheet の disabled state に従って computed value への適用を決める
- `@palim/css` は有効な link stylesheet の rule を selector matching、cascade、および computed value に使用する
- stylesheet の追加、除去、および有効状態の変更は、既に計算した computed value を無効化する

## 影響

- page script は external stylesheet の owner node、rule、および disabled state を参照できる
- disabled 属性、rel 属性、DOM tree への追加と除去によって、Document が公開する stylesheet と computed value が更新される
- alternate stylesheet は取得済みでも computed value に適用されない場合がある
- link element の clone は元の element の explicitly enabled state を継承しない
- HTTP `Link` header、preferred stylesheet set を選択する UI、および永続的な stylesheet set の保存は追加しない

## 代替案

### external stylesheet を computed value の計算時だけ解析する

`HTMLLinkElement.sheet`、Document の stylesheet collection、および page script が参照する rule と computed value が同じ stylesheet を参照できないため採用しない。

### disabled 属性だけで alternate stylesheet の適用を決める

disabled 属性を持たない alternate stylesheet と、disabled 属性の除去によって明示的に有効になった alternate stylesheet を区別できないため採用しない。

### explicitly enabled state を clone に複製する

clone は新しい link element として初期状態から処理されるため採用しない。

## 参考資料

- [ADR-0047](./0047-window-scripting-separation.md)
- [ADR-0056](./0056-element-geometry-css-box-layout.md)
- [ADR-0059](./0059-cssom-stylesheet-objects.md)
- [WHATWG HTML: The link element](https://html.spec.whatwg.org/multipage/semantics.html#the-link-element)
- [CSS Object Model: CSS Style Sheets](https://drafts.csswg.org/cssom/#css-style-sheets)
- [CSS Object Model: CSS Style Sheet Collections](https://drafts.csswg.org/cssom/#css-style-sheet-collections)

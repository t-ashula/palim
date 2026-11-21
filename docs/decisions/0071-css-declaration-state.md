# ADR-0071: CSS 宣言の構造化された状態

## ステータス

accepted

## コンテキスト

palim は element の `style` 属性と CSS rule の宣言を文字列として解析し、`CSSStyleDeclaration` から参照または変更できるようにしている。
現在の実装では、property ごとの妥当性、shorthand と longhand の関係、宣言順序、および直列化が個別の文字列処理に分かれている。

CSSOM は、宣言の追加と削除、shorthand の展開と再構成、custom property の保持、および指定値の直列化について同じ宣言状態を参照することを要求する。
page script による変更と stylesheet の解析結果を一致させるため、CSS 宣言を保持する方法を定める必要がある。

## 決定

- CSS 宣言は property、指定値、priority、および宣言順序を保持する構造化された状態として扱う
- stylesheet、rule、および `style` 属性は同じ宣言解析と直列化を使用する
- standard property の指定値は property の文法に基づいて検証し、正規化した状態を保持する
- custom property は大文字小文字を維持し、構成要素と空白を失わない状態を保持する
- shorthand の設定は対応する longhand の状態を更新し、shorthand の取得は現在の longhand から再構成する
- 宣言の追加、置換、および削除は CSSOM が定める宣言順序を更新する
- 指定値の直列化と computed value の生成は同じ property 定義を参照する
- CSS 宣言の解析、状態、および直列化は `@palim/core` が所有する

## 影響

- `style` 属性と CSS rule の宣言を同じ結果として参照できる
- `cssText`、indexed property、`getPropertyValue()`、および property accessor が同じ宣言順序を反映する
- shorthand と longhand を交互に変更した場合も、現在の宣言状態から一貫した値を取得できる
- custom property の名前、値、および priority を再解析後も維持できる
- property 文法と直列化規則を追加する際は、同じ property 定義へ追加する必要がある
- 未対応の property 文法は、対応済みとして部分的な値を保持しない

## 代替案

### 宣言文字列を操作ごとに再解析する

宣言順序と shorthand の更新結果を操作間で共有できず、同じ宣言に対する参照結果が呼び出す操作によって変わるため採用しない。

### shorthand を宣言状態として保持する

longhand の変更後に shorthand の指定時点の値が残り、現在の longhand から得られる値と一致しなくなるため採用しない。

### page realm で宣言値を正規化する

stylesheet と `style` 属性が保持する宣言状態とは別の結果になり、core API と page script の観測結果を一致させられないため採用しない。

## 参考資料

- [ADR-0025](./0025-dom-interface-binding-implementation.md)
- [ADR-0041](./0041-web-idl-realm-binding-boundary.md)
- [ADR-0059](./0059-cssom-stylesheet-objects.md)
- [ADR-0070](./0070-css-rule-object-model.md)
- [CSS Object Model](https://drafts.csswg.org/cssom/)
- [CSS Syntax Module Level 3](https://drafts.csswg.org/css-syntax-3/)

# ADR-0070: CSS rule object model の拡張

## ステータス

accepted

## コンテキスト

palim は stylesheet の style rule、import rule、および media rule を個別の CSSOM object として page script へ公開している。
一方で、それ以外の at-rule は基底の `CSSRule` として扱われるため、rule の種類に固有の状態を page script から参照または変更できない。

CSS Object Model と関連する CSS module は、keyframes、font face、namespace、page などの rule に個別の interface と状態を定義している。
stylesheet の解析結果と page script が観測する rule object を一致させるため、これらの rule の扱いを定める必要がある。

## 決定

- stylesheet の解析結果を、認識した rule の種類に対応する CSSOM object として保持する
- rule 固有の状態は、基底の rule text とは別に構造化して保持する
- rule 固有の属性または操作による変更を stylesheet、owner node、および適用される style state に反映する
- 未対応または認識できない at-rule は、対応済みの rule interface として公開しない
- CSS rule の解析、状態、および直列化は `@palim/core` が所有する
- page realm は `@palim/core` の rule object を対応する CSSOM interface として公開する

## 影響

- page script は stylesheet に含まれる rule を種類に対応した interface で参照できる
- rule の属性と `cssText` は同じ構造化された状態を反映する
- rule list の挿入、削除、および rule 固有の変更が同じ stylesheet state を更新する
- CSS animation の時間処理、font resource の取得、page layout、および未対応 at-rule の動作は個別に追加する必要がある
- 新しい rule interface を公開する際は、対応する解析、状態、直列化、および変更反映を一組として提供する必要がある

## 代替案

### すべての at-rule を基底の CSSRule として公開する

rule 固有の属性と操作を提供できず、stylesheet の解析結果と page script が観測する object が一致しないため採用しない。

### page realm が rule text を再解析する

`@palim/core` が保持する stylesheet state と page realm が生成する状態が分かれ、変更後の identity と直列化を一致させられないため採用しない。

### rule 固有の処理を computed style の計算時だけ行う

page script が rule object を参照または変更する時点では rule 固有の状態を提供できないため採用しない。

## 参考資料

- [ADR-0025](./0025-dom-interface-binding-implementation.md)
- [ADR-0041](./0041-web-idl-realm-binding-boundary.md)
- [ADR-0059](./0059-cssom-stylesheet-objects.md)
- [ADR-0066](./0066-css-namespace.md)
- [CSS Object Model](https://drafts.csswg.org/cssom/)


# ADR-0067: ShadowRoot を含む HTML serialization

## ステータス

accepted

## コンテキスト

palim は Element と ShadowRoot の `innerHTML` が使用する HTML serialization を提供しているが、attached ShadowRoot を含む markup を取得する API を提供していない。

HTML Standard は `Element.getHTML()` と `ShadowRoot.getHTML()` により、呼び出し時に指定した ShadowRoot、または serializable として作成された ShadowRoot を declarative shadow root の `template` element として serialization する。

現在の ShadowRoot は mode、delegates focus、および clonable の状態を保持する一方、serializable の状態を保持していない。また、既存の HTML serialization は light DOM と template contents を処理するが、element に attached ShadowRoot が存在しても serialization の対象にしない。

このため、ShadowRoot の serializable state、既存の HTML serialization との共有、および page realm へ公開する API の所有を定める必要がある。

## 決定

- `@palim/core` は ShadowRoot の serializable state と ShadowRoot を含む HTML serialization を所有する
- `Element.getHTML()` と `ShadowRoot.getHTML()` は、`innerHTML` と共通の HTML serialization 処理を使用する
- 呼び出し時に指定された ShadowRoot は serializable state にかかわらず serialization する
- serializable ShadowRoot の出力が要求された場合は、serializable state を持つ ShadowRoot を serialization する
- ShadowRoot は declarative shadow root の `template` element として host element の light DOM children より前に出力する
- closed ShadowRoot は、呼び出し時に指定された場合または serializable state を持つ場合に serialization できる
- HTML serialization の内部処理を palim 固有の公開 API として追加しない
- `@palim/scripting` は `Element.getHTML()`、`ShadowRoot.getHTML()`、および ShadowRoot の serializable state を page realm へ公開する

## 影響

- `innerHTML` は従来どおり attached ShadowRoot を出力しない
- `getHTML()` は ShadowRoot の mode、delegates focus、serializable、clonable、および custom element registry に関する declarative shadow root の属性を出力する
- declarative shadow root parsing と `attachShadow()` は ShadowRoot の serializable state を保持する
- ShadowRoot を含まない `getHTML()` の結果は `innerHTML` と一致する
- XML serialization と `XMLSerializer` の動作は変更しない

## 代替案

### `getHTML()` 専用の HTML serialization を追加する

element、attribute、text、template contents、および custom element の `is` value に関する規則が `innerHTML` の処理と重複するため採用しない。

### closed ShadowRoot を serialization の対象外にする

呼び出し時に指定された closed ShadowRoot と serializable な closed ShadowRoot を出力する HTML Standard の動作を提供できないため採用しない。

### host runtime の DOM serialization を使用する

palim が保持する DOM tree、ShadowRoot の state、および custom element registry を host runtime の DOM object として参照できないため採用しない。

## 参考資料

- [ADR-0012](./0012-html-serialization.md)
- [ADR-0025](./0025-dom-interface-binding-implementation.md)
- [ADR-0041](./0041-web-idl-realm-binding-boundary.md)
- [WHATWG HTML: DOM parsing and serialization APIs](https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#dom-parsing-and-serialization)
- [WHATWG HTML: Serializing HTML fragments](https://html.spec.whatwg.org/multipage/parsing.html#serialising-html-fragments)

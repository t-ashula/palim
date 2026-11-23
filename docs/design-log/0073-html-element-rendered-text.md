# ADR-0073 Design log: HTMLElement の rendered text

## 現在の処理

`packages/core/src/html-elements.ts`の`HTMLElement.innerText` getterは`textContent`を返す。
Setterは`replaceText()`へ入力文字列を渡すため、改行を`br`へ変換しない。

`HTMLElement.outerText` getterは`innerText`を返す。
Setterは対象elementを単一のText nodeへ置換するため、改行を`br`へ変換せず、置換前後の隣接Text nodeも結合しない。

`packages/scripting/src/javascript-engine/dom-realm-html-interfaces.ts`はpage realmの`innerText`と`outerText`を`@palim/core`のHTMLElementへ転送している。
文字列のWeb IDL変換とproperty accessは行うが、rendered textの計算は行わない。

`packages/layout/src/layout.ts`はDocument treeとcomputed styleからbox fragment、line wrapping、font metrics、およびused valueを生成する。
現在はtext fragmentを外部へ公開せず、elementごとのbox fragmentだけを保持する。

## Getterが使用する情報

Rendered textの収集では、各descendantについてDOM treeだけでなく次の情報を使用する。

- CSS boxを生成するか
- boxの種類とblock-level / inline-levelの関係
- `visibility`
- `white-space-collapse`、`text-wrap-mode`、`white-space-trim`
- text transformation
- `br`とtable cellの区切り
- replaced element
- line boxが生成したsoft wrap
- block box前後のrequired line break数

Layoutはtextを測定してline boxへ配置する時点で、soft wrapと各text fragmentの順序を決定する。
GetterがDOM treeを再走査して独自に改行位置を推測すると、geometryが使用したline wrappingと一致しない。

## Documentへのprovider登録

`@palim/core`はDocumentごとにgeometry providerを登録できる。
同じ構成でrendered text取得処理をDocumentへ対応付けると、`@palim/core`は`@palim/layout`をimportせず、HTMLElement getterから現在のlayout結果を取得できる。

Providerが存在しないDocument、elementがdocumentに接続されていない場合、およびelement自身がrenderされていない場合は、HTMLElement getterがdescendant textを返す。
Providerが空文字列を返す場合と、renderされていないため結果を提供しない場合は区別する。

## SetterのDOM mutation

Setterはlayoutを必要としない。
入力文字列をline feedで分割し、各lineをText node、line間を`br`として生成する。

`innerText` setterは生成したnode列でelementの全childrenを置換する。
`outerText` setterは対象elementを生成したnode列で置換する。
置換位置の直前または直後がText nodeの場合は、隣接Text nodeを結合して不要な分割を残さない。

Custom element reaction、MutationObserver record、live Range、およびNodeIteratorの更新は、`@palim/core`の既存tree mutation処理を使用する。

## 検証単位

- `@palim/core`はproviderなしのgetter、改行を含むsetter、例外、およびtree mutationを検証する
- `@palim/layout`はbox、line wrapping、visibility、white-space、およびrequired line breakからrendered textを生成する処理を検証する
- `@palim/window`はactive Documentとviewportを使用したHTMLElement getterの更新を検証する
- `@palim/scripting`はpage realmから同じgetterとsetterを呼び、文字列と例外をpage realmへ返すことを検証する

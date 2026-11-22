# ADR-0072 Design log: CSS 処理と box layout の分離

## 現在の処理

`@palim/core` は CSS tokenization、property 名と keyword の一覧、declaration の解析、shorthand の展開と直列化、CSSOM object、および style attribute を提供している。

`@palim/css` は `@palim/core` の `Document`、`Element`、`ShadowRoot`、`CSSStyleRule`、`CSSMediaRule`、`CSSLayerBlockRule`、および `DOMRect` を直接使用している。
同じ package で stylesheet と inline style の cascade、computed value、layout、used value、geometry、および hit testing を処理する。

現在の `computedStyle()` は次の処理を一つの呼び出しで行う。

- element の `style` declaration を読む
- document または shadow root の stylesheet と adopted stylesheet を列挙する
- CSS rule を走査する
- selector matching と specificity の計算を行う
- cascade candidate を選ぶ
- custom property を置換する
- inheritance と initial value を処理する
- property ごとの computed value を生成する

現在の `layoutDocument()` は document tree を走査し、各 element について `computedStyle()` を呼び、box fragment と used value を生成する。
`resolvedStyle()` は computed value を取得した後、document の layout result が存在する場合に width、height、margin、および inset を used value で置き換える。

## CSS 処理と layout で異なる情報

CSS 処理は CSS text と property value を解釈する。

| 処理 | 使用する情報 | 生成する結果 |
| --- | --- | --- |
| tokenization | CSS text | token 列 |
| declaration parsing | token、property 定義、value grammar | property、指定値、priority、宣言順序 |
| stylesheet parsing | stylesheet text、rule grammar | rule の構造 |
| cascade | declaration、origin、importance、specificity、順序 | property ごとの cascaded value |
| computed value | cascaded value、親の computed value、custom property、環境値 | property ごとの computed value |

Layout は document 内の複数の element と box の関係を計算する。

| 処理 | 使用する情報 | 生成する結果 |
| --- | --- | --- |
| box generation | document tree、computed `display`、pseudo-element | CSS box tree |
| containing block | box tree、positioning scheme | percentage と配置の基準 |
| formatting | available space、子box、text、font metrics | line box と使用寸法 |
| fragmentation | box とfragmentation context | box fragment |
| geometry | fragment、viewport | client rect と座標 |
| hit testing | fragment、座標、表示順 | 座標に対応するelement列 |

CSS parser は `Document`、`Element`、viewport、font metricsを必要としない。
Layout はCSS textをtokenizeまたはparseせず、coreがelementに対応付けたcomputed valueを使用する。

## layoutを別packageにする理由

### CSSOMはlayoutなしで利用できる

次の処理はboxを生成しなくても実行できる。

- `CSS.supports()`
- `CSS.escape()`
- `CSSStyleSheet.replaceSync()`
- `CSSStyleDeclaration.setProperty()`
- `HTMLElement.style`
- stylesheetとruleの解析および直列化

`DOMParser.parseFromString(..., "text/html")`が生成したdocumentにはbrowsing contextとviewportがないが、bodyは`HTMLBodyElement`であり、CSSOMの`ElementCSSInlineStyle`を含む。
HTML parserは`style`属性を文字列としてDOMへ保存し、`HTMLElement.style`がCSS declarationを必要とした時点でCSS処理を使用する。
このdocumentでinline styleを利用するためにbox layoutを実行する必要はない。

### computed valueだけでは使用寸法を決定できない

次の指定を考える。

```css
.parent {
  width: 400px;
}

.child {
  width: 50%;
  margin-left: auto;
}
```

CSS処理はchildのcomputed valueとしてpercentageと`auto`を保持できる。
Layoutはparentのcontent box、childのborderとpadding、および利用可能な幅を使用して、childのused widthとmarginを決定する。

同様に、`height: auto`、percentage inset、line wrapping、intrinsic size、およびfragmentationは、単独のproperty valueだけでは決定できない。
document内の親、子、兄弟、text、およびviewportを使用する必要がある。

### 再計算条件が異なる

CSSの再計算が必要になる主な変更は次のとおりである。

- style attributeの変更
- stylesheet ruleの追加、削除、変更
- class、id、およびselector matchingに影響するattributeの変更
- treeまたはshadow treeの変更
- custom propertyまたはinheritance元の変更
- CSS environment値の変更

Layoutの再計算が必要になる主な変更は次のとおりである。

- box生成または寸法に影響するcomputed valueの変更
- document treeまたはtextの変更
- viewport寸法の変更
- font metricsの変更
- replaced elementのintrinsic sizeの変更
- containing blockまたはformatting contextの変更

`color`だけが変わった場合、computed valueは更新するがbox配置の再計算は不要である。
viewportだけが変わった場合、既にparseしたstylesheetとdeclarationを再解析する必要はない。
CSS解析、style再計算、およびlayout再計算を別の状態として管理する。

### 計算する範囲が異なる

CSS declaration parserとcomputed value処理は、propertyとその基準値を単位として処理できる。

Layoutは一つのelementだけでは完結しない。
親boxの使用寸法がchildのpercentage基準になり、childの内容が親の`auto`寸法へ影響し、line wrappingが後続fragmentの座標へ影響する。
documentまたはlayout rootを単位としてbox treeとfragmentを計算する。

### layout以外の利用者にDOM依存を持ち込まない

`@palim/css`をDOM非依存にすると、property定義、parser、serializer、cascade、およびcomputed valueをdocument生成なしで利用・検証できる。
CSS処理をlayoutと同じpackageに置くと、CSS textを解析するだけの利用者にも`@palim/core`のDOM class、viewport、およびgeometryの依存が入る。

## packageごとの処理

### `@palim/css`

所有する処理は次のとおりである。

- CSS syntax tokenizationとcomponent value parsing
- property、descriptor、keyword、type、function、およびgrammarの定義
- declaration parsing、value validation、shorthand展開、およびserialization
- stylesheetとruleの構文解析およびserialization
- selectorの構文解析とspecificity
- cascade candidateの比較
- custom property substitution
- inheritance、initial value、およびcomputed value
- CSS support判定

次のobjectをimport、生成、保持しない。

- `Document`
- `Element`
- `ShadowRoot`
- HTML element class
- `CSSStyleDeclaration`
- `CSSStyleSheet`
- `CSSRule`
- `DOMRect`

### `@palim/core`

所有する処理は次のとおりである。

- DOM treeとHTML element
- style attributeの文字列
- stylesheet owner nodeとstylesheet state
- `CSSStyleDeclaration`、`CSSStyleSheet`、および各CSS ruleのobject identity
- documentとshadow rootに対応するstylesheetの列挙
- inline declaration、stylesheet rule、origin、specificity、宣言順序、および親のcomputed valueの収集
- `@palim/css`のCSS処理とDOM/CSSOM stateの組み合わせ
- readonly computed declarationの生成
- layout resultをelement geometry APIへ公開するDOM側の処理

HTML parserは`<style>`の内容をRAWTEXTとしてText nodeへ格納し、style attributeを属性文字列として格納する。
CSS textの意味は解釈しない。
`HTMLStyleElement.sheet`、`HTMLElement.style`、またはstyle計算が必要になった処理が`@palim/css`を使用する。

### `@palim/layout`

所有する処理は次のとおりである。

- box generation
- anonymous box
- containing block
- formatting context
- intrinsic size
- used widthとheight
- margin、padding、border、およびinsetの使用寸法
- line boxとtext measurement
- fragmentationとbox fragment
- viewport上のbox座標
- client rectに必要なfragment列
- hit testingに必要な表示順序

次の処理は所有しない。

- CSS tokenizerとparser
- property、descriptor、およびkeyword定義
- declaration validationとshorthand処理
- stylesheetとruleの構文解析
- selector matching
- cascadeとinheritance
- custom property substitution
- computed value
- CSSOM object
- viewport state
- DOM mutation

`@palim/layout`はDOM treeを変更せず、layout resultを生成する。
Viewport stateは`@palim/window`が所有する。
DOM mutationとCSSOM stateの変更は`@palim/core`が所有する。

## computed value、used value、resolved value

次の値を区別する。

| 値 | 処理するpackage | 例 |
| --- | --- | --- |
| specified value | `@palim/css` | `width: 50%` |
| cascaded value | `@palim/css` | origin、importance、specificity、順序から選択した`50%` |
| computed value | `@palim/css` | percentageを維持した`50%` |
| used value | `@palim/layout` | containing blockが400pxの場合の200px |
| resolved valueの公開 | `@palim/window`と`@palim/core` | `getComputedStyle(element).width`の値 |

CSSOMがcomputed valueではなくused valueをresolved valueとして要求するpropertyでは、`@palim/layout`の現在のlayout resultを使用する。
Layout resultが不要なpropertyは`@palim/css`のcomputed valueを使用する。

## `Window.getComputedStyle()`

`Window.getComputedStyle()`は`@palim/window`が呼び出しを組み立てる。

```text
@palim/core
  DOM、inline style、stylesheet、およびshadow treeの現在状態を読む
      |
      v
@palim/css
  cascadeとcomputed valueを計算する
      |
      v
@palim/layout
  layoutが必要なpropertyのused valueを提供する
      |
      v
@palim/core
  readonly CSSStyleProperties objectとして公開する
```

`@palim/core`は`@palim/layout`をimportしない。
`@palim/window`はcoreからcomputed declarationを取得し、layout resultが必要なpropertyだけを`@palim/layout`へ問い合わせ、coreのreadonly declarationとしてpage scriptへ公開する。

Pseudo-element、接続されていないelement、flat treeに参加しないelement、およびbrowsing contextを持たないdocumentの扱いはCSSOMの`getComputedStyle()` algorithmに従う。

## element geometry

`Element.getClientRects()`、`Element.getBoundingClientRect()`、`Document.elementFromPoint()`、および`Document.elementsFromPoint()`は、`@palim/layout`が生成したbox fragmentとhit testing結果を使用する。

CoreのDOM objectはlayout packageのclassを参照しない。
Layoutがdocumentに対応するgeometry結果を提供し、coreのDOM APIがその結果を`DOMRect`とelement列として公開する。
Resolved valueとgeometryが別々のbox計算を行わず、同じlayout resultを参照する。

## package依存

production dependencyは次の向きにする。

```text
@palim/css <- @palim/core <- @palim/layout
                    ^             ^
                    |             |
                    +-- @palim/window --+
```

- `@palim/css`は他のpalim packageへ依存しない
- `@palim/core`は`@palim/css`へ依存する
- `@palim/layout`は`@palim/core`へ依存する
- `@palim/window`は`@palim/core`と`@palim/layout`へ依存する
- `@palim/core`は`@palim/layout`へ依存しない

## packageを分けても変えない挙動

- `DOMParser.parseFromString(..., "text/html")`が生成した`HTMLBodyElement`は`ElementCSSInlineStyle`を含む
- `element.style`は同じ`CSSStyleProperties` objectを返す
- style attributeと`CSSStyleDeclaration.cssText`は相互に現在値を反映する
- `CSSStyleSheet`とCSS ruleのobject identityはcoreが維持する
- page realmのconstructor、prototype、およびobject identityをhost objectへ置き換えない
- layoutの有無を理由にinline style APIを削除しない

## 参考資料

- [ADR-0072](../decisions/0072-css-processing-and-layout-package.md)
- [ADR-0056](../decisions/0056-element-geometry-css-box-layout.md)
- [ADR-0059](../decisions/0059-cssom-stylesheet-objects.md)
- [ADR-0066](../decisions/0066-css-namespace.md)
- [ADR-0070](../decisions/0070-css-rule-object-model.md)
- [ADR-0071](../decisions/0071-css-declaration-state.md)
- [CSS Object Model](https://drafts.csswg.org/cssom/)
- [CSS Cascading and Inheritance](https://drafts.csswg.org/css-cascade/)
- [CSS Values and Units](https://drafts.csswg.org/css-values/)
- [CSS Display Module](https://drafts.csswg.org/css-display/)
- [CSSOM View Module](https://drafts.csswg.org/cssom-view/)

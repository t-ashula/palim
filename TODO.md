# TODO

## DOM and parsing

### Parsing and serialization

- [ ] Trusted Types と parser options を受け取る HTML parsing sink
- [ ] `Sanitizer` configuration の validation、normalization、modifier、safe baseline
- [ ] safe / unsafe HTML parsing sink の custom element reaction、form owner、declarative Shadow DOM
- [ ] streaming HTML setter の chunk insertion、script scheduling、custom element reaction
- [ ] markup insertion と child removal における script preparation、invalid type、実行済み state
- [ ] `Document.write()` / `writeln()` の複数呼び出しで tokenizer state と input preprocessing を chunk 境界越しに維持する
- [ ] parser-inserted script 内の `Document.write()` を active insertion point に再入し、後続 input より先に処理する
- [ ] active formatting elements に開始タグ token を保持し、reconstruction / adoption agency で live DOM mutation 前の属性から要素を生成する
- [ ] parser script が document tree を除去・再接続した場合の tree builder state と insertion location の更新
- [x] foster parenting で `table` が移動した先の `template.content` へ挿入し、`Document` に挿入できない要素とテキストを破棄する
- [ ] foster parenting 中のスクリプト実行と、スクリプトが文書要素を取り除いた後の DOM 構築
- [ ] HTML tree builder の adoption agency、form element pointer、foreign content integration
- [ ] HTML tree builder の template insertion mode と stack clear algorithm

## HTML element behavior

### User interaction and editing

- [ ] sequential focus navigation と CSS `reading-flow` / `reading-order` に基づく navigation order
- [ ] editing API と `contenteditable`
- [x] `innerText` / `outerText`

### Loading, rendering, and embedded content

- [ ] media loading・再生状態・track
- [ ] canvas rendering context
- [ ] iframe の post-connection / removing steps、`load` event ordering、atomic move 時の child document 維持
- [ ] iframe の `onload` 内容属性からハンドラーを登録し、子文書の読み込み完了時に親の realm で実行する
- [ ] iframe navigation で response MIME type を保持し、`data:` URL の body と fragment を分離して HTML / XML / text / image document を生成する
- [ ] frame/object/embed の browsing context
- [ ] external stylesheet の読み込み、`LinkStyle`、preferred / alternate stylesheet の選択、`disabled` state、および stylesheet 挿入順
- [ ] image loading と intrinsic size
- [ ] `getComputedStyle()` の layout-dependent resolved value、min/max clamp、percentage を維持する非置換 inline、および残る layout-dependent API
- [ ] CSSOM の `@namespace` parsing と `CSSNamespaceRule` の `prefix`、`namespaceURI`、`cssText`、`type`
- [ ] CSS declaration の `all` と background、border-image を考慮した border serialization、border-block / border-inline / border-radius / gap / grid / list-style shorthand、canonical value serialization、property enumeration order
- [ ] constructable stylesheet の base URL を使った `url()` の絶対 URL 解決
- [ ] computed style へ custom property と specified value を反映し、同じ serialized style value の再設定では attribute mutation を発生させない
- [ ] Web Animations の `Element.animate`

### Forms and controls

- [ ] `HTMLSelectElement` / `HTMLOptionsCollection` の options、selectedOptions、indexed / named property surface
- [ ] `FormData` の form / submitter による entry list 構築、successful controls、改行の正規化
- [ ] form submission / reset / constraint validation
- [x] `input`、`fieldset`、`object`、`output`、`select`、`textarea` の `form` getter を page realm に公開し、core と同じ form owner または `null` を返す
- [ ] form-associated element の form owner の決定と更新。パーサーが関連付けた祖先以外の form、未接続の tree での form 属性、挿入・移動・除去時の再判定を含む
- [ ] input type ごとの value sanitization
- [ ] selection API の type 別制約

### Document surface

- [x] Selection API の `Selection` object、Document / Window の `getSelection()`、コードによる range の関連付けと保持
- [ ] pointer 操作を含むユーザー操作による Selection の生成と DOM mutation / atomic move 時の選択補正

## Events

- [ ] `AbortSignal.abort()` / `any()` / `timeout()`、abort reason、dependent signal propagation
- [ ] capture phase
- [ ] `Event` / `CustomEvent` constructor と legacy initializer の required argument conversion
- [ ] `Event` / `Node` の legacy constants と interface / instance property placement
- [ ] `UIEvent` / `KeyboardEvent` constructor、legacy factory alias と realm 公開
- [x] composed path と shadow boundary
- [ ] event retargeting
- [ ] `cancelBubble` / propagation flag / event phase の dispatch 前後と redispatch時の状態
- [ ] default action
- [x] `HTMLElement.click()` の page realm 公開、click-in-progress flag、disabled control の抑止、synthetic `MouseEvent` 配送
- [ ] checkbox / radio、label、submit / reset、navigation の activation behavior
- [ ] `window.event` / `isTrusted` / high-resolution `timeStamp`
- [ ] UI event / mouse event / pointer event / keyboard event
- [ ] form・media・dialog・popover の仕様イベント
- [ ] `Window` / `Body` / `FrameSet` event handler IDL attribute と初期値
- [ ] `addEventListener` option dictionary の `capture` / `once` / `passive` / `signal` semantics
- [ ] event listener object の `handleEvent`、callback exception reporting、listener ordering

## Component model

- [ ] shadow root の attach 条件、mode、host、clonable / serializable state
- [ ] slot assignment の closed root からの非公開化、declarative attribute reflection / serialization、tree mutation、および observable な割り当て変更だけを tree order で通知する `slotchange`
- [x] 手動割り当てで実際の割り当ての変更を通知し、MutationObserver のコールバックの後に `slotchange` を配送する
- [ ] パーサーが挿入またはアップグレードした custom element の初期化に伴う `slotchange` の配送
- [ ] custom element reaction stack / backup queue、nested reaction の順序、adopted callback
- [ ] customized built-in element の `is` value を使った `HTMLElement.attachInternals()` の拒否条件
- [ ] `ElementInternals.states` と custom state set
- [ ] `ElementInternals` の ARIA reflection
- [ ] form-associated custom element の labels、form value、validity、disabled state と各 lifecycle callback
- [x] 選択した shadow root を含む serialization と `Element.getHTML()` / `ShadowRoot.getHTML()`
- [ ] declarative Shadow DOM の adopted stylesheet と reference target の state、reflection、serialization

## Window and platform services

### Window and browsing context

- [ ] host 側の `onerror` を initial document の実行前に設定し、過去の error を再送しない
- [ ] page execution error を蓄積し、全件取得できる API を `onerror` と分けて提供する
- [ ] `Document.defaultView`
- [ ] `Location`
- [x] `window.history.pushState()` による同一文書の履歴追加と URL 更新
- [ ] `History` の履歴の置換・移動と、state に保存できる型の拡充
- [ ] `Navigator`
- [ ] browsing context
- [ ] XHTML/XML navigation と `readyState` / `readystatechange` / `stop()`
- [ ] HTML の解析完了時に、遅延スクリプトの実行と `DOMContentLoaded` の配送順を仕様に揃える
- [x] `Performance` interface、`performance.now()`、`performance.timeOrigin`
- [ ] dialog / popover の top layer と event
- [ ] `Window.postMessage()` / `MessageEvent` の structured serialization、target origin 検査、source、および posted-message task delivery
  - [x] プリミティブ、通常のオブジェクト、配列を送信時に複製し、origin が一致する場合または `*` 指定時に受信側の realm で非同期に配送する
  - [ ] `Date`、`Map`、`Set`、`ArrayBuffer` などの構造化複製、transfer list、受信側で復元できない場合の `messageerror` 配送
- [ ] `structuredClone`

### Networking and resource loading

- [ ] resource loading
- [ ] `FileList` と file input の selected files
- [ ] Blob URL entry の environment の保持、storage partition の認可、environment 破棄時の削除と Fetch・XMLHttpRequest・画像・stylesheet の `blob:` resource loading
- [ ] `ReadableStream` / `TransformStream` の underlying source、queue、backpressure、close / cancel / error、reader lock semantics
- [ ] Encoding API の page realm 公開と `Response.body` の stream 接続
- [ ] Fetch の redirect / network error / abort、credentials・referrer・mode、streaming response
- [ ] `Request` / `Response` の multipart `formData()`、Blob・FormData・ArrayBuffer body conversion
- [ ] `XMLHttpRequest`

### Storage and state

- [ ] cookie
- [ ] storage

### Workers

- [ ] module Worker、nested Worker、および Worker から生成する Worker の owner と lifecycle
- [ ] polyfill capability の Worker exposure と Worker task queue 接続を追加し、`fetch` / `Headers` / `Request` / `Response` を Worker realm ごとに公開する
- [ ] Service Worker の `fetch` event と resource interception
- [ ] Service Worker の `clients.get()` / `clients.matchAll()` / `clients.claim()` と controlled client state
- [ ] Service Worker registration の update、persistent storage、および process 再起動後の復元
- [ ] module Service Worker、Cache Storage、push、background sync、および notification

## Runtime scheduling

- [ ] timers
- [ ] task queue / microtask queue
- [ ] event dispatch と microtask の連携
- [ ] `MutationObserver` の childList / attributes / characterData record、oldValue / filter option、option validation、callback exception reporting
- [x] `textContent` と `innerHTML` による子ノードの一括置換を一件の `childList` 記録として通知する
- [ ] JavaScript execution と event loop の統合

## Optional JavaScript execution

- [ ] JavaScript realm
- [ ] `<script>` の実行
- [ ] classic script / module script
- [ ] external script loading
- [ ] parser-blocking script
- [ ] WPT が使用する ECMAScript 構文と engine262 parser の互換性

## Conformance infrastructure

- [ ] WPT runner向けWebDriver対応を追加する
  - [x] `PalimExecutor` で testdriver を使用する URL を実行対象に含め、操作が未対応の場合も実行結果を記録する
  - [ ] palim の testharnessreport で test context を設定し、wptrunner の callback から testdriver の操作要求を受け取る
  - [ ] WPT 用 Window extension から公開 host API を利用し、操作結果と未対応操作のエラーを要求ごとに page の Promise へ返す
  - [ ] 操作の成功・失敗・連続実行で要求ごとの Promise が完了し、通常の testharness と同様に最終結果が一度だけ報告されることを確認する
  - [ ] 子フレームからの操作要求と応答を元のブラウジングコンテキストへ配送し、破棄済みの文書への操作を拒否する
  - [ ] `get_computed_role` と `get_computed_label` に要素の計算済みのロールとアクセシブルな名前を返す
- [ ] WPT testdriver の pointer / keyboard action を page の hit testing・focus・event dispatch へ渡して action promise を完了する
  - [ ] host からの入力機器の状態をブラウジングコンテキストごとに管理し、WebDriver Actions の tick と入力の解放を処理する
  - [ ] `click` と pointer action の要素指定・座標指定を解決し、移動・押下・解放に伴うイベントと既定動作を処理する
  - [ ] `send_keys` と key action で修飾キー、Tab / Shift+Tab によるフォーカス移動、および文字入力を処理する
  - [ ] wheel action と touch pointer action でスクロール、イベントの取消、および passive listener の挙動を検証する
- [ ] `packages/*/test/fixtures/**/*.js` を ESLint 対象に含め、fixture として分離した page script も検査する
- [ ] テストファイルを実装ファイルと責務に対応づけ、公開 API の入口を使うだけの内部処理テストを分離する（まず `packages/window/test/open.test.ts` の `WindowDocumentLoader` / iframe navigation を対応するテストファイルへ移す）
- [ ] browser profile で `meta timeout=long` の WPT に long-test 用 timeout budget を適用する
- [ ] 同一 revision / image で full WPT campaign の jobs 10と20を比較し、timeoutを増やさない並列数と資源条件を決める
- [ ] WPT test 並列実行時の timeout の影響を、安定した jobs 設定と終了後の直列再実行で軽減する

## Web IDL bindings

- [x] realm binding から API 固有の妥当性判定と例外条件を除き、JavaScript 値の Web IDL 型変換、`@palim/*` が提供する関数の呼び出し、戻り値・例外の page realm 値への変換だけを行う
- [ ] argument conversion の網羅
- [ ] 例外変換の網羅
- [ ] property descriptor の網羅
- [ ] platform object の `Symbol.toStringTag` と branding
- [ ] interface constructor / prototype / iterable の global 公開 set
- [ ] `Range` / `StaticRange` / `DOMImplementation` / `HTMLDocument` の package runtime export
- [ ] 既存 DOM API の page realm binding 網羅

## Standards compliance measurement

- [ ] DOM behavior manifest の schema、stable ID、仕様参照、依存関係、層別 status を定義する
- [ ] `Node` / `Element` / `Document` の tree mutation behavior を仕様から列挙し、初期監査の母数を固定する
- [ ] tree mutation behavior に implementation、package interface、page realm binding、project test、fixture、WPT を対応付ける
- [ ] package interface と page realm に同じ behavior case を適用する検証経路を用意する
- [ ] implementation status と verification status を分離した DOM 適合度 report を生成する
- [ ] WPT failure を DOM algorithm、package interface、Web IDL binding、Window 統合、周辺 capability、runner、仕様差へ分類する
- [ ] Web IDL と WPT interface fixture から公開 interface / member / descriptor の監査対象を抽出する
- [ ] Selector API の適合度計測方法
- [ ] Selector API 適合度レポート
- [ ] Living Standard 更新時の差分検出
- [ ] WPT report 更新前後の URL / subtest status 差分と regression の自動検出

### WPT の `Cannot convert undefined/null to object` の調査

保存済み campaign の URL 集計に該当メッセージが 62 件あり、同じ campaign の raw WPT 結果では 220 subtest（`undefined` 175 件、`null` 45 件）に該当した。該当 subtest の `stack` はすべて `null`。以下の機能別項目はテストソースと subtest 名から挙げた候補で、実際に例外を起こした式とその入力値は要確認。

- [ ] ページ内の同期例外、Promise rejection、uncaught exception について、engine262 の `Error.stack`、testharness の `test.stack`、runner の `wptreport.json` を順に確認し、URL・行・列が欠落する箇所を特定する
- [ ] `convertWPTReport()` で harness / subtest の stack を `RawCaseResult.errors` に渡し、`finalCase()` で保持する。URL 集計で代表メッセージを採用した subtest 名も表示する
- [ ] iframe の `contentWindow` / `contentDocument` と子 Window の constructor 公開を確認する。`computed-style-002/003/004` と `insertRule-across-context` で最初に欠ける値を特定し、`Node-appendChild` / `Node-removeChild` の frame document を使う subtest と照合する
- [ ] CSSOM で `style.sheet` / `link.sheet`、`cssRules[index]`、`CSSImportRule.styleSheet` の値を追う。`insertRule-charset-no-index`、`cssimportrule-parent`、CSS nesting の subtest に加え、`stylesheet-same-origin.sub.html` で `sheet.cssRules` に期待する `SecurityError` が得られない理由を確認する
- [ ] `getComputedStyle-insets-relpos-inline` の `document.fonts.ready` と computed style の取得、Custom State テストの `ElementInternals.states`、OpaqueRange テストの `CSS.highlights` をそれぞれ確認する
- [ ] Custom Elements の registry / construction / reaction を使う subtest で、要素の生成、template の owner document、`HTMLOptionsCollection` / `HTMLSelectElement` の操作と callback のどこで値が欠けるか確認する
- [ ] `EventListener-incumbent-global-*` と `window.event` 関連 subtest で、callback が参照する Window と dispatch 中の Event を確認する。`Document-createEvent.https.html` では interface ごとに factory の結果とグローバル constructor を照合する
- [ ] cross-realm callback の timeout 2 件で、意図的に投げた例外、例外処理中に起きた例外、testharness の完了条件を照合する
- [ ] DOM Nodes / Shadow DOM で `ParentNode` の collection、`Symbol.unscopables`、`document.all` / `anchors` / `applets` の公開値と、XHTML の processing instruction・`innerHTML` fixture の取得値を確認する
- [ ] streaming HTML の response body と書き込み先、`<select>` fragment の生成結果、Sanitizer の SVG fixture が参照するノード、declarative Shadow DOM の template と shadow root を確認する
- [ ] `innertext-with-white-spaces.html` の 12 variant と `Range-in-shadow-after-the-shadow-removed.html` の open / closed variant で、harness error を起こす式を特定する

## Performance and memory

- [ ] jsdom / parse5 との同一 workload 比較
- [ ] capability を揃えた比較条件
- [ ] 大規模 HTML corpus
- [ ] fragment parsing benchmark
- [ ] selector benchmark
- [ ] `ParentNode-querySelector-All.html` を browser profile の timeout 内で完走させる selector matching 性能
- [ ] DOM mutation benchmark
- [ ] serialization benchmark
- [ ] 多数 document の生成・破棄 workload
- [ ] regression threshold
- [ ] CI での継続計測

## X. Incremental capability architecture

- [ ] parser、DOM、Window、JavaScript execution の依存方向を分離
- [ ] monorepo package 分離
- [ ] parser 利用時に Window 関連コードを読み込まない構成
- [ ] capability 単位の package export
- [ ] production package 間の `@palim/*/internal/*` import を棚卸し
  - [ ] 依存 package 向けの名前付き export subpath に置き換え
  - [ ] package 境界テストで `internal` subpath の package 外利用を拒否する
- [ ] optional layer ごとの性能・メモリ計測
- [ ] 対応能力を機械可読な metadata として公開
- [ ] JavaScript execution を無効化した軽量構成の維持

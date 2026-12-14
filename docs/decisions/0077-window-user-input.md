# ADR-0077: Window への host からのユーザー入力

## ステータス

accepted

## コンテキスト

palim は要素の位置の取得、フォーカスの変更、および DOM イベントの配送を提供している。現在、要素のスクリプトによるクリックは合成した click イベントを配送し、すべてのイベントで `isTrusted` は偽になる。

ポインター操作では、押下から解放までに要素が移動することがある。キー操作では、押下中の修飾キーやフォーカスの移動によって後続の入力の効果が変わる。host からブラウザーを操作するには、入力機器の状態を維持し、現在の文書に対してユーザーエージェントとして入力を処理する必要がある。

## 決定

- `@palim/window` は host からのユーザー入力を扱い、トップレベルのブラウジングコンテキストごとに入力機器の状態を管理する
- `@palim/window` は対象のブラウジングコンテキストの active Document、viewport、ヒットテストの結果、およびフォーカスに基づいて入力の配送先を決める
- `@palim/layout` はヒットテストを、`@palim/core` はイベントの配送、フォーカスの変更、および要素の既定動作を担当する
- ユーザーエージェントが入力に応じて生成するイベントと、スクリプトが生成または再配送するイベントを DOM Standard に従って区別する
- host の入力操作と入力機器の状態は page realm の Web API に公開しない

## 影響

- host からの操作によるイベントと既定動作を、通常の page script から観測できる
- 入力中の DOM の変更、イベントの取消、およびフォーカスの移動が後続の操作に反映される
- 入力を利用する host ごとにイベント配送やフォーカス移動を実装する必要がない

## 代替案

### host が要素のクリックやイベント配送を直接呼び出す

スクリプトによる合成イベントでは、入力機器の状態に依存する一連のイベントやユーザー操作による既定動作を再現できないため採用しない。

## 参考資料

- [ADR-0034](./0034-window-host-execution-entry-point.md)
- [ADR-0047](./0047-window-scripting-separation.md)
- [ADR-0062](./0062-event-dispatch-path.md)
- [ADR-0072](./0072-css-processing-and-layout-package.md)
- [WebDriver の Actions](https://w3c.github.io/webdriver/#actions)
- [DOM Standard の Events](https://dom.spec.whatwg.org/#events)
- [HTML Standard の User interaction](https://html.spec.whatwg.org/multipage/interaction.html)

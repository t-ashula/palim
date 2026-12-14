# ADR-0078: WPT testdriver の自動操作

## ステータス

accepted

## コンテキスト

palim の wptrunner product は、テスト URL ごとに Node runner で文書を開き、testharness が報告した最終結果を収集している。testdriver を使うテストでは、文書の実行中にブラウザーへの操作を要求し、その完了を待って検証を続ける。

testdriver のメッセージとテストの実行管理は wptrunner に固有だが、操作対象の文書や入力機器の状態は palim が管理する。通常の利用者と同じブラウザー機能を使いながら、実行中のテストに操作結果を通知する方法を定める必要がある。

## 決定

- palim の wptrunner product が testdriver のメッセージと WebDriver の操作の対応を管理する
- product はテスト用の Window extension と同じ Node プロセス内の host service を使い、palim の公開 host API を通じて実行中の文書を操作する
- 操作の成否は要求元のテストへ通知し、未対応の操作は明示的に失敗させる
- 操作の完了と testharness の最終結果を区別し、テストの選択、制限時間、および結果の集約は引き続き wptrunner が担当する
- testdriver の機能は WPT の実行環境だけに提供し、通常の Window と Worker には公開しない

## 影響

- WebDriver のサーバーを起動せずに、テストごとに独立したブラウザーを操作できる
- palim の各 package は wptrunner のメッセージ形式やテストの完了条件に依存しない
- testdriver への対応と、個々の WebDriver 操作に必要なブラウザー機能の実装状況を分けて評価できる

## 代替案

### WebDriver のリモートエンドを提供する

既存の WebDriver executor を利用できるが、テストごとに起動する Node プロセスとは別に、外部クライアント向けの通信とセッションの管理が必要になるため採用しない。

### Node runner が page realm のメッセージキューを直接操作する

Node runner が wptrunner の内部状態と JavaScript エンジンの操作に依存し、通常の利用者と同じ公開 API で文書を扱えなくなるため採用しない。

## 参考資料

- [ADR-0033](./0033-wptrunner-product-integration.md)
- [ADR-0034](./0034-window-host-execution-entry-point.md)
- [ADR-0051](./0051-window-polyfill-injection.md)
- [ADR-0077](./0077-window-user-input.md)
- [Web Platform Tests の testdriver.js Automation](https://web-platform-tests.org/writing-tests/testdriver.html)
- [WebDriver](https://w3c.github.io/webdriver/)

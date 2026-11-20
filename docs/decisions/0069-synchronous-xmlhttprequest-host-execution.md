# ADR-0069: 同期 XMLHttpRequest の host 実行

## ステータス

accepted

## コンテキスト

palim の XMLHttpRequest Window extension は、network request を host service に渡し、完了結果を Window task queue で処理する非同期 request を提供している。

XMLHttpRequest Standard は Window で同期 request も認めている。
同期 request では `send()` の呼び出し中に network response を取得し、呼び出し元へ戻る前に XMLHttpRequest の response state を更新する必要がある。

現在の host network は Promise で完了する request だけを提供している。
Node.js の main thread で Promise の完了を待ちながら同じ thread を停止すると、network I/O の完了処理を実行できない。
このため、同期 request を提供する host の実行方法と、page script を実行する thread との関係を定める必要がある。

## 決定

- host network は非同期 request に加えて同期 request を提供できる
- 同期 request の network I/O は page script を実行する thread とは別の host thread で実行する
- Node.js の host network provider は worker thread を使用し、別 process を起動しない
- `@palim/polyfills` は同期 request の完了結果から XMLHttpRequest の response state と event を更新する
- 同期 request を提供しない host network provider では、同期 XMLHttpRequest を未対応として扱う
- WPT runner は同期 request の実行方法を所有せず、公開された Window extension と host network provider を使用する

## 影響

- 同期 XMLHttpRequest の実行中も、network I/O を担当する host thread は処理を継続できる
- page realm の XMLHttpRequest object、Event object、および exception は既存の Window extension が生成する
- host thread の object、Promise、および Error は page realm に公開しない
- host network provider は非同期 request だけを提供する構成を維持できる
- Node.js 固有の worker thread 利用は host network provider に限定される

## 代替案

### page script を実行する thread で Promise の完了を待つ

同じ thread の network I/O 完了処理を停止させ、同期 request を完了できないため採用しない。

### 別 process で network request を実行する

一つの request のために process の生成と別 runtime の初期化が必要になり、host network provider の実行資源として過剰なため採用しない。

### WPT runner に同期 HTTP client を実装する

製品の XMLHttpRequest と異なる処理になり、WPT runner が host network の実装を所有するため採用しない。

### page realm の fetch を使用する

XMLHttpRequest が別の page realm API に依存し、同期 request の完了中に page script の thread を使用できない問題も解消しないため採用しない。

## 参考資料

- [ADR-0047](./0047-window-scripting-separation.md)
- [ADR-0051](./0051-window-polyfill-injection.md)
- [ADR-0063](./0063-xmlhttprequest-window-extension.md)
- [XMLHttpRequest Standard](https://xhr.spec.whatwg.org/)

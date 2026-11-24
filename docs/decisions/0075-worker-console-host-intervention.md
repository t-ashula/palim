# ADR-0075: Worker console への host 介入

## ステータス

accepted

## コンテキスト

palim の Window environment は page realm に `console` を提供し、console call を Window environment が保持する host handler へ渡している。
Dedicated Worker、Shared Worker、および Service Worker はそれぞれ独立した realm と global object を持つが、現在は `console` を提供していない。

Console Standard は `console` namespace をすべての global へ公開し、namespace object ごとに count、group、および timer の状態を保持することを要求している。
Window の console object を Worker と共有すると realm identity と namespace object 固有の状態を維持できない。
一方で、Worker が特定の host platform の console を直接使用すると、Worker execution environment の実行先が固定される。

Window と各 Worker がそれぞれ標準の console object を持ち、console call の処理と出力先を host が選択できる構成を定める必要がある。

## 決定

- Window、Dedicated Worker、Shared Worker、および Service Worker の各 realm に Console Standard に従う `console` を提供する
- 各 realm は異なる console object と namespace object 固有の状態を持つ
- Window environment と Worker execution environment は、console call を共通の host console 契約へ渡す
- host console 契約は console method と引数を受け取り、処理、保存、転送、抑制、および出力先を決定する
- host console 契約を page script または worker script へ公開しない
- console call は Window および Worker の未処理例外報告と分離する
- 特定の host platform または出力形式を Window environment と Worker execution environment に固定しない

## 影響

- Worker script は developer console の有無にかかわらず `console` を使用できる
- Window と各 Worker の console object identity および状態は共有されない
- 同じ browser environment に属する Window と Worker の console call を同じ host handler で処理できる
- host handler を指定しない構成でも console method は呼び出せる
- 既存の Window console call の処理と出力結果は維持される

## 代替案

### Window の console object を Worker へ渡す

Worker realm の object identity と console object 固有の状態を Window と共有するため採用しない。

### Worker から host platform の console を直接使用する

Worker execution environment が特定の host platform と出力形式に依存するため採用しない。

### Worker の console method を常に何もしない処理にする

script から呼び出すことはできるが、host が Worker の console call を観測または転送できないため採用しない。

## 参考資料

- [ADR-0037](./0037-window-console-host-intervention.md)
- [ADR-0055](./0055-worker-execution-realm.md)
- [ADR-0060](./0060-service-worker-execution-environment.md)
- [ADR-0065](./0065-worker-global-extension.md)
- [Design log](../design-log/0075-worker-console-host-intervention.md)
- [Console Standard](https://console.spec.whatwg.org/)
- [HTML: Web workers](https://html.spec.whatwg.org/multipage/workers.html)

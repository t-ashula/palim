# ADR-0074: Performance polyfill と host clock

## ステータス

accepted

## コンテキスト

palim の Window environment は `performance` を公開していない。
Event の `timeStamp` は現在 `Date.now()` によるミリ秒値を使用し、animation frame callback は scripting event loop が保持する相対時刻を使用している。

High Resolution Time が要求する時刻を提供するには、単調増加する高精度時計、environment settings object ごとの time origin、時刻精度の制限、および host system clock との対応が必要になる。
これらは JavaScript realm だけでは決定できず、palim を実行する host から時刻を受け取る必要がある。

ADR-0051 は、host の機能を必要とする Web API を Window extension と host service に分け、page realm の API を polyfill として構築する方針を定めている。
Performance API を Window の固定実装にせず、host が時刻の性質を決定できる形で提供する必要がある。

## 決定

- Performance API は `@palim/polyfills` の Window および Worker extension として提供する
- polyfill は host clock service から現在時刻と time origin を取得する
- host clock service は単調増加、精度、および時刻の尺度に責任を持ち、polyfill は受け取った値を再計算しない
- polyfill は各 Window および Worker realm に `EventTarget` を継承する `Performance` interface と同じ identity を返す replaceable な `performance` property を構築する
- Window extension context は realm object を Window または Worker global の property として定義できるようにする
- WPT runner では `Date.now()` を現在時刻、`0` を time origin とする疑似 host clock を使用する
- Performance Timeline、performance entry、resource timing、および navigation timing はこの決定に含めない
- Event の `timeStamp` と animation frame callback の時刻処理は変更しない

## 影響

- host は用途に応じて高精度時計、virtual clock、または疑似時計を提供できる
- WPT runner の `performance.now()` と Event の `timeStamp` は同じミリ秒の尺度になる
- polyfill を指定しない Window および Worker には `Performance` と `performance` が追加されない
- page realm は host の時計 object を直接参照しない
- Performance polyfill の利用者は host clock provider を明示する
- Window および Worker global ごとに異なる Performance object identity を持つ
- Performance Timeline を必要とする機能は別の決定を必要とする

## 代替案

### `@palim/window` に Performance API を固定実装する

host が提供する単調増加時計、time origin、および精度制限を利用者が選べず、Window implementation が特定の host clock に依存するため採用しない。

### polyfill 内で `Date.now()` を直接呼ぶ

疑似時計以外の時刻源へ置き換えられず、時刻の性質を page realm の polyfill が決めることになるため採用しない。

### scripting event loop の相対時刻を常に使用する

Event の `timeStamp` が使用する `Date.now()` と異なる尺度になり、疑似実装で Event 生成時刻と `performance.now()` を直接比較できないため採用しない。

## 参考資料

- [ADR-0047](./0047-window-scripting-separation.md)
- [ADR-0051](./0051-window-polyfill-injection.md)
- [ADR-0065](./0065-worker-global-extension.md)
- [Design log](../design-log/0074-window-performance-clock.md)
- [High Resolution Time](https://w3c.github.io/hr-time/)
- [Performance Timeline](https://w3c.github.io/performance-timeline/)

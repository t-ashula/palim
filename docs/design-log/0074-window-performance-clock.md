# ADR-0074 Design log: Performance polyfill と host clock

## 現在の時刻処理

`packages/core/src/dom/events.ts` の Event は生成時に `Date.now()` を呼び、その値を `timeStamp` として保持する。

`packages/scripting/src/javascript-engine/window-classic-script.ts` の `WindowScriptEventLoop` は `currentTime()` を提供する。
`WindowEnvironmentSettings` は生成時の値を保持し、animation frame callback に渡す時刻を相対値へ変換する。
この時刻は Window extension の context には公開されていない。

`packages/window/src/window.ts` の Window は `performance` property を持たない。
`packages/polyfills/src/` に Performance extension と host clock service は存在しない。
`WindowRealmInstaller` は global function と interface を定義できるが、extension が作成した realm object を Window global の property として定義する操作を持たない。

## host clock service

`@palim/polyfills` は Performance polyfill と host provider が共有する clock service の契約を公開する。
Service は現在時刻と time origin を数値で返す。

単調増加時計の選択、時刻精度の制限、時刻の丸め、および system clock との対応は provider が処理する。
Polyfill は service が返した値を page realm の number へ変換し、host の object を page realm へ渡さない。

WPT runner で使用する疑似 provider は、現在時刻として `Date.now()`、time origin として `0` を返す。
これにより `performance.timeOrigin + performance.now()` と Event の `timeStamp` は同じ尺度になる。

## Performance extension

`packages/polyfills/src/` の Performance extension は `WindowExtensionContext.host` から clock service を取得する。
Extension は対象の Window または Worker realm に `EventTarget` を継承する `Performance` interface、prototype、および一つの Performance object を作成する。

Window または Worker global の replaceable な `performance` property は同じ realm object を繰り返し返す。
Parent Window、child Window、および各 Worker は異なる Performance object、constructor、および prototype を持つ。

Performance object を global property に設定するため、`WindowRealmInstaller` に realm value を global property として定義する操作を追加する。
Extension はこの操作へ各 realm の Performance object を渡し、host clock service object は渡さない。

## 公開する範囲

- `Performance` interface
- `Window.performance`
- `Performance.now()`
- `Performance.timeOrigin`
- `Performance.toJSON()`

Performance entry、mark、measure、observer、resource timing、および navigation timing は追加しない。
DedicatedWorkerGlobalScope、SharedWorkerGlobalScope、および ServiceWorkerGlobalScope にも同じ Performance interface と `performance` property を公開する。

## WPT runner

`tools/wpt/node-runner.mjs` は既存の Fetch および XMLHttpRequest extension と同じ方法で Performance extension を指定する。
WPT runner は疑似 clock provider を Performance extension factory へ明示的に渡す。
Factory は provider を host service registration として組み立て、WPT runner が内部状態や realm object を直接操作しない。
同じ extension を Window、dedicated worker、shared worker、および service worker の extension 配列へ渡す。

## 検証単位

- `@palim/polyfills` は注入した host clock の値、Performance object の identity、`now()`、`timeOrigin`、および `toJSON()` を検証する
- page realm では interface、prototype、illegal constructor、および global property を検証する
- Event 生成の前後で `performance.now()` を取得し、`timeStamp` が同じ尺度の範囲に入ることを検証する
- extension を指定しない Window に `Performance` と `performance` が存在しないことを検証する
- 各 Worker global で `Performance` と `performance` を利用でき、Window とは異なる identity を持つことを検証する

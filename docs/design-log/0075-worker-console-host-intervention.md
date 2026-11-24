# ADR-0075 Design log: Worker console への host 介入

## 現在の処理

`packages/scripting/src/javascript-engine/window-realm-binding.ts`はWindow realmの構築時に`installConsole()`を呼ぶ。
`packages/scripting/src/javascript-engine/window-realm-interfaces.ts`の`installConsole()`はWindow realmにconsole objectとmethodを作り、引数を文字列へ変換して`reportWindowConsole()`へ渡す。
`packages/window/src/window.ts`の`reportWindowConsole()`はWindow environmentが保持するhandlerを呼ぶ。

`packages/worker/src/worker-scripting.ts`の`WorkerExecutionEnvironment`はWorker realmにBlob、URL、FormData、およびWritableStreamを導入してからWorker globalを構築するが、console objectを作らない。
このためDedicated Worker、Shared Worker、およびService Workerで`console`を参照すると`ReferenceError`になる。

## console objectの構築

`packages/scripting`に、realm binding context、realm valueを表示用文字列へ変換する処理、およびconsole callを受け取る処理からconsole objectを構築する共通処理を置く。
Window realm bindingと`WorkerExecutionEnvironment`は同じ構築処理を呼び、それぞれのrealmに新しいconsole objectを作る。

Console Standardがnamespace objectごとに要求するcount map、group stack、およびtimer tableは、共通処理が作成する各console objectに対応する状態として保持する。
あるrealmの`count()`、`group()`、または`time()`の呼び出しは別のWindowまたはWorkerの状態を更新しない。

## host console契約

console method、変換済み引数、およびhandlerの型はWindow固有の型からhost console契約へ移す。
`packages/window`は既存のWindow optionから受け取ったhandlerを使い、`packages/worker`は`WorkerScriptingManager`から各`WorkerExecutionEnvironment`へhandlerを渡す。

`packages/palim/src/open.ts`は同じbrowser environmentに作成するWindowとWorkerへ同じhost console処理を指定する。
Node hostでは現在のWindow consoleと同じく、method名に対応するhost console operationを呼び、対応するoperationがなければ`log`を使用する。
handlerを指定しない`WorkerScriptingManager`ではcallを破棄するhandlerを使用し、worker script側のconsole methodは常に呼び出せる状態を維持する。

## Console Standardのmethod

現在Windowに導入しているlogging、counting、grouping、およびtiming methodを共通処理へ移す。
`assert()`はconditionがtrueなら出力せず、falseならassertion failureを示す値を含めてhandlerへ渡す。
`count()`と`countReset()`はrealmごとのcount mapを更新する。
`group()`、`groupCollapsed()`、および`groupEnd()`はrealmごとのgroup stackを更新し、表示方法はhandlerへ委ねる。
`time()`、`timeLog()`、および`timeEnd()`はrealmごとのtimer tableを更新する。

今回のWPTが最初に必要とする`console.log()`だけに限定せず、Windowで既に公開しているnamespace全体をWorkerへ同じ形で提供する。

## 検証単位

- `packages/scripting`でconsole objectのmethod、`assert()`、count map、group stack、およびtimer tableを検証する
- `packages/window`で既存のconsole callがWindow environmentのhandlerへ渡ることを維持する
- `packages/worker`でDedicated Worker、Shared Worker、およびService Workerの各globalからconsole methodを呼び出せることを検証する
- Windowと各Workerのconsole objectおよび状態が共有されないことを検証する
- handlerを指定した場合にWorkerのconsole callがmethodと変換済み引数を返すことを検証する

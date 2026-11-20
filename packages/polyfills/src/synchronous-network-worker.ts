import type { MessagePort } from "node:worker_threads";
import { workerData } from "node:worker_threads";

import type { HostNetworkResponse } from "./network.js";

interface WorkerInput {
  readonly signal: SharedArrayBuffer;
  readonly port: MessagePort;
  readonly request: {
    readonly url: string;
    readonly method: string;
    readonly headers: readonly (readonly [string, string])[];
    readonly body: Uint8Array | null;
  };
}

const input = workerData as WorkerInput;
const signal = new Int32Array(input.signal);

try {
  const response = await fetch(input.request.url, {
    method: input.request.method,
    headers: input.request.headers.map(([name, value]) => [name, value]),
    ...(input.request.body === null ? {} : { body: input.request.body }),
  });
  const result: HostNetworkResponse = {
    url: response.url,
    status: response.status,
    statusText: response.statusText,
    headers: Array.from(response.headers),
    body: new Uint8Array(await response.arrayBuffer()),
  };
  input.port.postMessage({ type: "response", response: result });
} catch (error) {
  input.port.postMessage({ type: "error", error: String(error) });
} finally {
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
}

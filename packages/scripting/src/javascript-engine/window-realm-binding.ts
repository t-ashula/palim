import { formDataEntries, HTMLFormElement } from "@palim/core";
import type { RealmFormDataEntry } from "@palim/polyfills";
import type { Window } from "@palim/window";
import { blobBytes, File } from "@palim/window";

import type {
  EngineObject,
  EngineRealm,
  EngineValue,
  JavaScriptEngineAdapter,
} from "./adapter.js";
import { installBlobInterfaces } from "./blob-realm-interfaces.js";
import type { DOMRealmBinding } from "./dom-realm-binding.js";
import { installFormDataInterface } from "./form-data-realm-interfaces.js";
import type { RealmBindingContext } from "./realm-binding-context.js";
import type { RealmExecutionRuntime } from "./realm-execution-runtime.js";
import { installTrustedTypesInterfaces } from "./trusted-types-realm-interfaces.js";
import type { URLRealmBinding } from "./url-realm-binding.js";
import { WindowRealmBindingContext } from "./window-realm-binding-context.js";
import { installCSS } from "./window-realm-css.js";
import { installHistory } from "./window-realm-history.js";
import {
  installAnimationFrameProvider,
  installConsole,
  installLocationInterface,
  installLocationMembers,
  installTimers,
  installWindowInterface,
  installWindowMembers,
} from "./window-realm-interfaces.js";
import { installWindowMessaging } from "./window-realm-messaging.js";

export class WindowRealmBinding {
  readonly #binding: WindowRealmBindingContext;

  constructor(
    engine: JavaScriptEngineAdapter,
    window: Window,
    runtime?: RealmExecutionRuntime,
  ) {
    this.#binding = new WindowRealmBindingContext(engine, window, runtime);
    installBlobInterfaces(this.#binding.context, this.#binding.blobs);
    installFormDataInterface(
      this.#binding.context,
      this.#binding.formData,
      (value) => {
        const form = this.#binding.dom.interfaceObject(value);
        if (!(form instanceof HTMLFormElement)) {
          return null;
        }
        return formDataEntries(form).flatMap(([name, entry]) =>
          typeof entry === "string" ? [[name, entry] as const] : [],
        );
      },
    );
    installCSS(this.#binding);
    this.#binding.dom.setTrustedTypesAccess(
      installTrustedTypesInterfaces(this.#binding),
    );
    installWindowInterface(this.#binding);
    installLocationInterface(this.#binding);
    installWindowMembers(this.#binding);
    installLocationMembers(this.#binding);
    installHistory(this.#binding);
    installWindowMessaging(this.#binding);
    installTimers(this.#binding);
    installAnimationFrameProvider(this.#binding);
    installConsole(this.#binding);
  }

  get dom(): DOMRealmBinding {
    return this.#binding.dom;
  }

  get url(): URLRealmBinding {
    return this.#binding.url;
  }

  get realm(): EngineRealm {
    return this.#binding.realm;
  }

  get context(): RealmBindingContext {
    return this.#binding.context;
  }

  get window(): Window {
    return this.#binding.window;
  }

  createFormData(entries: Iterable<readonly [string, string]>): EngineObject {
    return this.#binding.formData.create(entries);
  }

  formDataEntries(value: EngineValue): readonly RealmFormDataEntry[] | null {
    const formData = this.#binding.formData.value(value);
    return formData === null
      ? null
      : Array.from(formData, ([name, entry]) =>
          typeof entry === "string"
            ? { name, value: entry }
            : {
                name,
                filename: entry instanceof File ? entry.name : "blob",
                type: entry.type,
                bytes: blobBytes(entry),
              },
        );
  }

  reportException(
    value: EngineValue,
    filename?: string,
    mutedErrors?: boolean,
  ): void {
    this.#binding.reportException(value, filename, mutedErrors);
  }

  dispatchPromiseRejectionEvent(
    type: "rejectionhandled" | "unhandledrejection",
    promise: EngineObject,
    reason: EngineValue,
  ): boolean {
    return this.#binding.dispatchPromiseRejectionEvent(type, promise, reason);
  }

  reportUnhandledRejection(reason: EngineValue): void {
    this.#binding.reportUnhandledRejection(reason);
  }
}

import {
  AbortController,
  associateDOMParser,
  Comment,
  createStaticRange,
  CSSRule,
  CSSStyleSheet,
  CustomEvent,
  Document,
  DocumentFragment,
  DOM_EXCEPTION_CONSTANTS,
  DOMParser,
  ErrorEvent,
  Event,
  EventTarget,
  FocusEvent,
  HTMLElement,
  MessageEvent,
  MouseEvent,
  MutationObserver,
  Node,
  NodeFilter,
  parseHTMLDocument,
  PromiseRejectionEvent,
  Sanitizer,
  Text,
  URL,
} from "@palim/core";

import { normal, thrown } from "./adapter.js";
import type { DOMRealmBindingContext } from "./dom-realm-binding-context.js";
import { htmlElementInterfaceConstructors } from "./html-element-interface-constructors.js";

export function installInterfaces(binding: DOMRealmBindingContext): void {
  binding.installInterface("EventTarget", binding.eventTargetPrototype, 0, () =>
    normal(binding.wrap(new EventTarget())),
  );
  binding.installInterface("AbortSignal", binding.abortSignalPrototype);
  binding.installInterface(
    "AbortController",
    binding.abortControllerPrototype,
    0,
    () => normal(binding.wrap(new AbortController())),
  );
  const nodeConstructor = binding.installInterface(
    "Node",
    binding.nodePrototype,
  );
  for (const name of [
    "ELEMENT_NODE",
    "ATTRIBUTE_NODE",
    "TEXT_NODE",
    "CDATA_SECTION_NODE",
    "ENTITY_REFERENCE_NODE",
    "ENTITY_NODE",
    "PROCESSING_INSTRUCTION_NODE",
    "COMMENT_NODE",
    "DOCUMENT_NODE",
    "DOCUMENT_TYPE_NODE",
    "DOCUMENT_FRAGMENT_NODE",
    "NOTATION_NODE",
    "DOCUMENT_POSITION_DISCONNECTED",
    "DOCUMENT_POSITION_PRECEDING",
    "DOCUMENT_POSITION_FOLLOWING",
    "DOCUMENT_POSITION_CONTAINS",
    "DOCUMENT_POSITION_CONTAINED_BY",
    "DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC",
  ] as const) {
    for (const target of [nodeConstructor, binding.nodePrototype]) {
      binding.engine.initializeDataProperty(
        target,
        name,
        binding.engine.fromPrimitive(Node[name]),
        { configurable: false, enumerable: true, writable: false },
      );
    }
  }
  binding.installInterface("CharacterData", binding.characterDataPrototype);
  binding.installInterface(
    "Text",
    binding.textPrototype,
    0,
    (_thisValue, argumentsList) => {
      const data = binding.optionalStringArgument(argumentsList[0], "");
      if (data.type === "throw") {
        return data;
      }
      const text =
        binding.associatedDocument?.createTextNode(data.value) ??
        new Text(data.value);
      return normal(binding.wrap(text));
    },
  );
  binding.installInterface("CDATASection", binding.cdataSectionPrototype);
  binding.installInterface(
    "Comment",
    binding.commentPrototype,
    0,
    (_thisValue, argumentsList) => {
      const data = binding.optionalStringArgument(argumentsList[0], "");
      if (data.type === "throw") {
        return data;
      }
      const comment =
        binding.associatedDocument?.createComment(data.value) ??
        new Comment(data.value);
      return normal(binding.wrap(comment));
    },
  );
  binding.installInterface(
    "ProcessingInstruction",
    binding.processingInstructionPrototype,
  );
  binding.installInterface("Attr", binding.attrPrototype);
  binding.installInterface("Element", binding.elementPrototype);
  binding.installHTMLElementInterface(
    "HTMLElement",
    binding.htmlElementPrototype,
    HTMLElement,
  );
  for (const interfaceConstructor of htmlElementInterfaceConstructors) {
    binding.installHTMLElementInterface(
      interfaceConstructor.name,
      binding.htmlElementInterfacePrototype(interfaceConstructor),
      interfaceConstructor,
    );
  }
  const documentConstructor = binding.installInterface(
    "Document",
    binding.documentPrototype,
    0,
    () => normal(binding.wrap(new Document())),
  );
  binding.context.interfaceProperty("HTMLDocument", documentConstructor);
  for (const [name, unsafe] of [
    ["parseHTML", false],
    ["parseHTMLUnsafe", true],
  ] as const) {
    binding.method(
      documentConstructor,
      name,
      1,
      (_thisValue, argumentsList) => {
        const options = binding.htmlParsingOptions(
          argumentsList[1],
          unsafe,
          `Document ${name}`,
        );
        if (options.type === "throw") {
          return options;
        }
        const html = binding.trustedHTMLArgument(
          argumentsList,
          0,
          name,
          `Document ${name}`,
          options.value.requiresTrustedHTML,
        );
        if (html.type === "throw") {
          return html;
        }
        return binding.domOperationResult(() =>
          normal(
            binding.wrap(
              parseHTMLDocument(
                html.value,
                options.value.options,
                unsafe,
                binding.associatedDocument,
              ),
            ),
          ),
        );
      },
    );
  }
  binding.installInterface(
    "DocumentFragment",
    binding.documentFragmentPrototype,
    0,
    () => normal(binding.wrap(new DocumentFragment())),
  );
  binding.installInterface("ShadowRoot", binding.shadowRootPrototype);
  binding.installInterface("DocumentType", binding.documentTypePrototype);
  binding.installInterface(
    "DOMImplementation",
    binding.domImplementationPrototype,
  );
  binding.installInterface("DOMParser", binding.domParserPrototype, 0, () => {
    const object = binding.engine.createObject(
      binding.realm,
      binding.domParserPrototype,
    );
    const parser = new DOMParser();
    if (binding.associatedDocument !== null) {
      associateDOMParser(parser, binding.associatedDocument);
    }
    binding.domParsers.set(object, parser);
    return normal(object);
  });
  binding.installInterface(
    "XMLSerializer",
    binding.xmlSerializerPrototype,
    0,
    () => {
      const object = binding.engine.createObject(
        binding.realm,
        binding.xmlSerializerPrototype,
      );
      binding.xmlSerializers.add(object);
      return normal(object);
    },
  );
  binding.installInterface(
    "Sanitizer",
    binding.sanitizerPrototype,
    0,
    (_thisValue, argumentsList) => {
      const configuration = binding.sanitizerConfiguration(
        argumentsList[0],
        true,
        "Sanitizer",
      );
      if (configuration.type === "throw") {
        return configuration;
      }
      try {
        const object = binding.engine.createObject(
          binding.realm,
          binding.sanitizerPrototype,
        );
        binding.setSanitizer(object, new Sanitizer(configuration.value));
        return normal(object);
      } catch (error: unknown) {
        return error instanceof TypeError
          ? binding.typeError(error.message)
          : (() => {
              throw error;
            })();
      }
    },
  );
  binding.installInterface("XMLDocument", binding.xmlDocumentPrototype);
  binding.installInterface("HTMLCollection", binding.htmlCollectionPrototype);
  binding.installInterface("NamedNodeMap", binding.namedNodeMapPrototype);
  binding.installInterface("NodeList", binding.nodeListPrototype);
  binding.installInterface("DOMTokenList", binding.domTokenListPrototype);
  binding.installInterface(
    "MutationObserver",
    binding.mutationObserverPrototype,
    1,
    (_thisValue, argumentsList) => {
      const callback = binding.engine.asCallable(
        argumentsList[0] ?? binding.engine.fromPrimitive(undefined),
      );
      if (callback === null) {
        return binding.typeError("MutationObserver callback must be callable");
      }
      const callbackRecord = binding.reportingCallback(callback);
      if (callbackRecord.type === "throw") {
        return callbackRecord;
      }
      const observer = new MutationObserver((records, currentObserver) => {
        const platformObserver = binding.wrap(currentObserver);
        binding.context.invokeCallback(callbackRecord.value, platformObserver, [
          binding.engine.createArray(
            binding.realm,
            records.map((record) => binding.wrap(record)),
          ),
          platformObserver,
        ]);
      }, binding.mutationObserverScheduler);
      return normal(binding.wrap(observer));
    },
  );
  binding.installInterface("MutationRecord", binding.mutationRecordPrototype);
  binding.installInterface(
    "CustomElementRegistry",
    binding.customElementRegistryPrototype,
    0,
    () => normal(binding.createCustomElementRegistry()),
  );
  binding.installInterface(
    "ElementInternals",
    binding.elementInternalsPrototype,
  );
  binding.installInterface("ValidityState", binding.validityStatePrototype);
  binding.engine.initializeDataProperty(
    binding.engine.globalObject(binding.realm),
    "customElements",
    binding.customElementRegistryObject,
    { configurable: true, enumerable: true, writable: true },
  );
  binding.installInterface("AbstractRange", binding.abstractRangePrototype);
  binding.installInterface("Selection", binding.selectionPrototype);
  const rangeConstructor = binding.installInterface(
    "Range",
    binding.rangePrototype,
    0,
    () =>
      normal(
        binding.wrap(
          (binding.associatedDocument ?? new Document()).createRange(),
        ),
      ),
  );
  for (const [name, value] of [
    ["START_TO_START", 0],
    ["START_TO_END", 1],
    ["END_TO_END", 2],
    ["END_TO_START", 3],
  ] as const) {
    for (const target of [rangeConstructor, binding.rangePrototype]) {
      binding.engine.initializeDataProperty(
        target,
        name,
        binding.engine.fromPrimitive(value),
        { configurable: false, enumerable: true, writable: false },
      );
    }
  }
  binding.installInterface(
    "FocusEvent",
    binding.focusEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "FocusEvent");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.eventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const initValue =
        argumentsList[1] ?? binding.engine.fromPrimitive(undefined);
      const init = binding.engine.asObject(initValue);
      let relatedTarget = null;
      if (init !== null) {
        const relatedTargetValue = binding.engine.get(
          binding.realm,
          init,
          "relatedTarget",
        );
        if (relatedTargetValue.type === "throw") {
          return relatedTargetValue;
        }
        if (
          !binding.engine.isNull(relatedTargetValue.value) &&
          !binding.engine.isUndefined(relatedTargetValue.value)
        ) {
          relatedTarget = binding.eventTarget(relatedTargetValue.value);
          if (relatedTarget === null) {
            return binding.typeError(
              "FocusEventInit.relatedTarget is not an EventTarget",
            );
          }
        }
      }
      return normal(
        binding.wrap(
          new FocusEvent(type.value, {
            ...eventInit.value,
            relatedTarget,
          }),
        ),
      );
    },
  );
  binding.installInterface(
    "MouseEvent",
    binding.mouseEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "MouseEvent");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.mouseEventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const { view, ...hostInit } = eventInit.value;
      const event = new MouseEvent(type.value, hostInit);
      binding.mouseEventViews.set(event, view);
      return normal(binding.wrap(event));
    },
  );
  binding.installInterface(
    "StaticRange",
    binding.staticRangePrototype,
    1,
    (_thisValue, argumentsList) => {
      const initValue = argumentsList[0];
      if (
        initValue === undefined ||
        binding.engine.isUndefined(initValue) ||
        binding.engine.isNull(initValue)
      ) {
        return binding.typeError("StaticRange requires an init dictionary");
      }
      const init = binding.engine.asObject(initValue);
      if (init === null) {
        return binding.typeError("StaticRange init is not an object");
      }
      const values = [];
      for (const name of [
        "startContainer",
        "startOffset",
        "endContainer",
        "endOffset",
      ] as const) {
        const property = binding.engine.get(binding.realm, init, name);
        if (property.type === "throw") {
          return property;
        }
        if (binding.engine.isUndefined(property.value)) {
          return binding.typeError(`StaticRange init.${name} is required`);
        }
        values.push(property.value);
      }
      const [
        startContainerValue,
        startOffsetValue,
        endContainerValue,
        endOffsetValue,
      ] = values;
      if (
        startContainerValue === undefined ||
        startOffsetValue === undefined ||
        endContainerValue === undefined ||
        endOffsetValue === undefined
      ) {
        return binding.typeError("StaticRange init is incomplete");
      }
      const startContainer = binding.node(startContainerValue);
      const endContainer = binding.node(endContainerValue);
      if (startContainer === null || endContainer === null) {
        return binding.typeError("StaticRange containers must be Nodes");
      }
      const startOffset = binding.unsignedLongArgument(
        [startOffsetValue],
        0,
        "StaticRange",
      );
      if (startOffset.type === "throw") {
        return startOffset;
      }
      const endOffset = binding.unsignedLongArgument(
        [endOffsetValue],
        0,
        "StaticRange",
      );
      return endOffset.type === "throw"
        ? endOffset
        : binding.domOperationResult(() =>
            normal(
              binding.wrap(
                createStaticRange({
                  startContainer,
                  startOffset: startOffset.value,
                  endContainer,
                  endOffset: endOffset.value,
                }),
              ),
            ),
          );
    },
  );
  const domExceptionConstructor = binding.installInterface(
    "DOMException",
    binding.domExceptionPrototype,
    0,
    (_thisValue, argumentsList) => {
      const message = binding.optionalStringArgument(argumentsList[0], "");
      if (message.type === "throw") {
        return message;
      }
      const name = binding.optionalStringArgument(argumentsList[1], "Error");
      return name.type === "throw"
        ? name
        : normal(binding.createDOMException(message.value, name.value));
    },
  );
  for (const name of ["name", "message", "code"] as const) {
    binding.attribute(binding.domExceptionPrototype, name, (thisValue) => {
      const exception = binding.domExceptionState(thisValue);
      return exception === null
        ? binding.typeError(`Invalid DOMException receiver for ${name}`)
        : binding.primitive(exception[name]);
    });
  }
  for (const [name, value] of Object.entries(DOM_EXCEPTION_CONSTANTS)) {
    for (const target of [
      domExceptionConstructor,
      binding.domExceptionPrototype,
    ]) {
      binding.engine.initializeDataProperty(
        target,
        name,
        binding.engine.fromPrimitive(value),
        { configurable: false, enumerable: true, writable: false },
      );
    }
  }
  binding.interfaceTag(binding.domExceptionPrototype, "DOMException");
  binding.installInterface("NodeIterator", binding.nodeIteratorPrototype);
  binding.installInterface("TreeWalker", binding.treeWalkerPrototype);
  binding.installInterface("DOMStringMap", binding.domStringMapPrototype);
  binding.installInterface(
    "CSSStyleDeclaration",
    binding.cssStyleDeclarationPrototype,
  );
  binding.installInterface(
    "CSSStyleProperties",
    binding.cssStylePropertiesPrototype,
  );
  const cssRuleConstructor = binding.installInterface(
    "CSSRule",
    binding.cssRulePrototype,
  );
  for (const [name, value] of [
    ["STYLE_RULE", CSSRule.STYLE_RULE],
    ["IMPORT_RULE", CSSRule.IMPORT_RULE],
    ["MEDIA_RULE", CSSRule.MEDIA_RULE],
    ["FONT_FACE_RULE", CSSRule.FONT_FACE_RULE],
    ["PAGE_RULE", CSSRule.PAGE_RULE],
    ["KEYFRAMES_RULE", CSSRule.KEYFRAMES_RULE],
    ["KEYFRAME_RULE", CSSRule.KEYFRAME_RULE],
    ["NAMESPACE_RULE", CSSRule.NAMESPACE_RULE],
    ["COUNTER_STYLE_RULE", CSSRule.COUNTER_STYLE_RULE],
    ["SUPPORTS_RULE", CSSRule.SUPPORTS_RULE],
    ["FONT_FEATURE_VALUES_RULE", CSSRule.FONT_FEATURE_VALUES_RULE],
  ] as const) {
    for (const target of [cssRuleConstructor, binding.cssRulePrototype]) {
      binding.engine.initializeDataProperty(
        target,
        name,
        binding.engine.fromPrimitive(value),
        { configurable: false, enumerable: true, writable: false },
      );
    }
  }
  binding.installInterface("CSSGroupingRule", binding.cssGroupingRulePrototype);
  binding.installInterface(
    "CSSConditionRule",
    binding.cssConditionRulePrototype,
  );
  binding.installInterface("CSSMediaRule", binding.cssMediaRulePrototype);
  binding.installInterface("CSSImportRule", binding.cssImportRulePrototype);
  binding.installInterface("CSSStyleRule", binding.cssStyleRulePrototype);
  binding.installInterface("CSSFontFaceRule", binding.cssFontFaceRulePrototype);
  binding.installInterface("CSSPageRule", binding.cssPageRulePrototype);
  binding.installInterface(
    "CSSKeyframesRule",
    binding.cssKeyframesRulePrototype,
  );
  binding.installInterface("CSSKeyframeRule", binding.cssKeyframeRulePrototype);
  binding.installInterface(
    "CSSNamespaceRule",
    binding.cssNamespaceRulePrototype,
  );
  binding.installInterface(
    "CSSCounterStyleRule",
    binding.cssCounterStyleRulePrototype,
  );
  binding.installInterface(
    "CSSFontFeatureValuesRule",
    binding.cssFontFeatureValuesRulePrototype,
  );
  binding.installInterface("CSSSupportsRule", binding.cssSupportsRulePrototype);
  binding.installInterface(
    "CSSContainerRule",
    binding.cssContainerRulePrototype,
  );
  binding.installInterface("CSSScopeRule", binding.cssScopeRulePrototype);
  binding.installInterface(
    "CSSLayerBlockRule",
    binding.cssLayerBlockRulePrototype,
  );
  binding.installInterface(
    "CSSLayerStatementRule",
    binding.cssLayerStatementRulePrototype,
  );
  binding.installInterface("CSSRuleList", binding.cssRuleListPrototype);
  binding.installInterface(
    "CSSStyleSheet",
    binding.cssStyleSheetPrototype,
    0,
    (_thisValue, argumentsList) => {
      const constructorDocument = binding.associatedDocument;
      let baseURL = constructorDocument?.baseURI ?? null;
      let media = "";
      let disabled = false;
      const optionsValue = argumentsList[0];
      if (
        optionsValue !== undefined &&
        !binding.engine.isUndefined(optionsValue) &&
        !binding.engine.isNull(optionsValue)
      ) {
        const options = binding.engine.asObject(optionsValue);
        if (options === null) {
          return binding.typeError("CSSStyleSheet options must be an object");
        }
        const baseURLValue = binding.engine.get(
          binding.realm,
          options,
          "baseURL",
        );
        if (baseURLValue.type === "throw") {
          return baseURLValue;
        }
        if (!binding.engine.isUndefined(baseURLValue.value)) {
          const converted = binding.engine.toString(
            binding.realm,
            baseURLValue.value,
          );
          if (converted.type === "throw") {
            return converted;
          }
          try {
            const parsed = new URL(
              converted.value,
              constructorDocument?.baseURI,
            );
            if (parsed.username !== "" || parsed.password !== "") {
              return thrown(
                binding.createDOMException(
                  "The stylesheet base URL must not contain credentials",
                  "NotAllowedError",
                ),
              );
            }
            baseURL = parsed.href;
          } catch {
            return thrown(
              binding.createDOMException(
                "The stylesheet base URL is invalid",
                "NotAllowedError",
              ),
            );
          }
        }
        const mediaValue = binding.engine.get(binding.realm, options, "media");
        if (mediaValue.type === "throw") {
          return mediaValue;
        }
        if (!binding.engine.isUndefined(mediaValue.value)) {
          const converted = binding.engine.toString(
            binding.realm,
            mediaValue.value,
          );
          if (converted.type === "throw") {
            return converted;
          }
          media = converted.value;
        }
        const disabledValue = binding.engine.get(
          binding.realm,
          options,
          "disabled",
        );
        if (disabledValue.type === "throw") {
          return disabledValue;
        }
        if (!binding.engine.isUndefined(disabledValue.value)) {
          disabled = binding.engine.toBoolean(disabledValue.value);
        }
      }
      const sheet = new CSSStyleSheet(
        null,
        binding.associatedDocument,
        baseURL,
      );
      sheet.media.mediaText = media;
      sheet.disabled = disabled;
      return normal(binding.wrap(sheet));
    },
  );
  binding.interfaceTag(binding.mediaListPrototype, "MediaList");
  binding.installInterface("MediaList", binding.mediaListPrototype);
  binding.installInterface("StyleSheetList", binding.styleSheetListPrototype);
  installNodeFilter(binding);
  const eventConstructor = binding.installInterface(
    "Event",
    binding.eventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "Event");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.eventInit(argumentsList[1]);
      return eventInit.type === "throw"
        ? eventInit
        : normal(binding.wrap(new Event(type.value, eventInit.value)));
    },
  );
  for (const [name, value] of [
    ["NONE", Event.NONE],
    ["CAPTURING_PHASE", Event.CAPTURING_PHASE],
    ["AT_TARGET", Event.AT_TARGET],
    ["BUBBLING_PHASE", Event.BUBBLING_PHASE],
  ] as const) {
    for (const target of [eventConstructor, binding.eventPrototype]) {
      binding.engine.initializeDataProperty(
        target,
        name,
        binding.engine.fromPrimitive(value),
        {
          configurable: false,
          enumerable: true,
          writable: false,
        },
      );
    }
  }
  binding.installInterface(
    "ErrorEvent",
    binding.errorEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "ErrorEvent");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.errorEventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const { error, ...hostInit } = eventInit.value;
      const event = new ErrorEvent(type.value, hostInit);
      binding.errorEventErrors.set(event, error);
      return normal(binding.wrap(event));
    },
  );
  binding.installInterface(
    "PromiseRejectionEvent",
    binding.promiseRejectionEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(
        argumentsList,
        0,
        "PromiseRejectionEvent",
      );
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.promiseRejectionEventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const { promise, reason, ...hostInit } = eventInit.value;
      const event = new PromiseRejectionEvent(type.value, {
        ...hostInit,
        promise: undefined,
        reason: undefined,
      });
      binding.promiseRejectionEventPromises.set(event, promise);
      binding.promiseRejectionEventReasons.set(event, reason);
      return normal(binding.wrap(event));
    },
  );
  binding.installInterface(
    "MessageEvent",
    binding.messageEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "MessageEvent");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.eventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const event = new MessageEvent(type.value, eventInit.value);
      const init = binding.engine.asObject(
        argumentsList[1] ?? binding.engine.fromPrimitive(undefined),
      );
      if (init !== null) {
        const data = binding.engine.get(binding.realm, init, "data");
        if (data.type === "throw") {
          return data;
        }
        binding.messageEventData.set(event, data.value);
      }
      return normal(binding.wrap(event));
    },
  );
  binding.installInterface(
    "CustomEvent",
    binding.customEventPrototype,
    1,
    (_thisValue, argumentsList) => {
      const type = binding.stringArgument(argumentsList, 0, "CustomEvent");
      if (type.type === "throw") {
        return type;
      }
      const eventInit = binding.customEventInit(argumentsList[1]);
      if (eventInit.type === "throw") {
        return eventInit;
      }
      const event = new CustomEvent(type.value, eventInit.value);
      binding.customEventDetails.set(event, eventInit.value.detail);
      return normal(binding.wrap(event));
    },
  );
}

export function installNodeFilter(binding: DOMRealmBindingContext): void {
  const nodeFilter = binding.engine.createObject(
    binding.realm,
    binding.engine.objectPrototype(binding.realm),
  );
  for (const [name, value] of Object.entries(NodeFilter)) {
    binding.engine.initializeDataProperty(
      nodeFilter,
      name,
      binding.engine.fromPrimitive(value),
      { configurable: false, enumerable: true, writable: false },
    );
  }
  binding.context.interfaceProperty("NodeFilter", nodeFilter);
}

const htmlCalls = [];
const parserOptionsCalls = [];
const pageError = { source: "default-policy" };
trustedTypes.createPolicy("default", {
  createHTML(input, type, sink) {
    htmlCalls.push([input, type, sink]);
    return `<p id="${input}">${sink}</p>`;
  },
  createParserOptions(input, type, sink) {
    parserOptionsCalls.push([input, type, sink]);
    if (input.runScripts) throw pageError;
    return { runScripts: false };
  },
});

document.body.setHTMLUnsafe('<p id="sync"></p>', { runScripts: false });
if (document.body.firstElementChild?.id !== "sync") {
  throw new Error("parser-vetted HTML was not parsed");
}
if (htmlCalls.length !== 0) {
  throw new Error("parser-vetted HTML invoked createHTML");
}
if (
  parserOptionsCalls.length !== 1 ||
  parserOptionsCalls[0][1] !== "TrustedHTMLParserOptions" ||
  parserOptionsCalls[0][2] !== "Element setHTMLUnsafe"
) {
  throw new Error(
    "setHTMLUnsafe passed incorrect createParserOptions arguments",
  );
}

const typedPolicy = trustedTypes.createPolicy("typed", {
  createHTML() {
    return '<p id="typed"></p>';
  },
  createParserOptions() {
    return { runScripts: false };
  },
});
const typedHTML = typedPolicy.createHTML("ignored");
const typedOptions = typedPolicy.createParserOptions({});
document.body.setHTMLUnsafe(typedHTML, typedOptions);
if (document.body.firstElementChild?.id !== "typed") {
  throw new Error("TrustedHTML was not parsed directly");
}
if (htmlCalls.length !== 0 || parserOptionsCalls.length !== 1) {
  throw new Error("typed inputs invoked the default policy");
}

let caught;
try {
  document.body.setHTMLUnsafe("throw", { runScripts: true });
} catch (error) {
  caught = error;
}
if (caught !== pageError) {
  throw new Error("default policy exception escaped the page call");
}

const stream = document.body.streamHTMLUnsafe({ runScripts: false });
const writer = stream.getWriter();
writer.write("stream");
writer.close();
if (document.body.textContent !== "stream") {
  throw new Error("parser-vetted stream HTML was not parsed");
}
if (htmlCalls.length !== 0) {
  throw new Error("parser-vetted stream HTML invoked createHTML");
}
if (
  parserOptionsCalls.length !== 3 ||
  parserOptionsCalls[2][1] !== "TrustedHTMLParserOptions" ||
  parserOptionsCalls[2][2] !== "Element streamHTMLUnsafe"
) {
  throw new Error("stream passed incorrect createParserOptions arguments");
}

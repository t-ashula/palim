let createHTMLCalls = 0;
trustedTypes.createPolicy("default", {
  createHTML(input) {
    createHTMLCalls++;
    return input;
  },
});
const typedPolicy = trustedTypes.createPolicy("typed-options", {
  createParserOptions(input) {
    return input;
  },
});

document.body.setHTML("<p></p>");
if (createHTMLCalls !== 0) {
  throw new Error("safe method invoked createHTML");
}

document.body.setHTMLUnsafe("<p></p>");
if (createHTMLCalls !== 1) {
  throw new Error("unsafe method did not invoke createHTML");
}

let rejected = false;
try {
  document.body.setHTMLUnsafe("<p></p>", { runScripts: true });
} catch (error) {
  rejected = error instanceof TypeError;
}
if (!rejected || createHTMLCalls !== 1) {
  throw new Error("unvetted options were not rejected before createHTML");
}

document.body.setHTMLUnsafe(
  "<p></p>",
  typedPolicy.createParserOptions({ runScripts: false }),
);
if (createHTMLCalls !== 1) {
  throw new Error("TrustedHTMLParserOptions invoked createHTML");
}

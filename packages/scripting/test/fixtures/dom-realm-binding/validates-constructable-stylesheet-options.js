const relative = new CSSStyleSheet({
  baseURL: "https://example.test/styles/main.css",
  media: "screen",
  disabled: true,
});
if (relative.media.mediaText !== "screen" || !relative.disabled) {
  throw new Error("stylesheet options were not initialized");
}

for (const baseURL of [
  "https://user:password@example.test/style.css",
  "http://[invalid",
]) {
  let error;
  try {
    new CSSStyleSheet({ baseURL });
  } catch (caught) {
    error = caught;
  }
  if (!(error instanceof DOMException) || error.name !== "NotAllowedError") {
    throw new Error("invalid stylesheet base URL was not a NotAllowedError");
  }
}

// Language-agnostic textarea syntax highlighting overlay.
// The textarea remains the source of truth; the decorative layer is presentation only.

export function attachCodeHighlighting({
  textarea,
  highlight,
  tokenize,
  classPrefix = "syntax-",
  signal,
}) {
  if (!textarea || !highlight || typeof tokenize !== "function") {
    throw new TypeError("Provide a textarea, a highlight element and a tokenize function.");
  }

  function syncScroll() {
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
  }

  function update() {
    const source = textarea.value ?? "";
    const nodes = [];
    for (const token of tokenize(source)) {
      if (!token?.text) continue;
      if (!token.kind || token.kind === "text") {
        nodes.push(document.createTextNode(token.text));
      } else {
        const span = document.createElement("span");
        span.className = `${classPrefix}${token.kind}`;
        span.textContent = token.text;
        nodes.push(span);
      }
    }
    // Keep the last empty line in the overlay for vertical scroll alignment.
    nodes.push(document.createTextNode("\n"));
    highlight.replaceChildren(...nodes);
    syncScroll();
  }

  const listenerOptions = signal ? { signal } : undefined;
  const scrollOptions = signal ? { signal, passive: true } : { passive: true };
  textarea.addEventListener("input", update, listenerOptions);
  textarea.addEventListener("scroll", syncScroll, scrollOptions);
  update();

  return {
    update,
    syncScroll,
    destroy() {
      textarea.removeEventListener("input", update);
      textarea.removeEventListener("scroll", syncScroll);
    },
  };
}

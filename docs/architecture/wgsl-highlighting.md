# WGSL syntax highlighting specification

**Status: implemented for the lesson 020 web editor.** The same token
vocabulary and fixture rules remain the contract for a future VS Code
extension.

Implementation locations:

- [`wgsl-highlight.mjs`](../../demos/rust/web/wgsl-highlight.mjs): pure,
  dependency-free WGSL tokenizer (`tokenizeWgsl`).
- [`code-editor.mjs`](../../demos/rust/web/code-editor.mjs): reusable
  textarea-overlay controller (`attachCodeHighlighting`), independent of lesson
  020.
- [`wgsl-theme.css`](../../demos/rust/web/wgsl-theme.css): editable palette and
  `.wgsl-*` color classes.
- [`fragment-lab.mjs`](../../demos/rust/web/lessons/fragment-lab.mjs): only
  wires the shared editor helper and palette into the lesson panel.

## 1. Goals and boundaries

Highlight WGSL source consistently wherever DEGU edits it:

- the shared fragment-lab web panel used by gallery Rust/Wasm, gallery
  TypeScript and standalone Rust/Wasm;
- a future VS Code extension for `.wgsl` files;
- later editors or documentation widgets that reuse the same rules.

The highlighter is **lexical only**. It preserves the source exactly and does
not parse expressions, resolve symbols, validate types or replace compiler
diagnostics. It must not require a GPU, a compiler, network access or a heavy
editor dependency. The compiler remains the authority for acceptance and
diagnostic locations.

The source text stays owned by the existing editor control. Highlighting is a
presentation layer over that text; it must never change the draft value,
selection, caret, undo history, focus, IME behavior or lesson state.

## 2. Token vocabulary

Every visible source byte belongs to exactly one token. Whitespace may be
returned as plain text or omitted from spans, but the concatenation of all
rendered tokens and whitespace must equal the original source.

| Token kind | Meaning | Web CSS class | VS Code TextMate scope |
|---|---|---|---|
| `comment` | Line or block comment, including documentation comments | `wgsl-comment` | `comment.line.wgsl`, `comment.block.wgsl` |
| `keyword` | Control flow, declarations, directives, booleans and reserved language words | `wgsl-keyword` | `keyword.control.wgsl`, `storage.type.wgsl`, `keyword.other.wgsl` |
| `type` | Predeclared scalar, vector, matrix, texture, sampler, atomic, array, pointer and storage types; user types when lexically recognizable | `wgsl-type` | `storage.type.wgsl`, `support.type.wgsl` |
| `builtin` | Predeclared functions and constants such as `mix`, `smoothstep`, `textureSample`, `fract`, `atan2` and `radians` | `wgsl-builtin` | `support.function.builtin.wgsl` |
| `function` | User function name after `fn` and, when useful, a call identifier followed by `(` that is not a builtin | `wgsl-function` | `entity.name.function.wgsl` |
| `variable` | Identifiers, parameters, struct fields, member names and other names not covered above | `wgsl-variable` | `variable.other.wgsl`, `variable.parameter.wgsl` |
| `attribute` | `@` with its attribute name, for example `@vertex`, `@location`, `@group`, `@binding`, `@builtin` | `wgsl-attribute` | `entity.other.attribute-name.wgsl` |
| `number` | Integer, hexadecimal, binary, float and exponent literals, including suffixes and `_` separators | `wgsl-number` | `constant.numeric.wgsl` |
| `string` | Reserved category. Current WGSL has no general string-literal production; keep a palette/style slot for future language or tooling input | `wgsl-string` | `string.quoted.wgsl` |
| `operator` | Arithmetic, comparison, logical, bitwise, shift, assignment and arrow operators | `wgsl-operator` | `keyword.operator.wgsl` |
| `punctuation` | Braces, brackets, parentheses, commas, semicolons, colons and member dots | `wgsl-punctuation` | `punctuation.wgsl` |
| `text` | Whitespace or unrecognized characters; rendered with the editor's default foreground | no class or `wgsl-text` | defaults |

The exact keyword, type and builtin lists are lexical data, not hard-coded
scattered conditionals. Keep each list in one place per implementation and
cover it with fixture tests so updates follow WGSL/Naga additions. Treat
reserved words consistently with the WGSL specification. Unknown words are
`variable`, not errors; invalid or unterminated input must still highlight
without throwing.

## 3. Lexical rules and precedence

Scan left to right with a deterministic state machine. Do not use a chain of
regular-expression replacements over HTML.

1. **Comments first**:
   - `//` consumes through the end of the line, not including the line break.
   - `/*` consumes through the matching `*/` or through end of input when
     unterminated. Nested block comments match the WGSL/Naga comment rules.
   - Comment markers inside comments never escape and never start another
     token.
2. **Identifiers and keywords**:
   - Identifiers follow WGSL identifier rules. Support Unicode identifiers and
     CRLF/LF source safely; a fast ASCII path is desirable.
   - A word is classified in this order: keyword, predeclared type, builtin,
     function declaration/call context, otherwise variable.
   - `@` followed by an identifier forms one `attribute` token; `@` alone is
     punctuation/operator.
3. **Numbers**:
   - Match WGSL numeric forms: decimal, binary and hexadecimal integers,
     decimal floats with an optional fraction and exponent, suffixes such as
     `i`, `u`, `f` and `h`, and digit separators.
   - A number starts at a digit or at a decimal point followed by a digit; it
     must not consume the beginning of an identifier. `vec2f`, `mat3x4f` and
     `texture_2d` are types, not numbers.
   - Sign characters are separate operator tokens unless the language grammar
     later calls for literal signs.
4. **Operators and punctuation**:
   - Longest match first: `->`, `<<`, `>>`, `<=`, `>=`, `==`, `!=`, `&&`,
     `||`, `+=`, `-=`, `*=`, `/=`, `%=`, `&=`, `|=`, `^=`, `++`, `--`, then
     single-character operators and punctuation.
   - Preserve the exact spelling and length of every token.
5. **Strings**:
   - Current WGSL has no general string literal. Do not invent string
     semantics that hide malformed source; reserve the `string` kind and
     palette slot so a future rule can classify quoted text consistently.
6. **Fallback**:
   - Unrecognized characters are `text` or punctuation and advance exactly one
     code point. The tokenizer must always make progress and terminate.

The tokenizer must be lossless for CRLF, LF, tabs, trailing newlines and
non-ASCII comments/identifiers. For the DOM overlay, indices are JavaScript
UTF-16 code units; compiler diagnostics continue to map from UTF-8 byte/line
positions separately. Highlighting must not shift or rewrite compiler
locations.

## 4. Editor presentation

### Web lesson 020

Keep the existing `<textarea>` as the single source of truth for input,
selection, clipboard, undo/redo, IME, form semantics and accessible labeling.
Add a synchronized decorative layer behind it:

```text
.editor-host
  pre.wgsl-highlight[aria-hidden="true"]   painted token spans
  textarea#fragment-lab-source              transparent glyphs, visible caret/selection
```

Requirements:

- The `<pre>` and `<textarea>` share identical font, font size, line height,
  padding, border, tab size, `white-space: pre-wrap`, word breaking, width and
  height. The editor wraps to the available panel width without a horizontal
  scrollbar, including when the gallery panel divider changes its width. Use
  one CSS source of truth so zoom and density changes stay aligned.
- The `<textarea>` keeps normal text color semantics for selection and caret;
  its glyphs are transparent while the highlight layer shows colored spans.
  Disable pointer events on the decorative layer.
- Render tokens with `textContent`/text nodes and escaped spans, never by
  injecting raw WGSL as HTML. Keep the overlay `aria-hidden`; do not duplicate
  the editor in the accessibility tree.
- Synchronize the overlay on every programmatic source change too: starter
  load, example button pick, `Apply starter` and test/reset paths. Sync
  `scrollTop` and `scrollLeft` on input and scroll events, and keep both layers
  at the same width so wrapping breaks at identical positions. Account for a
  trailing newline so the highlight layer has the same line box count.
- Editing still does not compile or schedule a draw. Status, diagnostic text,
  examples, focus and teardown behavior remain unchanged.
- A pure ES module under `demos/rust/web/` is preferred for the first version
  because the standalone Rust/Wasm page is served without Vite and must not
  depend on a bundler-only import or CDN. The gallery bundles the same module.
- Start with a full re-lex on input; lesson shaders are small. Avoid a
  framework or heavyweight editor initially (CodeMirror/Monaco are not
  required for lexical highlighting). Defer incremental lexing until a
  measured need exists.

The implemented palette lives in
[`demos/rust/web/wgsl-theme.css`](../../demos/rust/web/wgsl-theme.css) as
`--wgsl-background`, `--wgsl-foreground` and one `--wgsl-<kind>` custom
property per token kind. The palette file is linked by the standalone page and
imported by the gallery so changing colors does not touch tokenizer or panel
logic. The overlay keeps the default foreground in `--wgsl-foreground` and
keeps the existing status/diagnostic colors distinct.

### Future VS Code extension

The token vocabulary and fixture corpus are independent of the editor. A
future extension can live outside the core workspace or under a dedicated
tools directory, and should provide:

- `source.wgsl` language registration for `.wgsl` files;
- a TextMate grammar for baseline highlighting using the scopes in section 2;
- `language-configuration.json` for comments, brackets and indentation;
- optionally a semantic-token provider later if declaration-versus-use
  distinction (locals, parameters, struct fields, function calls) is needed;
- shared fixtures that exercise every token kind, comments, numbers,
  attributes, types, builtins, operators, malformed input and CRLF/LF.

TextMate regex rules are sufficient for baseline lexical highlighting but
cannot fully infer declarations. If a web tokenizer and a VS Code grammar
both exist, keep the token table and fixtures as the shared contract and test
both against them. Do not couple the extension to Wasm or wgpu compilation.

## 5. Verification

Implemented automated coverage:

1. [`wgsl-highlight.test.mjs`](../../apps/gallery/test/wgsl-highlight.test.mjs)
   checks the source-equality invariant, precedence cases for comments,
   numbers, attributes, builtins, types, functions, variables, Unicode, CRLF,
   unterminated comments, empty input and the reusable overlay controller.
2. [`fragment-lab-controls.test.mjs`](../../apps/gallery/test/fragment-lab-controls.test.mjs)
   checks overlay classes and updates on typing, example loading and
   `Apply starter` while keeping textarea value, state, diagnostics and redraw
   behavior unchanged.
3. [`panel-resize.test.mjs`](../../apps/gallery/test/panel-resize.test.mjs)
   checks the gallery panel separator, keyboard/pointer/resize clamping and
   the wrapped editor CSS contract.
4. The `fragment-lab` direct-link test covers gallery Rust/Wasm, gallery
   TypeScript and standalone Rust/Wasm with real Wasm and simulated WebGPU.
5. Manual visual checks remain for caret/selection visibility, alignment at
   different zoom levels and densities, wrapping and panel resizing, long-line
   scrolling and palette contrast; they are listed in the
   [lesson checklist](../../demos/checklists/fragment-lab.md).
5. Keep tokenizer/grammar fixtures aligned when a future VS Code extension is
   added.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { attachCodeHighlighting } from "../../../demos/rust/web/code-editor.mjs";
import { tokenizeWgsl } from "../../../demos/rust/web/wgsl-highlight.mjs";
import { lessonDom } from "../test-support/lesson-dom.mjs";
import { isolateBrowserGlobals } from "../test-support/webgpu.mjs";

beforeEach(isolateBrowserGlobals);

const sourceOf = (tokens) => tokens.map(({ text }) => text).join("");
const kindsOf = (tokens) => new Map(tokens.map(({ kind, text }) => [text, kind]));
const textsOf = (tokens) => tokens.map(({ text }) => text);

test("the WGSL tokenizer is lossless for comments, numbers, attributes and Unicode", () => {
  const source = [
    "// line comment",
    "/* outer /* nested */ still comment */",
    "@fragment",
    "fn shade(@location(0) uv: vec2f, count: i32) -> vec4f {",
    "    let value = mix(0.5f, .25e-2, fract(uv.x));",
    "    let flags = 0b1010u + 0xFFu + 12i;",
    "    // comentario con ñandú\r\n",
    "    return vec4f(value, f32(count), 0.0, 1.0);",
    "}",
    "",
  ].join("\n");
  const tokens = tokenizeWgsl(source);
  assert.equal(sourceOf(tokens), source);
  const kinds = kindsOf(tokens);
  assert.equal(kinds.get("// line comment"), "comment");
  assert.equal(kinds.get("/* outer /* nested */ still comment */"), "comment");
  assert.equal(kinds.get("@fragment"), "attribute");
  assert.equal(kinds.get("@location"), "attribute");
  assert.equal(kinds.get("fn"), "keyword");
  assert.equal(kinds.get("let"), "keyword");
  assert.equal(kinds.get("return"), "keyword");
  assert.equal(kinds.get("shade"), "function");
  assert.equal(kinds.get("vec2f"), "type");
  assert.equal(kinds.get("vec4f"), "type");
  assert.equal(kinds.get("i32"), "type");
  assert.equal(kinds.get("f32"), "type");
  assert.equal(kinds.get("mix"), "builtin");
  assert.equal(kinds.get("fract"), "builtin");
  assert.equal(kinds.get("uv"), "variable");
  assert.equal(kinds.get("value"), "variable");
  assert.equal(kinds.get("flags"), "variable");
  assert.equal(kinds.get("0.5f"), "number");
  assert.equal(kinds.get(".25e-2"), "number");
  assert.equal(kinds.get("0b1010u"), "number");
  assert.equal(kinds.get("0xFFu"), "number");
  assert.equal(kinds.get("12i"), "number");
  assert.equal(kinds.get("->"), "operator");
  assert.equal(kinds.get("="), "operator");
  assert.equal(kinds.get("("), "punctuation");
  assert.equal(kinds.get("."), "punctuation");
  assert.equal(kinds.get("// comentario con ñandú\r\n".trimEnd()), "comment");
  assert.ok(tokens.some(({ kind, text }) => kind === "text" && text.includes("\r\n")));
  assert.ok(tokens.every(({ text }) => text.length > 0));
});

test("WGSL comments, malformed input and reserved string category remain safe", () => {
  const unclosed = "fn fragment_main() -> vec4f { /* never closed\nreturn vec4f(1.0); }";
  const unclosedTokens = tokenizeWgsl(unclosed);
  assert.equal(sourceOf(unclosedTokens), unclosed);
  assert.equal(unclosedTokens.at(-1).kind, "comment");

  const line = "let x = 1; // trailing comment\r\nlet y = 2;";
  const lineTokens = tokenizeWgsl(line);
  assert.equal(sourceOf(lineTokens), line);
  assert.equal(kindsOf(lineTokens).get("// trailing comment"), "comment");

  for (const sample of [
    "\"quoted\"",
    "'single'",
    "/* outer /* nested */",
    "0x1.fp2 + 1e3 + .5f + 7u",
    "fn f(ñandú: f32) -> f32 { return ñandú; }",
    "// only a comment",
    "",
  ]) {
    const tokens = tokenizeWgsl(sample);
    assert.equal(sourceOf(tokens), sample);
    assert.equal(tokens.some(({ kind }) => kind === "string"), false);
  }
  const identifiers = tokenizeWgsl("fn f(ñandú: f32) -> f32 { return ñandú; }");
  assert.equal(kindsOf(identifiers).get("ñandú"), "variable");
  assert.equal(kindsOf(identifiers).get("f"), "function");
  const members = tokenizeWgsl("let a = p.x;");
  assert.deepEqual(textsOf(members).filter((text) => text === "." || text === "x"),
    [".", "x"]);
  assert.equal(kindsOf(members).get("x"), "variable");
});

test("the shared editor highlighter renders spans, syncs scroll and updates on input", () => {
  const { canvas } = lessonDom({});
  const textarea = document.createElement("textarea");
  const highlight = document.createElement("pre");
  textarea.value = "fn main() {\n  let value = 1.0;\n}";
  textarea.scrollTop = 42;
  textarea.scrollLeft = 7;
  const controller = attachCodeHighlighting({
    textarea,
    highlight,
    tokenize: tokenizeWgsl,
    classPrefix: "wgsl-",
  });
  const classNameOf = (node) => node.className;
  assert.equal(highlight.children.some((node) => classNameOf(node) === "wgsl-keyword"), true);
  assert.equal(highlight.children.some((node) => classNameOf(node) === "wgsl-function"), true);
  assert.equal(highlight.children.some((node) => classNameOf(node) === "wgsl-type"), false);
  assert.equal(highlight.scrollTop, 42);
  assert.equal(highlight.scrollLeft, 7);
  assert.equal(highlight.children.map(({ textContent }) => textContent).join(""),
    `${textarea.value}\n`);

  textarea.value = "let value = mix(1.0, 2.0, 0.5);";
  textarea.scrollTop = 10;
  textarea.dispatchEvent(new Event("input"));
  assert.equal(highlight.children.some((node) => classNameOf(node) === "wgsl-builtin"), true);
  assert.equal(highlight.children.some((node) => classNameOf(node) === "wgsl-number"), true);
  assert.equal(highlight.scrollTop, 10);
  assert.equal(highlight.scrollLeft, 7);

  controller.destroy();
  textarea.value = "// after destroy";
  textarea.dispatchEvent(new Event("input"));
  assert.equal(highlight.children.map(({ textContent }) => textContent).join(""),
    `let value = mix(1.0, 2.0, 0.5);\n`);
  assert.ok(canvas);
});

test("all shared fragment-lab shaders tokenize without losing text", () => {
  const starter = readFileSync(
    new URL("../../../demos/shared/shaders/fragment-lab-v1.wgsl", import.meta.url),
    "utf8",
  );
  const tokens = tokenizeWgsl(starter);
  assert.equal(sourceOf(tokens), starter);
  const kinds = kindsOf(tokens);
  assert.equal(kinds.get("fn"), "keyword");
  assert.equal(kinds.get("fragment_main"), "function");
  assert.equal(kinds.get("vec2f"), "type");
  assert.equal(kinds.get("mix"), "builtin");
  assert.equal(kinds.get("step"), "builtin");
  assert.equal(kinds.get("@group"), "attribute");
  assert.equal(kinds.get("parameters"), "variable");
  assert.equal(kinds.get("0.5"), "number");
});

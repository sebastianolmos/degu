// Lossless lexical WGSL tokenizer shared by the web lesson editor and future tools.
// Token lists follow WGSL/Naga 30; see docs/architecture/wgsl-highlighting.md.

const KEYWORDS = new Set([
  "alias", "break", "case", "const", "const_assert", "continue", "continuing",
  "default", "diagnostic", "discard", "else", "enable", "false", "fn", "for",
  "if", "let", "loop", "override", "requires", "return", "struct", "switch",
  "true", "var", "while",
  // Reserved words from WGSL.
  "NULL", "Self", "abstract", "active", "alignas", "alignof", "as", "asm",
  "asm_fragment", "async", "attribute", "auto", "await", "become", "cast",
  "catch", "class", "co_await", "co_return", "co_yield", "coherent",
  "column_major", "common", "compile", "compile_fragment", "concept",
  "const_cast", "consteval", "constexpr", "constinit", "crate", "debugger",
  "decltype", "delete", "demote", "demote_to_helper", "do", "dynamic_cast",
  "enum", "explicit", "export", "extends", "extern", "external", "fallthrough",
  "filter", "final", "finally", "friend", "from", "fxgroup", "get", "goto",
  "groupshared", "highp", "impl", "implements", "import", "inline",
  "instanceof", "interface", "layout", "lowp", "macro", "macro_rules", "match",
  "mediump", "meta", "mod", "module", "move", "mut", "mutable", "namespace",
  "new", "nil", "noexcept", "noinline", "nointerpolation", "non_coherent",
  "noncoherent", "noperspective", "null", "nullptr", "of", "operator",
  "package", "packoffset", "partition", "pass", "patch", "pixelfragment",
  "precise", "precision", "premerge", "priv", "protected", "pub", "public",
  "readonly", "ref", "regardless", "register", "reinterpret_cast", "require",
  "resource", "restrict", "self", "set", "shared", "sizeof", "smooth", "snorm",
  "static", "static_assert", "static_cast", "std", "subroutine", "super",
  "target", "template", "this", "thread_local", "throw", "trait", "try",
  "type", "typedef", "typeid", "typename", "typeof", "union", "unless", "unorm",
  "unsafe", "unsized", "use", "using", "varying", "virtual", "volatile",
  "wgsl", "where", "with", "writeonly", "yield",
]);

const TYPES = new Set([
  "bool", "i32", "u32", "f32", "f16", "array", "atomic", "ptr", "sampler",
  "sampler_comparison", "texture_1d", "texture_2d", "texture_2d_array",
  "texture_3d", "texture_cube", "texture_cube_array",
  "texture_multisampled_2d", "texture_depth_multisampled_2d",
  "texture_external", "texture_storage_1d", "texture_storage_2d",
  "texture_storage_2d_array", "texture_storage_3d", "texture_depth_2d",
  "texture_depth_2d_array", "texture_depth_cube", "texture_depth_cube_array",
  "vec2", "vec3", "vec4",
  "mat2x2", "mat2x3", "mat2x4", "mat3x2", "mat3x3", "mat3x4",
  "mat4x2", "mat4x3", "mat4x4",
]);

for (const size of [2, 3, 4]) {
  for (const suffix of ["i", "u", "f", "h"]) TYPES.add(`vec${size}${suffix}`);
}
for (let columns = 2; columns <= 4; columns++) {
  for (let rows = 2; rows <= 4; rows++) {
    for (const suffix of ["f", "h"]) TYPES.add(`mat${columns}x${rows}${suffix}`);
  }
}

const BUILTINS = new Set([
  // Predeclared enumerants.
  "read", "write", "read_write", "function", "private", "workgroup", "uniform",
  "storage", "rgba8unorm", "rgba8snorm", "rgba8uint", "rgba8sint",
  "rgba16unorm", "rgba16snorm", "rgba16uint", "rgba16sint", "rgba16float",
  "rg8unorm", "rg8snorm", "rg8uint", "rg8sint", "rg16unorm", "rg16snorm",
  "rg16uint", "rg16sint", "rg16float", "r32uint", "r32sint", "r32float",
  "rg32uint", "rg32sint", "rg32float", "rgba32uint", "rgba32sint",
  "rgba32float", "bgra8unorm", "r8unorm", "r8snorm", "r8uint", "r8sint",
  "r16unorm", "r16snorm", "r16uint", "r16sint", "r16float", "rgb10a2unorm",
  "rgb10a2uint", "rg11b10ufloat",
  // Predeclared functions.
  "bitcast", "all", "any", "select", "arrayLength", "abs", "acos", "acosh",
  "asin", "asinh", "atan", "atanh", "atan2", "ceil", "clamp", "cos", "cosh",
  "countLeadingZeros", "countOneBits", "countTrailingZeros", "cross",
  "degrees", "determinant", "distance", "dot", "dot4U8Packed", "dot4I8Packed",
  "exp", "exp2", "extractBits", "faceForward", "firstLeadingBit",
  "firstTrailingBit", "floor", "fma", "fract", "frexp", "insertBits",
  "inverseSqrt", "ldexp", "length", "log", "log2", "max", "min", "mix", "modf",
  "normalize", "pow", "quantizeToF16", "radians", "reflect", "refract",
  "reverseBits", "round", "saturate", "sign", "sin", "sinh", "smoothstep",
  "sqrt", "step", "tan", "tanh", "transpose", "trunc", "dpdx", "dpdxCoarse",
  "dpdxFine", "dpdy", "dpdyCoarse", "dpdyFine", "fwidth", "fwidthCoarse",
  "fwidthFine", "textureDimensions", "textureGather", "textureGatherCompare",
  "textureLoad", "textureNumLayers", "textureNumLevels", "textureNumSamples",
  "textureSample", "textureSampleBias", "textureSampleCompare",
  "textureSampleCompareLevel", "textureSampleGrad", "textureSampleLevel",
  "textureSampleBaseClampToEdge", "textureStore", "atomicLoad", "atomicStore",
  "atomicAdd", "atomicSub", "atomicMax", "atomicMin", "atomicAnd", "atomicOr",
  "atomicXor", "atomicExchange", "atomicCompareExchangeWeak", "pack4x8snorm",
  "pack4x8unorm", "pack4xI8", "pack4xU8", "pack4xI8Clamp", "pack4xU8Clamp",
  "pack2x16snorm", "pack2x16unorm", "pack2x16float", "unpack4x8snorm",
  "unpack4x8unorm", "unpack4xI8", "unpack4xU8", "unpack2x16snorm",
  "unpack2x16unorm", "unpack2x16float", "storageBarrier", "textureBarrier",
  "workgroupBarrier", "workgroupUniformLoad", "subgroupAdd",
  "subgroupExclusiveAdd", "subgroupInclusiveAdd", "subgroupAll", "subgroupAnd",
  "subgroupAny", "subgroupBallot", "subgroupBroadcast", "subgroupBroadcastFirst",
  "subgroupElect", "subgroupMax", "subgroupMin", "subgroupMul",
  "subgroupExclusiveMul", "subgroupInclusiveMul", "subgroupOr",
  "subgroupShuffle", "subgroupShuffleDown", "subgroupShuffleUp",
  "subgroupShuffleXor", "subgroupXor", "quadBroadcast", "quadSwapDiagonal",
  "quadSwapX", "quadSwapY",
]);

const PUNCTUATION = new Set(["(", ")", "{", "}", "[", "]", ",", ";", ":", ".", "@"]);

const OPERATORS = [
  "<<=", ">>=", "->", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||",
  "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "++", "--",
  "+", "-", "*", "/", "%", "&", "|", "^", "~", "!", "=", "<", ">",
];

const ID_START = /[\p{ID_Start}_]/u;
const ID_CONTINUE = /[\p{ID_Continue}_]/u;

function isDigit(char) {
  return char >= "0" && char <= "9";
}

function isHexDigit(char) {
  return isDigit(char) || (char >= "a" && char <= "f") || (char >= "A" && char <= "F");
}

function isBinaryDigit(char) {
  return char === "0" || char === "1";
}

function charAt(source, index) {
  if (index >= source.length) return "";
  return String.fromCodePoint(source.codePointAt(index));
}

function isIdentifierStart(char) {
  if (!char) return false;
  const code = char.codePointAt(0);
  if (code < 128) {
    return char === "_" || (char >= "a" && char <= "z") || (char >= "A" && char <= "Z");
  }
  return ID_START.test(char);
}

function isIdentifierContinue(char) {
  if (!char) return false;
  const code = char.codePointAt(0);
  if (code < 128) {
    return char === "_" || isDigit(char) || (char >= "a" && char <= "z") ||
      (char >= "A" && char <= "Z");
  }
  return ID_CONTINUE.test(char);
}

function scanDigits(source, index, predicate) {
  let cursor = index;
  while (cursor < source.length && (predicate(source[cursor]) || source[cursor] === "_")) {
    cursor++;
  }
  return cursor;
}

function scanNumber(source, start) {
  let cursor = start;
  const first = source[cursor];
  if (first === ".") {
    cursor++;
    cursor = scanDigits(source, cursor, isDigit);
  } else if (first === "0" && (source[cursor + 1] === "x" || source[cursor + 1] === "X")) {
    cursor = scanDigits(source, cursor + 2, isHexDigit);
    if (source[cursor] === ".") {
      cursor = scanDigits(source, cursor + 1, isHexDigit);
    }
    if (source[cursor] === "p" || source[cursor] === "P") {
      let exponent = cursor + 1;
      if (source[exponent] === "+" || source[exponent] === "-") exponent++;
      if (isDigit(source[exponent])) cursor = scanDigits(source, exponent, isDigit);
    }
    if ("iuhf".includes(source[cursor] ?? "")) cursor++;
    return cursor;
  } else if (first === "0" && (source[cursor + 1] === "b" || source[cursor + 1] === "B")) {
    cursor = scanDigits(source, cursor + 2, isBinaryDigit);
    if (source[cursor] === "i" || source[cursor] === "u") cursor++;
    return cursor;
  } else {
    cursor = scanDigits(source, cursor, isDigit);
    if (source[cursor] === "." && isDigit(source[cursor + 1])) {
      cursor = scanDigits(source, cursor + 1, isDigit);
    }
  }
  if (source[cursor] === "e" || source[cursor] === "E") {
    let exponent = cursor + 1;
    if (source[exponent] === "+" || source[exponent] === "-") exponent++;
    if (isDigit(source[exponent])) cursor = scanDigits(source, exponent, isDigit);
  }
  if ("iufh".includes(source[cursor] ?? "")) cursor++;
  return cursor;
}

function nextNonWhitespace(source, index) {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
  return source[cursor] ?? "";
}

export function tokenizeWgsl(source) {
  const tokens = [];
  let index = 0;
  let previousSignificant = "";
  const push = (kind, text) => {
    if (!text) return;
    tokens.push({ kind, text });
    if (kind !== "text" && kind !== "comment") previousSignificant = text;
  };

  while (index < source.length) {
    const char = charAt(source, index);
    if (/\s/.test(char)) {
      let cursor = index + char.length;
      while (cursor < source.length) {
        const next = charAt(source, cursor);
        if (!/\s/.test(next)) break;
        cursor += next.length;
      }
      push("text", source.slice(index, cursor));
      index = cursor;
      continue;
    }

    if (source.startsWith("//", index)) {
      let cursor = index + 2;
      while (cursor < source.length && source[cursor] !== "\n" && source[cursor] !== "\r") {
        cursor++;
      }
      push("comment", source.slice(index, cursor));
      index = cursor;
      continue;
    }

    if (source.startsWith("/*", index)) {
      let cursor = index + 2;
      let depth = 1;
      while (cursor < source.length && depth > 0) {
        if (source.startsWith("/*", cursor)) {
          depth++;
          cursor += 2;
        } else if (source.startsWith("*/", cursor)) {
          depth--;
          cursor += 2;
        } else {
          cursor += charAt(source, cursor).length;
        }
      }
      push("comment", source.slice(index, cursor));
      index = cursor;
      continue;
    }

    if (char === "@") {
      const nextIndex = index + 1;
      const nextChar = charAt(source, nextIndex);
      if (isIdentifierStart(nextChar)) {
        let cursor = nextIndex + nextChar.length;
        while (cursor < source.length) {
          const next = charAt(source, cursor);
          if (!isIdentifierContinue(next)) break;
          cursor += next.length;
        }
        push("attribute", source.slice(index, cursor));
        index = cursor;
      } else {
        push("punctuation", char);
        index += char.length;
      }
      continue;
    }

    if (isDigit(char) || (char === "." && isDigit(source[index + 1]))) {
      const end = scanNumber(source, index);
      push("number", source.slice(index, end));
      index = end;
      continue;
    }

    if (isIdentifierStart(char)) {
      let cursor = index + char.length;
      while (cursor < source.length) {
        const next = charAt(source, cursor);
        if (!isIdentifierContinue(next)) break;
        cursor += next.length;
      }
      const text = source.slice(index, cursor);
      let kind;
      if (previousSignificant === "fn") kind = "function";
      else if (previousSignificant === "struct" || previousSignificant === "alias") kind = "type";
      else if (KEYWORDS.has(text)) kind = "keyword";
      else if (TYPES.has(text)) kind = "type";
      else if (BUILTINS.has(text)) kind = "builtin";
      else if (nextNonWhitespace(source, cursor) === "(" &&
        previousSignificant !== ".") kind = "function";
      else kind = "variable";
      push(kind, text);
      index = cursor;
      continue;
    }

    let operator = "";
    for (const candidate of OPERATORS) {
      if (source.startsWith(candidate, index)) {
        operator = candidate;
        break;
      }
    }
    if (operator) {
      push("operator", operator);
      index += operator.length;
      continue;
    }

    if (PUNCTUATION.has(char)) {
      push("punctuation", char);
      index += char.length;
      continue;
    }

    push("text", char);
    index += char.length;
  }

  return tokens;
}

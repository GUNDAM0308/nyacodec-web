/*
 * NyaCodec v4 — browser port of the original Python implementation.
 *
 * The public encode/decode API mirrors the Python module, including its
 * error messages. The *Detail helpers expose the intermediate ternary and
 * word steps for the page's visual trace without changing codec behaviour.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NyaCodec = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const START = '！';
  const SEP = '？';
  const END = '～';

  const CAT_BIT_TO_WORD = Object.freeze({ 0: '喵呜', 1: '喵喵', 2: '呜呜' });
  const CAT_WORD_TO_BIT = Object.freeze({ 喵呜: 0, 喵喵: 1, 呜呜: 2 });
  const MESU_BIT_TO_WORD = Object.freeze({ 0: '杂鱼', 1: '杂口', 2: '雑魚' });
  const MESU_WORD_TO_BIT = Object.freeze({ 杂鱼: 0, 杂口: 1, 雑魚: 2 });
  const DECORATIONS = new Set(['♡', '♥']);
  const MODES = Object.freeze(['cat', 'mesu']);

  // Python's str.isspace() set, reproduced so .strip() behaves identically.
  const PY_WS = '\\u0009-\\u000D\\u001C-\\u001F\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000';
  const PY_STRIP_RE = new RegExp('^[' + PY_WS + ']+|[' + PY_WS + ']+$', 'g');
  const PY_WS_RE = new RegExp('[' + PY_WS + ']');

  class NyaError extends Error {
    constructor(message) {
      super(message);
      this.name = 'NyaError';
    }
  }

  function pyStrip(value) {
    return String(value).replace(PY_STRIP_RE, '');
  }

  // Python's repr() for the fragments that can appear in decode errors: it
  // escapes control / format / surrogate / unassigned / separator characters
  // (except the ASCII space) as \xhh, \uhhhh or \Uhhhhhhhh.
  const PY_NON_PRINTABLE_RE = /[\p{C}\p{Z}]/u;

  function pyRepr(value) {
    const s = String(value);
    const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
    let out = quote;
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (ch === '\\' || ch === quote) out += '\\' + ch;
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (ch !== ' ' && PY_NON_PRINTABLE_RE.test(ch)) {
        if (cp <= 0xff) out += '\\x' + cp.toString(16).padStart(2, '0');
        else if (cp <= 0xffff) out += '\\u' + cp.toString(16).padStart(4, '0');
        else out += '\\U' + cp.toString(16).padStart(8, '0');
      }
      else out += ch;
    }
    return out + quote;
  }

  function toTernary(n) {
    if (!Number.isInteger(n)) throw new NyaError('三进制只认识整数喵！');
    if (n < 0) throw new NyaError('负数码点？喵呜！');
    if (n === 0) return '0';
    const digits = [];
    let value = n;
    while (value > 0) {
      digits.push(String(value % 3));
      value = Math.floor(value / 3);
    }
    return digits.reverse().join('');
  }

  function fromTernary(s) {
    if (!s) throw new NyaError('空的片段……喵？');
    let value = 0;
    for (const ch of String(s)) {
      if (ch !== '0' && ch !== '1' && ch !== '2') {
        throw new NyaError('非法三进制位: ' + pyRepr(ch));
      }
      value = value * 3 + Number(ch);
    }
    return value;
  }

  function autoDetectMode(s) {
    for (const ch of String(s)) {
      if (ch === '喵' || ch === '呜') return 'cat';
    }
    for (const ch of String(s)) {
      if (ch === '杂' || ch === '雑' || ch === '♡' || ch === '♥') return 'mesu';
    }
    return 'cat';
  }

  function hexCodePoint(cp) {
    return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
  }

  /**
   * Encode and return the intermediate steps for every source code point.
   * Mirrors cat_encode / mesu_encode, including the decoration parity rule.
   */
  function encodeDetail(text, mode = 'cat', decorate = true) {
    if (mode !== 'cat' && mode !== 'mesu') throw new NyaError('未知模式: ' + mode);
    const input = String(text);
    if (input === '') {
      return { mode, decorate, text: END, items: [], input: '' };
    }

    const bitToWord = mode === 'cat' ? CAT_BIT_TO_WORD : MESU_BIT_TO_WORD;
    const parts = [];
    const items = [];
    let i = 0;
    for (const ch of input) {
      const codePoint = ch.codePointAt(0);
      const ternary = toTernary(codePoint);
      const digits = Array.from(ternary, Number);
      const words = digits.map((digit) => bitToWord[digit]);
      const decoration = mode === 'mesu' && decorate ? ((codePoint + i) % 2 ? '♡' : '♥') : '';
      const piece = START + words.join('') + decoration;
      parts.push(piece);
      items.push({
        index: i,
        char: ch,
        codePoint,
        hex: hexCodePoint(codePoint),
        ternary,
        digits,
        words,
        decoration,
        piece
      });
      i += 1;
    }

    return {
      mode,
      decorate,
      text: parts.join(SEP) + END,
      items,
      input
    };
  }

  /**
   * Decode and return the intermediate steps for every decoded code point.
   * The validation order and messages follow cat_decode / mesu_decode.
   */
  function decodeDetail(nya, mode = 'auto') {
    const original = String(nya);
    if (mode === 'auto') mode = autoDetectMode(original);
    if (mode !== 'cat' && mode !== 'mesu') throw new NyaError('未知模式: ' + mode);

    let cleaned = pyStrip(original);
    if (mode === 'mesu') {
      cleaned = Array.from(cleaned).filter((ch) => !DECORATIONS.has(ch)).join('');
    }

    if (!cleaned.endsWith(END)) {
      throw new NyaError(
        mode === 'mesu'
          ? '雌小鬼语要“～”拖长音才够味喵！'
          : '尾巴没拖长音（缺少结束标记 ～）喵！'
      );
    }

    const body = cleaned.slice(0, -END.length);
    if (body === '') {
      return { mode, text: '', items: [], cleaned, input: original };
    }

    const wordToBit = mode === 'cat' ? CAT_WORD_TO_BIT : MESU_WORD_TO_BIT;
    const pieces = body.split(SEP);
    const items = [];
    const chars = [];

    for (const piece of pieces) {
      if (!piece.startsWith(START)) {
        throw new NyaError('片段缺少开头标记！: ' + pyRepr(piece));
      }
      const coreStr = piece.slice(START.length);
      const core = Array.from(coreStr);
      if (core.length % 2 !== 0) {
        throw new NyaError(
          (mode === 'mesu' ? '词长度不对: ' : '猫叫词长度不对（应为偶数）: ') + pyRepr(coreStr)
        );
      }

      const words = [];
      const digits = [];
      for (let i = 0; i < core.length; i += 2) {
        const word = core[i] + core[i + 1];
        if (!Object.prototype.hasOwnProperty.call(wordToBit, word)) {
          throw new NyaError(
            (mode === 'mesu' ? '无法识别的词: ' : '无法识别的猫叫词: ') + pyRepr(word)
          );
        }
        words.push(word);
        digits.push(wordToBit[word]);
      }

      if (digits.length === 0) {
        throw new NyaError(mode === 'mesu' ? '空片段……才不是害羞喵！' : '片段里没有猫叫……又饿了喵？');
      }

      const ternary = digits.join('');
      const value = fromTernary(ternary);
      if (value > 0x10ffff) {
        throw new NyaError('chr() arg not in range(0x110000)');
      }
      const char = String.fromCodePoint(value);
      chars.push(char);
      items.push({
        index: items.length,
        char,
        codePoint: value,
        hex: hexCodePoint(value),
        ternary,
        digits,
        words,
        piece
      });
    }

    return { mode, text: chars.join(''), items, cleaned, input: original };
  }

  function encode(text, mode = 'cat', decorate = true) {
    return encodeDetail(text, mode, decorate).text;
  }

  function decode(nya, mode = 'auto') {
    return decodeDetail(nya, mode).text;
  }

  function catEncode(text) {
    return encode(text, 'cat');
  }

  function catDecode(nya) {
    return decode(nya, 'cat');
  }

  function mesuEncode(text, decorate = true) {
    return encode(text, 'mesu', decorate);
  }

  function mesuDecode(nya) {
    return decode(nya, 'mesu');
  }

  return Object.freeze({
    START,
    SEP,
    END,
    CAT_BIT_TO_WORD,
    CAT_WORD_TO_BIT,
    MESU_BIT_TO_WORD,
    MESU_WORD_TO_BIT,
    DECORATIONS,
    MODES,
    NyaError,
    pyStrip,
    pyRepr,
    toTernary,
    fromTernary,
    autoDetectMode,
    encodeDetail,
    decodeDetail,
    encode,
    decode,
    catEncode,
    catDecode,
    mesuEncode,
    mesuDecode
  });
});

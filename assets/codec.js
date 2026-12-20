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
    constructor(message, reason) {
      super(message);
      this.name = 'NyaError';
      this.reason = reason || '';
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

  /* =========================================================
   * v5 · 高密度单音节编码（Hex in a Breath）
   * ---------------------------------------------------------
   * v4: Unicode → ternary → every trit becomes a two-character
   *     word, then add per-character start markers and separators.
   * v5: text → UTF-8 bytes → each byte becomes two hex nibbles →
   *     each nibble becomes ONE character from a 16-syllable set.
   *     No start markers and no separators; only one tail "～".
   *
   * Every visible syllable therefore carries exactly 4 bits. The
   * UTF-8 layer makes concatenation self-delimiting, so there is
   * nothing left to add except the tail.
   * ========================================================= */

  // 0-F in order. Cat syllables: soft mews and delighted giggles.
  // Mesu syllables: original 杂鱼/杂口/雑魚 pieces + tsundere phrases.
  const V5_CAT_SYLLABLES = Object.freeze(Array.from('喵呜咪嗷嗯啦呼噜哈嘻咿呀哟啾啵哇'));
  const V5_MESU_SYLLABLES = Object.freeze(Array.from('杂鱼口雑魚哼笨蛋坏讨厌才不是呢啊'));
  const V5_CAT_DIGIT_TO_SYLLABLE = Object.freeze(Object.fromEntries(V5_CAT_SYLLABLES.map((s, i) => [i, s])));
  const V5_MESU_DIGIT_TO_SYLLABLE = Object.freeze(Object.fromEntries(V5_MESU_SYLLABLES.map((s, i) => [i, s])));
  const V5_CAT_SYLLABLE_TO_DIGIT = Object.freeze(Object.fromEntries(V5_CAT_SYLLABLES.map((s, i) => [s, i])));
  const V5_MESU_SYLLABLE_TO_DIGIT = Object.freeze(Object.fromEntries(V5_MESU_SYLLABLES.map((s, i) => [s, i])));
  const V5_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  // ignoreBOM:true makes a leading U+FEFF byte sequence decode to U+FEFF,
  // matching Python's strict UTF-8 round-trip instead of silently dropping it.
  const V5_DECODER = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }) : null;

  function v5DigitsToText(digits, mode) {
    const map = mode === 'cat' ? V5_CAT_DIGIT_TO_SYLLABLE : V5_MESU_DIGIT_TO_SYLLABLE;
    return digits.map((digit) => map[digit]).join('');
  }

  function v5Hex(nibble) {
    return nibble.toString(16).toUpperCase();
  }

  function autoDetectV5(s) {
    const cleaned = pyStrip(s);
    if (cleaned === '' || cleaned === END) return 'cat';
    for (const ch of cleaned) {
      if (DECORATIONS.has(ch)) continue;
      if (ch === END) continue;
      if (Object.prototype.hasOwnProperty.call(V5_CAT_SYLLABLE_TO_DIGIT, ch)) return 'cat';
      if (Object.prototype.hasOwnProperty.call(V5_MESU_SYLLABLE_TO_DIGIT, ch)) return 'mesu';
      return 'cat';
    }
    return 'cat';
  }

  /**
   * Encode text as v5: UTF-8 bytes → uppercase hex → one syllable per nibble.
   * Each item in `items` is one source code point; `digits` holds nibble values.
   */
  function encodeV5Detail(text, mode = 'cat') {
    if (mode !== 'cat' && mode !== 'mesu') throw new NyaError('未知模式: ' + mode, 'mode');
    const input = String(text);
    if (input === '') {
      return { version: 'v5', mode, text: END, items: [], input: '', byteLength: 0 };
    }
    if (!V5_ENCODER) throw new NyaError('当前环境缺少 UTF-8 编码器喵！', 'env');

    const items = [];
    let index = 0;
    let byteLength = 0;
    for (const ch of input) {
      const codePoint = ch.codePointAt(0);
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
        throw new NyaError('落单的代理项不是合法的 Unicode 字符喵！', 'surrogate');
      }
      const byteValues = Array.from(V5_ENCODER.encode(ch));
      const digits = [];
      byteValues.forEach((byte) => { digits.push(byte >> 4, byte & 15); });
      const words = Array.from(v5DigitsToText(digits, mode));
      const piece = words.join('');
      items.push({
        index,
        char: ch,
        codePoint,
        hex: hexCodePoint(codePoint),
        bytes: byteValues,
        byteHex: byteValues.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')),
        digits,
        hexDigits: digits.map(v5Hex),
        words,
        piece
      });
      index += 1;
      byteLength += byteValues.length;
    }
    return {
      version: 'v5',
      mode,
      text: items.map((item) => item.piece).join('') + END,
      items,
      input,
      byteLength
    };
  }

  /**
   * Decode v5. The body must be an even run of same-dialect syllables that
   * turn into a valid UTF-8 byte sequence. Returns per-code-point trace data.
   */
  function decodeV5Detail(nya, mode = 'auto') {
    const original = String(nya);
    if (mode === 'auto') mode = autoDetectV5(original);
    if (mode !== 'cat' && mode !== 'mesu') throw new NyaError('未知模式: ' + mode, 'mode');
    if (!V5_DECODER) throw new NyaError('当前环境缺少 UTF-8 解码器喵！', 'env');

    let cleaned = pyStrip(original);
    if (mode === 'mesu') {
      cleaned = Array.from(cleaned).filter((ch) => !DECORATIONS.has(ch)).join('');
    }
    if (!cleaned.endsWith(END)) {
      throw new NyaError('尾巴没拖长音（缺少结束标记 ～）喵！', 'end');
    }
    const body = cleaned.slice(0, -END.length);
    if (body === '') return { version: 'v5', mode, text: '', items: [], cleaned, input: original, byteLength: 0 };

    const table = mode === 'cat' ? V5_CAT_SYLLABLE_TO_DIGIT : V5_MESU_SYLLABLE_TO_DIGIT;
    const glyphs = Array.from(body);
    const digits = [];
    for (const glyph of glyphs) {
      if (!Object.prototype.hasOwnProperty.call(table, glyph)) {
        throw new NyaError(
          (mode === 'cat' ? '不是 v5 的猫娘音节: ' : '不是 v5 的雌小鬼音节: ') + pyRepr(glyph),
          'token'
        );
      }
      digits.push(table[glyph]);
    }
    if (digits.length % 2 !== 0) {
      throw new NyaError('音节落单了（每 2 个音节代表 1 个字节）喵！', 'odd');
    }

    const byteValues = [];
    for (let i = 0; i < digits.length; i += 2) byteValues.push(digits[i] * 16 + digits[i + 1]);
    let decoded;
    try {
      decoded = V5_DECODER.decode(new Uint8Array(byteValues));
    } catch (error) {
      throw new NyaError('这些字节凑不成合法的 UTF-8 文字喵！', 'utf8');
    }

    const items = [];
    let cursor = 0;
    let index = 0;
    for (const ch of decoded) {
      const len = V5_ENCODER.encode(ch).length;
      const bytes = byteValues.slice(cursor, cursor + len);
      const nibbles = digits.slice(cursor * 2, (cursor + len) * 2);
      const words = glyphs.slice(cursor * 2, (cursor + len) * 2);
      const codePoint = ch.codePointAt(0);
      items.push({
        index,
        char: ch,
        codePoint,
        hex: hexCodePoint(codePoint),
        bytes,
        byteHex: bytes.map((byte) => byte.toString(16).toUpperCase().padStart(2, '0')),
        digits: nibbles,
        hexDigits: nibbles.map(v5Hex),
        words,
        piece: words.join('')
      });
      index += 1;
      cursor += len;
    }
    return {
      version: 'v5',
      mode,
      text: decoded,
      items,
      cleaned,
      input: original,
      byteLength: byteValues.length
    };
  }

  function encodeV5(text, mode = 'cat') {
    return encodeV5Detail(text, mode).text;
  }

  function decodeV5(nya, mode = 'auto') {
    return decodeV5Detail(nya, mode).text;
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
    mesuDecode,
    V5_CAT_SYLLABLES,
    V5_MESU_SYLLABLES,
    V5_CAT_DIGIT_TO_SYLLABLE,
    V5_MESU_DIGIT_TO_SYLLABLE,
    V5_CAT_SYLLABLE_TO_DIGIT,
    V5_MESU_SYLLABLE_TO_DIGIT,
    autoDetectV5,
    encodeV5Detail,
    decodeV5Detail,
    encodeV5,
    decodeV5
  });
});

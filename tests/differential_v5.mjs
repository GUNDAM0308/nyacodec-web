// NyaCodec v5 differential tests: Python nyacodec_v5.py <-> assets/codec.js.
// Run with: node nyacodec-web/tests/differential_v5.mjs
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const codec = require(path.join(here, '..', 'assets', 'codec.js'));
const CAT = codec.V5_CAT_SYLLABLES;
const MESU = codec.V5_MESU_SYLLABLES;

let seed = 0x4e5941;
function random() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0x100000000;
}
function pick(list) { return list[Math.floor(random() * list.length)]; }
const requests = [];

const samples = [
  '', 'Hi', 'Hello, world!', '你好，喵！', '晚安～', '才不是呢♡', '今天也要元气满满喵！',
  'The quick brown fox jumps over 13 lazy dogs! 0123456789',
  ' ', '  hello  ', '\t\r\n', 'a\nb\rc\td', '\u3000全角空格\u3000',
  'ぁあぃい\nカタカナ한글', 'مرحبا بالعالم', 'e\u0301', '\u0000\u0001\u001f\u007f',
  '\u0085\u00a0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000', '中文English123♪～',
  '🐱🌙✨👩‍💻', '🇨🇳🏳️‍🌈', '𠀀𠀁𪛕', '\ufeffBOM开头', 'a'.repeat(2050),
  '<script>alert("x")</script>', '；！？～喵杂鱼雑'
];
const alphabet = ['喵', '呜', '杂', '鱼', '～', '♡', '♥', 'A', '1', ' ', '\n', '\u3000', 'é', 'e', '\u0301', '🐱', '🌙', '中', '文', '؟', '\u200b', '\u001c', '雑', '魚'];
for (let i = 0; i < 70; i++) {
  let s = '';
  const len = Math.floor(random() * 18);
  for (let j = 0; j < len; j++) s += pick(alphabet);
  samples.push(s);
}

// Every sample goes through both encoders. Lone surrogates are legal JS strings
// but invalid Unicode text, so the two implementations must reject them alike.
for (const text of samples) {
  for (const mode of ['cat', 'mesu']) requests.push({ op: 'encode', text, mode });
}
for (const text of ['\ud800', 'a\udfffb', '\ud83d', 'x\udc00']) {
  requests.push({ op: 'encode', text, mode: 'cat' });
}

// Valid ciphertext: explicit mode, auto mode, and mesu with hearts inserted.
for (const text of samples) {
  for (const mode of ['cat', 'mesu']) {
    const encoded = codec.encodeV5(text, mode);
    requests.push({ op: 'decode', text: encoded, mode });
    requests.push({ op: 'decode', text: encoded, mode: 'auto' });
    requests.push({ op: 'detect', text: encoded });
    if (mode === 'mesu') {
      const decorated = Array.from(encoded).map((ch, i) => ch === '～' ? ch : ch + (i % 2 ? '♥' : '♡')).join('');
      requests.push({ op: 'decode', text: decorated, mode: 'mesu' });
      requests.push({ op: 'decode', text: '  ' + decorated + '\n', mode: 'mesu' });
      requests.push({ op: 'decode', text: decorated, mode: 'auto' });
    }
  }
}

const malformed = [
  '', '   ', '\n\t', '～', ' ～ ', '♡～', '♡♥～', '嗯哈呼嘻', '！喵喵喵喵～', '喵？喵？～',
  '杂鱼～', '杂♡鱼～', ' ♥杂鱼♡～ ', '喵杂～', '嗯～', '嗯哈呼～', '哇哇～', '咿喵～', '啵嗯～',
  '啵嗯啵嗯～', '喵呜～', '杂鱼♡', 'hello～', '😺～', '嗯，哈～', '雑～', '魚♡～',
  '啵嗯呀啾咿喵～', '～喵～', '喵～喵', '嗯哈呼嘻～ ', '\u3000嗯哈呼嘻～\u3000'
];
for (let i = 0; i < 90; i++) {
  let s = '';
  const len = Math.floor(random() * 14);
  for (let j = 0; j < len; j++) s += pick([...CAT, ...MESU, '♡', '♥', '～', '！', '？', 'A', ' ', '\n', '喵呜']);
  if (random() < 0.72) s += '～';
  malformed.push(s);
}
for (const text of malformed) {
  for (const mode of ['cat', 'mesu', 'auto']) {
    requests.push({ op: 'decode', text, mode });
  }
  requests.push({ op: 'detect', text });
}

function local(request) {
  try {
    let value;
    if (request.op === 'encode') value = codec.encodeV5(request.text, request.mode);
    else if (request.op === 'decode') value = codec.decodeV5(request.text, request.mode);
    else value = codec.autoDetectV5(request.text);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, errorType: error.name, message: error.message, reason: error.reason || '' };
  }
}

const input = requests.map((r) => JSON.stringify(r)).join('\n') + '\n';
const run = spawnSync('python', ['-X', 'utf8', path.join(here, 'bridge_v5.py')], {
  input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
});
if (run.error) throw run.error;
if (run.status !== 0) {
  console.error(run.stderr);
  process.exit(run.status || 1);
}
const lines = run.stdout.trimEnd().split(/\r?\n/);
if (lines.length !== requests.length) throw new Error('bridge returned ' + lines.length + ' responses for ' + requests.length + ' requests');
const failures = [];
for (let i = 0; i < requests.length; i++) {
  const expected = JSON.parse(lines[i]);
  const actual = local(requests[i]);
  if (JSON.stringify(expected) !== JSON.stringify(actual)) failures.push({ request: requests[i], expected, actual });
}

// Detail-API invariants: every encoded scalar reconstructs byte-for-byte; each
// syllable is one hex digit, and every byte produces exactly two syllables.
let invariantChecks = 0;
for (const text of samples) {
  for (const mode of ['cat', 'mesu']) {
    const detail = codec.encodeV5Detail(text, mode);
    const glyphs = mode === 'cat' ? CAT : MESU;
    if (detail.text !== detail.items.map((item) => item.words.join('')).join('') + '～') throw new Error('detail text mismatch');
    for (const item of detail.items) {
      if (item.digits.length !== item.bytes.length * 2 || item.words.length !== item.digits.length) throw new Error('nibble/byte shape mismatch');
      if (item.digits.some((d, i) => d !== parseInt(item.hexDigits[i], 16) || item.words[i] !== glyphs[d])) throw new Error('nibble mapping mismatch');
      if (item.bytes.some((b, i) => b !== item.digits[i * 2] * 16 + item.digits[i * 2 + 1])) throw new Error('byte reconstruction mismatch');
      if (new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.from(item.bytes)) !== item.char) throw new Error('UTF-8 reconstruction mismatch');
    }
    if (codec.decodeV5(detail.text, mode) !== text) throw new Error('roundtrip mismatch');
    invariantChecks++;
  }
}
const nonEmpty = samples.filter((s) => s.length > 0);
const tiny = ['Hi', 'Hello, world!', '你好，喵！', '晚安～', '才不是呢♡', '今天也要元气满满喵！'];
let shorter = 0;
for (const text of tiny) {
  for (const mode of ['cat', 'mesu']) {
    if (codec.encodeV5(text, mode).length < codec.encode(text, mode).length) shorter++;
  }
}
if (shorter !== tiny.length * 2) throw new Error('v5 should be shorter than legacy v4 for these examples');
const encodedNul = codec.encodeV5('\u0000', 'cat');
if (encodedNul !== '喵喵～' || codec.decodeV5(encodedNul) !== '\u0000') throw new Error('NUL should survive v5');
if (codec.encodeV5('Hi', 'cat') !== '嗯哈呼嘻～' || codec.encodeV5('喵～', 'mesu') !== '呢哼讨笨才哼呢啊才是讨呢～') throw new Error('canonical vectors changed');
invariantChecks += 5;

if (failures.length) {
  console.error(JSON.stringify(failures.slice(0, 12), null, 2));
  console.error('Total mismatches: ' + failures.length);
  process.exit(1);
}
console.log('PASS: ' + requests.length + ' differential checks + ' + invariantChecks + ' v5 invariants against Python nyacodec_v5.py.');

// Differential tests: original Python reference <-> assets/codec.js -> UI intermediate trace.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const codec = require(path.join(here, '..', 'assets', 'codec.js'));
const bridge = path.join(here, 'bridge.py');

let seed = 0x4e5941;
function random() {
  // Deterministic xorshift so failures are reproducible.
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0x100000000;
}
function pick(list) { return list[Math.floor(random() * list.length)]; }

const requests = [];
function req(op, payload) { const r = { op, ...payload }; requests.push(r); return r; }

const handPicked = [
  '', 'Hi', '你好，喵！', '晚安～', '哼，杂鱼～', '才不是呢♡', 'Nya!', 'Nya♡',
  'The quick brown fox jumps over 13 lazy dogs! 0123456789',
  ' ', '  hello  ', '\t\r\n', 'a\nb\rc\td', '　全角空格　',
  '！？～♡♥雑魚杂口杂鱼喵呜', '🐱🐈‍⬛👩‍💻', 'e\u0301', '𠀀𪚥', '\u0000', '\u007f',
  '\u0085\u00a0\u1680\u2000\u200a\u2028\u2029\u202f\u205f\u3000',
  '\u001c\u001d\u001e\u001f', '中文English123♡～', '𠮷野家', '‮abc‬'
];
const alphabet = ['喵','呜','杂','鱼','口','雑','魚','♡','♥','！','？','～','A','1',' ','\n','\u3000','é','e','\u0301','🐟','🐱','𠮷','？','雑','鱼','\u200b','\u001c'];
for (let i = 0; i < 36; i++) {
  let s = '';
  const len = Math.floor(random() * 14);
  for (let j = 0; j < len; j++) s += pick(alphabet);
  handPicked.push(s);
}

for (const text of handPicked) {
  for (const mode of ['cat', 'mesu']) {
    for (const decorate of [true, false]) req('encode', { text, mode, decorate });
  }
  req('detect', { text });
}

// Round-trip: every encoded string goes back through both explicit decoders and auto.
for (const text of handPicked) {
  for (const mode of ['cat', 'mesu']) {
    for (const decorate of [true, false]) {
      const encoded = codec.encode(text, mode, decorate);
      for (const decodeMode of [mode, 'auto']) req('decode', { text: encoded, mode: decodeMode });
    }
  }
}

// Invalid and adversarial ciphertexts: exact message parity matters.
const bad = [
  '', ' ', '\n', '～', '♡～', '♥～', '  ～  ', '！～', '！喵～', '！呜呜～',
  '！喵喵喵～', '！喵喵喵喵～', '！喵喵呜～', '！喵喵喵喵喵喵～', '！🐱🐱～',
  '！喵呜～', '！喵呜喵喵～', '！喵喵喵喵喵？～', '！！！～', '！喵喵！喵喵～',
  '？喵喵～', '！喵喵？', '！喵喵～？', '！喵喵～♡', '♡！喵喵～', '！喵喵～\u0000',
  '！杂鱼～', '！杂口～', '！雑魚～', '！雑魚雑鱼～', '！杂鱼♡杂口～', '！杂鱼\n杂口～',
  '！喵🐱～', '！🐱～', '！喵喵喵！喵喵～', '！喵呜喵喵喵喵喵喵喵喵喵喵～',
  '！呜呜呜呜呜呜呜呜呜呜呜～', '！喵喵喵喵喵喵喵喵喵喵喵喵喵喵～',
  '！\ud800～', 'hello', '！hello world～', '！NyaNya～', '！杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼～',
  '！杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼杂鱼呀～',
  '！喵喵喵喵 ♡ ～', '！杂鱼♡杂鱼♡～'
];
for (const text of bad) {
  for (const mode of ['cat', 'mesu', 'auto']) req('decode', { text, mode });
}
for (const mode of ['cat', 'mesu']) req('encode', { text: 'Hi', mode: 'unknown-' + mode });
req('decode', { text: '～', mode: 'unknown' });

// Random noise decodes exercise every error branch.
const noise = ['喵','呜','杂','鱼','口','雑','魚','♡','♥','！','？','～','A',' ','\n','喵喵','喵呜','呜呜','杂鱼','杂口','雑魚'];
for (let i = 0; i < 500; i++) {
  let s = '';
  const len = Math.floor(random() * 18);
  for (let j = 0; j < len; j++) s += pick(noise);
  for (const mode of ['cat', 'mesu', 'auto']) req('decode', { text: s, mode });
}

// Deliver all requests to the original Python implementation in one process.
const python = process.env.NYACODEC_PYTHON || 'python';
// Use real files (not pipes) so the test also runs inside Windows restricted-token sandboxes.
const scratch = mkdtempSync(path.join(os.tmpdir(), 'nyacodec-diff-'));
const requestPath = path.join(scratch, 'requests.jsonl');
const responsePath = path.join(scratch, 'responses.jsonl');
writeFileSync(requestPath, requests.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
const child = spawnSync(python, ['-X', 'utf8', bridge, requestPath, responsePath], {
  cwd: here,
  stdio: ['ignore', 'inherit', 'inherit']
});
if (child.error) throw child.error;
if (child.status !== 0) {
  throw new Error('Python bridge exited with ' + child.status);
}
const lines = readFileSync(responsePath, 'utf8').trim().split(/\r?\n/);
rmSync(scratch, { recursive: true, force: true });
if (lines.length !== requests.length) throw new Error('response count mismatch: ' + lines.length + ' vs ' + requests.length);

let checked = 0;
const failures = [];
for (let i = 0; i < requests.length; i++) {
  const r = requests[i];
  const expected = JSON.parse(lines[i]);
  let actual;
  try {
    let value;
    if (r.op === 'encode') value = codec.encode(r.text, r.mode, r.decorate);
    else if (r.op === 'decode') value = codec.decode(r.text, r.mode);
    else value = codec.autoDetectMode(r.text);
    actual = { ok: true, value };
  } catch (error) {
    actual = { ok: false, errorType: error.constructor.name, message: error.message };
  }
  checked++;
  // JS NyaError maps to Python ValueError (NyaError subclasses ValueError); only messages must agree.
  const same = expected.ok === actual.ok && (expected.ok ? expected.value === actual.value : expected.message === actual.message);
  if (!same) {
    failures.push({ request: r, expected, actual });
    if (failures.length >= 8) break;
  }
}

// Detail API invariants: concatenated intermediate pieces reproduce the public output.
for (const text of handPicked) {
  for (const mode of ['cat', 'mesu']) {
    for (const decorate of [true, false]) {
      const detail = codec.encodeDetail(text, mode, decorate);
      const rebuilt = detail.items.map((item) => {
        if (item.piece !== codec.START + item.words.join('') + item.decoration) throw new Error('encodeDetail piece mismatch');
        return item.piece;
      }).join(codec.SEP) + (text === '' ? '' : '') + codec.END;
      if (rebuilt !== detail.text) failures.push({ request: { op: 'encodeDetail', text, mode, decorate }, expected: detail.text, actual: rebuilt });
      for (const item of detail.items) {
        if (item.ternary !== item.digits.join('') || item.words.length !== item.digits.length) throw new Error('encodeDetail shape mismatch');
        if (Number.isNaN(parseInt(item.ternary, 3)) || parseInt(item.ternary, 3) !== item.codePoint) throw new Error('ternary mismatch');
      }
      checked++;
      if (text !== '') {
        const decoded = codec.decodeDetail(detail.text, mode);
        if (decoded.text !== text) failures.push({ request: { op: 'roundtrip', text, mode, decorate }, expected: text, actual: decoded.text });
        for (const item of decoded.items) {
          if (item.hex !== 'U+' + item.codePoint.toString(16).toUpperCase().padStart(4, '0')) throw new Error('hex mismatch');
        }
        checked++;
      }
    }
  }
}

if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exit(1);
}
console.log('PASS: ' + checked + ' differential / invariant checks against original Python NyaCodec v4.');

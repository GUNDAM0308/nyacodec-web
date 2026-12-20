/* NyaCodec v5 · 高密度单音节工作台
 * 编解码全部委托给 codec.js：v5 将 UTF-8 字节的每个十六进制位映射为一个音节。
 * 本文件只负责界面状态、结果渲染与可访问性反馈；旧 v4 API 仍保留在 codec.js。
 */
(function () {
  'use strict';

  var N = window.NyaCodec;
  if (!N) {
    if (window.console) {
      console.error('NyaCodec 未加载：请确认 assets/codec.js 位于本页之前。');
    }
    return;
  }

  var MODE_INFO = {
    cat: {
      name: '猫娘模式',
      short: '猫娘语',
      syllables: N.V5_CAT_SYLLABLES,
      heroDetail: '「喵、呜、咪、嗷…」',
      heroTail: '把十六声猫叫还原成人话。',
      greeting: '喵？'
    },
    mesu: {
      name: '雌小鬼模式',
      short: '雌小鬼语',
      syllables: N.V5_MESU_SYLLABLES,
      heroDetail: '「杂、鱼、口、雑、魚…」',
      heroTail: '把十六声密语还原成人话。',
      greeting: '杂鱼♡'
    }
  };

  /* 十六进制 0–F 的十六声色谱：每个颜色专属于一个十六进制位。 */
  var DIGIT_COLORS = [
    '#ffd66b', '#ff9db2', '#b8a5ff', '#ffb36b',
    '#8fe3c1', '#ff8fa3', '#8bd5ff', '#d8b4fe',
    '#ffe07a', '#ffb0d3', '#9dbeff', '#ffc59e',
    '#9fe8a9', '#ff9f87', '#a0e7e5', '#e9c9ff'
  ];

  var EXAMPLES = {
    encode: {
      cat: ['你好，喵！', '晚安～', '猫猫可爱♡'],
      mesu: ['你好，喵！', '哼，杂鱼～', '才不是呢♡']
    },
    decode: {
      cat: ['早安', '喵喵喵', 'Nya!'],
      mesu: ['早安', '杂鱼', 'Nya♡']
    }
  };

  var MAX_TRACE = 6;
  var state = { mode: 'cat', direction: 'encode' };
  var lastResult = null;
  var copyFeedbackTimer = 0;
  var toastTimer = 0;

  var dom = {};
  [
    'io-input', 'io-output', 'input-label', 'output-label', 'input-meta', 'output-meta',
    'status', 'status-text', 'copy-btn', 'copy-label', 'swap-btn', 'auto-btn', 'auto-guess',
    'clear-btn', 'examples', 'trace-summary', 'trace-legend',
    'trace-list', 'trace-more', 'step-one-demo', 'step-two-demo', 'step-three-demo',
    'hero-detail', 'hero-lead-tail', 'hero-chat-text', 'toast'
  ].forEach(function (id) {
    dom[id] = document.getElementById(id);
  });

  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var modeButtons = Array.prototype.slice.call(document.querySelectorAll('[data-mode-btn]'));
  var directionButtons = Array.prototype.slice.call(document.querySelectorAll('[data-direction-btn]'));

  function setText(el, text) {
    if (el && el.textContent !== text) {
      el.textContent = text;
    }
  }

  function codePointLength(text) {
    return Array.from(text).length;
  }

  function displayChar(ch) {
    if (ch === ' ') { return '␣'; }
    if (ch === '\n') { return '↵'; }
    if (ch === '\r') { return '␍'; }
    if (ch === '\t') { return '⇥'; }
    var cp = ch.codePointAt(0);
    if (cp < 0x20 || cp === 0x7f) { return '·'; }
    return ch;
  }

  function makeSpan(className, text) {
    var span = document.createElement('span');
    span.className = className;
    if (text !== undefined) {
      span.textContent = text;
    }
    return span;
  }

  function hexToRgba(hex, alpha) {
    var value = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((value >> 16) & 255) + ', ' + ((value >> 8) & 255) + ', ' + (value & 255) + ', ' + alpha + ')';
  }

  function digitHex(digit) {
    return digit.toString(16).toUpperCase();
  }

  function makeDigitChip(digit) {
    var chip = makeSpan('digit-chip', digitHex(digit));
    chip.dataset.digit = String(digit);
    chip.style.backgroundColor = DIGIT_COLORS[digit];
    chip.style.color = '#281d31';
    return chip;
  }

  /* 正文区的音节胶囊：纸感猫娘用浅色底，深夜雌小鬼用透明霓虹底。 */
  function makeWordChip(word, digit) {
    var chip = makeSpan('word-chip', word);
    chip.dataset.digit = String(digit);
    chip.style.backgroundColor = hexToRgba(DIGIT_COLORS[digit], state.mode === 'mesu' ? 0.2 : 0.28);
    if (state.mode === 'mesu') {
      chip.style.color = '#fff7fb';
      chip.style.borderColor = 'transparent';
      chip.style.boxShadow = 'inset 0 0 0 1px ' + hexToRgba(DIGIT_COLORS[digit], 0.35);
    }
    return chip;
  }

  /* ---------- 结果区 ---------- */

  function resetCopyFeedback() {
    window.clearTimeout(copyFeedbackTimer);
    setText(dom['copy-label'], '复制');
    dom['copy-btn'].classList.remove('copied');
    dom['copy-btn'].setAttribute('aria-label', '复制结果');
  }

  function renderOutput(result) {
    resetCopyFeedback();
    var output = dom['io-output'];
    var frag = document.createDocumentFragment();

    if (result.ok) {
      var detail = result.detail;
      if (state.direction === 'encode') {
        var line = makeSpan('encoded');
        detail.items.forEach(function (item) {
          item.words.forEach(function (word, i) {
            var digit = item.digits[i];
            var token = makeSpan('tk tk-word', word);
            token.style.color = DIGIT_COLORS[digit];
            token.title = digitHex(digit) + ' → ' + word;
            line.appendChild(token);
          });
        });
        line.appendChild(makeSpan('tk tk-bone', N.END));
        frag.appendChild(line);
        output.setAttribute('aria-label', MODE_INFO[state.mode].short + ' v5 编码结果');
      } else if (detail.items.length === 0) {
        frag.appendChild(buildEmptyResult());
        output.setAttribute('aria-label', '解码结果：空字符串');
      } else {
        frag.appendChild(makeSpan('encoded is-text', detail.text));
        output.setAttribute('aria-label', '解码结果');
      }
    } else {
      frag.appendChild(buildErrorResult(result.error, result.raw));
      output.setAttribute('aria-label', '解码出错');
    }
    output.replaceChildren(frag);
  }

  function buildEmptyResult() {
    var box = document.createElement('div');
    box.className = 'output-empty';
    box.append(
      makeSpan('empty-glyph', N.END),
      makeSpan('empty-title', '解出来是一句空空的话'),
      makeSpan('empty-hint', '只有一条小尾巴「～」，按 v5 规则会还原成空字符串。')
    );
    return box;
  }

  function buildErrorResult(error, raw) {
    var box = document.createElement('div');
    box.className = 'output-error';
    var icon = makeSpan('error-icon', '!');
    icon.setAttribute('aria-hidden', 'true');
    var copy = document.createElement('div');
    copy.className = 'error-copy';
    var title = makeSpan('error-title', state.direction === 'decode' ? '哎呀，这句没闻出来' : '哎呀，编码卡壳了');
    var message = makeSpan('error-message', error.message);
    message.setAttribute('role', 'alert');
    var hint = makeSpan('error-hint', getErrorHint(error, raw));
    copy.append(title, message, hint);
    if (state.direction === 'decode') {
      var action = document.createElement('button');
      action.type = 'button';
      action.className = 'error-action';
      action.dataset.action = 'auto';
      action.textContent = '自动识别一下';
      copy.appendChild(action);
    }
    box.append(icon, copy);
    return box;
  }

  function getErrorHint(error, raw) {
    if (state.direction !== 'decode') {
      return '这段文字里好像有无法用 UTF‑8 表示的字符，换一段正常的文字试试看。';
    }
    var other = state.mode === 'cat' ? 'mesu' : 'cat';
    var otherWorks = false;
    try {
      N.decodeV5Detail(raw, other);
      otherWorks = true;
    } catch (ignored) {
      otherWorks = false;
    }
    if (otherWorks) {
      return '这段看起来更像' + MODE_INFO[other].name + '的密文。点一下「自动识别一下」，或者在上方切换方言试试。';
    }
    var reason = error.reason || '';
    if (reason === 'token') {
      return state.mode === 'cat'
        ? 'v5 猫娘语只认识十六个单音节：喵、呜、咪、嗷……一个音节就是一个十六进制位，中间不要夹「！」「？」、空格或其他标点。'
        : 'v5 雌小鬼语只认识十六个单音节：杂、鱼、口、雑、魚……一个音节代表一个十六进制位；只有 ♡ / ♥ 会被当作装饰忽略。';
    }
    if (reason === 'end' || reason === 'empty') {
      return '整句只在最末尾拖一条全角波浪号「～」。v5 没有「！」开头，也不需要「？」分隔。';
    }
    if (reason === 'odd') {
      return '每 2 个音节合成 1 个字节：前一个是高四位，后一个是低四位（0–F）。总音节数应当是偶数。';
    }
    if (reason === 'utf8') {
      return '解出来的字节必须能拼成合法的 UTF‑8 文字。可能是某一个音节写错了，或者混用了两种方言。';
    }
    return '检查一下：十六进制位只能是 0–F，每个音节只用当前方言的十六声，最后以「～」收尾。';
  }

  function renderStatus(result) {
    var stateName;
    var text;
    if (result.ok) {
      if (state.direction === 'encode') {
        stateName = 'ok';
        text = '实时编译 · 4 bit / 音节';
      } else if (result.detail.items.length === 0) {
        stateName = 'empty';
        text = '解码完成 · 结果为空';
      } else {
        stateName = 'ok';
        text = '解码成功 · 已还原';
      }
    } else {
      stateName = 'error';
      text = state.direction === 'decode' ? '解码遇到小问题' : '编码遇到小问题';
    }
    dom.status.dataset.state = stateName;
    setText(dom['status-text'], text);
  }

  /* ---------- 拆解过程 ---------- */

  function renderLegend() {
    var syllables = MODE_INFO[state.mode].syllables;
    var frag = document.createDocumentFragment();
    frag.appendChild(makeSpan('legend-label', '十六声色谱'));
    syllables.forEach(function (word, digit) {
      var item = makeSpan('legend-item');
      item.dataset.digit = String(digit);
      var swatch = makeSpan('legend-swatch', digitHex(digit));
      swatch.style.backgroundColor = DIGIT_COLORS[digit];
      swatch.style.color = '#281d31';
      item.append(swatch, makeSpan('legend-word', word));
      frag.appendChild(item);
    });

    var note = '';
    if (state.direction === 'encode') {
      note = '4 bit / 音节 · 每 2 个音节 = 1 个字节';
    } else if (state.mode === 'mesu') {
      var stripped = N.pyStrip(dom['io-input'].value);
      var decorations = Array.from(stripped).filter(function (ch) {
        return N.DECORATIONS.has(ch);
      }).length;
      note = decorations > 0
        ? '已忽略 ' + decorations + ' 个 ♡ / ♥ 装饰符 · 每 2 个音节 = 1 个字节'
        : '♡ / ♥ 可有可无，解码时忽略 · 每 2 个音节 = 1 个字节';
    } else {
      note = '每 2 个音节 = 1 个 UTF‑8 字节';
    }
    frag.appendChild(makeSpan('legend-note', note));
    dom['trace-legend'].replaceChildren(frag);
  }

  function renderTrace(result) {
    renderLegend();
    var list = dom['trace-list'];
    var more = dom['trace-more'];
    more.hidden = true;
    more.textContent = '';

    if (!result.ok) {
      setText(dom['trace-summary'], '先修好上面的输入，再逐字拆给你看');
      list.replaceChildren(buildTraceEmpty('？', '这句还拆不开', '每个字符的 UTF‑8 字节、十六进制位和对应音节会出现在这里。'));
      return;
    }

    var items = result.detail.items;
    var byteLength = items.reduce(function (sum, item) {
      return sum + item.bytes.length;
    }, 0);

    if (items.length === 0) {
      if (state.direction === 'encode') {
        setText(dom['trace-summary'], '空原文 → 0 个字节 → 只剩一条小尾巴「～」');
        list.replaceChildren(buildTraceEmpty('～', '没有字符需要编码', 'v5 对空输入只留下结束标记「～」。在输入框里写点什么，这里就会出现逐字节拆解。'));
      } else {
        setText(dom['trace-summary'], '只有「～」→ 0 个字节 → 空字符串');
        list.replaceChildren(buildTraceEmpty('～', '没有字节需要还原', '「～」只是整句结束的尾巴，前面没有任何音节，所以还原结果为空字符串。'));
      }
      return;
    }

    if (state.direction === 'encode') {
      setText(dom['trace-summary'], items.length + ' 个字符 → ' + byteLength + ' 个 UTF‑8 字节 → ' + (byteLength * 2) + ' 个音节');
    } else {
      setText(dom['trace-summary'], byteLength + ' 个字节 → ' + items.length + ' 个字符已还原');
    }

    var frag = document.createDocumentFragment();
    items.slice(0, MAX_TRACE).forEach(function (item) {
      frag.appendChild(buildTraceItem(item));
    });
    list.replaceChildren(frag);

    if (items.length > MAX_TRACE) {
      more.textContent = '只展开了前 ' + MAX_TRACE + ' 个字符；还有 ' + (items.length - MAX_TRACE) + ' 个没有显示，上方输出里仍然是完整结果。';
      more.hidden = false;
    }
  }

  function buildTraceEmpty(markText, titleText, bodyText) {
    var li = document.createElement('li');
    li.className = 'trace-empty';
    var mark = makeSpan('trace-empty-mark', markText);
    mark.setAttribute('aria-hidden', 'true');
    var copy = document.createElement('div');
    var strong = document.createElement('strong');
    strong.textContent = titleText;
    copy.append(strong, document.createTextNode(bodyText));
    li.append(mark, copy);
    return li;
  }

  function buildTraceItem(item) {
    var li = document.createElement('li');
    li.className = 'trace-item';

    var identity = document.createElement('div');
    identity.className = 'trace-identity';
    var charTile = makeSpan('trace-char', displayChar(item.char));
    charTile.title = item.hex;
    var meta = document.createElement('div');
    meta.className = 'trace-meta';
    meta.append(makeSpan('trace-code', item.hex), makeSpan('trace-dec', '十进制 ' + item.codePoint));
    identity.append(charTile, meta);

    var flow = document.createElement('div');
    flow.className = 'trace-flow';

    var byteLine = document.createElement('div');
    byteLine.className = 'trace-line';
    var byteChips = makeSpan('trace-chips');
    item.bytes.forEach(function (value, i) {
      var high = value >> 4;
      var low = value & 15;
      var chip = makeSpan('digit-chip byte-chip', item.byteHex[i]);
      chip.title = '字节 ' + item.byteHex[i] + ' = 高四位 ' + digitHex(high) + ' + 低四位 ' + digitHex(low);
      chip.style.background = 'linear-gradient(135deg, ' + DIGIT_COLORS[high] + ' 50%, ' + DIGIT_COLORS[low] + ' 50%)';
      chip.style.color = '#281d31';
      byteChips.appendChild(chip);
    });
    byteLine.append(makeSpan('trace-line-label', 'UTF-8'), byteChips);

    var hexLine = document.createElement('div');
    hexLine.className = 'trace-line';
    var digitChips = makeSpan('trace-chips');
    item.digits.forEach(function (digit) {
      digitChips.appendChild(makeDigitChip(digit));
    });
    hexLine.append(makeSpan('trace-line-label', '十六进制'), digitChips);

    var wordLine = document.createElement('div');
    wordLine.className = 'trace-line';
    var wordChips = makeSpan('trace-chips');
    item.words.forEach(function (word, i) {
      var digit = item.digits[i];
      var chip = makeSpan('word-chip', word);
      chip.dataset.digit = String(digit);
      chip.style.color = DIGIT_COLORS[digit];
      wordChips.appendChild(chip);
    });
    wordLine.append(makeSpan('trace-line-label', '对应音节'), wordChips);
    flow.append(byteLine, hexLine, wordLine);
    li.append(identity, flow);
    return li;
  }

  /* ---------- 三步原理 ---------- */

  function renderSteps(result) {
    var sample = null;
    if (result.ok && result.detail.items.length > 0) {
      sample = result.detail.items[0];
    } else {
      // 空输入或解码出错时，用示例字「喵」说明高密度表示法。
      sample = N.encodeV5Detail('喵', state.mode).items[0];
    }

    var one = document.createDocumentFragment();
    var tile = makeSpan('step-char-tile', displayChar(sample.char));
    tile.title = sample.hex;
    one.append(
      tile,
      makeSpan('step-code', sample.byteHex.join(' ')),
      makeSpan('step-dec', '= ' + sample.bytes.length + ' 个 UTF‑8 字节')
    );
    dom['step-one-demo'].replaceChildren(one);

    var two = document.createDocumentFragment();
    sample.digits.forEach(function (digit) {
      two.appendChild(makeDigitChip(digit));
    });
    dom['step-two-demo'].replaceChildren(two);

    var three = document.createDocumentFragment();
    sample.words.forEach(function (word, i) {
      three.appendChild(makeWordChip(word, sample.digits[i]));
    });
    dom['step-three-demo'].replaceChildren(three);
  }

  /* ---------- 工具栏与状态 ---------- */

  function renderExamples() {
    var isEncode = state.direction === 'encode';
    var info = MODE_INFO[state.mode];
    var examples = EXAMPLES[state.direction][state.mode];
    var frag = document.createDocumentFragment();
    frag.appendChild(makeSpan('examples-caption', isEncode ? '例句' : '试试破译'));
    examples.forEach(function (plain) {
      var value = isEncode ? plain : N.encodeV5(plain, state.mode);
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'example-chip';
      button.textContent = plain;
      button.dataset.example = value;
      var title = isEncode
        ? '填入例句：' + plain
        : '填入「' + plain + '」的 v5 ' + info.short + '密文';
      button.title = title;
      button.setAttribute('aria-label', title);
      frag.appendChild(button);
    });
    dom.examples.replaceChildren(frag);
  }

  function updateControls(result) {
    var raw = dom['io-input'].value;
    var info = MODE_INFO[state.mode];
    var isEncode = state.direction === 'encode';

    document.body.dataset.mode = state.mode;
    document.body.dataset.direction = state.direction;
    if (themeMeta) {
      themeMeta.setAttribute('content', state.mode === 'cat' ? '#f7f1e5' : '#17131c');
    }

    modeButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.modeBtn === state.mode));
    });
    directionButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.directionBtn === state.direction));
    });

    dom['auto-btn'].hidden = isEncode;

    var rawEmpty = N.pyStrip(raw) === '';
    if (!isEncode) {
      var guess = N.autoDetectV5(raw);
      if (rawEmpty) {
        setText(dom['auto-guess'], '');
        dom['auto-btn'].classList.remove('suggested');
        dom['auto-btn'].setAttribute('aria-label', '自动识别方言');
      } else if (guess === state.mode) {
        setText(dom['auto-guess'], '✓ ' + MODE_INFO[guess].name);
        dom['auto-btn'].classList.remove('suggested');
        dom['auto-btn'].setAttribute('aria-label', '自动识别方言：当前已是' + MODE_INFO[guess].name);
      } else {
        setText(dom['auto-guess'], '→ ' + MODE_INFO[guess].name);
        dom['auto-btn'].classList.add('suggested');
        dom['auto-btn'].setAttribute('aria-label', '自动识别方言：检测到' + MODE_INFO[guess].name + '，点击切换');
      }
    } else {
      setText(dom['auto-guess'], '');
      dom['auto-btn'].classList.remove('suggested');
      dom['auto-btn'].setAttribute('aria-label', '自动识别方言');
    }

    setText(dom['input-label'], isEncode ? '原文 · 人话' : info.short + ' · v5 密文');
    setText(dom['output-label'], isEncode ? info.short + ' · v5 编码结果' : '还原结果 · 人话');
    setText(dom['input-meta'], codePointLength(raw) + ' 个字符');
    setText(dom['output-meta'], result.ok
      ? codePointLength(result.output) + (isEncode ? ' 个音节' : ' 个字符')
      : '—');
    var placeholder = isEncode
      ? '在这里输入想翻译的话…'
      : '把「音节…～」形式的 v5 ' + info.short + '密文贴在这里…';
    if (dom['io-input'].getAttribute('placeholder') !== placeholder) {
      dom['io-input'].setAttribute('placeholder', placeholder);
    }

    dom['clear-btn'].disabled = raw.length === 0;
    dom['swap-btn'].disabled = !(result.ok && result.output.length > 0);
    dom['copy-btn'].disabled = !(result.ok && result.output.length > 0);

    setText(dom['hero-detail'], info.heroDetail);
    setText(dom['hero-lead-tail'], info.heroTail);
    setText(dom['hero-chat-text'], info.greeting);
  }

  /* ---------- 主流程 ---------- */

  function run() {
    var raw = dom['io-input'].value;
    var result;
    try {
      if (state.direction === 'encode') {
        result = { ok: true, output: '', detail: N.encodeV5Detail(raw, state.mode), error: null };
      } else {
        result = { ok: true, output: '', detail: N.decodeV5Detail(raw, state.mode), error: null };
      }
      result.output = result.detail.text;
    } catch (error) {
      if (!(error instanceof N.NyaError)) {
        if (window.console) { console.error(error); }
      }
      result = { ok: false, output: '', detail: null, error: error, raw: raw };
    }
    lastResult = result;
    renderOutput(result);
    renderStatus(result);
    renderTrace(result);
    renderSteps(result);
    updateControls(result);
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-visible');
    }, 2300);
  }

  function setMode(nextMode) {
    if (nextMode !== 'cat' && nextMode !== 'mesu') { return; }
    if (nextMode === state.mode) { return; }
    state.mode = nextMode;
    renderExamples();
    run();
  }

  function setDirection(nextDirection) {
    if (nextDirection !== 'encode' && nextDirection !== 'decode') { return; }
    if (nextDirection === state.direction) { return; }
    state.direction = nextDirection;
    renderExamples();
    run();
  }

  function autoDetectAndApply() {
    if (state.direction !== 'decode') { return; }
    var raw = dom['io-input'].value;
    if (N.pyStrip(raw) === '') {
      showToast('先输入一段密文，我才好帮你闻方言～');
      dom['io-input'].focus();
      return;
    }
    var guessed = N.autoDetectV5(raw);
    var unchanged = guessed === state.mode;
    state.mode = guessed;
    renderExamples();
    run();
    showToast(unchanged
      ? '闻起来就是' + MODE_INFO[guessed].name + '～'
      : '嗅出来了：是' + MODE_INFO[guessed].name + '！');
  }

  function legacyCopy(text) {
    var helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.setAttribute('aria-hidden', 'true');
    helper.style.position = 'fixed';
    helper.style.top = '0';
    helper.style.left = '0';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    helper.setSelectionRange(0, text.length);
    var copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (ignored) {
      copied = false;
    }
    helper.remove();
    return copied;
  }

  function copyResult() {
    if (!lastResult || !lastResult.ok || lastResult.output.length === 0) { return; }
    var text = lastResult.output;
    var done = function (ok) {
      if (!ok) {
        showToast('复制没成功，手动选中结果复制试试看');
        return;
      }
      window.clearTimeout(copyFeedbackTimer);
      setText(dom['copy-label'], '已复制 ✓');
      dom['copy-btn'].classList.add('copied');
      dom['copy-btn'].setAttribute('aria-label', '已复制结果');
      copyFeedbackTimer = window.setTimeout(resetCopyFeedback, 1800);
      showToast(state.direction === 'encode' ? '已复制整段 v5 密文，拿去炫耀吧 ♡' : '已复制解码结果 ✓');
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        done(true);
      }, function () {
        done(legacyCopy(text));
      });
    } else {
      done(legacyCopy(text));
    }
  }

  function swapSides() {
    if (!lastResult || !lastResult.ok || lastResult.output.length === 0) { return; }
    dom['io-input'].value = lastResult.output;
    state.direction = state.direction === 'encode' ? 'decode' : 'encode';
    renderExamples();
    run();
    dom['io-input'].focus({ preventScroll: true });
    dom['io-input'].setSelectionRange(dom['io-input'].value.length, dom['io-input'].value.length);
    showToast(state.direction === 'decode'
      ? '已对调：现在把密文译回人话'
      : '已对调：现在把这段话译成密文');
  }

  function fillExample(button) {
    dom['io-input'].value = button.dataset.example;
    run();
    dom['io-input'].focus({ preventScroll: true });
    dom['io-input'].setSelectionRange(dom['io-input'].value.length, dom['io-input'].value.length);
  }

  /* ---------- 事件绑定 ---------- */

  dom['io-input'].addEventListener('input', run);
  dom['copy-btn'].addEventListener('click', copyResult);
  dom['swap-btn'].addEventListener('click', swapSides);
  dom['auto-btn'].addEventListener('click', autoDetectAndApply);
  dom['clear-btn'].addEventListener('click', function () {
    dom['io-input'].value = '';
    run();
    dom['io-input'].focus({ preventScroll: true });
  });
  dom.examples.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('.example-chip') : null;
    if (button) { fillExample(button); }
  });
  dom['io-output'].addEventListener('click', function (event) {
    var action = event.target.closest ? event.target.closest('[data-action="auto"]') : null;
    if (action) { autoDetectAndApply(); }
  });
  modeButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var next = button.dataset.modeBtn;
      if (next === state.mode) { return; }
      setMode(next);
      showToast(next === 'cat' ? '切换成功：喵、呜、咪、嗷…十六声就位～' : '切换成功：杂、鱼、口、雑、魚…♡');
    });
  });
  directionButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var next = button.dataset.directionBtn;
      if (next === state.direction) { return; }
      setDirection(next);
      showToast(next === 'encode' ? '方向：把文字译成密文' : '方向：把密文还原成人话');
    });
  });

  /* ---------- 启动 ---------- */

  renderExamples();
  run();
})();

/* NyaCodec v4 · 可视化工作台交互
 * 所有编码 / 解码与容错均委托给 codec.js（与 nyacodec.py 一一对应）。
 * 本文件只负责界面状态、结果渲染与可访问性反馈。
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
      words: [N.CAT_BIT_TO_WORD[0], N.CAT_BIT_TO_WORD[1], N.CAT_BIT_TO_WORD[2]],
      heroDetail: '「喵呜、喵喵、呜呜」',
      heroTail: '把猫叫还原成人话。',
      greeting: '喵？'
    },
    mesu: {
      name: '雌小鬼模式',
      short: '雌小鬼语',
      words: [N.MESU_BIT_TO_WORD[0], N.MESU_BIT_TO_WORD[1], N.MESU_BIT_TO_WORD[2]],
      heroDetail: '「杂鱼、杂口、雑魚」',
      heroTail: '把雌小鬼的密语还原成人话。',
      greeting: '杂鱼♡'
    }
  };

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
  var state = { mode: 'cat', direction: 'encode', decorate: true };
  var lastResult = null;
  var copyFeedbackTimer = 0;
  var toastTimer = 0;

  var dom = {};
  [
    'io-input', 'io-output', 'input-label', 'output-label', 'input-meta', 'output-meta',
    'status', 'status-text', 'copy-btn', 'copy-label', 'swap-btn', 'auto-btn', 'auto-guess',
    'decorate-wrap', 'decorate', 'clear-btn', 'examples', 'trace-summary', 'trace-legend',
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
        detail.items.forEach(function (item, index) {
          line.appendChild(makeSpan('tk tk-bone', N.START));
          item.words.forEach(function (word, i) {
            line.appendChild(makeSpan('tk tk-word', word)).dataset.digit = String(item.digits[i]);
          });
          if (item.decoration) {
            line.appendChild(makeSpan('tk tk-decor', item.decoration));
          }
          if (index < detail.items.length - 1) {
            line.appendChild(makeSpan('tk tk-bone', N.SEP));
          }
        });
        line.appendChild(makeSpan('tk tk-bone', N.END));
        frag.appendChild(line);
        output.setAttribute('aria-label', MODE_INFO[state.mode].short + '编码结果');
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
      makeSpan('empty-glyph', '～'),
      makeSpan('empty-title', '解出来是一句空空的话'),
      makeSpan('empty-hint', '只有一条小尾巴「～」，按原版规则会还原成空字符串。')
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
    var title = makeSpan('error-title', state.direction === 'decode' ? '喵？这句读不通' : '哎呀，编码卡壳了');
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
      return '这段文字好像让编译器犯了难，换一段输入试试看。';
    }
    var other = state.mode === 'cat' ? 'mesu' : 'cat';
    var otherWorks = false;
    try {
      N.decodeDetail(raw, other);
      otherWorks = true;
    } catch (ignored) {
      otherWorks = false;
    }
    if (otherWorks) {
      return '这段看起来更像' + MODE_INFO[other].name + '的密文。点一下「自动识别一下」，或者在上方切换方言试试。';
    }
    var msg = error.message;
    if (msg.indexOf('无法识别') !== -1) {
      return state.mode === 'cat'
        ? '猫娘模式只认识三个词：喵呜、喵喵、呜呜。每个词占两个汉字，中间不要夹空格、爱心或其他标点。'
        : '雌小鬼模式只认识三个词：杂鱼、杂口、雑魚（注意「雑魚」是日文汉字）。每个词占两个汉字，中间不要夹空格或其他标点。';
    }
    if (msg.indexOf('结束标记') !== -1 || msg.indexOf('拖长音') !== -1) {
      return '每句密文都要用全角波浪号「～」收尾，小尾巴不能省哦。';
    }
    if (msg.indexOf('开头标记') !== -1) {
      return '每个字符的密语都要用全角感叹号「！」打头，字符和字符之间用全角问号「？」分隔。';
    }
    if (msg.indexOf('长度不对') !== -1) {
      return '每个词固定占两个汉字，一个字符的密语总长度应当是偶数。检查一下是不是漏字、多字，或者混进了装饰符。';
    }
    if (msg.indexOf('空片段') !== -1 || msg.indexOf('又饿了') !== -1 || msg.indexOf('才不是害羞') !== -1) {
      return '「！」后面至少要跟一个词，再来「？」或「～」。';
    }
    return '确认一下密文里都是全角标点「！」「？」「～」，并且用的是当前方言的词。';
  }

  function renderStatus(result) {
    var stateName;
    var text;
    if (result.ok) {
      if (state.direction === 'encode') {
        stateName = 'ok';
        text = '实时编译 · 已同步';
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
    var info = MODE_INFO[state.mode];
    var frag = document.createDocumentFragment();
    var label = makeSpan('legend-label', '颜色图例');
    frag.appendChild(label);
    info.words.forEach(function (word, digit) {
      var item = makeSpan('legend-item');
      item.dataset.digit = String(digit);
      item.append(makeSpan('legend-swatch', String(digit)), makeSpan('legend-word', word));
      frag.appendChild(item);
    });

    var note = '';
    if (state.mode === 'mesu') {
      var stripped = N.pyStrip(dom['io-input'].value);
      var decorations = Array.from(stripped).filter(function (ch) {
        return N.DECORATIONS.has(ch);
      }).length;
      if (state.direction === 'decode') {
        note = decorations > 0
          ? '已忽略 ' + decorations + ' 个 ♡ / ♥ 装饰符'
          : '装饰符可有可无，解码时忽略';
      } else {
        note = state.decorate ? '每段末尾的 ♡ / ♥ 只是装饰' : '已关闭装饰符，密文更清爽';
      }
    } else {
      note = '每个词代表一位三进制数';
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
      setText(dom['trace-summary'], '等一句读得通的密文，再拆给你看');
      list.replaceChildren(buildTraceEmpty('？', '这句还拆不开', '修好上面的小问题后，每个字符的码点、三进制和猫语词会出现在这里。'));
      return;
    }

    var items = result.detail.items;
    var bits = items.reduce(function (sum, item) {
      return sum + item.digits.length;
    }, 0);

    if (items.length === 0) {
      if (state.direction === 'encode') {
        setText(dom['trace-summary'], '空原文 → 0 位三进制 → 只剩一条小尾巴「～」');
        list.replaceChildren(buildTraceEmpty('～', '没有字符需要编码', '原版对空输入直接返回结束标记「～」。在输入框里写点什么，这里就会出现逐字拆解。'));
      } else {
        setText(dom['trace-summary'], '只有「～」→ 0 个字符需要还原');
        list.replaceChildren(buildTraceEmpty('～', '没有字符需要还原', '「～」是整句结束的尾巴，前面没有任何片段，所以结果为空字符串。'));
      }
      return;
    }

    if (state.direction === 'encode') {
      setText(dom['trace-summary'], items.length + ' 个字符 → ' + bits + ' 位三进制 → ' + items.length + ' 组' + (state.mode === 'cat' ? '猫叫词' : '密语词'));
    } else {
      setText(dom['trace-summary'], bits + ' 位三进制 → ' + items.length + ' 个字符已还原');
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
    var code = makeSpan('trace-code', item.hex);
    var dec = makeSpan('trace-dec', '十进制 ' + item.codePoint);
    meta.append(code, dec);
    identity.append(charTile, meta);

    var flow = document.createElement('div');
    flow.className = 'trace-flow';

    var ternaryLine = document.createElement('div');
    ternaryLine.className = 'trace-line';
    var ternaryLabel = makeSpan('trace-line-label', '三进制');
    var digitChips = makeSpan('trace-chips');
    item.digits.forEach(function (digit) {
      var chip = makeSpan('digit-chip', digit);
      chip.dataset.digit = digit;
      digitChips.appendChild(chip);
    });
    ternaryLine.append(ternaryLabel, digitChips);

    var wordLine = document.createElement('div');
    wordLine.className = 'trace-line';
    var wordLabel = makeSpan('trace-line-label', '对应词');
    var wordChips = makeSpan('trace-chips');
    item.words.forEach(function (word, i) {
      var chip = makeSpan('word-chip', word);
      chip.dataset.digit = String(item.digits[i]);
      wordChips.appendChild(chip);
    });
    if (item.decoration) {
      wordChips.appendChild(makeSpan('trace-decor-chip', '装饰 ' + item.decoration));
    }
    wordLine.append(wordLabel, wordChips);
    flow.append(ternaryLine, wordLine);
    li.append(identity, flow);
    return li;
  }

  /* ---------- 三步原理 ---------- */

  function renderSteps(result) {
    var sample = null;
    if (result.ok && result.detail.items.length > 0) {
      sample = result.detail.items[0];
    } else {
      // 编码 / 解码都只展示「一个字符怎样变成词」，用示例字「喵」兜底说明。
      sample = N.encodeDetail('喵', state.mode, false).items[0];
    }

    var one = document.createDocumentFragment();
    var tile = makeSpan('step-char-tile', displayChar(sample.char));
    tile.title = 'U+' + sample.hex;
    one.append(
      tile,
      makeSpan('step-code', sample.hex),
      makeSpan('step-dec', '= 十进制 ' + sample.codePoint)
    );
    dom['step-one-demo'].replaceChildren(one);

    var two = document.createDocumentFragment();
    sample.digits.forEach(function (digit) {
      var chip = makeSpan('digit-chip', digit);
      chip.dataset.digit = digit;
      two.appendChild(chip);
    });
    dom['step-two-demo'].replaceChildren(two);

    var three = document.createDocumentFragment();
    sample.words.forEach(function (word, i) {
      var chip = makeSpan('word-chip', word);
      chip.dataset.digit = String(sample.digits[i]);
      three.appendChild(chip);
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
      var value = isEncode ? plain : N.encode(plain, state.mode, true);
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'example-chip';
      button.textContent = plain;
      button.dataset.example = value;
      var title = isEncode
        ? '填入例句：' + plain
        : '填入「' + plain + '」的' + info.short + '密文';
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

    dom['decorate-wrap'].hidden = !(state.mode === 'mesu' && isEncode);
    dom.decorate.checked = state.decorate;
    dom['auto-btn'].hidden = isEncode;

    var rawEmpty = N.pyStrip(raw) === '';
    if (!isEncode) {
      var guess = N.autoDetectMode(raw);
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
    }

    setText(dom['input-label'], isEncode ? '原文 · 人话' : info.short + ' · 密文');
    setText(dom['output-label'], isEncode ? info.short + ' · 编码结果' : '还原结果 · 人话');
    setText(dom['input-meta'], codePointLength(raw) + ' 个字符');
    setText(dom['output-meta'], result.ok ? codePointLength(result.output) + ' 个字符' : '—');
    var placeholder = isEncode
      ? '在这里输入想翻译的话…'
      : '把「！…～」' + info.short + '的密文贴在这里…';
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
        result = { ok: true, output: '', detail: N.encodeDetail(raw, state.mode, state.decorate), error: null };
        result.output = result.detail.text;
      } else {
        result = { ok: true, output: '', detail: N.decodeDetail(raw, state.mode), error: null };
        result.output = result.detail.text;
      }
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
      showToast('先输入一段密文，我才好闻呀～');
      dom['io-input'].focus();
      return;
    }
    var guessed = N.autoDetectMode(raw);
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
      showToast(state.direction === 'encode' ? '已复制整段密文，拿去炫耀吧 ♡' : '已复制解码结果 ✓');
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
  dom.decorate.addEventListener('change', function () {
    state.decorate = dom.decorate.checked;
    run();
    showToast(state.decorate ? '给每段加上一点 ♡ ♥ 装饰' : '装饰符已关闭，密文更清爽');
  });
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
      showToast(next === 'cat' ? '切换成功：喵呜、喵喵、呜呜～' : '切换成功：杂鱼、杂口、雑魚 ♡');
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

  if (dom.decorate.checked !== state.decorate) {
    dom.decorate.checked = state.decorate;
  }
  renderExamples();
  run();
})();

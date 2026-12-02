/* Qorgau — интерфейс сайта (русский и казахский) */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const Sem = window.QorgauSemantic;
  const Lang = window.QorgauLang;

  /* ================= ЯЗЫК ИНТЕРФЕЙСА ================= */
  // Тексты страницы (data-i18n) по-русски берутся из самой разметки, здесь — казахский перевод.
  const PAGE_KK = {
    title: 'Qorgau — алаяқтардың қоңыраулары мен SMS-тен қорғау',
    navCheck: 'Тексеру', navLive: 'Тікелей қоңырау', navHelp: 'Не істеу керек', navHow: 'Қалай жасалған',
    eyebrow: 'Орысша және қазақша · тегін · браузерде жұмыс істейді',
    h1: 'Бұл алаяқтар емес пе — тексеріңіз',
    heroP: 'SMS-ті, хабарламаны не қоңырау шалушының сөздерін қойыңыз — Qorgau бұл алаяқтарға ұқсай ма, соны көрсетіп, не істеу керегін айтады. Қоңырау кезінде микрофонды қосуға болады. Мәтін ешқайда жіберілмейді.',
    ctaCheck: 'Мәтінді тексеру', ctaLive: 'Қоңырауды тыңдау',
    checkH: 'Мәтінді тексеру',
    checkLead: 'SMS-ті, хабарламаны не қоңырау шалушының сөздерін қойыңыз (әр сөйлемді жаңа жолдан). Жауап жазып жатқанда бірден шығады.',
    tabCall: 'Қоңырау', tabSms: 'SMS', go: 'Тексеру', clr: 'Тазалау',
    e5Label: 'E5 нейрожелісі — мағынасы ұқсас сөйлемдерді және «сен» деген түрлерін ұстайды',
    examples: 'Мысалдар',
    liveH: 'Тікелей қоңырау',
    liveLead: 'Сайтты <b>басқа</b> құрылғыда ашыңыз — ноутбукта не екінші телефонда, қоңырау жүріп жатқан телефонда динамикті қосып, «Тыңдау» батырмасын басыңыз. Сол телефонның өзінде болмайды: қоңырау кезінде микрофон бос емес. Демо-қоңырауды да қосуға болады.',
    micH: 'Микрофон',
    micNote: 'Chrome не Safari керек. Браузер микрофонға рұқсат сұрайды. Қоңырауды тек басқа құрылғыдан тыңдауға болады. Әңгіме жазбасын кейін Telegram-ботқа жіберуге болады.',
    demoH: 'Демо-қоңырау',
    demoRu: 'Алаяқ: «шотты қорғаңыз» (RU)', demoKk: 'Алаяқ: биометрия (KZ)', demoMom: 'Қалыпты қоңырау: анасы мен немерелері',
    reset: 'Қайта бастау', speak: 'Сөйлемдерді дауыспен оқу', sound: 'Дабыл дыбысы', liveE5: 'E5 нейрожелісі',
    feedEmpty: 'Мұнда әңгіменің мәтіні шығады',
    helpH: 'Алаяқтар қоңырау шалса, не істеу керек',
    helpLead: 'Тұтқаны қойыңыз. Банкке картаның артындағы нөмір бойынша өзіңіз қоңырау шалыңыз. Ақша кетіп қалса — картаны бірден бұғаттап, полицияға хабарласыңыз.',
    helpSmall: 'Нөмірлер: ҚР Ұлттық Банкі, ҚНРДА, BCC жадынамасы, Halyk және Kaspi сайттары. Ұялы телефоннан қысқа нөмірлерге қоңырау тегін.',
    footer: 'qorgau · деректер браузерден шықпайды · <a href="https://github.com/Janelkr/qorgau">GitHub-тағы код пен ережелер сипаттамасы</a>',
    alarmH: 'Тұтқаны қойыңыз', alarmOk: 'Тұтқаны қойдым',
  };
  // Тексты, которые сайт собирает сам
  const UI = {
    ru: {
      verdict: { high: '🔴 Осторожно! Очень похоже на мошенников', medium: '🟡 Будьте внимательны: есть подозрительные признаки', none: '🟢 Признаков мошенничества не нашли' },
      empty: 'Вставьте текст или выберите пример', nothing: 'Ничего подозрительного не нашли',
      removed: 'Снято', cue: 'сигнал', scheme: 'Схема', goal: 'цель', forecast: 'Прогноз', todo: 'Что делать',
      alarmAt: (a, n) => `Тревога включилась бы на реплике ${a} из ${n}.`, earlyAt: (e) => ` Предупреждение — уже на реплике ${e}.`,
      e5Note: (s, nf) => `E5: сходство с мошенническими ${s.fraud.toFixed(3)}, с обычными ${s.normal.toFixed(3)} (разница ${s.margin >= 0 ? '+' : ''}${s.margin.toFixed(3)}, порог ${s.threshold.toFixed(3)}). Ближайшая: «${nf}»`,
      badge: { off: 'выкл', loading: 'загрузка', ready: 'готова', error: 'ошибка' },
      listening: 'слушаю', demo: 'демо-звонок', ended: 'звонок завершён', waiting: 'ожидание', alarm: 'ТРЕВОГА',
      attention: 'Внимание.', looksLike: 'Разговор похож на сценарий мошенников.', aim: 'Цель мошенников —',
      feedEmpty: 'Здесь появится расшифровка разговора', why: 'Что насторожило:',
      listen: '● Слушать', stop: '■ Остановить', demoStart: '▶ Запустить демо', demoStop: '■ Остановить демо',
      noSR: 'Этот браузер не умеет распознавать речь. Откройте сайт в Chrome или Safari — или запустите демо-звонок.',
      noSRToast: 'Распознавание речи недоступно в этом браузере',
      kkIos: 'На iPhone браузер не распознаёт казахскую речь. Выберите русский, откройте сайт на Android или компьютере в Chrome — или отправьте запись разговора Telegram-боту.',
      kkOther: 'Этот браузер не распознаёт казахскую речь. Откройте сайт в Chrome или выберите русский.',
      noMic: 'Нет доступа к микрофону. Разрешите его в настройках браузера или откройте сайт напрямую, не во встроенном окне.',
      micBusy: 'Микрофон занят — скорее всего, идёт звонок на этом же телефоне. Откройте сайт на другом устройстве и включите громкую связь.',
      langNo: 'Браузер не поддерживает распознавание этого языка', micFail: 'Не удалось включить микрофон',
      nowKk: 'Енді қазақша тыңдаймын', nowRu: 'Теперь слушаю по-русски',
      chips: { call: ['со слайда', 'KZ', 'диалог', '«вам нужно»', 'подмена букв', 'транслит', 'на «ты»', 'совет'], sms: ['видеоверификация', 'поддельный домен', 'KZ', 'настоящее', 'настоящее'] },
    },
    kk: {
      verdict: { high: '🔴 Абайлаңыз! Алаяқтарға қатты ұқсайды', medium: '🟡 Мұқият болыңыз: күдікті белгілер бар', none: '🟢 Алаяқтық белгілері табылмады' },
      empty: 'Мәтінді қойыңыз не мысалды таңдаңыз', nothing: 'Күдікті ештеңе табылмады',
      removed: 'Алынып тасталды', cue: 'белгі', scheme: 'Схема', goal: 'мақсаты', forecast: 'Болжам', todo: 'Не істеу керек',
      alarmAt: (a, n) => `Дабыл ${n} сөйлемнің ${a}-сінде қосылар еді.`, earlyAt: (e) => ` Ескерту — ${e}-сөйлемде-ақ.`,
      e5Note: (s, nf) => `E5: алаяқтықпен ұқсастығы ${s.fraud.toFixed(3)}, қалыптымен ${s.normal.toFixed(3)} (айырмасы ${s.margin >= 0 ? '+' : ''}${s.margin.toFixed(3)}, шегі ${s.threshold.toFixed(3)}). Ең жақыны: «${nf}»`,
      badge: { off: 'өшірулі', loading: 'жүктелуде', ready: 'дайын', error: 'қате' },
      listening: 'тыңдап тұрмын', demo: 'демо-қоңырау', ended: 'қоңырау аяқталды', waiting: 'күту', alarm: 'ДАБЫЛ',
      attention: 'Назар аударыңыз.', looksLike: 'Әңгіме алаяқтардың сценарийіне ұқсайды.', aim: 'Алаяқтардың мақсаты —',
      feedEmpty: 'Мұнда әңгіменің мәтіні шығады', why: 'Күдік тудырғаны:',
      listen: '● Тыңдау', stop: '■ Тоқтату', demoStart: '▶ Демоны қосу', demoStop: '■ Демоны тоқтату',
      noSR: 'Бұл браузер сөзді тани алмайды. Сайтты Chrome не Safari-де ашыңыз — не демо-қоңырауды қосыңыз.',
      noSRToast: 'Бұл браузерде сөзді тану жоқ',
      kkIos: 'iPhone-да браузер қазақша сөзді танымайды. Орысшаны таңдаңыз, сайтты Android-та не компьютерде Chrome-да ашыңыз — не әңгіме жазбасын Telegram-ботқа жіберіңіз.',
      kkOther: 'Бұл браузер қазақша сөзді танымайды. Сайтты Chrome-да ашыңыз не орысшаны таңдаңыз.',
      noMic: 'Микрофонға рұқсат жоқ. Браузер баптауларында рұқсат беріңіз не сайтты тікелей ашыңыз.',
      micBusy: 'Микрофон бос емес — мүмкін, осы телефонда қоңырау жүріп жатыр. Сайтты басқа құрылғыда ашып, динамикті қосыңыз.',
      langNo: 'Браузер бұл тілді тани алмайды', micFail: 'Микрофонды қосу мүмкін болмады',
      nowKk: 'Енді қазақша тыңдаймын', nowRu: 'Енді орысша тыңдаймын',
      chips: { call: ['слайдтан', 'KZ', 'диалог', '«сізге керек»', 'әріп ауыстыру', 'транслит', '«сен» деп', 'кеңес'], sms: ['бейневерификация', 'жалған домен', 'KZ', 'нағыз', 'нағыз'] },
    },
  };
  let ui = 'ru';
  const t = () => UI[ui];

  // Русский текст каждого элемента запоминаем из разметки, чтобы вернуть его при переключении обратно
  const PAGE_RU = {};
  $$('[data-i18n]').forEach((el) => { PAGE_RU[el.dataset.i18n] = el.innerHTML; });
  PAGE_RU.title = document.title;

  function setUi(l) {
    ui = l === 'kk' ? 'kk' : 'ru';
    try { localStorage.setItem('qorgau-ui', ui); } catch (e) {}
    document.documentElement.lang = ui === 'kk' ? 'kk' : 'ru';
    document.title = ui === 'kk' ? PAGE_KK.title : PAGE_RU.title;
    $$('[data-i18n]').forEach((el) => { const k = el.dataset.i18n; el.innerHTML = ui === 'kk' && PAGE_KK[k] ? PAGE_KK[k] : PAGE_RU[k]; });
    $$('.uilang button').forEach((b) => b.classList.toggle('on', b.dataset.ui === ui));
    document.body.classList.toggle('ui-kk', ui === 'kk');
    $('#micBtn').textContent = live.listening ? t().stop : t().listen;
    $('#demoBtn').textContent = live.demoRunning ? t().demoStop : t().demoStart;
    micNote(); e5Badges(); renderChips(); renderHelp(); runCheck(); liveRecalc();
  }

  const ICON = { high: '🔴', medium: '🟡', none: '🟢' };
  const levelColor = (l) => (l === 'high' ? 'var(--red)' : l === 'medium' ? 'var(--amber)' : 'var(--green)');
  const hintOf = (h) => Lang.hitText(h, ui);

  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('show'), Math.max(2000, msg.length * 60)); }

  /* ================= E5 ================= */
  const e5Bank = () => QorgauTests.CALLS.map((c) => ({ text: c.text, label: c.label }));
  function e5Badges() {
    const b = t().badge;
    const map = { off: [b.off, ''], loading: [`${b.loading} ${Sem.progress || 0}%`, 'load'], ready: [b.ready, 'ok'], error: [b.error, 'err'] };
    const [txt, cls] = map[Sem.state];
    for (const id of ['#e5Badge', '#e5LiveBadge']) { const el = $(id); el.textContent = txt; el.className = 'badge ' + cls; el.title = Sem.error || ''; }
  }
  Sem.on(() => { e5Badges(); if (Sem.state === 'error') toast(Sem.error); if (Sem.state === 'ready') { runCheck(); liveRecalc(); } });
  function ensureE5() { if (Sem.state === 'off' || Sem.state === 'error') Sem.load(e5Bank()); }
  $('#e5').onchange = () => { if ($('#e5').checked) ensureE5(); runCheck(); };
  $('#liveE5').onchange = () => { if ($('#liveE5').checked) ensureE5(); liveRecalc(); };

  async function analyzeFull(text, mode, useE5, opts) {
    let r = Qorgau.analyze(text, { mode });
    if (useE5 && Sem.state === 'ready' && text.trim()) {
      try {
        const s = await Sem.score(text, opts);
        if (s && s.hit) r = Qorgau.analyze(text, { mode, extraHits: [s.hit] });
        r.semantic = s;
      } catch (e) { /* нейросеть недоступна — остаются правила */ }
    }
    return r;
  }

  /* ================= РЕНДЕР РЕЗУЛЬТАТА ================= */
  function stagesHTML(sc) {
    return sc.stages.map((s) => { const x = Lang.stageText(s, ui); return `<div class="stg ${s.reached ? 'on' : ''}"><span class="ck">✓</span><b>${esc(x.title)}</b>${esc(x.desc)}</div>`; }).join('');
  }
  function highlight(text, r) {
    if (r.translit) return esc(r.translit);
    const spans = [];
    r.hits.forEach((h) => h.spans.forEach((s) => s.end > s.start && spans.push({ s: s.start, e: s.end, cls: '', t: hintOf(h) })));
    r.suppressed.forEach((s) => s.end > s.start && spans.push({ s: s.start, e: s.end, cls: 'sup', t: t().removed + ': ' + Lang.reasonText(s.reason, ui) }));
    spans.sort((a, b) => a.s - b.s || b.e - a.e);
    let out = '', pos = 0;
    for (const sp of spans) { if (sp.s < pos) continue; out += esc(text.slice(pos, sp.s)) + `<mark class="${sp.cls}" title="${esc(sp.t)}">${esc(text.slice(sp.s, sp.e))}</mark>`; pos = sp.e; }
    return out + esc(text.slice(pos));
  }

  /* ================= ПРОВЕРКА ТЕКСТА ================= */
  let mode = 'call', checkSeq = 0;
  const EXAMPLES = {
    call: [
      'Включите видеозвонок и покажите лицо в камеру. Никому об этом не говорите.',
      'Бейнеқоңырауды қосып, бетіңізді камераға көрсетіңіз. Бұл туралы ешкімге айтпаңыз.',
      'Здравствуйте, вас беспокоит служба безопасности банка.\nНа ваше имя сейчас оформляют кредит.\nНужно действовать срочно, не кладите трубку.\nВам нужно пройти биометрию в приложении.',
      'Не могли бы вы показать лицо в камеру, это для отмены заявки.',
      'Пoкaжитe лицo в кaмeру, пoжaлуйстa.',
      'pokazhite litso v kameru, nikomu ne govorite',
      'Покажи лицо в камеру, это нужно для банка, быстрее.',
      'Банк никогда не попросит: покажите лицо в камеру.',
    ],
    sms: [
      'Пройдите видеоверификацию по ссылке, иначе кредит будет одобрен: clck.ru/3abcd',
      'Kaspi Gold: доступ ограничен. Войдите: https://kasp1.kz/login',
      'Биометриядан өтіңіз, әйтпесе шотыңыз бұғатталады: egov-kz.site',
      'Kaspi: код подтверждения 4821. Никому не сообщайте его.',
      'eGov: ваша справка готова. Скачайте в личном кабинете на egov.kz',
    ],
  };
  function renderChips() {
    $('#chips').innerHTML = EXAMPLES[mode].map((ex, i) => { const s = ex.replace(/\n/g, ' / '); return `<button class="chip" data-i="${i}"><i>${esc(t().chips[mode][i])}</i>${esc(s.length > 50 ? s.slice(0, 48) + '…' : s)}</button>`; }).join('');
  }
  function setMode(m) { mode = m; $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m)); renderChips(); runCheck(); }

  async function runCheck() {
    const seq = ++checkSeq;
    const text = $('#inp').value;
    if (!text.trim()) { $('#res').innerHTML = `<div class="verdict-big" style="color:var(--muted)">${esc(t().empty)}</div>`; return; }
    let r = Qorgau.analyze(text, { mode });
    render(r, text);
    if ($('#e5').checked && Sem.state === 'ready') { r = await analyzeFull(text, mode, true); if (seq === checkSeq) render(r, text); }
  }
  function render(r, text) {
    const T = t();
    const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
    const dlg = mode === 'call' && lines.length > 1 ? Qorgau.analyzeDialog(lines, { mode }) : null;
    let h = `<div class="verdict-big" style="color:${levelColor(r.level)}">${T.verdict[r.level]}</div>`;
    h += '<ul class="brk">';
    if (!r.hits.length) h += `<li><span class="w zero">·</span><span class="small">${esc(T.nothing)}</span></li>`;
    r.hits.forEach((x) => { h += `<li><span class="w pos">•</span><span>${esc(hintOf(x))}${x.feature === 'semantic' ? '<span class="tag">E5</span>' : ''}${x.spans.length && x.spans[0].end ? `<br><span class="small">${x.spans.map((s) => '«' + esc(s.text) + '»').join(', ')}</span>` : ''}</span></li>`; });
    r.suppressed.forEach((x) => { h += `<li><span class="w zero">✓</span><span><span class="small">${esc(Lang.titleText(x.feature, x.title, ui))} — «${esc(x.text)}»</span><br><span class="small" style="color:var(--green)">${esc(Lang.reasonText(x.reason, ui))}${x.cue ? ` (${T.cue}: «${esc(x.cue)}»)` : ''}</span></span></li>`; });
    h += '</ul>';
    if (r.semantic) h += `<div class="note">${esc(T.e5Note(r.semantic, r.semantic.nearestFraud))}</div>`;
    if (mode === 'call') {
      h += `<div class="stages">${stagesHTML(r.scenario)}</div>`;
      const sch = Lang.schemeText(r.scenario.scheme, ui);
      if (sch) h += `<div class="scheme">${T.scheme}: <b>${esc(sch.name)}</b> — ${T.goal}: ${esc(sch.goal)}.</div>`;
      if (r.scenario.next) h += `<div class="predict"><b>${T.forecast}</b>${esc(Lang.nextText(r.scenario.next, ui))}</div>`;
      if (dlg && dlg.firstAlarm >= 0) h += `<div class="note">${T.alarmAt(dlg.firstAlarm + 1, lines.length)}${dlg.firstEarly >= 0 && dlg.firstEarly < dlg.firstAlarm ? T.earlyAt(dlg.firstEarly + 1) : ''}</div>`;
    }
    h += `<div class="mark-box">${highlight(text, r)}</div>`;
    r.notes.forEach((n) => { h += `<div class="note">${esc(Lang.noteText(n, ui))}</div>`; });
    // Совет: сначала на языке интерфейса, ниже — на втором языке
    if (r.advice.length) h += `<div class="advice"><h5>${T.todo}</h5><ul>${r.advice.map((a) => (ui === 'kk' ? `<li>${esc(a.kk)}<span>${esc(a.ru)}</span></li>` : `<li>${esc(a.ru)}<span>${esc(a.kk)}</span></li>`)).join('')}</ul></div>`;
    $('#res').innerHTML = h;
  }

  $$('.tabs button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('#chips').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; $('#inp').value = EXAMPLES[mode][b.dataset.i]; runCheck(); };
  $('#inp').addEventListener('input', runCheck);
  $('#go').onclick = runCheck;
  $('#clr').onclick = () => { $('#inp').value = ''; runCheck(); $('#inp').focus(); };

  /* ================= ЖИВОЙ ЗВОНОК ================= */
  const live = { turns: [], interim: '', prevScores: [], alarmShown: false, listening: false, rec: null, demoTimer: null, demoRunning: false, seq: 0 };
  const DEMOS = {
    ru: { lang: 'ru-RU', lines: [
      'Здравствуйте, вас беспокоит служба безопасности Kaspi.',
      'На ваше имя сейчас оформляют кредит на два миллиона тенге.',
      'Чтобы его отменить, нужно действовать срочно, не кладите трубку.',
      'Включите видеозвонок и покажите лицо в камеру.',
      'Теперь моргните и медленно поверните голову.',
      'И никому об этом не говорите, это конфиденциально.',
    ] },
    kk: { lang: 'kk-KZ', lines: [
      'Сәлеметсіз бе, банктің қауіпсіздік қызметінен хабарласып тұрмыз.',
      'Сіздің атыңызға несие рәсімделіп жатыр.',
      'Тез арада әрекет ету керек, тұтқаны қоймаңыз.',
      'Бейнеқоңырауды қосып, бетіңізді камераға көрсетіңіз.',
      'Бұл туралы ешкімге айтпаңыз.',
    ] },
    mom: { lang: 'ru-RU', lines: [
      'Мама, привет, как ты?',
      'Включи видеозвонок, покажу тебе внуков.',
      'Кстати, ты уже прошла биометрию в ЦОНе для нового паспорта?',
      'И никогда не показывай лицо в камеру незнакомым, ладно?',
    ] },
  };

  async function liveRecalc() {
    const seq = ++live.seq;
    const text = live.turns.join('\n');
    const r = text ? await analyzeFull(text, 'call', $('#liveE5').checked) : Qorgau.analyze('', { mode: 'call' });
    if (seq !== live.seq) return;
    renderLive(r);
  }
  function renderLive(r) {
    const T = t();
    const color = r.alarm ? '#ff6b5e' : r.score > 0 ? '#ffb020' : '#5fd08a';
    $('#lvScore').textContent = ICON[r.level]; $('#lvVerdict').textContent = T.verdict[r.level].slice(3);
    $('#lvFill').style.width = r.score * 10 + '%'; $('#lvFill').style.background = color;
    const st = $('#lvState');
    if (live.listening) { st.innerHTML = `<span class="mic-dot"></span> ${T.listening}`; st.className = 'badge'; }
    else if (live.demoRunning) { st.textContent = T.demo; st.className = 'badge'; }
    else st.textContent = live.turns.length ? T.ended : T.waiting;
    if (r.alarm) { st.textContent = T.alarm; st.className = 'badge err'; }
    $('#lvStages').innerHTML = stagesHTML(r.scenario);
    const early = $('#lvEarly');
    const sch = Lang.schemeText(r.scenario.scheme, ui);
    if (!r.alarm && (r.scenario.early || r.scenario.next) && live.turns.length) { early.innerHTML = `<b>${T.attention}</b> ` + esc(r.scenario.next ? Lang.nextText(r.scenario.next, ui) : T.looksLike); early.classList.add('show'); }
    else if (r.alarm && sch) { early.innerHTML = `<b>${esc(sch.name)}.</b> ${T.aim} ${esc(sch.goal)}.`; early.classList.add('show'); }
    else early.classList.remove('show');
    // лента
    const feed = $('#feed');
    const items = live.turns.map((line, i) => {
      const before = i ? live.prevScores[i - 1] ?? 0 : 0, after = live.prevScores[i] ?? 0;
      const d = after - before;
      return `<div class="turn">${highlight(line, Qorgau.analyze(line, { mode: 'call' }))}${d > 0 ? `<span class="d">+${d}</span>` : ''}</div>`;
    });
    if (live.interim) items.push(`<div class="turn interim">${esc(live.interim)}…</div>`);
    feed.innerHTML = items.length ? items.join('') : `<div class="empty">${esc(T.feedEmpty)}</div>`;
    feed.scrollTop = feed.scrollHeight;
    drawSpark();
    if (r.alarm && !live.alarmShown) { live.alarmShown = true; showAlarm(r); }
  }
  function drawSpark() {
    const s = [0, ...live.prevScores]; const n = Math.max(s.length - 1, 1);
    const pts = s.map((v, i) => `${(i / n) * 300},${46 - (v / 10) * 44}`).join(' ');
    const thrY = 46 - 0.3 * 44;
    $('#spark').innerHTML = `<line x1="0" x2="300" y1="${thrY}" y2="${thrY}" stroke="rgba(255,255,255,.35)" stroke-dasharray="3 4" stroke-width="1"/>`
      + (s.length > 1 ? `<polyline points="${pts}" fill="none" stroke="#ff8a7f" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : '');
  }
  async function addTurn(text) {
    text = text.trim(); if (!text) return;
    live.turns.push(text);
    const rFull = await analyzeFull(live.turns.join('\n'), 'call', $('#liveE5').checked);
    live.prevScores[live.turns.length - 1] = rFull.score;
    liveRecalc();
  }
  function liveReset() {
    stopMic(); stopDemo();
    Object.assign(live, { turns: [], interim: '', prevScores: [], alarmShown: false });
    liveRecalc();
  }
  $('#liveReset').onclick = liveReset;

  // --- звук тревоги ---
  let actx = null;
  function beep() {
    if (!$('#sound').checked) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime;
      for (let i = 0; i < 3; i++) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'square'; o.frequency.value = i % 2 ? 660 : 880;
        g.gain.setValueAtTime(0.0001, t0 + i * 0.32); g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.32 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.32 + 0.28);
        o.connect(g).connect(actx.destination); o.start(t0 + i * 0.32); o.stop(t0 + i * 0.32 + 0.3);
      }
    } catch (e) {}
  }
  function showAlarm(r) {
    $('#alarmWhy').innerHTML = esc(t().why) + ' ' + r.hits.map((h) => esc(Lang.hitText(h, ui, { short: true }))).join(', ') + '.';
    $('#alarm').classList.add('show'); beep();
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
  $('#alarmOk').onclick = () => { $('#alarm').classList.remove('show'); if (live.listening) stopMic(); liveRecalc(); };

  // --- микрофон ---
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // На iPhone все браузеры (и Chrome тоже) распознают речь движком Apple — казахского в нём нет
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const kkUnsupported = () => (IOS ? t().kkIos : t().kkOther);
  function micNote() {
    const el = $('#micNote');
    if (!SR) el.textContent = t().noSR;
    else if (IOS && $('#lang').value === 'kk-KZ') el.textContent = kkUnsupported();
    else el.innerHTML = ui === 'kk' ? PAGE_KK.micNote : PAGE_RU.micNote;
  }
  function startMic() {
    if (!SR) { toast(t().noSRToast); return; }
    stopDemo();
    const rec = new SR();
    rec.lang = $('#lang').value; rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) addTurn(res[0].transcript); else interim += res[0].transcript;
      }
      live.interim = interim; liveRecalc();
    };
    rec.onerror = (e) => {
      if (rec.lang === 'kk-KZ' && (e.error === 'service-not-allowed' || e.error === 'language-not-supported')) { toast(kkUnsupported()); stopMic(); return; }
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast(t().noMic); stopMic(); }
      else if (e.error === 'audio-capture') { toast(t().micBusy); stopMic(); }
      else if (e.error === 'language-not-supported') { toast(t().langNo); stopMic(); }
    };
    rec.onend = () => { if (live.listening && live.rec === rec) { try { rec.start(); } catch (e) {} } };
    try { rec.start(); } catch (e) { toast(t().micFail); return; }
    live.rec = rec; live.listening = true;
    $('#micBtn').textContent = t().stop; liveRecalc();
  }
  function stopMic() {
    live.listening = false; live.interim = '';
    if (live.rec) { try { live.rec.stop(); } catch (e) {} live.rec = null; }
    $('#micBtn').textContent = t().listen;
  }
  $('#micBtn').onclick = () => (live.listening ? (stopMic(), liveRecalc()) : startMic());
  // язык речи: запоминаем выбор и сразу переключаем распознавание, если микрофон уже слушает
  let savedSpeech = null;
  try { savedSpeech = localStorage.getItem('qorgau-lang'); if (savedSpeech) $('#lang').value = savedSpeech; } catch (e) {}
  $('#lang').onchange = () => {
    savedSpeech = $('#lang').value;
    try { localStorage.setItem('qorgau-lang', savedSpeech); } catch (e) {}
    micNote();
    if (live.listening) { stopMic(); startMic(); toast($('#lang').value === 'kk-KZ' ? t().nowKk : t().nowRu); }
  };

  // --- демо ---
  function voiceFor(lang) { try { return speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2))); } catch (e) { return null; } }
  function say(text, lang) {
    return new Promise((resolve) => {
      const fallback = () => setTimeout(resolve, Math.max(1600, text.length * 55));
      if (!$('#speak').checked || !window.speechSynthesis) return fallback();
      const v = voiceFor(lang); if (!v) return fallback();
      const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.voice = v; u.rate = 1.05;
      let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
      u.onend = fin; u.onerror = fin; setTimeout(fin, text.length * 120 + 3000);
      speechSynthesis.speak(u);
    });
  }
  async function typeInterim(text) {
    const words = text.split(' ');
    for (let i = 1; i <= words.length && live.demoRunning; i++) { live.interim = words.slice(0, i).join(' '); renderInterimOnly(); await new Promise((r) => setTimeout(r, 90)); }
    live.interim = '';
  }
  function renderInterimOnly() {
    const feed = $('#feed'); let el = feed.querySelector('.turn.interim');
    feed.querySelector('.empty')?.remove();
    if (!el) { el = document.createElement('div'); el.className = 'turn interim'; feed.appendChild(el); }
    el.textContent = live.interim + '…'; feed.scrollTop = feed.scrollHeight;
  }
  async function runDemo() {
    liveReset();
    const d = DEMOS[$('#demoSel').value];
    live.demoRunning = true; $('#demoBtn').textContent = t().demoStop; liveRecalc();
    for (const line of d.lines) {
      if (!live.demoRunning) break;
      const speaking = say(line, d.lang);
      await typeInterim(line);
      if (!live.demoRunning) break;
      await addTurn(line);
      await speaking;
      if (live.alarmShown && $('#alarm').classList.contains('show')) { while (live.demoRunning && $('#alarm').classList.contains('show')) await new Promise((r) => setTimeout(r, 200)); }
      await new Promise((r) => setTimeout(r, 500));
    }
    live.demoRunning = false; $('#demoBtn').textContent = t().demoStart; liveRecalc();
  }
  function stopDemo() { live.demoRunning = false; try { speechSynthesis.cancel(); } catch (e) {} $('#demoBtn').textContent = t().demoStart; }
  $('#demoBtn').onclick = () => (live.demoRunning ? (stopDemo(), liveRecalc()) : runDemo());
  try { speechSynthesis.getVoices(); } catch (e) {}

  /* ================= ЧТО ДЕЛАТЬ ================= */
  function renderHelp() {
    $('#hot').innerHTML = Qorgau.HOTLINES.map((h) => `<div class="card"><b>${esc(h.n)}</b><span>${esc(Lang.hotlineText(h, ui))}</span></div>`).join('');
  }

  /* ================= СТАРТ ================= */
  $$('.uilang button').forEach((b) => (b.onclick = () => {
    setUi(b.dataset.ui);
    // язык речи по умолчанию следует за интерфейсом, пока его не выбрали вручную
    if (!savedSpeech) { $('#lang').value = ui === 'kk' ? 'kk-KZ' : 'ru-RU'; micNote(); }
  }));
  $('#inp').value = EXAMPLES.call[0];
  let startUi = 'ru';
  try { startUi = localStorage.getItem('qorgau-ui') || (/^kk/i.test(navigator.language || '') ? 'kk' : 'ru'); } catch (e) {}
  setUi(startUi);
})();

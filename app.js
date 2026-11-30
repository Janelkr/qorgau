/* Qorgau — интерфейс сайта */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const Sem = window.QorgauSemantic;
  const STAGE_OF = {}; Qorgau.STAGES.forEach((s) => s.features.forEach((f) => (STAGE_OF[f] = s.title)));
  // Метка «новое»: неделя, на которой появился признак (у SMS-признаков недели нет — это неделя 12)
  const WEEK_OF = {}; Qorgau.FEATURES.forEach((f) => (WEEK_OF[f.id] = f.week));
  const newTag = (f) => (f.isNew ? `<span class="tag">нед. ${WEEK_OF[f.feature || f.id] || 12}</span>` : '');
  const levelColor = (l) => (l === 'high' ? 'var(--red)' : l === 'medium' ? 'var(--amber)' : 'var(--green)');

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2000); }

  /* ================= E5 ================= */
  const e5Bank = () => QorgauTests.CALLS.map((c) => ({ text: c.text, label: c.label }));
  const e5Wanted = () => $('#e5').checked || $('#liveE5').checked;
  function e5Badges() {
    const map = { off: ['выкл', ''], loading: [`загрузка ${Sem.progress || 0}%`, 'load'], ready: ['готова', 'ok'], error: ['ошибка', 'err'] };
    const [txt, cls] = map[Sem.state];
    for (const id of ['#e5Badge', '#e5LiveBadge']) { const b = $(id); b.textContent = txt; b.className = 'badge ' + cls; b.title = Sem.error || ''; }
    if (Sem.state === 'error') toast(Sem.error);
  }
  Sem.on(() => { e5Badges(); if (Sem.state === 'ready') { runCheck(); liveRecalc(); } });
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
    return sc.stages.map((s) => `<div class="stg ${s.reached ? 'on' : ''}"><span class="ck">✓</span><b>${esc(s.title)}</b>${esc(s.desc)}</div>`).join('');
  }
  function meter(score, color = '#c3c9d4') {
    return `<div class="meter"><div class="fill" style="width:${score * 10}%;background:${color}"></div><div class="thr" style="left:30%"><span>порог 3</span></div></div>`;
  }
  function highlight(text, r) {
    if (r.translit) return esc(r.translit);
    const spans = [];
    r.hits.forEach((h) => h.spans.forEach((s) => s.end > s.start && spans.push({ s: s.start, e: s.end, cls: '', t: h.title + ' (+' + h.weight + ')' })));
    r.suppressed.forEach((s) => s.end > s.start && spans.push({ s: s.start, e: s.end, cls: 'sup', t: 'Снято: ' + s.reason }));
    spans.sort((a, b) => a.s - b.s || b.e - a.e);
    let out = '', pos = 0;
    for (const sp of spans) { if (sp.s < pos) continue; out += esc(text.slice(pos, sp.s)) + `<mark class="${sp.cls}" title="${esc(sp.t)}">${esc(text.slice(sp.s, sp.e))}</mark>`; pos = sp.e; }
    return out + esc(text.slice(pos));
  }

  /* ================= ПРОВЕРКА ТЕКСТА ================= */
  let mode = 'call', last = null, checkSeq = 0;
  const EXAMPLES = {
    call: [
      ['со слайда', 'Включите видеозвонок и покажите лицо в камеру. Никому об этом не говорите.'],
      ['KZ', 'Бейнеқоңырауды қосып, бетіңізді камераға көрсетіңіз. Бұл туралы ешкімге айтпаңыз.'],
      ['диалог', 'Здравствуйте, вас беспокоит служба безопасности банка.\nНа ваше имя сейчас оформляют кредит.\nНужно действовать срочно, не кладите трубку.\nВам нужно пройти биометрию в приложении.'],
      ['«вам нужно»', 'Не могли бы вы показать лицо в камеру, это для отмены заявки.'],
      ['подмена букв', 'Пoкaжитe лицo в кaмeру, пoжaлуйстa.'],
      ['транслит', 'pokazhite litso v kameru, nikomu ne govorite'],
      ['на «ты»', 'Покажи лицо в камеру, это нужно для банка, быстрее.'],
      ['совет', 'Банк никогда не попросит: покажите лицо в камеру.'],
    ],
    sms: [
      ['видеоверификация', 'Пройдите видеоверификацию по ссылке, иначе кредит будет одобрен: clck.ru/3abcd'],
      ['поддельный домен', 'Kaspi Gold: доступ ограничен. Войдите: https://kasp1.kz/login'],
      ['KZ', 'Биометриядан өтіңіз, әйтпесе шотыңыз бұғатталады: egov-kz.site'],
      ['настоящее', 'Kaspi: код подтверждения 4821. Никому не сообщайте его.'],
      ['настоящее', 'eGov: ваша справка готова. Скачайте в личном кабинете на egov.kz'],
    ],
  };
  function renderChips() {
    $('#chips').innerHTML = EXAMPLES[mode].map((e, i) => { const t = e[1].replace(/\n/g, ' / '); return `<button class="chip" data-i="${i}"><i>${esc(e[0])}</i>${esc(t.length > 50 ? t.slice(0, 48) + '…' : t)}</button>`; }).join('');
  }
  function setMode(m) { mode = m; $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m)); renderChips(); runCheck(); }

  async function runCheck() {
    const seq = ++checkSeq;
    const text = $('#inp').value;
    const res = $('#res');
    if (!text.trim()) { res.innerHTML = `<div class="verdict none" style="background:var(--bg);color:var(--muted)"><span class="dot"></span>Введите текст или выберите пример</div><div class="score"><b style="color:#c3c9d4">0</b><span class="small">из 10</span></div>${meter(0)}`; return; }
    let r = Qorgau.analyze(text, { mode });
    render(r, text);
    if ($('#e5').checked && Sem.state === 'ready') { r = await analyzeFull(text, mode, true); if (seq === checkSeq) render(r, text); }
  }
  function render(r, text) {
    const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
    let dlg = null;
    if (mode === 'call' && lines.length > 1) dlg = Qorgau.analyzeDialog(lines, { mode });
    last = { text, ...r };
    const color = levelColor(r.level);
    let h = `<div class="verdict ${r.level}"><span class="dot"></span>${esc(r.label)}${r.alarm ? ' · сигнал тревоги' : ''}</div>
      <div class="score"><b style="color:${color}">${r.score}</b><span class="small">из 10 — ${r.level === 'high' ? 'высокий риск' : r.level === 'medium' ? 'ниже порога' : 'риска нет'}</span></div>${meter(r.score, color)}`;
    h += '<ul class="brk">';
    if (!r.hits.length) h += `<li><span class="w zero">0</span><span class="small">Ни один признак не сработал</span></li>`;
    r.hits.forEach((x) => { h += `<li><span class="w pos">+${x.weight}</span><span>${esc(x.hint)}${newTag(x)}${x.feature === 'semantic' ? '<span class="tag">E5</span>' : ''}${x.spans.length && x.spans[0].end ? `<br><span class="small">${x.spans.map((s) => '«' + esc(s.text) + '»').join(', ')}</span>` : ''}</span></li>`; });
    r.suppressed.forEach((x) => { h += `<li><span class="w zero">0</span><span><span class="small">${esc(x.title)} — «${esc(x.text)}»</span><br><span class="small" style="color:var(--green)">${esc(x.reason)}${x.cue ? ' (сигнал: «' + esc(x.cue) + '»)' : ''}</span></span></li>`; });
    h += '</ul>';
    if (r.semantic) h += `<div class="note">E5: сходство с мошенническими ${r.semantic.fraud.toFixed(3)}, с обычными ${r.semantic.normal.toFixed(3)} (разница ${r.semantic.margin >= 0 ? '+' : ''}${r.semantic.margin.toFixed(3)}, порог ${r.semantic.threshold.toFixed(3)}). Ближайшая: «${esc(r.semantic.nearestFraud)}»</div>`;
    if (mode === 'call') {
      h += `<div class="stages">${stagesHTML(r.scenario)}</div>`;
      if (r.scenario.scheme) h += `<div class="scheme">Схема: <b>${esc(r.scenario.scheme.name)}</b> — цель: ${esc(r.scenario.scheme.goal)}.</div>`;
      if (r.scenario.next) h += `<div class="predict"><b>Прогноз</b>${esc(r.scenario.next)}</div>`;
      if (dlg && dlg.firstAlarm >= 0) h += `<div class="note">Тревога включилась бы на реплике ${dlg.firstAlarm + 1} из ${lines.length}.${dlg.firstEarly >= 0 && dlg.firstEarly < dlg.firstAlarm ? ` Предупреждение — уже на реплике ${dlg.firstEarly + 1}.` : ''}</div>`;
    }
    h += `<div class="mark-box">${highlight(text, r)}</div>`;
    r.notes.forEach((n) => { h += `<div class="note">${esc(n)}</div>`; });
    if (r.advice.length) h += `<div class="advice"><h5>Что делать</h5><ul>${r.advice.map((a) => `<li>${esc(a.ru)}<span>${esc(a.kk)}</span></li>`).join('')}</ul></div>`;
    $('#res').innerHTML = h;
  }

  $$('.tabs button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $('#chips').onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; $('#inp').value = EXAMPLES[mode][b.dataset.i][1]; runCheck(); };
  $('#inp').addEventListener('input', runCheck);
  $('#go').onclick = runCheck;
  $('#clr').onclick = () => { $('#inp').value = ''; runCheck(); $('#inp').focus(); };
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(JSON.stringify(last, (k, v) => (k === 'vec' ? undefined : v), 2)); toast('Результат скопирован'); } catch (e) { toast('Браузер не разрешил копирование'); } };
  $$('.exc .try').forEach((b) => (b.onclick = () => { setMode('call'); $('#inp').value = b.parentElement.querySelector('q').textContent; runCheck(); $('#check').scrollIntoView(); }));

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
    const useE5 = $('#liveE5').checked;
    const r = text ? await analyzeFull(text, 'call', useE5) : Qorgau.analyze('', { mode: 'call' });
    if (seq !== live.seq) return;
    renderLive(r);
  }
  function renderLive(r) {
    const color = r.alarm ? '#ff6b5e' : r.score > 0 ? '#ffb020' : '#5fd08a';
    $('#lvScore').textContent = r.score; $('#lvScore').style.color = color;
    $('#lvFill').style.width = r.score * 10 + '%'; $('#lvFill').style.background = color;
    const st = $('#lvState');
    if (live.listening) { st.innerHTML = '<span class="mic-dot"></span> слушаю'; st.className = 'badge'; }
    else if (live.demoRunning) { st.textContent = 'демо-звонок'; st.className = 'badge'; }
    else st.textContent = live.turns.length ? 'звонок завершён' : 'ожидание';
    if (r.alarm) { st.textContent = 'ТРЕВОГА'; st.className = 'badge err'; }
    $('#lvStages').innerHTML = stagesHTML(r.scenario);
    const early = $('#lvEarly');
    if (!r.alarm && (r.scenario.early || r.scenario.next) && live.turns.length) { early.innerHTML = '<b>Внимание.</b> ' + esc(r.scenario.next || 'Разговор похож на сценарий мошенников.'); early.classList.add('show'); }
    else if (r.alarm && r.scenario.scheme) { early.innerHTML = `<b>${esc(r.scenario.scheme.name)}.</b> Цель мошенников — ${esc(r.scenario.scheme.goal)}.`; early.classList.add('show'); }
    else early.classList.remove('show');
    // лента
    const feed = $('#feed');
    const items = live.turns.map((t, i) => {
      const before = i ? live.prevScores[i - 1] ?? 0 : 0, after = live.prevScores[i] ?? 0;
      const one = Qorgau.analyze(t, { mode: 'call' });
      const d = after - before;
      return `<div class="turn">${highlight(t, one)}${d > 0 ? `<span class="d">+${d}</span>` : ''}</div>`;
    });
    if (live.interim) items.push(`<div class="turn interim">${esc(live.interim)}…</div>`);
    feed.innerHTML = items.length ? items.join('') : '<div class="empty">Здесь появится расшифровка разговора</div>';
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
    $('#alarmWhy').innerHTML = 'Сработало: ' + r.hits.map((h) => esc(h.hint) + ' (+' + h.weight + ')').join(', ') + ` — ${r.score} из 10.`;
    $('#alarm').classList.add('show'); beep();
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
  $('#alarmOk').onclick = () => { $('#alarm').classList.remove('show'); if (live.listening) stopMic(); liveRecalc(); };

  // --- микрофон ---
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { $('#micNote').textContent = 'Этот браузер не умеет распознавать речь. Откройте сайт в Chrome или Safari — или запустите демо-звонок.'; }
  function startMic() {
    if (!SR) { toast('Распознавание речи недоступно в этом браузере'); return; }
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
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Нет доступа к микрофону. Разрешите его в настройках браузера или откройте сайт напрямую, не во встроенном окне.'); stopMic(); }
      else if (e.error === 'language-not-supported') { toast('Браузер не поддерживает распознавание этого языка'); stopMic(); }
    };
    rec.onend = () => { if (live.listening) { try { rec.start(); } catch (e) {} } };
    try { rec.start(); } catch (e) { toast('Не удалось включить микрофон'); return; }
    live.rec = rec; live.listening = true;
    $('#micBtn').textContent = '■ Остановить'; liveRecalc();
  }
  function stopMic() {
    live.listening = false; live.interim = '';
    if (live.rec) { try { live.rec.stop(); } catch (e) {} live.rec = null; }
    $('#micBtn').textContent = '● Слушать';
  }
  $('#micBtn').onclick = () => (live.listening ? (stopMic(), liveRecalc()) : startMic());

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
    live.demoRunning = true; $('#demoBtn').textContent = '■ Остановить демо'; liveRecalc();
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
    live.demoRunning = false; $('#demoBtn').textContent = '▶ Запустить демо'; liveRecalc();
  }
  function stopDemo() { live.demoRunning = false; try { speechSynthesis.cancel(); } catch (e) {} $('#demoBtn').textContent = '▶ Запустить демо'; }
  $('#demoBtn').onclick = () => (live.demoRunning ? (stopDemo(), liveRecalc()) : runDemo());
  try { speechSynthesis.getVoices(); } catch (e) {}

  /* ================= ПРАВИЛА ================= */
  function renderRules() {
    if (!$('#allRules')) return; // раздела с таблицами правил на странице нет
    const bio = Qorgau.FEATURES.find((f) => f.id === 'biometric');
    $('#bioRules').innerHTML = bio.groups.map((g) => `<tr><td>${esc(g.title)}</td><td>${esc(g.ex[0])}</td><td>${esc(g.ex[1])}</td></tr>`).join('');
    $('#allRules').innerHTML = Qorgau.FEATURES.map((f) => {
      const ex = f.groups.map((g) => g.ex);
      return `<tr><td><b>${esc(f.title)}</b>${newTag(f)}</td><td>${ex.map((e) => esc(e[0])).join('<br>')}</td><td>${ex.map((e) => esc(e[1])).join('<br>')}</td><td class="small">${esc(STAGE_OF[f.id] || '')}</td><td class="num"><b>+${f.weight}</b></td></tr>`;
    }).join('')
      + `<tr><td><b>Сценарий мошенника</b><span class="tag">v13</span></td><td colspan="3" class="small">Три и больше этапов из четырёх за разговор</td><td class="num"><b>+1</b></td></tr>`
      + `<tr><td><b>Похоже по смыслу (E5)</b><span class="tag">v13</span></td><td colspan="3" class="small">Нейросеть находит близкую мошенническую фразу в базе, если включена</td><td class="num"><b>+2</b></td></tr>`;
    const smsDesc = { sms_biolink: '«пройдите видеоверификацию по ссылке», «биометриядан өтіңіз»', sms_lookalike: 'Домен с названием банка или госоргана, но не официальный: kasp1.kz, egov-kz.online', sms_short: 'bit.ly, clck.ru, tinyurl.com и другие сокращатели', sms_link: 'Любой домен, которого нет в списке официальных', sms_tld: 'Дешёвые зоны: .top, .xyz, .click, .online, .site…', sms_action: '«перейдите по ссылке», «сілтемеге өтіңіз»', sms_block: '«карта будет заблокирована», «штраф», «вы выиграли»' };
    $('#smsRules').innerHTML = Qorgau.SMS_FEATURES.map((f) => `<tr><td><b>${esc(f.title)}</b>${newTag(f)}</td><td>${esc(smsDesc[f.id] || '')}</td><td class="num"><b>+${f.weight}</b></td></tr>`).join('')
      + `<tr><td colspan="3" class="small">Официальные домены не штрафуются: ${esc(Qorgau.OFFICIAL.join(', '))}. Признаки звонков тоже работают в SMS.</td></tr>`;
    $('#hot').innerHTML = Qorgau.HOTLINES.map((h) => `<div class="card"><b>${esc(h.n)}</b><span>${esc(h.t)}</span></div>`).join('');
  }

  /* ================= ТЕСТ-СТЕНД ================= */
  let USER = [];
  try { USER = JSON.parse(localStorage.getItem('qorgau_user_cases') || '[]'); } catch (e) { USER = []; }
  const saveUser = () => { try { localStorage.setItem('qorgau_user_cases', JSON.stringify(USER)); } catch (e) {} };
  let filter = 'all', results = [], e5Results = null;

  const allCases = () => [
    ...QorgauTests.CALLS.map((c) => ({ ...c, mode: 'call' })),
    ...QorgauTests.SMS.map((c) => ({ ...c, set: 'sms', mode: 'sms' })),
    ...USER.map((c) => ({ ...c, set: 'user' })),
  ];
  function metricsOf(res) {
    const calls = res.filter((x) => x.c.mode === 'call'), sms = res.filter((x) => x.c.mode === 'sms');
    const bn = calls.filter((x) => x.c.set === 'bio_new');
    const k = (a, f) => a.filter(f).length;
    const F = (x) => x.c.label === 'fraud', N = (x) => x.c.label === 'normal', A = (x) => x.r.alarm;
    return {
      bioF: [k(bn, (x) => F(x) && A(x)), k(bn, F)], bioN: [k(bn, (x) => N(x) && A(x)), k(bn, N)],
      allF: [k(calls, (x) => F(x) && A(x)), k(calls, F)], allN: [k(calls, (x) => N(x) && A(x)), k(calls, N)],
      smsF: [k(sms, (x) => F(x) && A(x)), k(sms, F)], smsN: [k(sms, (x) => N(x) && A(x)), k(sms, N)],
    };
  }
  function bench() {
    results = allCases().map((c) => { const r = Qorgau.analyze(c.text, { mode: c.mode }); return { c, r, ok: (c.label === 'fraud') === r.alarm }; });
    renderMetrics(); renderCases();
  }
  function renderMetrics() {
    const m = metricsOf(results), m5 = e5Results ? metricsOf(e5Results) : null;
    const fmt = (a) => `${a[0]} из ${a[1]}`;
    const goodF = (a) => a[0] === a[1], goodN = (a) => a[0] === 0;
    const rows = [
      ['Новые фразы про биометрию → высокий риск', '—', '10 из 10', 'bioF', goodF],
      ['Новые обычные фразы → ложная тревога', '—', '0 из 7', 'bioN', goodN],
      ['Все мошеннические фразы (звонки) → высокий риск', '17 из 23', '27 из 33', 'allF', goodF],
      ['Все обычные фразы (звонки) → ложная тревога', '1 из 18', '1 из 25', 'allN', goodN],
      ['Проверка SMS: поддельные пойманы', '16 из 16', '16 из 16', 'smsF', goodF],
      ['Проверка SMS: ложная тревога на настоящих', '—', '—', 'smsN', goodN],
    ];
    $('#metrics').innerHTML = rows.map((r) => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td><td class="num"><b class="${r[4](m[r[3]]) ? 'ok' : ''}">${fmt(m[r[3]])}</b></td><td class="num">${m5 ? `<b class="${r[4](m5[r[3]]) ? 'ok' : ''}">${fmt(m5[r[3]])}</b>` : '<span class="small">—</span>'}</td></tr>`).join('');
    $('#s1').textContent = fmt(m.bioF);
    $("#s2").textContent = fmt(m.allN);
    $('#s4').textContent = fmt(m.smsF);
  }
  function renderCases() {
    const src = e5Results || results;
    const list = src.filter((x) => filter === 'all' || (filter === 'fail' ? !x.ok : x.c.set === filter));
    $('#cases').innerHTML = list.length ? list.map((x) => `<tr data-i="${src.indexOf(x)}"><td class="t">${x.c.mode === 'sms' ? '<span class="tag soft" style="margin:0 6px 0 0">SMS</span>' : ''}${esc(x.c.text)}${x.c.case ? ` <span class="small">· ${esc(x.c.case)}</span>` : ''}${x.r.hits.some((h) => h.feature === 'semantic') ? '<span class="tag">E5</span>' : ''}</td>
      <td><span class="pill ${x.c.label === 'fraud' ? 'f' : 'n'}">${x.c.label === 'fraud' ? 'мошенничество' : 'обычная'}</span></td>
      <td class="num">${x.r.score}</td><td>${x.ok ? '<span class="ok">✓ верно</span>' : `<span class="bad">✗ ${x.c.label === 'fraud' ? 'пропуск' : 'ложная тревога'}</span>`}</td></tr>`).join('')
      : `<tr><td colspan="4" class="small">Нет фраз в этом фильтре.</td></tr>`;
  }
  async function waitE5() {
    ensureE5();
    while (Sem.state === 'loading') await new Promise((r) => setTimeout(r, 300));
    return Sem.state === 'ready';
  }
  $('#benchE5').onclick = async () => {
    $('#benchE5Note').textContent = 'Загружаю нейросеть…';
    if (!(await waitE5())) { $('#benchE5Note').textContent = Sem.error || 'Нейросеть недоступна'; return; }
    $('#benchE5Note').textContent = 'Проверяю…';
    const out = [];
    for (const c of allCases()) {
      // leave-one-out: фраза не может найти саму себя в базе
      const r = c.mode === 'call' ? await analyzeFull(c.text, 'call', true, { excludeSelf: true }) : Qorgau.analyze(c.text, { mode: 'sms' });
      out.push({ c, r, ok: (c.label === 'fraud') === r.alarm });
    }
    e5Results = out; renderMetrics(); renderCases();
    $('#benchE5Note').textContent = 'Готово. Каждая фраза исключалась из базы E5 при собственной проверке.';
  };
  $('#filters').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; $$('#filters button').forEach((x) => x.classList.toggle('on', x === b)); renderCases(); };
  $('#cases').onclick = (e) => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; const x = (e5Results || results)[tr.dataset.i]; setMode(x.c.mode); $('#inp').value = x.c.text; runCheck(); $('#check').scrollIntoView(); };
  $('#addBtn').onclick = () => { const t = $('#addText').value.trim(); if (!t) { toast('Введите фразу'); return; } USER.push({ text: t, mode: $('#addMode').value, label: $('#addLabel').value }); saveUser(); $('#addText').value = ''; e5Results = null; bench(); toast('Фраза добавлена в набор'); };
  $('#addClear').onclick = () => { USER = []; saveUser(); e5Results = null; bench(); toast('Мои фразы удалены'); };

  /* ================= АТАКИ ================= */
  let atkSeed = 12;
  async function runAttacks(fresh) {
    if (fresh) atkSeed = Math.floor(Math.random() * 1e6) + 1;
    const seeds = [...QorgauTests.CALLS, ...USER.filter((u) => u.mode === 'call')].filter((c) => c.label === 'fraud').map((c) => ({ text: c.text, mode: 'call' }));
    const res = QorgauAttack.run(Qorgau, seeds, { perSeed: 2, seed: atkSeed });
    if ($('#atkE5').checked) {
      $('#atkNote').textContent = 'Загружаю нейросеть…';
      if (await waitE5()) {
        $('#atkNote').textContent = 'Перепроверяю пропуски нейросетью…';
        for (const row of res.rows) if (!row.caught) { const r = await analyzeFull(row.text, 'call', true); if (r.alarm) { row.caught = true; row.score = r.score; row.byE5 = true; } }
        res.stats.forEach((s) => { s.caught = res.rows.filter((r) => r.transform === s.id && r.caught).length; });
        res.caught = res.rows.filter((r) => r.caught).length; res.robustness = res.total ? res.caught / res.total : 0;
        $('#atkNote').textContent = 'С нейросетью E5.';
      } else $('#atkNote').textContent = Sem.error || 'Нейросеть недоступна — показаны только правила.';
    } else $('#atkNote').textContent = '';
    const pct = Math.round(res.robustness * 100);
    $('#atkScore').textContent = pct + '%'; $('#atkScore').style.color = pct >= 85 ? 'var(--green)' : pct >= 70 ? 'var(--amber)' : 'var(--red)';
    $('#atkCount').textContent = `${res.caught} из ${res.total} изменённых фраз`;
    $('#s3').textContent = pct + '%';
    $('#atkTable').innerHTML = res.stats.map((s) => {
      const p = s.total ? s.caught / s.total : 0; const ex = res.rows.find((r) => r.transform === s.id);
      const col = p >= 0.85 ? 'var(--green)' : p >= 0.5 ? 'var(--amber)' : 'var(--red)';
      return `<tr><td><b>${esc(s.title)}</b><br><span class="small">${esc(s.desc)}</span></td><td class="small">${esc(ex ? ex.text : '')}</td><td class="num"><b>${s.caught} из ${s.total}</b></td><td><div class="bar"><i style="width:${p * 100}%;background:${col}"></i></div></td></tr>`;
    }).join('');
    const miss = res.rows.filter((r) => !r.caught);
    $('#atkMiss').innerHTML = miss.length ? miss.slice(0, 60).map((r, i) => `<tr><td class="small">${esc(r.title)}</td><td>${esc(r.text)}</td><td class="num">${r.score}</td><td><button class="btn ghost" data-add="${i}" style="padding:6px 10px;font-size:13px">В набор</button></td></tr>`).join('')
      + (miss.length > 60 ? `<tr><td colspan="4" class="small">…и ещё ${miss.length - 60}</td></tr>` : '')
      : '<tr><td colspan="4" class="small">Пропусков нет.</td></tr>';
    $('#atkMiss').onclick = (e) => { const b = e.target.closest('[data-add]'); if (!b) return; const r = miss[b.dataset.add]; USER.push({ text: r.text, mode: 'call', label: 'fraud' }); saveUser(); e5Results = null; bench(); b.textContent = '✓'; b.disabled = true; toast('Добавлено в тест-стенд'); };
  }
  $('#atkRun').onclick = () => runAttacks(true);
  $('#atkE5').onchange = () => runAttacks(false);

  /* ================= СТАРТ ================= */
  renderRules(); renderChips(); bench(); runAttacks(false); liveRecalc();
  $('#inp').value = EXAMPLES.call[0][1]; runCheck();
})();

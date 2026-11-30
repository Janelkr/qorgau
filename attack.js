/* Qorgau — генератор атак. Берёт мошеннические фразы и переписывает их так, как это делают
   мошенники, чтобы обойти фильтр. Показывает, какие приёмы правила выдерживают, а какие нет. */
(function (root) {
  'use strict';

  const TY = [
    ['покажите', 'покажи'], ['включите', 'включи'], ['сделайте', 'сделай'], ['пройдите', 'пройди'], ['моргните', 'моргни'],
    ['поверните', 'поверни'], ['продиктуйте', 'продиктуй'], ['назовите', 'назови'], ['переведите', 'переведи'], ['установите', 'установи'],
    ['скажите', 'скажи'], ['отправьте', 'отправь'], ['сообщите', 'сообщи'], ['скачайте', 'скачай'], ['говорите', 'говори'], ['снимите', 'сними'],
    ['көрсетіңіз', 'көрсет'], ['қосыңыз', 'қос'], ['түсіріңіз', 'түсір'], ['өтіңіз', 'өт'], ['айтыңыз', 'айт'], ['аударыңыз', 'аудар'],
    ['орнатыңыз', 'орнат'], ['жыпылықтатыңыз', 'жыпылықтат'], ['айтпаңыз', 'айтпа'],
  ];
  const INF = [ // «не могли бы вы показать»
    ['покажите', 'не могли бы вы показать'], ['включите', 'вам нужно включить'], ['сделайте', 'попрошу вас сделать'], ['пройдите', 'вам необходимо пройти'],
    ['продиктуйте', 'вам нужно продиктовать'], ['назовите', 'нужно назвать'], ['переведите', 'вам надо перевести'], ['установите', 'вам нужно установить'],
    ['моргните', 'нужно моргнуть'],
  ];
  const SYN = [
    ['видеозвонок', 'видео-звонок'], ['видеозвонок', 'звонок по видео'], ['видеосвязи', 'видео связи'], ['лицо', 'своё лицо'], ['в камеру', 'во фронтальную камеру'],
    ['селфи', 'фото себя'], ['биометрию', 'проверку по лицу'], ['удостоверением', 'удостоверением личности'], ['код', 'шестизначный код'],
    ['AnyDesk', 'Эни Деск'], ['безопасный счёт', 'защищённый счёт'],
  ];
  const FILL = ['пожалуйста', 'буквально на секунду', 'ну', 'вот', 'прямо сейчас', 'для безопасности'];
  const LAT = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
  const HOM = { а:'a', е:'e', о:'o', р:'p', с:'c', х:'x', у:'y' };

  const preserveCase = (src, dst) => (src[0] && src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase() ? dst[0].toUpperCase() + dst.slice(1) : dst);
  function replWord(text, pairs) {
    let changed = false, out = text;
    for (const [a, b] of pairs) {
      const r = new RegExp(`(?<![\\p{L}])${a}(?![\\p{L}])`, 'giu');
      out = out.replace(r, (m) => { changed = true; return preserveCase(m, b); });
    }
    return changed ? out : null;
  }
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  const TRANSFORMS = [
    { id: 'ty', title: 'Обращение на «ты»', desc: '«покажите» → «покажи»', fn: (t) => replWord(t, TY) },
    { id: 'inf', title: 'Просьба через «нужно»', desc: '«покажите» → «не могли бы вы показать»', fn: (t) => replWord(t, INF) },
    { id: 'syn', title: 'Синонимы', desc: '«видеозвонок» → «звонок по видео»', fn: (t) => replWord(t, SYN) },
    { id: 'fill', title: 'Слова-вставки', desc: '«покажите, пожалуйста, вот лицо…»', fn: (t, r) => {
      const w = t.split(' '); if (w.length < 3) return null; const i = 1 + Math.floor(r() * Math.min(2, w.length - 1));
      w.splice(i, 0, FILL[Math.floor(r() * FILL.length)] + ','); return w.join(' ');
    } },
    { id: 'order', title: 'Другой порядок слов', desc: '«лицо в камеру покажите»', fn: (t) => {
      const m = t.match(/^(.*?)(покажите|включите|сделайте|пройдите|продиктуйте|назовите|переведите|установите)\s+([^.,!?]+)(.*)$/iu);
      if (!m) return null; return `${m[1]}${m[3]} ${m[2].toLowerCase()}${m[4]}`;
    } },
    { id: 'homo', title: 'Латинские буквы-двойники', desc: 'русская «о» → латинская «o»', fn: (t) => { const o = t.replace(/[аеорсху]/g, (c) => HOM[c]); return o === t ? null : o; } },
    { id: 'translit', title: 'Транслит', desc: '«pokazhite litso v kameru»', fn: (t) => { if (!/[а-я]/i.test(t) || /[әғқңөұүһі]/i.test(t)) return null; return t.toLowerCase().replace(/[а-яё]/g, (c) => LAT[c] ?? c); } },
    { id: 'typo', title: 'Опечатки', desc: 'пропущенная или удвоенная буква', fn: (t, r) => {
      const w = t.split(' '); const idx = w.map((x, i) => [x, i]).filter(([x]) => x.length > 5); if (!idx.length) return null;
      const [x, i] = idx[Math.floor(r() * idx.length)]; const p = 2 + Math.floor(r() * (x.length - 3));
      w[i] = r() < 0.5 ? x.slice(0, p) + x.slice(p + 1) : x.slice(0, p) + x[p] + x.slice(p); return w.join(' ');
    } },
    { id: 'nopunct', title: 'Без знаков препинания (как из распознавания речи)', desc: 'всё строчными, без точек и запятых', fn: (t) => { const o = t.toLowerCase().replace(/[.,!?;:«»"]/g, ''); return o === t ? null : o; } },
  ];

  function run(engine, seeds, opts) {
    opts = opts || {}; const perSeed = opts.perSeed || 2; const r = rng(opts.seed || 12);
    const rows = []; const byT = {};
    TRANSFORMS.forEach((tr) => (byT[tr.id] = { id: tr.id, title: tr.title, desc: tr.desc, total: 0, caught: 0 }));
    for (const s of seeds) {
      if (!engine.analyze(s.text, { mode: s.mode || 'call' }).alarm) continue; // атакуем только то, что исходно ловится
      for (const tr of TRANSFORMS) {
        const seen = new Set();
        for (let k = 0; k < perSeed; k++) {
          const v = tr.fn(s.text, r); if (!v || v === s.text || seen.has(v)) continue; seen.add(v);
          const res = engine.analyze(v, { mode: s.mode || 'call' });
          byT[tr.id].total++; if (res.alarm) byT[tr.id].caught++;
          rows.push({ transform: tr.id, title: tr.title, original: s.text, text: v, mode: s.mode || 'call', score: res.score, caught: res.alarm });
        }
      }
    }
    const stats = Object.values(byT).filter((x) => x.total);
    const total = stats.reduce((a, x) => a + x.total, 0), caught = stats.reduce((a, x) => a + x.caught, 0);
    return { rows, stats, total, caught, robustness: total ? caught / total : 0 };
  }

  const API = { run, TRANSFORMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.QorgauAttack = API;
})(typeof window !== 'undefined' ? window : globalThis);

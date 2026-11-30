'use strict';
/* Собирает docs/RULES.md из engine.js: какие признаки ищет движок, веса, этапы и схемы.
   Запуск: npm run docs. Тест проверяет, что файл совпадает с движком. */

const fs = require('fs');
const path = require('path');
const Q = require('../engine.js');

const STAGE_OF = {};
Q.STAGES.forEach((s) => s.features.forEach((f) => (STAGE_OF[f] = s.title)));
const cell = (x) => String(x || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const SMS_DESC = {
  sms_biolink: '«пройдите видеоверификацию по ссылке», «биометриядан өтіңіз»',
  sms_lookalike: 'домен с названием банка или сервиса, но не официальный: `kasp1.kz`, `sberbankk.ru`, `olx-dostavka.site`',
  sms_short: '`bit.ly`, `clck.ru`, `tinyurl.com` и другие сокращатели',
  sms_link: 'любой домен, которого нет в списке официальных',
  sms_tld: 'дешёвые зоны: `.top`, `.xyz`, `.click`, `.online`, `.site`…',
  sms_action: '«перейдите по ссылке», «сілтемеге өтіңіз»',
  sms_block: '«карта будет заблокирована», «штраф», «доступ ограничен»',
};

function build() {
  const out = [];
  out.push('# Правила Qorgau', '');
  out.push(`Файл собран из \`engine.js\` (движок ${Q.version}) командой \`npm run docs\` — не редактируйте вручную.`, '');
  out.push('Каждый признак добавляет баллы. **От 3 баллов — высокий риск** (🔴), 1–2 — подозрительно (🟡), 0 — признаков нет (🟢). Пользователю бот и сайт показывают вердикт словами, баллы — внутренняя шкала.', '');

  out.push('## Признаки в звонках и сообщениях', '');
  out.push('| Признак | Пример (RU) | Пример (KZ) | Этап сценария | Вес | Неделя |', '|---|---|---|---|---|---|');
  for (const f of Q.FEATURES) {
    const ex = f.groups.map((g) => g.ex);
    out.push(`| ${cell(f.title)} | ${ex.map((e) => cell(e[0])).join('<br>')} | ${ex.map((e) => cell(e[1])).join('<br>')} | ${cell(STAGE_OF[f.id] || '—')} | +${f.weight} | ${f.week || '—'} |`);
  }
  out.push('', '## Дополнительные признаки для SMS со ссылками', '');
  out.push('| Признак | Что проверяется | Вес |', '|---|---|---|');
  for (const f of Q.SMS_FEATURES) out.push(`| ${cell(f.title)} | ${SMS_DESC[f.id] || ''} | +${f.weight} |`);
  out.push('', `Официальные домены (не считаются подозрительными): ${Q.OFFICIAL.map((d) => '`' + d + '`').join(', ')}.`);

  out.push('', '## Когда правило молчит', '');
  out.push('| Случай | Пример | Почему тревоги нет |', '|---|---|---|');
  out.push('| Совет или предупреждение | «Никогда не показывайте лицо в камеру по просьбе звонящего» | отрицание или слово «мошенники» рядом с просьбой |');
  out.push('| Близкие на «ты» | «Мама, включи видеозвонок, покажу тебе внуков» | просьбы показать лицо на «ты» не засчитываются — так говорят родные |');
  out.push('| Нет просьбы к собеседнику | «Нужно пройти биометрию в ЦОНе» | это рассказ, а не просьба; ЦОН и отделение банка — исключение |');
  out.push('| Обычный быт | «Скинь код от домофона», «Сынок, переведи пять тысяч, отдам в пятницу» | нет кода из SMS и нет «беды» или срочности |');

  out.push('', '## Сценарий мошенника', '');
  out.push('Баллы копятся за весь разговор. Если пройдены 3 этапа из 4 — ещё +1 и прогноз следующего шага, поэтому тревога включается раньше опасной просьбы.', '');
  out.push('| Этап | Что это | Признаки |', '|---|---|---|');
  for (const st of Q.STAGES) out.push(`| ${cell(st.title)} | ${cell(st.desc)} | ${st.features.map((f) => '`' + f + '`').join(', ')} |`);

  out.push('', '## Схемы', '');
  out.push('Бот и сайт называют схему по первому подходящему признаку.', '');
  out.push('| Схема | Цель мошенников | Признаки |', '|---|---|---|');
  // SCHEMES не экспортируется — берём из detectScenario на примерах
  const seen = new Map();
  for (const f of [...Q.FEATURES.map((x) => x.id), ...Q.SMS_FEATURES.map((x) => x.id)]) {
    const sc = Q.analyze('', { mode: 'call', extraHits: [{ feature: f, title: f, hint: f, weight: 0, spans: [] }] }).scenario.scheme;
    if (sc) { if (!seen.has(sc.id)) seen.set(sc.id, { ...sc, f: [] }); seen.get(sc.id).f.push(f); }
  }
  for (const sc of seen.values()) out.push(`| ${cell(sc.name)} | ${cell(sc.goal)} | ${sc.f.map((f) => '`' + f + '`').join(', ')} |`);

  out.push('', '## Обходы, которые движок понимает', '');
  out.push('- «Вам нужно показать лицо», «не могли бы вы включить видео», обратный порядок слов, «видео-звонок».');
  out.push('- Латинские буквы вместо русских («пoкажите» с латинской o) и транслит («pokazhite litso v kameru») — текст приводится к кириллице и проверяется заново.');
  out.push('- Перефразирование проверяет генератор атак (`attack.js`): девять приёмов, устойчивость 83% — см. `npm test` и `npm run check`.');
  return out.join('\n') + '\n';
}

module.exports = { build };
if (require.main === module) {
  const file = path.join(__dirname, 'RULES.md');
  fs.writeFileSync(file, build());
  console.log('docs/RULES.md обновлён');
}

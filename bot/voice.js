'use strict';
/* Распознавание голосовых через OpenAI (необязательно). Работает только при заданном OPENAI_API_KEY.
   Важно: аудио уходит во внешний сервис — об этом сказано в README. */

function createTranscriber({ apiKey, baseUrl = 'https://api.openai.com/v1', model = 'whisper-1', fetchImpl = globalThis.fetch }) {
  if (!apiKey) return null;
  const url = `${baseUrl.replace(/\/+$/, '')}/audio/transcriptions`;
  return async function transcribe(buffer, { filename = 'voice.ogg', mime = 'audio/ogg', signal } = {}) {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mime }), filename);
    form.append('model', model);
    const res = await fetchImpl(url, { method: 'POST', headers: { authorization: `Bearer ${apiKey}` }, body: form, signal });
    if (!res.ok) throw new Error(`Распознавание речи: HTTP ${res.status}`);
    const body = await res.json();
    return String(body.text || '').trim();
  };
}

const OCR_PROMPT = 'Перепиши дословно весь текст со скриншота: сообщения, SMS, подписи, ссылки. Каждое сообщение — с новой строки. '
  + 'Ничего не добавляй от себя, не переводи и не комментируй. Если текста нет — верни пустой ответ.';

/** Чтение текста со скриншота через модель OpenAI с поддержкой изображений. Только при заданном OPENAI_API_KEY. */
function createImageReader({ apiKey, baseUrl = 'https://api.openai.com/v1', model = 'gpt-4o-mini', fetchImpl = globalThis.fetch }) {
  if (!apiKey) return null;
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  return async function readImage(buffer, { mime = 'image/jpeg', signal } = {}) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model, temperature: 0, max_tokens: 1500,
        messages: [{ role: 'user', content: [
          { type: 'text', text: OCR_PROMPT },
          { type: 'image_url', image_url: { url: `data:${mime};base64,${Buffer.from(buffer).toString('base64')}` } },
        ] }],
      }),
      signal,
    });
    if (!res.ok) throw new Error(`Чтение скриншота: HTTP ${res.status}`);
    const body = await res.json();
    return String((body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content) || '').trim();
  };
}

module.exports = { createTranscriber, createImageReader };

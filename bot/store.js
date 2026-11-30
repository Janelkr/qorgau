'use strict';
/* Состояние бота в одном JSON-файле: связи «доверенный родственник», одноразовые коды,
   язык чатов, время последнего уведомления. Тексты сообщений сюда НЕ попадают.
   Запись атомарная (временный файл + rename), поэтому файл не портится при падении. */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CODE_TTL_MS = 24 * 60 * 60 * 1000;   // код действует 24 часа
const NOTIFY_GAP_MS = 10 * 60 * 1000;      // уведомление родственнику — не чаще раза в 10 минут
const MAX_GUARDIANS = 5;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O и 1/I — их легко перепутать
const CODE_LEN = 6;

const empty = () => ({ version: 1, offset: 0, codes: {}, links: [], lastNotify: {}, lang: {} });

class Store {
  constructor(file, { now = Date.now } = {}) {
    this.file = file;
    this.now = now;
    this.data = empty();
    if (fs.existsSync(file)) {
      try { this.data = { ...empty(), ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
      catch (e) {
        // Повреждённый файл не удаляем — откладываем в сторону, чтобы его можно было разобрать
        fs.renameSync(file, `${file}.broken-${Date.now()}`);
      }
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  /* ---------- offset getUpdates ---------- */
  get offset() { return this.data.offset || 0; }
  setOffset(v) { if (v !== this.data.offset) { this.data.offset = v; this.save(); } }

  /* ---------- язык ---------- */
  getLang(chatId) { return this.data.lang[String(chatId)] || null; }
  setLang(chatId, lang) { this.data.lang[String(chatId)] = lang; this.save(); }

  /* ---------- одноразовые коды ---------- */
  purgeCodes() {
    const t = this.now();
    for (const [c, v] of Object.entries(this.data.codes)) if (v.expires <= t) delete this.data.codes[c];
  }

  /** Новый код для подопечного. Прежние коды этого человека отменяются. */
  createCode(wardId, wardName) {
    this.purgeCodes();
    const ward = String(wardId);
    for (const [c, v] of Object.entries(this.data.codes)) if (v.ward === ward) delete this.data.codes[c];
    let code;
    do {
      code = Array.from({ length: CODE_LEN }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.data.codes[code]);
    const expires = this.now() + CODE_TTL_MS;
    this.data.codes[code] = { ward, wardName, expires };
    this.save();
    return { code, expires };
  }

  /**
   * Погасить код и создать связь. Возвращает {link} или {error}:
   * invalid | expired | self | limit | exists
   */
  redeemCode(rawCode, guardianId, guardianName) {
    const code = String(rawCode || '').trim().toUpperCase();
    const entry = this.data.codes[code];
    if (!entry) { this.purgeCodes(); this.save(); return { error: 'invalid' }; }
    if (entry.expires <= this.now()) { delete this.data.codes[code]; this.save(); return { error: 'expired' }; }
    const guardian = String(guardianId);
    if (entry.ward === guardian) return { error: 'self' };
    if (this.findLink(entry.ward, guardian)) { delete this.data.codes[code]; this.save(); return { error: 'exists', ward: entry.ward, wardName: entry.wardName }; }
    if (this.guardiansOf(entry.ward).length >= MAX_GUARDIANS) return { error: 'limit' };
    delete this.data.codes[code]; // одноразовый
    const link = { ward: entry.ward, wardName: entry.wardName, guardian, guardianName, created: this.now() };
    this.data.links.push(link);
    this.save();
    return { link };
  }

  /* ---------- связи ---------- */
  findLink(ward, guardian) { return this.data.links.find((l) => l.ward === String(ward) && l.guardian === String(guardian)); }
  guardiansOf(wardId) { return this.data.links.filter((l) => l.ward === String(wardId)); }
  wardsOf(guardianId) { return this.data.links.filter((l) => l.guardian === String(guardianId)); }

  /** Удаляет все связи человека (и как подопечного, и как родственника). Возвращает удалённые. */
  unlinkAll(userId) {
    const id = String(userId);
    const removed = this.data.links.filter((l) => l.ward === id || l.guardian === id);
    if (removed.length) {
      this.data.links = this.data.links.filter((l) => l.ward !== id && l.guardian !== id);
      delete this.data.lastNotify[id];
      this.save();
    }
    return removed;
  }

  /* ---------- защита от спама ---------- */
  canNotify(wardId) { const last = this.data.lastNotify[String(wardId)]; return !last || this.now() - last >= NOTIFY_GAP_MS; }
  markNotified(wardId) { this.data.lastNotify[String(wardId)] = this.now(); this.save(); }
}

module.exports = { Store, CODE_TTL_MS, NOTIFY_GAP_MS, MAX_GUARDIANS };

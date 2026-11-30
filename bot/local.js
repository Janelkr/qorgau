'use strict';
/* Бесплатное распознавание прямо на компьютере, без внешних сервисов:
   • записи и голосовые — ffmpeg (перевод в WAV 16 кГц) + whisper.cpp (модель models/ggml-small.bin);
   • скриншоты — Tesseract с русским, казахским и английским (models/tessdata).
   Аудио и картинки никуда не отправляются: временные файлы удаляются сразу после распознавания.
   Установка на macOS: brew install tesseract ffmpeg whisper-cpp — и модели в папку models/ (см. README). */

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MODELS_DIR = path.join(__dirname, '..', 'models');

/** Путь к программе: из настройки, из Homebrew или из PATH. null — не установлена. */
function findBin(names, override) {
  if (override) return fs.existsSync(override) ? override : null;
  const dirs = ['/opt/homebrew/bin', '/usr/local/bin', ...String(process.env.PATH || '').split(path.delimiter)];
  for (const name of names) {
    for (const d of dirs) {
      const p = path.join(d, name);
      try { fs.accessSync(p, fs.constants.X_OK); return p; } catch { /* дальше */ }
    }
  }
  return null;
}

function run(bin, args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { err.message = `${path.basename(bin)}: ${String(stderr || err.message).trim().split('\n').slice(-2).join(' ')}`; return reject(err); }
      resolve(String(stdout));
    });
  });
}

/** Временная папка на одну операцию, удаляется в любом случае. */
async function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qorgau-'));
  try { return await fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function createLocalTranscriber({ whisperBin, ffmpegBin, model = path.join(MODELS_DIR, 'ggml-small.bin'), lang = 'auto', threads = Math.max(2, Math.min(4, os.cpus().length)) } = {}) {
  // Сначала своя сборка под Apple Silicon с Metal (models/whisper.cpp) — в разы быстрее Intel-версии из Homebrew
  const ownBuild = path.join(MODELS_DIR, 'whisper.cpp', 'build', 'bin', 'whisper-cli');
  const whisper = findBin(['whisper-cli', 'whisper-cpp'], whisperBin || (fs.existsSync(ownBuild) ? ownBuild : undefined));
  const ffmpeg = findBin(['ffmpeg'], ffmpegBin);
  if (!whisper || !ffmpeg || !fs.existsSync(model)) return null;
  return async function transcribe(buffer, { filename = 'voice.ogg' } = {}) {
    return withTmp(async (dir) => {
      const input = path.join(dir, 'input' + (path.extname(filename) || '.ogg').toLowerCase());
      const wav = path.join(dir, 'audio.wav');
      fs.writeFileSync(input, buffer);
      await run(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', '900', '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], 120000);
      const out = await run(whisper, ['-m', model, '-f', wav, '-l', lang, '-t', String(threads), '-nt', '-np'], 15 * 60 * 1000);
      return out.split('\n').map((s) => s.trim()).filter((s) => s && !/^\[.*\]$/.test(s)).join(' ').replace(/\s+/g, ' ').trim();
    });
  };
}

const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/bmp': '.bmp', 'image/tiff': '.tif' };

/** Текст Tesseract → строки сообщений: строки внутри одного блока склеиваем (перенос в «пузыре»), мусор вроде «12:45» убираем. */
function tidyOcr(raw) {
  return raw.split(/\n\s*\n/)
    .map((block) => block.split('\n').map((s) => s.trim()).filter(Boolean).join(' '))
    .map((s) => s.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}«"(]+|[^\p{L}\p{N}.!?»")%]+$/gu, '').trim()) // рамки и значки интерфейса по краям
    .filter((s) => (s.match(/\p{L}/gu) || []).length >= 3)
    .join('\n');
}

function createLocalImageReader({ tesseractBin, tessdataDir = path.join(MODELS_DIR, 'tessdata'), langs = 'rus+kaz+eng' } = {}) {
  const tesseract = findBin(['tesseract'], tesseractBin);
  const need = langs.split('+');
  if (!tesseract || !need.every((l) => fs.existsSync(path.join(tessdataDir, `${l}.traineddata`)))) return null;
  return async function readImage(buffer, { mime = 'image/jpeg' } = {}) {
    return withTmp(async (dir) => {
      const input = path.join(dir, 'image' + (IMAGE_EXT[mime] || '.jpg'));
      fs.writeFileSync(input, buffer);
      const out = await run(tesseract, [input, 'stdout', '-l', langs, '--tessdata-dir', tessdataDir, '--psm', '3'], 60000);
      return tidyOcr(out);
    });
  };
}

module.exports = { createLocalTranscriber, createLocalImageReader, tidyOcr, findBin };

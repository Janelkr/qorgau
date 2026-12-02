#!/usr/bin/env bash
# Qorgau: установка бота на сервер Ubuntu (22.04 / 24.04, x86 или ARM) одной командой.
# Ставит Node.js, ffmpeg, Tesseract, собирает whisper.cpp, скачивает модели и запускает бота как службу:
# он сам стартует после перезагрузки сервера и перезапускается при сбое.
#   bash deploy/setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."
APP="$(pwd)"

echo "==> Пакеты"
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates git build-essential cmake ffmpeg tesseract-ocr

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  echo "==> Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y -qq nodejs
fi

echo "==> Модели распознавания"
mkdir -p models/tessdata
for l in rus kaz eng; do
  [ -s "models/tessdata/$l.traineddata" ] || curl -fsSL -o "models/tessdata/$l.traineddata" "https://github.com/tesseract-ocr/tessdata/raw/main/$l.traineddata"
done
[ -s models/ggml-small.bin ] || curl -fL --progress-bar -o models/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin

if [ ! -x models/whisper.cpp/build/bin/whisper-cli ]; then
  echo "==> Сборка whisper.cpp (несколько минут)"
  rm -rf models/whisper.cpp
  git clone -q --depth 1 https://github.com/ggml-org/whisper.cpp.git models/whisper.cpp
  cmake -S models/whisper.cpp -B models/whisper.cpp/build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_SDL2=OFF >/dev/null
  cmake --build models/whisper.cpp/build -j"$(nproc)" --target whisper-cli >/dev/null
fi

if ! grep -qE '^TELEGRAM_BOT_TOKEN=.+' .env 2>/dev/null; then
  [ -f .env ] || cp .env.example .env
  echo "!! Впишите токен бота в $APP/.env (строка TELEGRAM_BOT_TOKEN=) и запустите скрипт ещё раз."
  exit 1
fi

echo "==> Нейросеть E5 (библиотека; модель ~120 МБ скачается при первом запуске бота)"
npm install --no-audit --no-fund --loglevel=error

echo "==> Тесты"
npm test >/dev/null && echo "все тесты прошли"

echo "==> Служба qorgau-bot"
sudo tee /etc/systemd/system/qorgau-bot.service >/dev/null <<UNIT
[Unit]
Description=Qorgau Telegram bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER
WorkingDirectory=$APP
ExecStart=$(command -v node) bot/bot.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now qorgau-bot
sleep 3
sudo journalctl -u qorgau-bot -n 3 --no-pager
echo
echo "Готово. Логи: sudo journalctl -u qorgau-bot -f   Перезапуск: sudo systemctl restart qorgau-bot"

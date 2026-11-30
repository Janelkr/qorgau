# Qorgau на сервере: бот работает без вашего компьютера

Боту нужен компьютер, который включён круглосуточно, — сервер. Бесплатный вариант, которого хватает с запасом (включая распознавание записей и скриншотов): **Oracle Cloud Always Free**.

- 4 ядра ARM и 24 ГБ памяти — бесплатно и без срока.
- При регистрации Oracle просит банковскую карту **только для проверки личности**: деньги не списываются, пока вы сами не перейдёте на платный тариф.

## 1. Создать сервер (≈15 минут, один раз)

1. Зарегистрируйтесь на <https://www.oracle.com/cloud/free/> → **Start for free**. Регион (Home Region) выберите ближайший, например *Germany Central (Frankfurt)*. Поменять его потом нельзя.
2. В консоли: **Create a VM instance**.
   - **Image**: Canonical Ubuntu 24.04.
   - **Shape**: *Ampere* → `VM.Standard.A1.Flex`, 2 OCPU и 12 ГБ памяти (это в пределах бесплатного).
   - **SSH keys**: *Generate a key pair for me* → **Save private key**. Файл сохранится в «Загрузки», например `ssh-key-2026-11-27.key`.
3. **Create**. Через пару минут появится **Public IP address** — запишите его.

> Если Oracle пишет *Out of capacity* — попробуйте через час или выберите 1 OCPU и 6 ГБ.

## 2. Перенести бота на сервер (≈10 минут)

В Терминале на Mac (подставьте свой IP и имя файла ключа):

```bash
chmod 600 ~/Downloads/ssh-key-*.key
```

```bash
rsync -az --exclude models --exclude node_modules --exclude .DS_Store -e "ssh -i $(ls ~/Downloads/ssh-key-*.key | head -1)" ~/Desktop/qorgau-v13-telegram/ ubuntu@IP_СЕРВЕРА:qorgau/
```

Переносятся код, файл `.env` с токеном и папка `data/` (связи с родственниками). Модели сервер скачает сам.

## 3. Остановить бота на Mac и запустить на сервере

Один токен — один работающий бот: если запустить два, Telegram будет отдавать сообщения то одному, то другому. Сначала остановите бота на Mac (закройте сессию Claude или нажмите `Ctrl + C`, если запускали в Терминале), потом:

```bash
ssh -i $(ls ~/Downloads/ssh-key-*.key | head -1) ubuntu@IP_СЕРВЕРА 'bash qorgau/deploy/setup.sh'
```

Скрипт поставит всё нужное, соберёт распознавание речи, проверит тесты и запустит бота как службу. Занимает 5–10 минут. В конце появится строка `"event":"started"`.

## Полезные команды (на сервере)

| Что | Команда |
|---|---|
| Смотреть логи | `sudo journalctl -u qorgau-bot -f` |
| Перезапустить | `sudo systemctl restart qorgau-bot` |
| Остановить | `sudo systemctl stop qorgau-bot` |

## Обновить бота после изменений

Снова выполните команду `rsync` из шага 2, затем:

```bash
ssh -i $(ls ~/Downloads/ssh-key-*.key | head -1) ubuntu@IP_СЕРВЕРА 'sudo systemctl restart qorgau-bot'
```

# FEP Music 0.7.0 · Self-hosted

Полная серверная версия FEP Music: Node.js API, SQLite, загрузки MP3, модерация, веб-плеер и Android-клиент в одном пакете. Работает на **Node.js 21+**, в том числе на Play2Go CODING-2 с Node 21.

## Быстрый старт

```bash
npm install --omit=dev
node index.js --local
```

Открой `http://127.0.0.1:3000`. Локальная база и аудио создаются в `data-local/`.

## Продакшен

Нужны:

- публичный HTTPS-адрес (`PUBLIC_ORIGIN`);
- TLS-сертификат и ключ для этого домена либо доверенный прокси с `TRUST_CADDY=1` и `PROXY_KEY`;
- Node.js 21+ и запуск `index.js` (например, `node --max-old-space-size=64 --max-semi-space-size=3 index.js`);
- права на запись в `data/` (база `fep.sqlite` и аудио).

Для Play2Go подготовлен `play2go.json`; подробная инструкция — в [START-RU.md](START-RU.md). Без HTTPS сервер намеренно отвечает только на `/api/health` и не открывает вход/загрузки.

## Что внутри

```text
index.js           точка входа и диагностический режим
server/            API, SQLite-хранилище, загрузки, модерация, комнаты
public/            веб-плеер 0.7.0 и APK
android/           исходники Android-приложения
deploy/            вспомогательные скрипты
test/              тесты
play2go.json       конфигурация Play2Go
.env.example       пример PUBLIC_ORIGIN и TLS
```

## Зависимости

Единственная npm-зависимость — `node-sqlite3-wasm` (WebAssembly, без нативной сборки). Она ставится командой `npm install` и позволяет работать на Node 21, где нет встроенного `node:sqlite`.

## Лицензия

Лицензия проекта FEP Music не указана. Материалы FEP mods — см. корневой README.

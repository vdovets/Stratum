# Локальный ИИ на сервере: Ollama (16.12.2026)

## Что сделано
- На сервере (Ollama на 172.20.0.1:11434) уже была модель `bge-m3` (эмбеддинги, поиск памяти).
- По решению владельца скачана и проверена генеративная модель `qwen2.5:1.5b-instruct` (~986 МБ):
  `curl -X POST http://172.20.0.1:11434/api/pull -d '{"name":"qwen2.5:1.5b-instruct"}'`.
- Ресурсы до запуска: 11 GiB RAM (свободно 5,9), 6 CPU, 94 GB диска; лимит контейнера ollama 3 GiB,
  после загрузки занято ~1,32 GiB (bge-m3 + qwen). Сервер не деградировал.
- Проверка: русский ответ на вопрос про RAM получен за **21,3 с** (CPU, 120 токенов) — годится для микрозадач
  (диагноз/саммари), не для интерактива.
- Добавлен helper `scripts/local-ai.mjs` (Ollama /api/chat, `--file`, `--out`, `--model`, таймаут 180 с) +
  тест `scripts/local-ai.test.mjs`; в `docs/recon/loop/PROMPT.md` добавлен шаг: собрать факты скриптом
  `scripts/portal-loop-facts.sh`, затем черновик диагноза — `node scripts/local-ai.mjs --file /tmp/portal-loop-facts-<дата>.md --out /tmp/portal-loop-diagnosis-<дата>.md`;
  финальный диагноз/решения — за сессией.

## Как проверить
- `curl -s http://172.20.0.1:11434/api/tags` — в списке `bge-m3:latest` и `qwen2.5:1.5b-instruct:latest`.
- `node scripts/local-ai.mjs "короткий вопрос"` — ответ по-русски за ~20 с.

## Откат
- `curl -X DELETE http://172.20.0.1:11434/api/delete -d '{"name":"qwen2.5:1.5b-instruct"}'`; helper необязателен.

## Статья
- Тема в `journal/topics-backlog.md` №92 «Локальный ИИ на сервере: Ollama, qwen2.5 и bge-m3» — ждёт выпуска.

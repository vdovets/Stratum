# Changelog

## 0.4.0 — 2026-12-24

- E6.10: голос → черновик заметки. Кнопка «Голос» записывает аудио в браузере и отправляет его только на локальный маршрут `/api/stratum-notes/transcribe`; host-половина пересылает аудио локальному STT (`STT_URL`, по умолчанию `http://stt:9000/asr?language=ru&output=json`) и возвращает текст. Текст попадает в поле комментария как черновик — заметка сохраняется только явным нажатием владельца. Заметки и цитаты по-прежнему не покидают браузер.

## 0.3.0 — 2026-12-23

- Заметки и кандидаты: чтение-изменение-запись всего массива сериализуется через `navigator.locks` (fallback — очередь операций вкладки), чтобы две вкладки не теряли сохранения/удаления; тест конкурентных `mutateNotes`.

## 0.2.2 — 2026-12-21

- Синхронизация заголовка с package.json (проверка plugin-versions).

## 0.2.0 — 2026-12-15

- E6.9: a note can be explicitly turned into a memory candidate; it starts in
  quarantine and only a manual owner action promotes it; reject/delete; Markdown
  export with redaction and HTML/Markdown escaping; nothing becomes a rule.
- Anchor uses DSH's real `data-chat-flow-key`/`data-chat-flow-kind` markers
  (`data-chat-node-key`/`data-message-id` fallback).

## 0.1.0 — 2026-12-14

- First small piece of E6.6: save a selected quote as a local session note.

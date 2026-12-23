# Changelog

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

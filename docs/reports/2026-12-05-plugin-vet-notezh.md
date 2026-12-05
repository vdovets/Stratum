# Отчёт автору `dsh-plugin-vetting`: `plugin_vet` падает на своей схеме

**Дата:** 2026-12-05
**Где:** `github.com/truelove-dreamer/dsh-plugin-vetting/issues`
**Версия пакета:** 0.5.6 (последняя в npm, `dist-tags.latest`, опубликована 2026-08-16)
**Окружение воспроизведения:** DeepSeek Harness `0.2.2-rc.5`, Node `v24.22.3`,
Debian 12 (bookworm), x86_64, установка штатным `plugin_manager`.

## Что происходит

`plugin_vet` без аргументов возвращает не отчёт, а ошибку валидации:

```
tool "plugin_vet" returned invalid output:
"value.packages[0].findings[0].noteZh" is not a declared property
(additionalProperties: false); … findings[10].noteZh …
```

То есть инструмент не отдаёт вообще ничего: ни вердиктов, ни покрытия, ни
поверхности. 12 нарушений — по одному на каждое найденное замечание.
поверхности. 11 нарушений в прогоне на этой машине — по одному на каждое
найденное замечание; число зависит от того, что нашлось в профиле.
## Причина (подтверждена по исходникам 0.5.6)

- `lib/scan.js` кладёт в замечание `noteZh: rule.noteZh`;
- `lib/scan.js:254` (`findings`) и `lib/scan.js:255` (`sloppyFindings`)
  пересобирают объект через `...rest`, то есть `noteZh` остаётся;
- `lib/index.js` (output schema инструмента) объявляет у замечаний только
  `id`, `file`, `line`, `note`, `weight` при `additionalProperties: false`
  (строки 238–248 — `findings`, 251–261 — `sloppyFindings`).

Расхождение «что рендерим» и «что объявили» — то же, что было с `allowlisted`
(issue #4 / PR #5). Тесты пакета зелёные, потому что ни один не связывает
рендер результата с объявленной схемой.

## Что уже открыто у автора

- **#7** (кит.) — тот же дефект, воспроизведение на другой машине, без фикса.
- **#8** (PR, англ.) — объявляет `noteZh` в `findings[]` и `sloppyFindings[]`
  и добавляет `test/output-schema.test.mjs`, который требует объявлять все поля,
  используемые в `renderPackage`. Это правильный фикс: он закрывает и текущую
  ошибку, и класс ошибок.

## Чего просим

1. Влить #8 (или эквивалент) и выпустить **0.5.7**: `0.5.6` — последняя версия,
   обновлением дефект не лечится.
2. После выпуска — прогон: `plugin_vet` без аргументов должен вернуть
   `{ scanned, packages, summary }`, а не `invalid output`.
3. По желанию: проверка «схема против рендера» в CI, чтобы это не повторялось
   (в #8 она уже есть в виде теста).

## Как проверяли

```
plugin_vet()                          # → returned invalid output (11 noteZh)
grep -n noteZh lib/scan.js             # 0.5.6 кладёт поле в замечание
sed -n '240,260p' lib/scan.js          # …и не вырезает его в ...rest
grep -n additionalProperties lib/index.js   # схема не объявляет его
curl -s https://registry.npmjs.org/dsh-plugin-vetting   # dist-tags.latest = 0.5.6
```

Пока версии 0.5.7 нет, в Stratum работает обходной путь — свой статический скан
`scripts/plugin-audit.mjs` плюс `scripts/check-secrets.sh` перед коммитом
(`docs/dsh-plugins.md`).

## Статус отправки (2026-12-05, сессия «Развитие DSH 3»)
**Отправлено 2026-12-05 21:47 МСК:**
<https://github.com/truelove-dreamer/dsh-plugin-vetting/pull/8#issuecomment-7443424776>
(HTTP 201). Способ — вариант 1: отдельный классический токен с одной областью
`public_repo`, заведённый через
`bash scripts/gh-token-set.sh /workspace/secrets/gh-report-token`, использованный
только для этой отправки и сразу удалённый. Рабочий `secrets/gh-token`
(fine-grained, только `vdovets/Stratum`) не менялся.

Почему первый заход не прошёл: fine-grained токен действует **только внутри
выбранных репозиториев** (у нас был выбран один — `vdovets/Stratum`), поэтому
права `Issues: write` к чужому публичному репозиторию не применялись: чтение
шло (GET 200), запись — нет (`403 Resource not accessible by personal access
token`). Добавить чужой репозиторий в fine-grained токен нельзя — в списке
только те, где владелец collaborator.

Осталось дождаться выпуска `0.5.7` у автора и проверить `plugin_vet` после
обновления (тогда же — `PL-08` в реестре станет ✅).

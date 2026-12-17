# Динамическая рамка «Бюджет сессии» (17.12.2026)

Основание: замечание владельца (рамка не влезала/обрезала статистику, нужно видеть
«попадание в кеш»); PR #970
(https://github.com/vdovets/Stratum/pull/970, merge `143d8d45`).

## Что сделано

- `@stratum/session-handoff` 0.2.3: `client.js` — рамка получила
  `height:auto`, `maxHeight:none`, `overflow:visible`, `boxSizing:border-box`,
  перенос строк (`whiteSpace:normal`, `overflowWrap:anywhere`), а также CSS
  `[data-composer-dock] { flex-wrap:wrap; align-items:flex-start; height:auto }`
  и `flex:1 1 100%` для самой рамки — она растёт по длине текста и не сжимает
  встроенную статистику/ContextMeter.
- Текст рамки: `Контекст X% (... ) · попадание в кеш Y% · экономия ≈ ... ток./шаг,
  за 5 шагов ≈ ...`; добавлен `title` с порогами.
- Установлено в `plugins-live` (бэкап `20261217-tweaks-handoff-023`), DSH перезапущен
  (verify OK, сессия продолжена автоматически).

## Проверка

- Бандл `@stratum/session-handoff` в boot-графе: HTTP 200, содержит строки
  «попадание в кеш» и `[data-composer-dock]`.
- `/api/stratum-session-handoff/state?session=session-44fa6bd3-2af3-43be-87d5-c6153a5f75de`:
  `ok=true`, `contextPct=39.8`, `cachePct=99.9`, `pressure=417776`, `reminder=true`.
- **Перезагрузите страницу**, чтобы увидеть новую рамку (клиентский бандл).

## Как это работает (ответ на вопрос про 100%)

- Кружок внизу — встроенный ContextMeter DSH (заполнение контекста), не триггер
  перехода. Автоперехода по достижении 100% **нет**.
- Подсказка появляется по порогам: контекст ≥65%, или ≥25 запросов при давлении
  ≥80k, или экономия ≥60k токенов на шаг. Переход выполняется **только по кнопке**
  «Сделать handoff и перейти» — система сама новую сессию не открывает.

## Откат

```bash
bash scripts/dsh-install-plugins.sh --rollback 20261217-tweaks-handoff-023 dsh-session-handoff
# затем рестарт DSH и перезагрузка страницы
```

# Windows-десктоп: грабли, на которые мы уже наступали

Короткая память для тех, кто ставит что-то на ноутбук владельца (dgs, плагины,
мост). Все пункты — из живых прогонов 14.12, а не из общих соображений.

## Инструкция проверяется до отправки

Правило: **прежде чем дать человеку строку, проверь её на его ОС и оболочке.**
В этот раз четыре переделки случились только потому, что вопрос «какая ОС и
какая оболочка» был задан поздно:

| Что дали | Что оказалось | Цена |
|---|---|---|
| строка для Linux (`sudo apt-get`, `/dev/null`) | `cmd.exe` на Windows | один прогон владельца впустую |
| `cmd`-вариант | нужен PowerShell | второй прогон |
| длинная PowerShell-строка | нет `dsh` в PATH у настольной сборки | третья развилка |

## `.ps1` без BOM не читается

Windows PowerShell 5.1 разбирает файл без BOM как ANSI: русский текст
превращается в `P°C|PЄP°`, и парсер падает на первом же литерале — при этом файл
выглядит целым. Симптом в консоли: `Unexpected token …` и `The hash literal was
incomplete`.

- наши `.ps1` хранятся **с UTF-8 BOM** (`infra/laptop-bridge/laptop/bridge.ps1`,
  `scripts/windows-plugins.ps1`);
- сторож — тест в `scripts/windows-plugins.test.mjs`;
- правка «сохранить как UTF-8» без BOM возвращает поломку.

## У настольной сборки нет консольного `dsh`

Приложение живёт в `C:\Users\<вы>\AppData\Local\Programs\DeepSeek Harness` и
команду `dsh` в PATH не кладёт: `Get-Command dsh` пусто, `%APPDATA%\npm` пуст.
Поэтому плагины ставит **сам dgs** через свой менеджер (сессия приложения), а не
скрипт. Подробнее — [dgs-clean-install.md](dgs-clean-install.md).

## `icacls` и русские имена групп

`icacls … /grant "Administrators:F"` на локализованной Windows падает:
`No mapping between account names and security IDs`. Решение — SID-ы:
`/grant '*S-1-5-32-544:F'` (администраторы) и `/grant '*S-1-5-18:F'` (система).

## Отсутствие компонентов без Windows Update

`Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0` отвечает
`The source files could not be found`, если Windows Update недоступен. Тогда —
ZIP-релиз Microsoft (`PowerShell/Win32-OpenSSH`) и его `install-sshd.ps1`;
команда в [infra/laptop-bridge/README.md](../infra/laptop-bridge/README.md).

## Не ставить второй DSH через Ollama Apps

14.12 владелец случайно поставил DSH из каталога Ollama («Apps → DeepSeek Harness»,
`ollama launch dsh`). Установка ругнулась честно: пакету `@deepseek-ai/dsh@0.2.2-rc.5`
нужен **node ≥ 24.9.0**, а был `v22.22.3` (`EBADENGINE`).

Почему это лишнее:

- dgs уже стоит как приложение и авторизован — второй DSH на той же машине ничего не
  добавляет;
- мост от него не зависит: сенсор Perplexity — это `pwm serve-mcp`, а не DSH;
- риск конфликта: второй DSH со своим профилем может поднять ещё один демон MCP и
  занять `127.0.0.1:8000`, который слушает наш сенсор;
- места на диске прибавит, пользы нет.

Решение: такой установкой не пользуемся. Если хочется терминальный DSH — ставить
осознанно и с node ≥ 24.9.0, отдельной задачей.

## Переносы и кодировка в git

Если правишь `.ps1` скриптом, читай файл как буфер и **дописывай BOM обратно**:
`Buffer.concat([BOM, Buffer.from(text, 'utf8')])`. Иначе тест на BOM упадёт — и
это правильно.

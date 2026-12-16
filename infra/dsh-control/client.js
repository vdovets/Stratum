/**
 * Client half of the control bundle. Three things in the browser:
 * - the approval explainer inside `conversation.approval.detail` (plain-language
 *   breakdown of the pending request);
 * - the permission banner in `conversation.composer.dock`;
 * - the dispatcher panel in `conversation.session.header.actions`: «в фоне: N»
 *   with live subagents and live background jobs, a drill-down per row and a
 *   stop on every live row.
 *
 * Pure presentation plus thin business faces handed to the slots: the panel
 * owns no transport of its own and reads only the shipped `jobs` and `sessions`
 * client services, so it cannot drift away from what the agent is doing.
 */
window.__ModuleLoader__.load({
  id: '@stratum/control',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    // Панель — поповер шапки: шапка клипает overflow, поэтому тело рисуем порталом.
    // Без `react-dom` (другая сборка веба) панель просто останется абсолютной.
    let createPortal
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    const RISK_COLOR = { high: '#b45309', medium: '#a16207', low: '#15803d' }
    const RISK_LABEL = { high: 'высокий', medium: 'средний', low: 'низкий' }

    const MODE_LEGEND = {
      'read-only': 'менять файлы нельзя вообще',
      'workspace-write': 'запись только внутри рабочей папки (/workspace)',
      'danger-full-access': 'можно менять что угодно в контейнере, включая файлы вне /workspace',
    }

    // <command-dictionary:start>
    const DICT = {
  "version": 1,
  "note": "Единственный источник пояснений к командам: его читает окно одобрения @stratum/control (client.js) и глоссарий школы ai-school.offlinenet.io. Меняйте здесь и запускайте node scripts/sync-command-dictionary.mjs.",
  "operators": {
    "|": {
      "title": "конвейер",
      "text": "Передаёт вывод левой команды на вход правой."
    },
    ">": {
      "title": "перезапись в файл",
      "text": "Создаёт файл или полностью заменяет его содержимое выводом команды."
    },
    ">>": {
      "title": "дописать в файл",
      "text": "Добавляет вывод в конец файла."
    },
    "2>": {
      "title": "поток ошибок",
      "text": "Перенаправляет сообщения об ошибках (дескриптор 2)."
    },
    "2>>": {
      "title": "поток ошибок",
      "text": "Дописывает сообщения об ошибках в файл."
    },
    "2>&1": {
      "title": "объединить потоки",
      "text": "Отправляет ошибки туда же, куда обычный вывод."
    },
    "&>": {
      "title": "оба потока в файл",
      "text": "Пишет и обычный вывод, и ошибки в один файл."
    },
    "&>>": {
      "title": "оба потока в файл",
      "text": "Дописывает и обычный вывод, и ошибки в один файл."
    },
    "&&": {
      "title": "при успехе",
      "text": "Выполнить следующее только если предыдущее завершилось успешно."
    },
    "||": {
      "title": "при ошибке",
      "text": "Выполнить следующее только если предыдущее завершилось с ошибкой."
    },
    ";": {
      "title": "последовательно",
      "text": "Выполнить следующее независимо от результата предыдущего."
    }
  },
  "commands": {
    "sed": {
      "title": "потоковый редактор",
      "text": "Читает текст и печатает или меняет строки по правилу. Без -i файл не меняет.",
      "action": "read",
      "flags": {
        "-n": "Не печатать все строки по умолчанию — только то, что попросили (например, p).",
        "-i": "Править файл на месте (изменяет файл; без резервной копии).",
        "-e": "Добавить ещё одно правило обработки."
      },
      "argPatterns": [
        {
          "re": "^\\d+(,\\d+)?p$",
          "text": "Вывести строки: p = print (например, 327,420p — строки 327–420)."
        },
        {
          "re": "^s([/|#].*)$",
          "text": "Замена текста по шаблону s/что/на что/."
        }
      ]
    },
    "head": {
      "title": "начало потока",
      "text": "Показывает первые строки файла или вывода.",
      "action": "read",
      "flags": {
        "-n": "Сколько строк показать (например, -n 20).",
        "-c": "Сколько байт показать."
      },
      "argPatterns": [
        {
          "re": "^-\\d+$",
          "text": "Короткая запись: показать первые N строк (head -100 = первые 100 строк)."
        },
        {
          "re": "^\\d+$",
          "text": "Сколько строк показать."
        }
      ]
    },
    "tail": {
      "title": "конец потока",
      "text": "Показывает последние строки файла или вывода.",
      "action": "read",
      "flags": {
        "-n": "Сколько строк показать.",
        "-f": "Следить за файлом и дописывать новые строки (не завершается сам).",
        "-F": "Как -f, но переоткрывать файл после прокрутки."
      }
    },
    "cat": {
      "title": "показать содержимое",
      "text": "Выводит содержимое файла целиком в поток вывода.",
      "action": "read",
      "flags": {
        "-n": "Пронумеровать строки.",
        "-A": "Показать невидимые символы (концы строк, табуляцию)."
      }
    },
    "grep": {
      "title": "поиск по тексту",
      "text": "Ищет строки, совпадающие с шаблоном, и печатает их.",
      "action": "read",
      "flags": {
        "-r": "Искать по папке рекурсивно.",
        "-R": "Искать по папке рекурсивно, с переходом по ссылкам.",
        "-n": "Показывать номер строки.",
        "-i": "Не учитывать регистр.",
        "-v": "Показывать строки, которые НЕ совпадают.",
        "-l": "Показывать только имена подходящих файлов.",
        "-E": "Расширенное регулярное выражение.",
        "-F": "Искать как обычную строку, без регулярных выражений.",
        "-A": "Показать N строк после совпадения.",
        "-B": "Показать N строк до совпадения.",
        "-C": "Показать N строк вокруг совпадения."
      }
    },
    "find": {
      "title": "поиск файлов",
      "text": "Обходит папки и печатает подходящие файлы; может выполнять действия.",
      "action": "read",
      "flags": {
        "-name": "Имя файла по шаблону.",
        "-iname": "Имя без учёта регистра.",
        "-type": "Тип: f — файл, d — папка.",
        "-maxdepth": "Не глубже N уровней.",
        "-mtime": "Когда менялся файл (в днях).",
        "-delete": "УДАЛИТЬ найденные файлы (изменяет данные!).",
        "-exec": "Выполнить команду для каждого найденного файла."
      }
    },
    "ls": {
      "title": "список файлов",
      "text": "Показывает содержимое папки.",
      "action": "read",
      "flags": {
        "-l": "Подробно: права, размер, дата.",
        "-a": "Показать скрытые файлы (начинаются с точки).",
        "-h": "Размеры в удобных единицах.",
        "-t": "Сортировать по времени изменения.",
        "-R": "Показать вложенные папки рекурсивно."
      }
    },
    "cd": {
      "title": "перейти в папку",
      "text": "Меняет текущую папку для этой команды/сессии.",
      "action": "read"
    },
    "pwd": {
      "title": "текущая папка",
      "text": "Печатает путь к текущей папке.",
      "action": "read"
    },
    "echo": {
      "title": "напечатать текст",
      "text": "Выводит строку в поток вывода.",
      "action": "read",
      "flags": {
        "-n": "Не добавлять перевод строки.",
        "-e": "Понимать спецпоследовательности вроде \\n."
      }
    },
    "printf": {
      "title": "напечатать по формату",
      "text": "Выводит текст по шаблону формата.",
      "action": "read"
    },
    "wc": {
      "title": "посчитать",
      "text": "Считает строки, слова или байты.",
      "action": "read",
      "flags": {
        "-l": "Только строки.",
        "-w": "Только слова.",
        "-c": "Только байты."
      }
    },
    "sort": {
      "title": "сортировать",
      "text": "Сортирует строки по алфавиту или числам.",
      "action": "read",
      "flags": {
        "-n": "По числам.",
        "-r": "В обратном порядке.",
        "-u": "Убрать повторы.",
        "-k": "Сортировать по N-му полю."
      }
    },
    "uniq": {
      "title": "убрать повторы",
      "text": "Убирает соседние одинаковые строки.",
      "action": "read",
      "flags": {
        "-c": "Показывать количество повторов.",
        "-u": "Только уникальные."
      }
    },
    "cut": {
      "title": "взять колонки",
      "text": "Вырезает поля из строк.",
      "action": "read",
      "flags": {
        "-d": "Разделитель полей.",
        "-f": "Номера полей."
      }
    },
    "awk": {
      "title": "обработка текста",
      "text": "Мини-язык обработки строк; по умолчанию только печатает.",
      "action": "read",
      "flags": {
        "-F": "Разделитель полей.",
        "-v": "Задать переменную."
      },
      "argPatterns": [
        {
          "re": "^\\{.*\\}$",
          "text": "Программа awk: что сделать с каждой строкой."
        }
      ]
    },
    "tr": {
      "title": "замена символов",
      "text": "Меняет или удаляет символы в потоке.",
      "action": "read",
      "flags": {
        "-d": "Удалить указанные символы.",
        "-s": "Сжать повторы."
      }
    },
    "jq": {
      "title": "разбор JSON",
      "text": "Читает JSON и печатает/преобразует его по фильтру.",
      "action": "read",
      "flags": {
        "-r": "Печатать строки без кавычек.",
        "-c": "Компактный вывод."
      }
    },
    "diff": {
      "title": "сравнить файлы",
      "text": "Показывает различия между файлами.",
      "action": "read",
      "flags": {
        "-u": "Удобный формат с контекстом."
      }
    },
    "stat": {
      "title": "свойства файла",
      "text": "Показывает размер, права и даты файла.",
      "action": "read"
    },
    "file": {
      "title": "тип файла",
      "text": "Определяет тип содержимого файла.",
      "action": "read"
    },
    "tree": {
      "title": "дерево папок",
      "text": "Показывает структуру папок деревом.",
      "action": "read",
      "flags": {
        "-L": "Глубина дерева.",
        "-a": "Показать скрытые файлы."
      }
    },
    "du": {
      "title": "размер папок",
      "text": "Считает, сколько места занимают файлы.",
      "action": "read",
      "flags": {
        "-h": "В удобных единицах.",
        "-s": "Только итог.",
        "-d": "Глубина."
      }
    },
    "df": {
      "title": "свободное место",
      "text": "Показывает свободное место на дисках.",
      "action": "read",
      "flags": {
        "-h": "В удобных единицах.",
        "-T": "Показать тип файловой системы."
      }
    },
    "ps": {
      "title": "процессы",
      "text": "Показывает запущенные процессы.",
      "action": "read",
      "flags": {
        "-e": "Все процессы.",
        "-f": "Подробный формат.",
        "-u": "Процессы пользователя."
      },
      "argPatterns": [
        {
          "re": "^aux$",
          "text": "Классический формат: все процессы с пользователем и CPU."
        }
      ]
    },
    "top": {
      "title": "монитор процессов",
      "text": "Показывает нагрузку и процессы в реальном времени.",
      "action": "read",
      "flags": {
        "-b": "Пакетный режим (без экрана).",
        "-n": "Сколько обновлений сделать.",
        "-p": "Только указанные PID."
      }
    },
    "kill": {
      "title": "остановить процесс",
      "text": "Посылает сигнал процессу (по умолчанию — завершить).",
      "action": "write",
      "flags": {
        "-9": "Жёстко убить процесс (SIGKILL).",
        "-15": "Мягко завершить (SIGTERM).",
        "-TERM": "Мягко завершить."
      }
    },
    "journalctl": {
      "title": "журнал системы",
      "text": "Читает системный журнал служб и ядра.",
      "action": "read",
      "flags": {
        "-u": "Журнал одной службы.",
        "-n": "Последние N строк.",
        "-f": "Следить за новыми записями.",
        "-p": "Фильтр по важности.",
        "-b": "Журнал текущей загрузки.",
        "-xe": "С подробностями и без обрезки."
      }
    },
    "rm": {
      "title": "удалить",
      "text": "Удаляет файлы или папки. Это НЕОБРАТИМО, корзины нет.",
      "action": "write",
      "flags": {
        "-r": "Рекурсивно: удалить папку со всем содержимым.",
        "-R": "То же, что -r.",
        "-f": "Не спрашивать подтверждения и не ругаться на отсутствие.",
        "-i": "Спрашивать перед каждым удалением."
      }
    },
    "mv": {
      "title": "переместить/переименовать",
      "text": "Переносит или переименовывает файлы.",
      "action": "write",
      "flags": {
        "-f": "Перезаписать без вопросов.",
        "-i": "Спрашивать перед перезаписью.",
        "-n": "Не перезаписывать существующие.",
        "-u": "Только если исходный новее."
      }
    },
    "cp": {
      "title": "копировать",
      "text": "Копирует файлы или папки.",
      "action": "write",
      "flags": {
        "-r": "Копировать папку рекурсивно.",
        "-R": "То же, что -r.",
        "-a": "Копировать с правами и датами.",
        "-f": "Перезаписать без вопросов.",
        "-i": "Спрашивать перед перезаписью.",
        "-n": "Не перезаписывать.",
        "-u": "Только если исходный новее.",
        "-v": "Показывать, что копируется."
      }
    },
    "mkdir": {
      "title": "создать папку",
      "text": "Создаёт каталог.",
      "action": "write",
      "flags": {
        "-p": "Создать и родительские папки, не ругаться на существующие.",
        "-v": "Показывать созданные папки."
      }
    },
    "touch": {
      "title": "создать/обновить файл",
      "text": "Создаёт пустой файл или обновляет его время изменения.",
      "action": "write",
      "flags": {
        "-a": "Менять только время доступа.",
        "-c": "Не создавать файл.",
        "-m": "Менять только время изменения."
      }
    },
    "chmod": {
      "title": "права файла",
      "text": "Меняет права доступа (чтение/запись/исполнение).",
      "action": "write",
      "flags": {
        "-R": "Рекурсивно для папки."
      },
      "argPatterns": [
        {
          "re": "^[0-7]{3,4}$",
          "text": "Права в цифрах, например 644 или 755."
        },
        {
          "re": "^[+-=][rwxXstugo]+$",
          "text": "Права буквами, например +x — сделать исполняемым."
        }
      ]
    },
    "chown": {
      "title": "владелец файла",
      "text": "Меняет владельца или группу файла.",
      "action": "write",
      "flags": {
        "-R": "Рекурсивно для папки."
      }
    },
    "ln": {
      "title": "ссылка на файл",
      "text": "Создаёт жёсткую или символическую ссылку.",
      "action": "write",
      "flags": {
        "-s": "Символическая ссылка.",
        "-f": "Перезаписать существующую ссылку."
      }
    },
    "tee": {
      "title": "вывод в файл и на экран",
      "text": "Пишет поток в файл и одновременно показывает его.",
      "action": "write",
      "flags": {
        "-a": "Дописывать в конец файла."
      }
    },
    "tar": {
      "title": "архив",
      "text": "Упаковывает или распаковывает архивы.",
      "action": "write",
      "flags": {
        "-c": "Создать архив.",
        "-x": "Распаковать.",
        "-t": "Только показать содержимое.",
        "-z": "Сжатие gzip.",
        "-f": "Имя файла архива.",
        "-v": "Показывать имена файлов."
      }
    },
    "curl": {
      "title": "HTTP-запрос",
      "text": "Загружает URL или отправляет данные по сети.",
      "action": "network",
      "flags": {
        "-s": "Тихий режим (без прогресса).",
        "-S": "Показывать ошибки в тихом режиме.",
        "-L": "Следовать перенаправлениям.",
        "-o": "Сохранить ответ в файл.",
        "-O": "Сохранить ответ под именем из URL.",
        "-H": "Добавить заголовок запроса.",
        "-X": "Метод запроса.",
        "-d": "Отправить данные в теле запроса.",
        "-I": "Только заголовки ответа.",
        "-v": "Подробный вывод.",
        "-k": "Не проверять TLS-сертификат."
      }
    },
    "wget": {
      "title": "скачать файл",
      "text": "Загружает файл по URL.",
      "action": "network",
      "flags": {
        "-q": "Тихий режим.",
        "-O": "Сохранить под указанным именем.",
        "-P": "Папка для сохранения.",
        "-c": "Продолжить прерванную загрузку."
      }
    },
    "ssh": {
      "title": "удалённый вход",
      "text": "Подключается к другому серверу по SSH.",
      "action": "network",
      "flags": {
        "-p": "Порт SSH.",
        "-i": "Файл ключа.",
        "-L": "Проброс локального порта.",
        "-R": "Проброс удалённого порта.",
        "-N": "Только пробросы, без команды.",
        "-v": "Подробный вывод."
      }
    },
    "scp": {
      "title": "копирование по SSH",
      "text": "Копирует файлы между машинами по сети.",
      "action": "network",
      "flags": {
        "-r": "Копировать папку.",
        "-P": "Порт SSH.",
        "-i": "Файл ключа."
      }
    },
    "rsync": {
      "title": "синхронизация файлов",
      "text": "Копирует и синхронизирует файлы, в том числе по сети.",
      "action": "network",
      "flags": {
        "-a": "Права, даты, рекурсивно.",
        "-v": "Подробно.",
        "-n": "Пробный прогон без изменений.",
        "--delete": "Удалять лишние файлы в назначении (осторожно!)."
      }
    },
    "nc": {
      "title": "сетевое соединение",
      "text": "Открывает TCP/UDP-соединение или ждёт его.",
      "action": "network",
      "flags": {
        "-z": "Только проверить порт.",
        "-v": "Подробно.",
        "-l": "Слушать порт."
      }
    },
    "docker": {
      "title": "контейнеры Docker",
      "text": "Управляет контейнерами, образами и стеками.",
      "action": "mixed",
      "flags": {
        "-it": "Интерактивно с терминалом.",
        "-d": "В фоне.",
        "--rm": "Удалить контейнер после завершения."
      },
      "subcommands": {
        "ps": {
          "title": "список контейнеров",
          "text": "Показывает контейнеры (ничего не меняет).",
          "action": "read"
        },
        "images": {
          "title": "список образов",
          "text": "Показывает локальные образы (ничего не меняет).",
          "action": "read"
        },
        "logs": {
          "title": "логи контейнера",
          "text": "Показывает вывод контейнера (ничего не меняет).",
          "action": "read"
        },
        "inspect": {
          "title": "сведения о контейнере",
          "text": "Показывает настройки и состояние (ничего не меняет).",
          "action": "read"
        },
        "version": {
          "title": "версия Docker",
          "text": "Показывает версию (ничего не меняет).",
          "action": "read"
        },
        "info": {
          "title": "сведения о Docker",
          "text": "Показывает состояние движка (ничего не меняет).",
          "action": "read"
        },
        "run": {
          "title": "запуск контейнера",
          "text": "Создаёт и запускает контейнер.",
          "action": "write"
        },
        "exec": {
          "title": "команда в контейнере",
          "text": "Выполняет команду внутри работающего контейнера.",
          "action": "write"
        },
        "start": {
          "title": "запустить контейнер",
          "text": "Запускает существующий контейнер.",
          "action": "write"
        },
        "stop": {
          "title": "остановить контейнер",
          "text": "Останавливает контейнер.",
          "action": "write"
        },
        "restart": {
          "title": "перезапустить контейнер",
          "text": "Перезапускает контейнер.",
          "action": "write"
        },
        "rm": {
          "title": "удалить контейнер",
          "text": "Удаляет контейнер (данные контейнера могут пропасть).",
          "action": "write"
        },
        "rmi": {
          "title": "удалить образ",
          "text": "Удаляет образ.",
          "action": "write"
        },
        "pull": {
          "title": "скачать образ",
          "text": "Скачивает образ из реестра.",
          "action": "network"
        },
        "compose": {
          "title": "Docker Compose",
          "text": "Управляет стеком из compose-файла.",
          "action": "mixed"
        }
      },
      "composeSubcommands": {
        "ps": {
          "title": "сервисы стека",
          "text": "Показывает сервисы (ничего не меняет).",
          "action": "read"
        },
        "logs": {
          "title": "логи стека",
          "text": "Показывает логи сервисов (ничего не меняет).",
          "action": "read"
        },
        "config": {
          "title": "проверка compose-файла",
          "text": "Показывает итоговый конфиг (ничего не меняет).",
          "action": "read"
        },
        "up": {
          "title": "поднять стек",
          "text": "Создаёт/пересоздаёт и запускает контейнеры.",
          "action": "write"
        },
        "down": {
          "title": "остановить стек",
          "text": "Останавливает и удаляет контейнеры стека.",
          "action": "write"
        },
        "restart": {
          "title": "перезапустить стек",
          "text": "Перезапускает сервисы стека.",
          "action": "write"
        },
        "pull": {
          "title": "скачать образы",
          "text": "Скачивает образы стека.",
          "action": "network"
        }
      }
    },
    "podman": {
      "title": "контейнеры Podman",
      "text": "Контейнеры без демона; команды похожи на Docker.",
      "action": "mixed"
    },
    "systemctl": {
      "title": "службы systemd",
      "text": "Управляет системными службами.",
      "action": "mixed",
      "flags": {
        "--now": "Сразу запустить/остановить.",
        "--user": "Службы пользователя.",
        "-l": "Не обрезать длинные строки."
      },
      "subcommands": {
        "status": {
          "title": "состояние службы",
          "text": "Показывает состояние (ничего не меняет).",
          "action": "read"
        },
        "is-active": {
          "title": "проверка работы",
          "text": "Проверяет, запущена ли служба (ничего не меняет).",
          "action": "read"
        },
        "show": {
          "title": "параметры службы",
          "text": "Показывает свойства (ничего не меняет).",
          "action": "read"
        },
        "list-units": {
          "title": "список служб",
          "text": "Показывает службы (ничего не меняет).",
          "action": "read"
        },
        "start": {
          "title": "запустить службу",
          "text": "Запускает службу.",
          "action": "service"
        },
        "stop": {
          "title": "остановить службу",
          "text": "Останавливает службу.",
          "action": "service"
        },
        "restart": {
          "title": "перезапустить службу",
          "text": "Перезапускает службу.",
          "action": "service"
        },
        "reload": {
          "title": "перечитать конфиг",
          "text": "Перечитывает настройки без остановки.",
          "action": "service"
        },
        "enable": {
          "title": "включить автозапуск",
          "text": "Включает службу при загрузке.",
          "action": "service"
        },
        "disable": {
          "title": "выключить автозапуск",
          "text": "Выключает автозапуск.",
          "action": "service"
        },
        "daemon-reload": {
          "title": "перечитать юниты",
          "text": "Заставляет systemd перечитать файлы служб.",
          "action": "service"
        }
      }
    },
    "service": {
      "title": "службы (старый способ)",
      "text": "Управляет службами через SysV-скрипты.",
      "action": "mixed"
    },
    "git": {
      "title": "система версий Git",
      "text": "Управляет историей и ветками проекта.",
      "action": "mixed",
      "flags": {
        "-C": "Выполнить в указанной папке.",
        "--version": "Показать версию."
      },
      "subcommands": {
        "status": {
          "title": "состояние репозитория",
          "text": "Показывает изменённые файлы (ничего не меняет).",
          "action": "read"
        },
        "log": {
          "title": "история коммитов",
          "text": "Показывает историю (ничего не меняет).",
          "action": "read"
        },
        "diff": {
          "title": "различия",
          "text": "Показывает изменения (ничего не меняет).",
          "action": "read"
        },
        "show": {
          "title": "показать коммит",
          "text": "Показывает один коммит (ничего не меняет).",
          "action": "read"
        },
        "branch": {
          "title": "ветки",
          "text": "Показывает ветки; с именем — создаёт ветку.",
          "action": "mixed"
        },
        "remote": {
          "title": "удалённые репозитории",
          "text": "Показывает адреса; с add/remove — меняет настройки.",
          "action": "read"
        },
        "add": {
          "title": "добавить в индекс",
          "text": "Готовит изменения к коммиту.",
          "action": "write"
        },
        "commit": {
          "title": "зафиксировать изменения",
          "text": "Создаёт коммит в локальной истории.",
          "action": "write"
        },
        "checkout": {
          "title": "переключиться",
          "text": "Переключает ветку или восстанавливает файлы.",
          "action": "write"
        },
        "switch": {
          "title": "переключить ветку",
          "text": "Переключает ветку.",
          "action": "write"
        },
        "merge": {
          "title": "слияние",
          "text": "Вливает другую ветку.",
          "action": "write"
        },
        "rebase": {
          "title": "перебазирование",
          "text": "Переносит коммиты на новую базу.",
          "action": "write"
        },
        "reset": {
          "title": "сброс",
          "text": "Двигает указатель ветки; --hard стирает изменения!",
          "action": "write"
        },
        "revert": {
          "title": "отменить коммит",
          "text": "Создаёт обратный коммит.",
          "action": "write"
        },
        "clean": {
          "title": "убрать неотслеживаемое",
          "text": "Удаляет неотслеживаемые файлы (с -f — реально).",
          "action": "write"
        },
        "rm": {
          "title": "убрать из git",
          "text": "Удаляет файлы из репозитория.",
          "action": "write"
        },
        "mv": {
          "title": "переименовать в git",
          "text": "Переименовывает файл в репозитории.",
          "action": "write"
        },
        "restore": {
          "title": "восстановить файл",
          "text": "Возвращает файл из истории (изменения файла теряются!).",
          "action": "write"
        },
        "push": {
          "title": "отправить на сервер",
          "text": "Отправляет коммиты в удалённый репозиторий.",
          "action": "network"
        },
        "pull": {
          "title": "забрать с сервера",
          "text": "Скачивает и вливает изменения с сервера.",
          "action": "network"
        },
        "fetch": {
          "title": "обновить сведения",
          "text": "Скачивает сведения о ветках без слияния.",
          "action": "network"
        },
        "clone": {
          "title": "клонировать",
          "text": "Копирует репозиторий с сервера.",
          "action": "network"
        },
        "stash": {
          "title": "отложить изменения",
          "text": "Прячет незакоммиченные изменения в запасник.",
          "action": "write"
        },
        "tag": {
          "title": "метка версии",
          "text": "Создаёт метку на коммите.",
          "action": "write"
        }
      }
    },
    "apt": {
      "title": "пакеты Debian/Ubuntu",
      "text": "Управляет пакетами системы.",
      "action": "mixed"
    },
    "apt-get": {
      "title": "пакеты Debian/Ubuntu",
      "text": "Управляет пакетами системы.",
      "action": "mixed"
    },
    "dpkg": {
      "title": "пакеты Debian",
      "text": "Ставит/смотрит .deb-пакеты.",
      "action": "mixed"
    },
    "pip": {
      "title": "пакеты Python",
      "text": "Управляет Python-пакетами.",
      "action": "mixed"
    },
    "npm": {
      "title": "пакеты Node.js",
      "text": "Управляет npm-пакетами и скриптами.",
      "action": "mixed"
    },
    "pnpm": {
      "title": "пакеты Node.js",
      "text": "Управляет пакетами и скриптами потока.",
      "action": "mixed"
    },
    "node": {
      "title": "запуск JavaScript",
      "text": "Запускает программу или скрипт Node.js.",
      "action": "unknown"
    },
    "python3": {
      "title": "запуск Python",
      "text": "Запускает программу или скрипт Python.",
      "action": "unknown"
    },
    "sudo": {
      "title": "права администратора",
      "text": "Выполняет команду с повышенными правами.",
      "action": "unknown"
    },
    "env": {
      "title": "переменные окружения",
      "text": "Показывает окружение или запускает команду с другими переменными.",
      "action": "read"
    },
    "export": {
      "title": "задать переменную",
      "text": "Задаёт переменную окружения для текущей оболочки.",
      "action": "read"
    },
    "which": {
      "title": "где программа",
      "text": "Показывает путь к исполняемому файлу.",
      "action": "read"
    },
    "uname": {
      "title": "сведения о системе",
      "text": "Показывает имя и версию ядра/системы.",
      "action": "read",
      "flags": {
        "-a": "Показать всё."
      }
    },
    "hostname": {
      "title": "имя узла",
      "text": "Показывает или задаёт имя машины.",
      "action": "read"
    },
    "whoami": {
      "title": "кто я",
      "text": "Показывает текущего пользователя.",
      "action": "read"
    },
    "date": {
      "title": "дата и время",
      "text": "Показывает текущие дату и время.",
      "action": "read"
    }
  }
}
    // <command-dictionary:end>

    const S = {
      root: {
        display: 'grid',
        gap: '6px',
        marginTop: '2px',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        wordBreak: 'break-word',
      },
      row: { display: 'grid', gridTemplateColumns: '88px 1fr', gap: '8px', alignItems: 'baseline' },
      label: {
        fontSize: '10.5px',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      code: {
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '12px',
        padding: '1px 5px',
        borderRadius: '5px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
      },
      pre: {
        margin: '4px 0 0',
        padding: '8px',
        maxHeight: '180px',
        overflow: 'auto',
        borderRadius: '6px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '11px',
        lineHeight: '15px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      note: { fontSize: '11px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      rule: { height: '1px', background: 'var(--dsw-alias-border-tertiary, rgba(127,127,127,0.18))' },
      action: {
        display: 'inline-block',
        padding: '1px 8px',
        borderRadius: '999px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
        fontSize: '11.5px',
        fontWeight: 600,
      },
      codeLine: {
        display: 'grid',
        gridTemplateColumns: '22px 1fr',
        gap: '6px',
        padding: '4px 0',
        borderBottom: '1px solid var(--dsw-alias-border-tertiary, rgba(127,127,127,0.12))',
      },
      lineNo: {
        fontSize: '10.5px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
        textAlign: 'right',
        userSelect: 'none',
      },
      lineComments: { margin: '2px 0 0', paddingLeft: '14px', fontSize: '11px', lineHeight: '15px' },
      summary: {
        cursor: 'pointer',
        fontSize: '11.5px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      tok: { borderRadius: '3px', padding: '0 1px' },
    }

    /** @param {unknown} value */
    function clip(value, limit) {
      if (value === undefined || value === null) return ''
      const text = String(value)
      const flat = text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
      return flat
    }

    /** @param {unknown} raw */
    function parseArgs(raw) {
      if (typeof raw !== 'string' || raw.length === 0) return undefined
      try {
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined
      } catch {
        return undefined
      }
    }

    /** @param {Record<string, unknown> | undefined} args @param {string} key */
    function text(args, key, limit = 160) {
      const value = args === undefined ? undefined : args[key]
      return clip(value, limit)
    }

    /** @param {Record<string, unknown> | undefined} args */
    function commandOf(args) {
      if (args === undefined) return ''
      const candidate = args.command ?? args.text ?? args.input
      return typeof candidate === 'string' ? candidate : ''
    }

    /** @param {string} name */
    function shortToolName(name) {
      const mcp = /^mcp__([a-z0-9_]+)__(.+)$/i.exec(name)
      if (mcp !== null) return { family: 'mcp', server: mcp[1], tool: mcp[2] }
      return { family: name }
    }

    const SEPARATORS = new Set(['|', '&&', '||', ';'])
    const REDIRECTS = new Set(['>', '>>', '2>', '2>>', '2>&1', '&>', '&>>'])
    const OPERATORS = ['2>&1', '2>>', '2>', '&>>', '&>', '>>', '>', '||', '&&', '|', ';']

    /** Разбить строку команды на токены, сохраняя кавычки и операторы. */
    function tokenizeLine(line) {
      const out = []
      let i = 0
      while (i < line.length) {
        const ch = line[i]
        if (/\s/.test(ch)) { i++; continue }
        const rest = line.slice(i)
        const op = OPERATORS.find((candidate) => rest.startsWith(candidate))
        if (op !== undefined) {
          out.push({ text: op, raw: op, op: true })
          i += op.length
          continue
        }
        if (ch === "'" || ch === '"') {
          const quote = ch
          let j = i + 1
          let value = ''
          while (j < line.length && line[j] !== quote) {
            if (quote === '"' && line[j] === '\\' && j + 1 < line.length) {
              value += line[j + 1]
              j += 2
            } else {
              value += line[j]
              j++
            }
          }
          out.push({ text: value, raw: line.slice(i, Math.min(j + 1, line.length)), quoted: true })
          i = j + 1
          continue
        }
        let j = i
        let value = ''
        while (j < line.length && !/\s/.test(line[j])) {
          const tail = line.slice(j)
          if (OPERATORS.some((candidate) => tail.startsWith(candidate))) break
          if (line[j] === '\\' && j + 1 < line.length) {
            value += line[j + 1]
            j += 2
          } else {
            value += line[j]
            j++
          }
        }
        out.push({ text: value, raw: line.slice(i, j) })
        i = j
      }
      return out
    }

    function looksPath(value) {
      if (typeof value !== 'string' || value.length === 0 || value.startsWith('-')) return false
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return false
      return value.startsWith('/') || value.startsWith('./') || value.startsWith('../')
        || value.includes('/') || /\.[A-Za-z0-9]{1,8}$/.test(value)
    }

    function isOutsideWorkspace(value) {
      return typeof value === 'string' && value.startsWith('/')
        && value !== '/dev/null' && !value.startsWith('/workspace')
    }

    function findArgPattern(info, token) {
      if (!info || !Array.isArray(info.argPatterns)) return null
      for (const item of info.argPatterns) {
        try {
          if (new RegExp(item.re).test(token)) return item.text
        } catch {
          // Битое правило в словаре не должно ломать окно подтверждения.
        }
      }
      return null
    }

    const DANGER = [
      [/\brm\s+(-[a-z]*[rf][a-z]*\s+)+(['"]?\/|\/srv|\/etc|\/var|\/root|\/opt)/i, 'удаление системных файлов'],
      [/\bdocker\s+(rm|rmi|system|volume|network|stack)\b/i, 'изменение контейнеров и стеков'],
      [/\b(systemctl|service)\s+\S+\s+(stop|restart|disable|mask)|reboot|shutdown/i, 'перезапуск служб или сервера'],
      [/\b(nginx|postgres|mysql)\b.*\b(reload|restart)\b/i, 'перезапуск сервиса'],
      [/\biptables\b|\bufw\b/i, 'изменение файрвола'],
    ]

    /** Разобрать одну команду по общему словарю. */
    function analyzeCommand(command) {
      const state = {
        read: false,
        mutates: false,
        network: false,
        unknown: false,
        outside: false,
        readPaths: [],
        writePaths: [],
        commands: [],
      }
      const lines = []

      for (const rawLine of String(command ?? '').split('\n')) {
        const trimmed = rawLine.trim()
        if (trimmed.length === 0) continue
        const tokens = tokenizeLine(rawLine)
        const lineTokens = []
        const comments = []
        const addComment = (value) => {
          const valueText = typeof value === 'string' ? value.trim() : ''
          if (valueText.length > 0 && !comments.includes(valueText)) comments.push(valueText)
        }
        const addToken = (value, title) => {
          const item = { text: value, title: title ?? undefined }
          lineTokens.push(item)
          return item
        }
        const setLastTitle = (title) => {
          if (lineTokens.length > 0 && title) lineTokens[lineTokens.length - 1].title = title
        }

        const newSeg = () => ({
          cmd: '',
          info: null,
          sub: null,
          pendingCompose: false,
          action: null,
          explicitAction: null,
          unknown: false,
          wrapper: false,
          wrapperSkip: false,
        })
        let seg = newSeg()

        const finalize = (segment) => {
          if (!segment.cmd) return
          let action = segment.explicitAction ?? segment.action ?? (segment.info && segment.info.action) ?? 'unknown'
          if (action === 'mixed') action = 'write'
          if (action === 'read') state.read = true
          else if (action === 'write' || action === 'service') state.mutates = true
          else if (action === 'network') {
            state.network = true
            if (segment.cmd.toLowerCase() === 'git'
              && (segment.sub === 'push' || segment.sub === 'pull' || segment.sub === 'clone')) state.mutates = true
          } else {
            if (action === 'write') state.mutates = true
            if (action === 'network') state.network = true
            state.unknown = true
          }
          if (segment.unknown) state.unknown = true
        }

        let i = 0
        while (i < tokens.length) {
          const tok = tokens[i]

          if (tok.op && SEPARATORS.has(tok.text)) {
            finalize(seg)
            const opInfo = DICT.operators[tok.text]
            addComment(opInfo ? opInfo.text : 'Разделитель команд.')
            addToken(tok.raw, opInfo ? opInfo.title : undefined)
            seg = newSeg()
            i++
            continue
          }

          if (tok.op && REDIRECTS.has(tok.text)) {
            const op = tok.text
            const opInfo = DICT.operators[op]
            addComment(opInfo ? opInfo.text : 'Перенаправление вывода.')
            addToken(tok.raw, opInfo ? opInfo.title : undefined)
            const next = tokens[i + 1]
            const hasTarget = next !== undefined && !next.op
            if (op === '2>&1') {
              if (hasTarget) {
                addToken(next.raw, 'поток')
                i += 2
              } else {
                i++
              }
              continue
            }
            if (hasTarget) {
              const target = next.text
              if (target === '/dev/null') {
                addComment(`${op} → /dev/null: вывод или ошибки отбрасываются, файлы не меняются.`)
                addToken(next.raw, 'в никуда')
              } else {
                addComment(`${op} → ${target}: запись в файл.`)
                addToken(next.raw, 'файл назначения')
                state.mutates = true
                state.writePaths.push(target)
                if (isOutsideWorkspace(target)) state.outside = true
              }
              i += 2
              continue
            }
            i++
            continue
          }

          // Обычный токен (команда, флаг, аргумент, переменная окружения).
          const item = addToken(tok.raw, undefined)
          const tokenText = tok.text

          if (seg.cmd.length === 0) {
            if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokenText)) {
              addComment(`Переменная окружения: ${tokenText} (только для этой команды).`)
              item.title = 'переменная окружения'
              i++
              continue
            }
            seg.cmd = tokenText
            const key = tokenText.toLowerCase()
            seg.info = DICT.commands[key] ?? null
            const wrapper = ['sudo', 'env', 'nohup', 'time', 'command', 'exec'].includes(key)
            if (wrapper) {
              seg.wrapper = true
              addComment(seg.info ? seg.info.text : `Обёртка «${tokenText}»: команда после неё выполняется с её правилами.`)
              item.title = seg.info ? seg.info.title : 'обёртка'
            } else if (seg.info) {
              addComment(seg.info.text)
              item.title = seg.info.title
              seg.action = seg.info.action ?? null
            } else {
              addComment(`Команда «${tokenText}» не распознана словарём — проверьте вручную.`)
              item.title = 'не распознано'
              seg.unknown = true
            }
            state.commands.push(tokenText)
            i++
            continue
          }

          if (seg.wrapper) {
            if (seg.wrapperSkip) {
              seg.wrapperSkip = false
              addComment(`Значение флага обёртки: ${clip(tokenText, 80)}`)
              item.title = 'значение флага'
              i++
              continue
            }
            if (tokenText.startsWith('-')) {
              addComment('Флаг обёртки.')
              item.title = 'флаг'
              if (tokenText === '-u' || tokenText === '-C' || tokenText === '-g') seg.wrapperSkip = true
              i++
              continue
            }
            if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokenText)) {
              addComment(`Переменная окружения для запускаемой команды: ${tokenText}`)
              item.title = 'переменная окружения'
              i++
              continue
            }
            seg.wrapper = false
            seg.cmd = tokenText
            const key = tokenText.toLowerCase()
            seg.info = DICT.commands[key] ?? null
            seg.sub = null
            seg.pendingCompose = false
            seg.action = null
            seg.explicitAction = null
            seg.unknown = false
            if (seg.info) {
              addComment(seg.info.text)
              item.title = seg.info.title
              seg.action = seg.info.action ?? null
            } else {
              addComment(`Команда «${tokenText}» не распознана словарём — проверьте вручную.`)
              item.title = 'не распознано'
              seg.unknown = true
            }
            state.commands.push(tokenText)
            i++
            continue
          }

          const info = seg.info
          let handled = false
          let action = seg.explicitAction ?? seg.action ?? (info && info.action) ?? 'unknown'

          if (info) {
            if (info.subcommands && !seg.sub) {
              const sub = info.subcommands[tokenText]
              if (sub) {
                seg.sub = tokenText
                if (tokenText === 'compose' && info.composeSubcommands) {
                  seg.pendingCompose = true
                } else if (sub.action) {
                  seg.action = sub.action
                }
                addComment(sub.text)
                item.title = sub.title
                handled = true
              }
            }
            if (!handled && seg.pendingCompose && info.composeSubcommands && info.composeSubcommands[tokenText]) {
              const sub = info.composeSubcommands[tokenText]
              if (sub.action) seg.action = sub.action
              addComment(sub.text)
              item.title = sub.title
              seg.pendingCompose = false
              handled = true
            }
            action = seg.explicitAction ?? seg.action ?? (info && info.action) ?? 'unknown'

            if (!handled && tokenText.startsWith('-')) {
              const flags = info.flags ?? {}
              if (Object.prototype.hasOwnProperty.call(flags, tokenText)) {
                addComment(flags[tokenText])
                item.title = 'флаг'
                handled = true
              } else {
                const argText = findArgPattern(info, tokenText)
                if (argText) {
                  addComment(argText)
                  item.title = 'аргумент'
                  handled = true
                } else if (/^-[A-Za-z]{2,}$/.test(tokenText)) {
                  const parts = []
                  for (const ch of tokenText.slice(1)) {
                    const flag = `-${ch}`
                    if (Object.prototype.hasOwnProperty.call(flags, flag)) parts.push(flags[flag])
                  }
                  if (parts.length > 0) {
                    addComment(parts.join(' '))
                    item.title = 'флаг'
                    handled = true
                  }
                }
              }
            }
            if (!handled) {
              const argText = findArgPattern(info, tokenText)
              if (argText) {
                addComment(argText)
                item.title = 'аргумент'
                handled = true
              } else if (looksPath(tokenText)) {
                addComment(`Путь/файл: ${tokenText}`)
                item.title = 'путь/файл'
                if (isOutsideWorkspace(tokenText)) state.outside = true
                if (action === 'read') {
                  state.readPaths.push(tokenText)
                } else if (action === 'network') {
                  // URL/путь на той стороне — просто аргумент сетевой команды.
                } else {
                  state.writePaths.push(tokenText)
                  if (action === 'write' && ['cp', 'mv', 'ln', 'rsync'].includes(seg.cmd.toLowerCase())) {
                    state.readPaths.push(tokenText)
                  }
                }
                handled = true
              }
            }
          }

          if (!handled) {
            if (looksPath(tokenText)) {
              addComment(`Путь/файл: ${tokenText}`)
              item.title = 'путь/файл'
              if (isOutsideWorkspace(tokenText)) state.outside = true
              if (action === 'read') state.readPaths.push(tokenText)
              else state.writePaths.push(tokenText)
            } else if (tok.quoted) {
              addComment('Строка в кавычках — аргумент команды.')
            } else {
              addComment(`Аргумент: ${clip(tokenText, 80)}`)
            }
          }

          if (seg.cmd.toLowerCase() === 'sed' && tokenText === '-i') seg.explicitAction = 'write'
          if (seg.cmd.toLowerCase() === 'find' && (tokenText === '-delete' || tokenText === '-exec')) {
            seg.explicitAction = 'write'
            state.mutates = true
          }
          i++
        }

        finalize(seg)
        lines.push({ text: rawLine, comments, tokens: lineTokens })
      }

      return { ...state, lines }
    }

    function actionLabel(info) {
      if (info.unknown && !info.read && !info.mutates && !info.network) return 'не распознано — проверьте вручную'
      if (info.read && !info.mutates && !info.network) {
        return info.outside ? 'только читает (вне рабочей папки)' : 'только читает'
      }
      const parts = []
      if (info.mutates) parts.push('меняет файлы/данные')
      if (info.network) parts.push('идёт в сеть')
      if (info.read) parts.push('читает')
      if (parts.length === 0) return info.unknown ? 'не распознано — проверьте вручную' : 'только читает'
      return parts.join(' · ')
    }

    function threeQuestions(info) {
      const read = info.readPaths && info.readPaths.length > 0
        ? info.readPaths.map((p) => clip(p, 80)).join(', ')
        : (info.read ? 'поток вывода команд' : (info.unknown ? 'не распознано' : 'ничего'))
      const change = info.unknown && !info.mutates
        ? 'не распознано — проверьте вручную'
        : info.mutates
          ? (info.writePaths && info.writePaths.length > 0
            ? info.writePaths.map((p) => clip(p, 80)).join(', ')
            : 'файлы или данные')
          : 'ничего не меняет'
      const network = info.unknown && !info.network
        ? 'не распознано — проверьте вручную'
        : info.network ? 'да, обращается к сети' : 'нет, в сеть не обращается'
      return { read, change, network }
    }

    function rollbackHint(info, danger) {
      if (!info.mutates && !info.network && !info.unknown) return 'Откат не нужен: файлы не меняются.'
      if (!info.mutates && info.network) return 'Локальные файлы не меняются; эффект запроса проверьте на стороне сервиса.'
      if (danger !== undefined) return 'Откат: верните файлы из git или бэкапа до выполнения — сам вызов изменения не откатит.'
      if (info.mutates) return 'Откат: верните файлы из git или бэкапа до выполнения; изменения сами не откатятся.'
      return 'Откат: проверьте результат вручную перед продолжением.'
    }

    function alternativeHint(info, command) {
      const first = String(command ?? '').trim().split(/\s+/)[0] ?? ''
      if (!info.unknown && info.read && !info.mutates && !info.network) return 'Уже безопасно: команда только читает.'
      if (first === 'rm') return 'Сначала посмотрите, что удаляете: ls.'
      if (/\bsed\s+-i\b/.test(command)) return 'Сначала посмотрите без -i и сравните вывод.'
      if (/\bgit\s+(reset\s+--hard|clean\s+-[a-z]*d)\b/.test(command)) return 'Проверьте git status и сохраните изменения до отката.'
      if (/\bdocker\s+(rm|rmi|stop|restart|compose\s+(down|restart))\b/.test(command)) return 'Проверьте, что это нужный контейнер или стек: docker ps.'
      if (/\b(systemctl|service)\s+(stop|restart|disable|mask)\b/.test(command)) return 'Проверьте службу: systemctl status; перезапуск прервёт её работу.'
      if (/\bfind\b[^|]*\s-delete\b/.test(command)) return 'Сначала посмотрите список найденного без -delete.'
      if (/\b(chmod|chown)\b/.test(command)) return 'Проверьте текущие права: ls -l.'
      if (info.unknown) return 'Если не уверены — отклоните и попросите показать безопасный вариант.'
      return undefined
    }

    /** Разбор shell-команды для окна подтверждения. */
    function describeBash(args) {
      const command = commandOf(args)
      const mode = args === undefined ? undefined : args.sandbox_permissions
      const escalated = typeof mode === 'string' && MODE_LEGEND[mode] !== undefined
      const background = args !== undefined && args.run_in_background === true
      const info = analyzeCommand(command)
      const danger = DANGER.find(([re]) => re.test(command))
      const risk = escalated || danger !== undefined
        ? 'high'
        : (info.mutates || info.network || info.outside || info.unknown || background ? 'medium' : 'low')
      const readOnly = info.read && !info.mutates && !info.network && !info.unknown

      let what
      if (readOnly) what = 'Прочитает данные и ничего не изменит.'
      else if (info.mutates && info.network) what = 'Изменит данные и обратится к сети.'
      else if (info.mutates) what = 'Изменит файлы или данные.'
      else if (info.network) what = 'Обратится к сети.'
      else what = 'Действие не распознано правилами — проверьте команду вручную.'

      let why
      if (escalated) {
        why = `Команда просит права шире обычного режима сессии — на ${mode === 'danger-full-access' ? 'полный доступ' : 'запись вне папки'} нужно ваше «да».`
      } else if (readOnly && info.outside) {
        why = 'DSH спрашивает, потому что команда читает файл вне рабочей папки — возможно, с секретами. Файлы при этом не меняются.'
      } else if (readOnly) {
        why = 'DSH просит подтверждение для этой команды; по разбору она только читает и файлы не меняет.'
      } else if (info.unknown && !info.mutates && !info.network) {
        why = 'Правила не распознали команду полностью — проверьте код вручную, прежде чем разрешать.'
      } else if (info.network && !info.mutates) {
        why = 'Команда обращается по сети — результат зависит от внешнего сервиса.'
      } else if (danger !== undefined) {
        why = `Распознано опасное действие: ${danger[1]}.`
      } else {
        why = 'Инструмент может изменить данные, которые песочница не откатит автоматически.'
      }

      const detailParts = []
      if (danger !== undefined) detailParts.push(`Похоже на: ${danger[1]}.`)
      if (info.commands.length > 0) detailParts.push(`Команды: ${info.commands.join(', ')}.`)
      if (readOnly && info.outside) detailParts.push('Чтение вне /workspace — данные могут содержать секреты.')
      if (info.unknown) detailParts.push('Словарь знает не всё — часть команды не распознана.')

      return {
        risk,
        what,
        action: escalated ? `расширенные права: ${mode}` : actionLabel(info),
        where: escalated
          ? (mode === 'read-only' ? 'весь контейнер, только чтение' : 'весь контейнер')
          : (info.outside ? 'файлы вне рабочей папки' : 'контейнер, рабочая папка'),
        why,
        detail: detailParts.join(' '),
        extra: background ? 'Запуск в фоне: команда будет работать после ответа агента.' : undefined,
        command,
        three: threeQuestions(info),
        rollback: rollbackHint(info, danger),
        alternative: alternativeHint(info, command),
        lines: info.lines,
      }
    }

    /** Heuristic risk for one tool call; never claims certainty. */
    function describe(name, args) {
      const tool = shortToolName(name)

      if (tool.family === 'bash' || name === 'terminal_send' || name === 'terminal_open' || name === 'terminal_close') {
        if (tool.family === 'bash' || name === 'terminal_send') return describeBash(args)
        return {
          risk: 'medium',
          what: 'Работа с интерактивным терминалом: команды видны вам в боковой панели.',
          action: 'интерактивный терминал',
          where: 'терминал контейнера',
          why: 'Терминал переживает ход агента, поэтому спрашивают подтверждение.',
          three: { read: 'вывод терминала', change: 'возможно, файлы и процессы', network: 'зависит от команд внутри' },
          rollback: 'Откат: проверьте результат и при необходимости верните файлы из git/бэкапа.',
        }
      }

      if (name === 'write' || name === 'edit' || name === 'undo_last_edit') {
        const path = text(args, 'file_path', 120) || text(args, 'path', 120)
        const full = name === 'write'
        return {
          risk: name === 'write' ? 'medium' : 'low',
          what: full
            ? 'Запишет файл: старое содержимое по этому пути будет заменено целиком.'
            : 'Внесёт точечную правку в файл.',
          action: full ? 'меняет файл (перезапись)' : 'меняет файл (точечно)',
          where: path.length > 0 ? `файл ${path}` : 'файловая система',
          why: 'Вызов меняет файлы — это видно в диффе после выполнения, но старую версию придётся восстанавливать вручную.',
          detail: full ? 'Полная перезапись, а не добавление строк.' : undefined,
          three: {
            read: full ? 'не читает, а заменяет' : 'старое содержимое файла',
            change: path.length > 0 ? `файл ${path}` : 'файл',
            network: 'нет',
          },
          rollback: 'Откат: верните файл из git или бэкапа до выполнения.',
        }
      }

      if (name === 'plugin_manager') {
        const action = text(args, 'action', 40)
        const target = text(args, 'target', 80)
        const strings = {
          list_plugins: ['Покажет список плагинов. Ничего не меняет.', 'low', 'только смотрит'],
          list_bundles: ['Покажет список наборов плагинов. Ничего не меняет.', 'low', 'только смотрит'],
          set_plugin: ['Включит или выключит плагин в профиле DSH.', 'medium', 'меняет профиль DSH'],
          set_bundle: ['Подключит или отключит набор плагинов в профиле DSH.', 'medium', 'меняет профиль DSH'],
          install_bundle: ['Установит новый пакет в профиль DSH. Код пакета начнёт исполняться на хосте.', 'high', 'меняет профиль DSH'],
          remove_bundle: ['Удалит пакет из профиля DSH.', 'medium', 'меняет профиль DSH'],
          set_version_exemption: ['Разрешит несовместимую версию плагина — риск падения и потери данных.', 'high', 'меняет профиль DSH'],
        }
        const entry = strings[action]
        const readOnly = action === 'list_plugins' || action === 'list_bundles'
        return {
          risk: entry === undefined ? 'medium' : entry[1],
          what: entry === undefined ? `Действие «${action || 'неизвестное'}» над профилем DSH.` : entry[0],
          action: entry === undefined ? 'меняет профиль DSH' : entry[2],
          where: 'профиль DSH (общий для всех сессий)',
          why: 'Изменение профиля действует на все сессии сразу и переживает перезапуск — поэтому спрашивают отдельно.',
          detail: target.length > 0 ? `Объект: ${target}.` : undefined,
          extra: action === 'install_bundle' ? 'Ставим только проверенные пакеты — см. docs/dsh-plugins.md.' : undefined,
          three: {
            read: 'список плагинов профиля',
            change: readOnly ? 'ничего не меняет' : 'профиль DSH',
            network: 'нет (пакет уже локально)',
          },
          rollback: readOnly ? 'Откат не нужен: ничего не меняется.' : 'Откат: верните плагин/набор в прежнее состояние и перезагрузите DSH.',
        }
      }

      if (name === 'subagent' || name === 'subagent_fork' || name === 'workflow') {
        const prompt = text(args, 'prompt', 120) || text(args, 'description', 120)
        return {
          risk: 'medium',
          what: name === 'workflow'
            ? 'Запустит отдельную оркестрацию: скрипт раздаст работу нескольким агентам.'
            : 'Запустит отдельного агента со своей сессией.',
          action: 'запускает других агентов',
          where: 'подчинённые сессии',
          why: 'Работа уйдёт из этого чата в отдельные сессии — их ход виден в дереве агентов, но не в основной ленте.',
          detail: prompt.length > 0 ? `Задача: ${prompt}` : undefined,
          three: {
            read: 'ваш контекст и файлы по правилам сессии',
            change: 'результаты появятся в отдельных сессиях',
            network: 'обращения — по правилам модели и инструментов',
          },
          rollback: 'Откат: остановите/закройте подчинённые сессии, изменения проверьте отдельно.',
        }
      }

      if (tool.family === 'mcp') {
        return {
          risk: 'medium',
          what: `Вызовет действие «${tool.tool}» во внешнем сервисе ${tool.server}.`,
          action: 'вызов внешнего сервиса',
          where: `внешний сервис ${tool.server}`,
          why: 'Действие уходит за пределы контейнера — песочница файлов его не ограничивает.',
          three: {
            read: 'данные внешнего сервиса',
            change: 'зависит от действия — проверьте название',
            network: 'да, внешний сервис',
          },
          rollback: 'Откат: проверьте результат во внешнем сервисе; локальная песочница его не откатит.',
        }
      }

      if (name === 'web_fetch' || name === 'web_search') {
        return {
          risk: 'low',
          what: name === 'web_fetch' ? 'Загрузит страницу из интернета.' : 'Поищет в интернете.',
          action: 'идёт в сеть',
          where: 'интернет',
          why: 'Исходящий запрос; ответ считается внешними данными, а не командой.',
          detail: text(args, 'url', 120) || undefined,
          three: {
            read: 'страница/поисковая выдача из интернета',
            change: 'ничего не меняет локально',
            network: 'да, исходящий запрос',
          },
          rollback: 'Локальные файлы не меняются.',
        }
      }

      if (name === 'create_worktree') {
        return {
          risk: 'medium',
          what: 'Создаст новую ветку git и отдельный рабочий каталог.',
          action: 'меняет git-структуру',
          where: 'репозиторий',
          why: 'Меняется структура git-дерева; откат — удалить ветку и каталог.',
          three: {
            read: 'репозиторий',
            change: 'новая ветка и рабочий каталог',
            network: 'нет',
          },
          rollback: 'Откат: удалите ветку и рабочий каталог.',
        }
      }

      const printable = Object.keys(args ?? {})
      return {
        risk: 'low',
        what: 'Действие инструмента, которое DSH считает требующим подтверждения.',
        action: 'не распознано правилами',
        where: 'рабочая папка',
        why: 'Правило безопасности инструмента или расширенные права.',
        detail: printable.length > 0 ? `Параметры: ${printable.join(', ')}.` : undefined,
        three: {
          read: 'не распознано',
          change: 'не распознано',
          network: 'не распознано',
        },
        rollback: 'Откат: проверьте результат вручную.',
      }
    }

    /** @param {{ risk: string }} info */
    function riskLine(info) {
      return h(
        'span',
        { style: { color: RISK_COLOR[info.risk] ?? RISK_COLOR.medium, fontWeight: 600 } },
        `риск ${RISK_LABEL[info.risk] ?? 'средний'}`,
      )
    }

    /** @param {string} label @param {unknown} value */
    function row(key, label, value) {
      return h(
        'div',
        { key, style: S.row },
        h('span', { style: S.label }, label),
        h('span', null, value),
      )
    }

    function codeBlock(info) {
      const [codeOpen, setCodeOpen] = useState(() => {
        try {
          return window.localStorage.getItem('approval-explain:code-open') !== '0'
        } catch {
          return true
        }
      })
      const lines = Array.isArray(info.lines) ? info.lines : []
      if (lines.length === 0) return null
      return h(
        'details',
        {
          key: 'code',
          open: codeOpen,
          onToggle: (event) => {
            const next = Boolean(event.currentTarget && event.currentTarget.open)
            setCodeOpen(next)
            try {
              window.localStorage.setItem('approval-explain:code-open', next ? '1' : '0')
            } catch {
              // Приватный режим или запрет хранилища — просто не запоминаем.
            }
          },
        },
        h('summary', { style: S.summary }, 'Разбор команды с комментариями'),
        h(
          'div',
          { style: { marginTop: '4px' } },
          lines.map((line, lineIndex) => h(
            'div',
            { key: `line-${lineIndex}`, style: S.codeLine },
            h('span', { style: S.lineNo }, String(lineIndex + 1)),
            h(
              'div',
              null,
              h(
                'code',
                { style: { fontFamily: S.pre.fontFamily, fontSize: '11.5px', wordBreak: 'break-word' } },
                ...line.tokens.map((tok, tokIndex) => h(
                  'span',
                  {
                    key: `tok-${tokIndex}`,
                    style: tok.title ? { ...S.tok, cursor: 'help' } : S.tok,
                    title: tok.title,
                  },
                  tokIndex === 0 ? tok.text : ` ${tok.text}`,
                )),
              ),
              line.comments.length > 0 && h(
                'ul',
                { style: S.lineComments },
                ...line.comments.map((comment, commentIndex) => h('li', { key: `c-${commentIndex}` }, comment)),
              ),
            ),
          )),
        ),
      )
    }

    /**
     * Render the breakdown for one pending approval.
     * `useChat` is a store selector; returning one string keeps the snapshot stable.
     */
    function ApprovalExplain(props) {
      let packed = ''
      try {
        packed = props.useChat((snapshot) => {
          try {
            for (const node of snapshot.nodes.values()) {
              if (node.kind !== 'tool-call') continue
              const root = node.data === undefined ? undefined : node.data.root
              if (root === undefined || root.callId !== props.callId) continue
              if ('kind' in root) continue
              if (root.phase !== 'start') continue
              return `${root.name}\n${root.argsRaw ?? ''}`
            }
          } catch {
            return ''
          }
          return ''
        }) ?? ''
      } catch {
        return null
      }
      if (packed.length === 0) return null

      const split = packed.indexOf('\n')
      const name = split < 0 ? packed : packed.slice(0, split)
      const raw = split < 0 ? '' : packed.slice(split + 1)
      const args = parseArgs(raw)

      let info
      try {
        info = describe(name, args)
      } catch {
        info = { risk: 'medium', what: 'Не удалось разобрать аргументы вызова.', action: 'не распознано', where: '' }
      }

      const sections = [
        row('risk', 'Риск', riskLine(info)),
        row('what', 'Что будет', info.what),
      ]
      if (info.action) sections.push(row('action', 'Действие', h('span', { style: S.action }, info.action)))
      if (info.where) sections.push(row('where', 'Где', info.where))
      if (info.why) sections.push(row('why', 'Почему', info.why))
      if (info.detail) sections.push(row('detail', 'Детали', info.detail))
      if (info.extra) sections.push(row('extra', 'Учтите', info.extra))

      if (info.three) {
        sections.push(row('q-read', 'Читаю', info.three.read))
        sections.push(row('q-change', 'Меняю', info.three.change))
        sections.push(row('q-network', 'В сеть', info.three.network))
      }
      if (info.rollback) sections.push(row('rollback', 'Откат', info.rollback))
      if (info.alternative) sections.push(row('alternative', 'Совет', info.alternative))

      const command = info.command
      if (command) {
        sections.push(
          h(
            'pre',
            { key: 'command', style: S.pre },
            command,
          ),
        )
      }
      const code = codeBlock(info)
      if (code) sections.push(code)

      sections.push(h('div', { key: 'rule', style: S.rule }))
      sections.push(
        h(
          'div',
          { key: 'footer', style: S.note },
          '«Разрешить один раз» действует только на этот вызов; следующее действие спросит снова. Отказ безопасен: агент получит отказ и продолжит без этого действия.',
        ),
      )

      if (args !== undefined) {
        sections.push(
          h(
            'details',
            { key: 'raw' },
            h('summary', { style: S.summary }, 'Технические аргументы вызова'),
            h('pre', { style: S.pre }, JSON.stringify(args, null, 2)),
          ),
        )
      }

      return h('div', { style: S.root, 'data-approval-explain': '' }, sections)
    }

    /**
     * Persistent warning while the session runs with permission questions off.
     * The projection is the same one the permission picker writes.
     */
    const BANNER_TONES = {
      'danger-full-access': {
        color: '#b91c1c',
        border: 'rgba(220,38,38,0.35)',
        background: 'rgba(220,38,38,0.08)',
        title: 'Полный доступ',
        text: 'DSH не задаёт вопросов: агент может менять что угодно в контейнере, включая файлы вне /workspace. Всё, что ниже, выполняется без подтверждения.',
        hint: 'вернуть — селектор прав · снимется через 10 мин простоя',
      },
      auto: {
        color: '#b45309',
        border: 'rgba(180,83,9,0.35)',
        background: 'rgba(180,83,9,0.08)',
        title: 'Авто-ревью',
        text: 'Файловая песочница снята целиком. Решение принимает модель, а не человек: вы увидите отказ, но не вопрос.',
        hint: 'человек не спрашивается · снимется через 10 мин простоя',
      },
      custom: {
        color: '#a16207',
        border: 'rgba(161,98,7,0.35)',
        background: 'rgba(161,98,7,0.08)',
        title: 'Режим прав изменён',
        text: 'Пресет не совпадает ни с одним стандартным: песочница и вопросы могли быть выставлены вручную. Проверьте, спрашивает ли DSH подтверждения.',
        hint: 'проверьте селектор прав',
      },
    }

    function FullAccessBanner(props) {
      let value
      try {
        value = props.useProjection('permissions')
      } catch {
        return null
      }
      const preset = value === undefined || value === null ? undefined : value.currentValue
      const tone = preset === undefined ? undefined : BANNER_TONES[preset]
      if (tone === undefined) return null
      return h('div', {
        role: 'status',
        'data-control': 'permissions',
        style: {
          display: 'flex',
          gap: '8px',
          alignItems: 'baseline',
          margin: '4px 0 2px',
          padding: '6px 10px',
          borderRadius: '8px',
          border: '1px solid ' + tone.border,
          background: tone.background,
          color: tone.color,
          fontSize: '12px',
          lineHeight: '17px',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        },
      }, h('strong', { style: { whiteSpace: 'nowrap' } }, tone.title), h('span', null, tone.text), h('span', { style: { marginLeft: 'auto', whiteSpace: 'nowrap', opacity: 0.85 } }, tone.hint))
    }

    // ── Диспетчерская: кто работает в фоне и как это остановить ─────────────
    //
    // Замысел владельца: открыл — увидел, что происходит под капотом; при
    // интересе провалился в субагента или задание. Данные только штатные:
    // `ctx.jobs` (ростер сессии и живые наблюдения) и `ctx.sessions.list`
    // (сессии, включая дочерние). Своего транспорта нет — панель не может
    // «зависнуть» отдельно от агента и не показывает придуманных состояний.

    /** Слот шапки сессии: рядом со штатным списком фоновых заданий. */
    const DISPATCH_SLOT = 'conversation.session.header.actions'
    /**
     * Порядок в шапке. Штатные соседи: пресет −10, каталог субагентов 10,
     * список заданий 20. Диспетчерская встаёт последней, чтобы не разрывать
     * родственные кнопки.
     */
    const DISPATCH_ORDER = 30
    /** Сколько ждёт «стоп» подтверждения вторым нажатием, мс. */
    const ARM_MS = 3000
    /** Сколько держится «не вышло» после отказа, мс. */
    const FAILED_MS = 4000
    /**
     * С какого числа фоновых строк кнопка становится янтарной. Порог из разведки:
     * один-два фоновых процесса — обычная работа, пять и больше — повод посмотреть.
     */
    const BUSY_THRESHOLD = 4
    /** Стабильное пустое значение: без него сессия без фона меняет props каждый рендер. */
    const NO_ROWS = Object.freeze([])
    /** Селектор снимка целиком: стабильная ссылка — залог, что хук не пересоздаётся каждый рендер. */
    const IDENTITY = (value) => value

    /**
     * Живо ли задание. `stopping` тоже живо: процесс ещё не завершился, строка
     * актуальна, а повторный «стоп» предлагать нечего.
     * @param {unknown} job
     */
    function jobIsLive(job) {
      return job !== null && typeof job === 'object' && (job.status === 'running' || job.status === 'stopping')
    }

    /**
     * Живые фоновые задания одной сессии из ростера `ctx.jobs.state`.
     * @param {unknown} state снимок `ctx.jobs.state`
     * @param {string} sessionId
     */
    function liveJobsOf(state, sessionId) {
      const rows = state === null || typeof state !== 'object' || state.rows === undefined ? undefined : state.rows[sessionId]
      if (!Array.isArray(rows)) return NO_ROWS
      const live = rows.filter(jobIsLive)
      return live.length === 0 ? NO_ROWS : live
    }

    /**
     * Идёт ли сессия `id` вниз от `rootId`. Цикл в данных не крутит панель
     * в бесконечность — просто не находит предка.
     * @param {Record<string, { parentId?: string }>} byId
     * @param {string} id
     * @param {string} rootId
     */
    function descendsFrom(byId, id, rootId) {
      let current = byId[id] === undefined ? undefined : byId[id].parentId
      const seen = new Set()
      while (typeof current === 'string' && current.length > 0 && !seen.has(current)) {
        if (current === rootId) return true
        seen.add(current)
        current = byId[current] === undefined ? undefined : byId[current].parentId
      }
      return false
    }

    /**
     * Живые субагенты этой сессии: дочерние сессии, которые прямо сейчас
     * работают. Источник — тот же `ctx.sessions.list`, что и у штатного
     * каталога, поэтому счётчик и каталог не расходятся.
     * @param {unknown} state снимок `ctx.sessions.list`
     * @param {string} rootId
     */
    function liveSubagentsOf(state, rootId) {
      const byId = state === null || typeof state !== 'object' ? undefined : state.byId
      if (byId === undefined || byId === null || typeof byId !== 'object') return NO_ROWS
      const rows = []
      for (const id of Object.keys(byId)) {
        const row = byId[id]
        if (row === null || typeof row !== 'object') continue
        if (id === rootId || row.origin !== 'subagent' || row.running !== true) continue
        if (!descendsFrom(byId, id, rootId)) continue
        rows.push(row)
      }
      return rows.length === 0 ? NO_ROWS : rows
    }

    /** «12 с», «3 мин 4 с», «2 ч 15 мин» — две соседние единицы, без дней. */
    function elapsedText(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const seconds = total % 60
      const minutes = Math.floor(total / 60) % 60
      const hours = Math.floor(total / 3600)
      if (hours > 0) return `${hours} ч ${minutes} мин`
      if (minutes > 0) return `${minutes} мин ${seconds} с`
      return `${seconds} с`
    }

    /**
     * Адрес чата субагента в правой панели. Формат совпадает с
     * `@deepseek-ai/dsh-client-ui-subagent`
     * (`dsh-resource://subagentchat/session/<id>?parent&mode`): панель открывает
     * штатный таб, а не рисует свой. Модуль целиком не подключаем — нужна одна
     * строка адреса.
     * @param {{ parentSessionId: string, childSessionId: string, mode: string }} address
     */
    function subagentChatAddress(address) {
      const query = new URLSearchParams({ parent: String(address.parentSessionId), mode: String(address.mode) })
      return 'dsh-resource://subagentchat/session/'
        + encodeURIComponent(String(address.childSessionId)) + '?' + query.toString()
    }

    /** Стили панели. Токены хоста с запасными значениями — панель живёт в теме DSH. */
    const P = {
      wrap: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
      pill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '3px 9px',
        borderRadius: '999px',
        cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-tertiary, rgba(127,127,127,0.28))',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        font: 'inherit',
        fontSize: '11.5px',
        lineHeight: '16px',
        whiteSpace: 'nowrap',
      },
      pillLive: {
        borderColor: 'rgba(22,163,74,0.45)',
        background: 'rgba(22,163,74,0.10)',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      // Порог из разведки: «много фона» — тот случай, когда стоит поднять глаза.
      pillBusy: {
        borderColor: 'rgba(180,83,9,0.5)',
        background: 'rgba(180,83,9,0.10)',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      dot: { width: '6px', height: '6px', borderRadius: '999px', background: '#16a34a', flex: 'none' },
      dotBusy: { width: '6px', height: '6px', borderRadius: '999px', background: '#b45309', flex: 'none' },
      dotIdle: { width: '6px', height: '6px', borderRadius: '999px', background: 'rgba(127,127,127,0.45)', flex: 'none' },
      panel: {
        display: 'grid',
        gap: '8px',
        zIndex: 60,
        padding: '10px',
        overflow: 'auto',
        borderRadius: '12px',
        border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.3))',
        background: 'var(--dsw-alias-bg-primary, #ffffff)',
        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.18)',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      head: { display: 'flex', alignItems: 'center', gap: '8px' },
      title: { fontWeight: 600 },
      headHint: { marginLeft: 'auto', fontSize: '11px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      close: {
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        padding: '2px 4px',
        fontSize: '14px',
        lineHeight: '14px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      section: { display: 'grid', gap: '4px' },
      sectionTitle: {
        fontSize: '10.5px',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      empty: { fontSize: '11.5px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      row: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.08))',
      },
      rowMain: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flex: 1,
        minWidth: 0,
        padding: '5px 7px',
        border: 'none',
        borderRadius: '6px',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      },
      rowText: { display: 'grid', minWidth: 0, gap: '1px' },
      rowTitle: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      rowHint: {
        fontSize: '11px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      stop: {
        flex: 'none',
        padding: '2px 7px',
        border: '1px solid var(--dsw-alias-border-tertiary, rgba(127,127,127,0.3))',
        borderRadius: '6px',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        font: 'inherit',
        fontSize: '11px',
        lineHeight: '16px',
        cursor: 'pointer',
      },
      stopArmed: { borderColor: 'rgba(220,38,38,0.5)', background: 'rgba(220,38,38,0.08)', color: '#b91c1c' },
      pre: {
        margin: '0 0 2px',
        padding: '7px 8px',
        maxHeight: '160px',
        overflow: 'auto',
        borderRadius: '6px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '11px',
        lineHeight: '15px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      footer: { fontSize: '10.5px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
    }

    /**
     * Кнопка «в фоне: N» и панель под ней.
     *
     * Счётчик — живые субагенты плюс живые фоновые задания этой сессии. Строка
     * субагента по клику открывает его чат в правой панели (штатный таб
     * `subagentchat`), строка задания — живой вывод прямо здесь. «Стоп» есть на
     * каждой живой строке и просит второе нажатие: случайный клик не убивает
     * работу. Всё, что панель знает о мире, приходит из `props.read` и хуков
     * `jobs`/`sessions`; сама она ничего не запрашивает.
     */
    function DispatcherPanel(props) {
      const sessionId = props.sessionId
      const jobsState = props.useJobs(IDENTITY)
      const sessionsState = props.useSessions(IDENTITY)
      const read = props.read
      const liveJobs = useMemo(() => read.liveJobs(jobsState), [read, jobsState])
      const liveAgents = useMemo(() => read.liveSubagents(sessionsState), [read, sessionsState])
      const observed = jobsState === null || typeof jobsState !== 'object' || jobsState.observed === undefined
        ? {}
        : jobsState.observed
      const count = liveJobs.length + liveAgents.length

      const [ui, setUi] = useState({ sessionId, open: false })
      // Сессия сменилась — чужая панель не должна оставаться открытой.
      if (ui.sessionId !== sessionId) setUi({ sessionId, open: false })
      const [armed, setArmed] = useState(undefined)
      const [expanded, setExpanded] = useState(undefined)
      const [rect, setRect] = useState(undefined)
      const [now, setNow] = useState(() => Date.now())

      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const menuRef = useRef(null)
      const watchRows = useRef(props.watchRows)
      const observe = useRef(props.observe)
      watchRows.current = props.watchRows
      observe.current = props.observe

      const open = ui.sessionId === sessionId && ui.open
      const close = () => { setUi({ sessionId, open: false }) }
      const toggle = () => {
        setNow(Date.now())
        setUi({ sessionId, open: !open })
      }

      // Ростер этой сессии живёт, пока живёт кнопка: один поток на панель.
      useEffect(() => {
        const stop = watchRows.current(sessionId)
        return typeof stop === 'function' ? stop : undefined
      }, [sessionId])

      // Вывод течёт только пока он кому-то виден: раскрыли — открыли поток,
      // свернули или закрыли панель — закрыли.
      useEffect(() => {
        if (!open || expanded === undefined) return undefined
        const stop = observe.current(expanded)
        return typeof stop === 'function' ? stop : undefined
      }, [open, expanded])

      // Панель привязывается к кнопке на каждом ресайзе и прокрутке: шапка
      // прокручивается вместе с лентой, а сама панель порталится в body.
      useEffect(() => {
        if (!open) return undefined
        const place = () => {
          const element = triggerRef.current
          if (element === null) return
          const box = element.getBoundingClientRect()
          const width = Math.min(380, Math.max(240, window.innerWidth - 16))
          const left = Math.min(Math.max(8, box.left), Math.max(8, window.innerWidth - width - 8))
          const top = box.bottom + 6
          setRect({ left, top, width, maxHeight: Math.max(160, window.innerHeight - top - 12) })
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => {
          window.removeEventListener('resize', place)
          window.removeEventListener('scroll', place, true)
        }
      }, [open])

      // Клик мимо и Escape закрывают панель; фокус возвращается на кнопку.
      useEffect(() => {
        if (!open) return undefined
        const onPointer = (event) => {
          const target = event.target
          const insideRoot = rootRef.current !== null && rootRef.current.contains(target)
          const insideMenu = menuRef.current !== null && menuRef.current.contains(target)
          if (!insideRoot && !insideMenu) setUi({ sessionId, open: false })
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setUi({ sessionId, open: false })
          if (triggerRef.current !== null) triggerRef.current.focus()
        }
        document.addEventListener('pointerdown', onPointer, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', onPointer, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [open, sessionId])

      // Часы идут только пока панель открыта и есть что мерить.
      useEffect(() => {
        if (!open) return undefined
        setNow(Date.now())
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [open])

      // Взведённый «стоп» сам снимается: подтверждение не висит вечно.
      useEffect(() => {
        if (armed === undefined || armed.state === 'pending') return undefined
        const timer = setTimeout(() => { setArmed(undefined) }, armed.state === 'armed' ? ARM_MS : FAILED_MS)
        return () => { clearTimeout(timer) }
      }, [armed])

      // Строка, которая перестала быть живой, не оставляет висящего «стоп?».
      useEffect(() => {
        if (armed === undefined) return
        const present = armed.kind === 'job'
          ? liveJobs.some((job) => String(job.id) === armed.key && job.status === 'running')
          : liveAgents.some((row) => String(row.id) === armed.key)
        if (!present) setArmed(undefined)
      }, [armed, liveJobs, liveAgents])

      // Раскрытый вывод закрывается вместе с заданием.
      useEffect(() => {
        if (expanded === undefined) return
        if (!liveJobs.some((job) => String(job.id) === expanded)) setExpanded(undefined)
      }, [expanded, liveJobs])

      /**
       * Два нажатия на «стоп»: первое взводит, второе просит остановку. Отказ
       * показывается словом, а не исчезает молча.
       */
      const press = (kind, key, run) => {
        if (armed === undefined || armed.kind !== kind || armed.key !== key || armed.state !== 'armed') {
          setArmed({ kind, key, state: 'armed' })
          return
        }
        setArmed({ kind, key, state: 'pending' })
        Promise.resolve()
          .then(run)
          .then((ok) => {
            setArmed((current) => (current !== undefined && current.kind === kind && current.key === key && ok !== true
              ? { kind, key, state: 'failed' }
              : current))
          })
          .catch(() => { setArmed({ kind, key, state: 'failed' }) })
      }

      const stopButton = (kind, key, run) => {
        const phase = armed !== undefined && armed.kind === kind && armed.key === key ? armed.state : 'idle'
        const label = phase === 'armed' ? 'стоп?' : phase === 'pending' ? '…' : phase === 'failed' ? 'не вышло' : 'стоп'
        return h('button', {
          key: `${kind}:${key}:stop`,
          type: 'button',
          style: phase === 'armed' || phase === 'failed' ? { ...P.stop, ...P.stopArmed } : P.stop,
          title: phase === 'armed' ? 'нажмите ещё раз — работа остановится' : 'остановить',
          onClick: (event) => {
            event.stopPropagation()
            press(kind, key, run)
          },
        }, label)
      }

      const agentRow = (row) => {
        const key = String(row.id)
        const timing = row.projectionValues === undefined || row.projectionValues === null
          ? undefined
          : row.projectionValues.subagentTiming
        const since = timing === undefined || timing === null || timing.active === undefined ? undefined : timing.active.since
        const hint = typeof since === 'number' ? `работает ${elapsedText(now - since)}` : 'дочерняя сессия'
        return h('div', { key: `agent:${key}`, style: P.row },
          h('button', {
            type: 'button',
            style: P.rowMain,
            title: 'открыть чат субагента в правой панели',
            onClick: () => { props.openSubagent(key) },
          },
            h('span', { style: P.dot }),
            h('span', { style: P.rowText },
              h('span', { style: P.rowTitle }, typeof row.displayTitle === 'string' && row.displayTitle.length > 0 ? row.displayTitle : key),
              h('span', { style: P.rowHint }, hint),
            ),
          ),
          stopButton('agent', key, () => props.stopSubagent(key)),
        )
      }

      const jobRow = (job) => {
        const key = String(job.id)
        const view = observed[key]
        const isExpanded = expanded === key
        const progress = typeof job.progress === 'string' && job.progress.length > 0 ? job.progress : undefined
        const hint = progress !== undefined
          ? progress
          : job.status === 'stopping'
            ? 'останавливается'
            : typeof job.startedAt === 'number'
              ? `работает ${elapsedText(now - job.startedAt)}`
              : 'работает'
        const body = view === undefined
          ? undefined
          : typeof view.error === 'string' && view.error.length > 0
            ? `наблюдение упало: ${view.error}`
            : view.text
        const empty = view !== undefined && view.streaming === true ? 'вывод пока пуст — ждём' : 'вывода нет'
        return h('div', { key: `job:${key}`, style: { display: 'grid', gap: '2px' } },
          h('div', { style: P.row },
            h('button', {
              type: 'button',
              style: P.rowMain,
              'aria-expanded': isExpanded,
              title: isExpanded ? 'свернуть вывод' : 'показать живой вывод',
              onClick: () => { setExpanded(isExpanded ? undefined : key) },
            },
              h('span', { style: job.status === 'running' ? P.dot : P.dotIdle }),
              h('span', { style: P.rowText },
                h('span', { style: P.rowTitle }, typeof job.label === 'string' && job.label.length > 0 ? job.label : key),
                h('span', { style: P.rowHint }, hint),
              ),
            ),
            job.status === 'running' ? stopButton('job', key, () => props.stopJob(key)) : null,
          ),
          isExpanded ? h('pre', { style: P.pre }, typeof body === 'string' && body.length > 0 ? body : empty) : null,
        )
      }

      const section = (title, rows, emptyText, render) => h('div', { key: title, style: P.section },
        h('div', { style: P.sectionTitle }, rows.length > 0 ? `${title} · ${rows.length}` : title),
        rows.length > 0 ? rows.map(render) : h('div', { style: P.empty }, emptyText),
      )

      const body = [
        h('div', { key: 'head', style: P.head },
          h('span', { style: P.title }, 'Диспетчерская'),
          h('span', { style: P.headHint }, count === 0 ? 'фон пуст' : `в работе ${count}`),
          h('button', {
            key: 'close',
            type: 'button',
            style: P.close,
            'aria-label': 'закрыть диспетчерскую',
            onClick: close,
          }, '×'),
        ),
        section('Субагенты', liveAgents, 'живых субагентов нет', agentRow),
        section('Фоновые задания', liveJobs, 'фоновых заданий нет', jobRow),
        h('div', { key: 'footer', style: P.footer },
          'клик по строке задания раскрывает живой вывод; «стоп» просит второе нажатие'),
      ]

      const panelStyle = rect === undefined
        ? undefined
        : {
          ...P.panel,
          position: createPortal === undefined ? 'absolute' : 'fixed',
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          maxHeight: `${rect.maxHeight}px`,
        }
      const panel = open && panelStyle !== undefined
        ? (createPortal === undefined
          ? h('div', { ref: menuRef, role: 'dialog', 'aria-label': 'Диспетчерская', style: panelStyle }, body)
          : createPortal(h('div', { ref: menuRef, role: 'dialog', 'aria-label': 'Диспетчерская', style: panelStyle }, body), document.body))
        : null

      return h('div', { ref: rootRef, style: P.wrap },
        h('button', {
          ref: triggerRef,
          type: 'button',
          'data-control': 'dispatcher',
          'aria-expanded': open,
          'aria-haspopup': 'dialog',
          'aria-label': `в фоне: ${count} — открыть диспетчерскую`,
          title: 'Диспетчерская: субагенты и фоновые задания',
          style: count === 0 ? P.pill : { ...P.pill, ...(count > BUSY_THRESHOLD ? P.pillBusy : P.pillLive) },
          onClick: toggle,
        },
          h('span', { style: count === 0 ? P.dotIdle : count > BUSY_THRESHOLD ? P.dotBusy : P.dot }),
          h('span', null, `в фоне: ${count}`),
        ),
        panel,
      )
    }

    /**
     * Деловая часть панели для одной сессии: хуки, ростер, наблюдение, «стоп»
     * и провал в чат субагента. Компонент получает это через `inject`, поэтому
     * в нём нет ни одного обращения к сервисам напрямую.
     * @param {any} ctx клиентский контекст со сервисами `jobs` и `sessions`
     * @param {string} sessionId
     */
    function dispatcherFace(ctx, sessionId) {
      const jobs = ctx.jobs
      const sessions = ctx.sessions
      return {
        hooks: { jobs: jobs.state, sessions: sessions.list },
        watchRows: (id) => jobs.watchRows(id),
        observe: (id) => jobs.observe(sessionId, id),
        read: {
          liveJobs: (state) => liveJobsOf(state, sessionId),
          liveSubagents: (state) => liveSubagentsOf(state, sessionId),
        },
        stopJob: async (jobId) => {
          const result = await jobs.kill(sessionId, jobId)
          return result !== null && typeof result === 'object' && result.ok === true
        },
        stopSubagent: async (childId) => {
          try {
            const scope = typeof sessions.scope === 'function' ? sessions.scope(childId) : undefined
            const conversation = scope === undefined || scope === null || typeof scope.get !== 'function'
              ? undefined
              : scope.get('conversation')
            if (conversation === undefined || conversation === null || typeof conversation.cancel !== 'function') return false
            const result = await conversation.cancel()
            return result !== null && typeof result === 'object' && result.ok === true
          } catch {
            return false
          }
        },
        openSubagent: (childId) => {
          const known = typeof sessions.subagentAddress === 'function' ? sessions.subagentAddress(childId) : undefined
          const address = known === undefined || known === null
            ? { parentSessionId: sessionId, childSessionId: childId, mode: 'unknown' }
            : known
          try {
            const sidebar = ctx.sidebarRight
            if (sidebar !== undefined && sidebar !== null && typeof sidebar.openResource === 'function') {
              sidebar.openResource(subagentChatAddress(address), { kind: 'subagentchat', preferNewPane: true })
              return true
            }
          } catch {
            // правая панель может отказать — ниже запасной путь
          }
          try {
            const workspace = ctx.uiWorkspace
            if (workspace !== undefined && workspace !== null && typeof workspace.openSession === 'function') {
              workspace.openSession(address)
              return true
            }
          } catch {
            // открыть нечем: панель покажет строку, но провал не сработает
          }
          return false
        },
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.approval.detail', () =>
          ctx.slots.register(
            // priority -1: слот single, встроенный ui-chat держит его с приоритетом 0
            // (в `register()` это `options.priority ?? 0`), а два равных приоритета роняют boot веба.
            // Меньший приоритет заменяет встроенный — наш разбор и должен его заменить.
            { name: 'conversation.approval.detail', id: 'control-explain', priority: -1 },
            ApprovalExplain,
          ),
        )
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'control-full-access', order: 40, label: 'Full access warning' },
            FullAccessBanner,
          ),
        )
        // Диспетчерская нужна и без правой панели: «стоп» и раскрытие вывода
        // живут в ней самой, провал в чат субагента — бонус. Поэтому обязательны
        // только `jobs` и `sessions`: без них панели не из чего собраться, и
        // регистрироваться она не должна (пустой счётчик врал бы).
        ctx.inject(['jobs', 'sessions'], (scope) => {
          scope.slots.inject(DISPATCH_SLOT, () =>
            scope.slots.register(
              {
                name: DISPATCH_SLOT,
                id: 'control-dispatcher',
                order: DISPATCH_ORDER,
                label: 'Dispatcher: background work',
                inject: (sessionId) => dispatcherFace(scope, sessionId),
              },
              DispatcherPanel,
            ),
          )
        })
      },
    }
  },
})

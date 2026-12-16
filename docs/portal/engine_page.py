#!/usr/bin/env python3
"""Страница «Движок и задачи» портала core.offlinenet.io.

Показывает, как работает регламент без модели (systemd-таймеры → infra/reglament/run.sh →
скрипт в контейнере dsh), что запускается по реестру задач и сколько это уже сэкономило.
Задачи и статусы — из tasks_page (тот же источник, что «Долги»); «Сэкономлено» — по
journal запусков inbox/reglament/runs.jsonl и базовому замеру docs/tasks/savings-baseline.json.
Если журнала нет (сборка вне хоста) — честно пишет «нет данных», а не нули.
"""
import datetime
import html
import json
import os

import tasks_page

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ROOT))
BASELINE = os.path.join(REPO, "docs", "tasks", "savings-baseline.json")
RUNS = "/srv/stratum/volume/inbox/reglament/runs.jsonl"
LEAD = ('<p class="lead">Регламент без модели: механические задачи запускает systemd на хосте '
        '(<code>infra/reglament/run.sh</code> → скрипт в контейнере <code>dsh</code>), без сессии ИИ. '
        'Здесь — устройство движка, реестр задач с последним запуском и оценка «Сэкономлено».'
        'Больше — <code>docs/tasks/README.md</code> и <code>infra/reglament/README.md</code>.</p>')


def _num(n):
    return f"{int(round(float(n) or 0)):,}".replace(",", " ")


def _load(path, fallback):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return fallback


def _runs(days=7):
    """Запуски run.sh за окно: всего/успешно/сбои и по задачам. None — если журнала нет."""
    if not os.path.exists(RUNS):
        return None
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=days)
    out = {"total": 0, "ok": 0, "failed": 0, "byTask": {}}
    try:
        with open(RUNS, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    row = json.loads(line)
                    ts = datetime.datetime.fromisoformat(str(row.get("ts", "")).replace("Z", "+00:00"))
                except Exception:
                    continue
                if ts < since:
                    continue
                ok = row.get("code") == 0
                out["total"] += 1
                out["ok" if ok else "failed"] += 1
                task = str(row.get("task", "unknown"))
                out["byTask"][task] = out["byTask"].get(task, 0) + 1
    except Exception:
        return None
    return out


def savings_html():
    base = _load(BASELINE, {})
    totals = base.get("totals", {})
    runs = _runs(7)
    parts = ['<h2>Сэкономлено</h2>']
    if not base:
        parts.append('<p>Базовый замер ещё не сохранён — считать не из чего.</p>')
    else:
        avg_prompt = totals.get("avgPrompt") or 0
        requests = totals.get("requests") or 0
        out_per = (totals.get("output") or 0) / requests if requests else 0
        parts.append(
            f'<p>База (замер {html.escape(str(base.get("takenAt", "—")))}, {base.get("windowDays", "?")} дн.): '
            f'медиана дня {_num(base.get("medianDay"))} токенов, средний промпт {_num(avg_prompt)}.</p>')
        if runs is None:
            parts.append('<p>Журнал запусков <code>inbox/reglament/runs.jsonl</code> пока не виден '
                         '(число запусков — «нет данных»; он появляется после первых прогонов '
                         'на хосте и не хранится в git).</p>')
        else:
            per_run = avg_prompt + out_per
            saved = int(runs["ok"] * per_run)
            top = sorted(runs["byTask"].items(), key=lambda kv: -kv[1])[:6]
            task_text = ", ".join(f"{html.escape(k)} {v}" for k, v in top) or "—"
            parts.append(
                f'<p>За 7 дней запусков без модели: <b>{runs["total"]}</b> '
                f'(успешно {runs["ok"]}, сбоев {runs["failed"]}); по задачам: {task_text}.</p>')
            parts.append(
                f'<p>Оценка вместо сессий ИИ: <b>~{_num(saved)} токенов</b> '
                f'({_num(per_run)} на запуск по базе × {runs["ok"]}). Это оценка, а не счёт: '
                'один запуск ≈ один запрос со средним промптом и выходом базового замера.</p>')
        parts.append('<p>Недельный отчёт приходит письмом на <code>stratum@stratum.is</code> и в тему '
                     'Telegram «Сэкономлено» (таймер <code>savings-weekly.timer</code>, Пн 09:15); '
                     'разница медианы дня шумная — смотрите на число запусков без модели.</p>')
    return "".join(parts)


def page(shell):
    body = (
        LEAD
        + '<h2>Как устроен движок</h2>'
        + '<p>Один systemd-таймер на задачу → <code>infra/reglament/run.sh &lt;id&gt; '
          '\x27&lt;команда&gt;\x27</code> → <code>docker exec</code> в <code>dsh</code> с умолчанием '
          '<code>flock</code> от наложения; лог — <code>/var/log/reglament-&lt;id&gt;.log</code>; '
          'код ≠ 0 — строка P2 в <code>inbox/duty/ledger.md</code>, но пока открытый долг '
          'этой задачи с тем же кодом есть, повтор пишется только в лог и '
          '<code>inbox/reglament/runs.jsonl</code>; каждый прогон — строка в '
          '<code>inbox/reglament/runs.jsonl</code>. Секреты (Telegram, почта, GitHub) живут только '
          'в контейнере. Норма — тишина, проблема — уведомление.</p>'
        + '<h2>Задачи</h2>' + tasks_page.body()
        + savings_html()
    )
    return shell("Движок и задачи", "регламент без ИИ · таймеры · сэкономлено", body, "engine.html")

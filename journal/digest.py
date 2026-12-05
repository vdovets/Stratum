#!/usr/bin/env python3
"""Еженедельный дайджест журнала: одна запись в неделю со ссылками на вышедшее.

Правило редакции — `docs/editorial.md`: дайджест выходит по воскресеньям в 12:00
МСК, тег «итоги», RU+EN пара, один экран. Скрипт готовит черновик из реальных
записей недели: ничего не выдумывает и не дублирует обычные выпуски.

В воскресенье (первый день недели проекта) дайджест подводит итог **завершившейся**
недели — с прошлого воскресенья по субботу. Если за неё уже был выпуск, скрипт
пишет «пропускаю»: одна запись на неделю.

    python3 digest.py                 # сегодняшняя дата, неделя проекта
    python3 digest.py --dry-run       # напечатать, ничего не писать
    python3 digest.py --date 2026-12-06
    python3 digest.py --force         # перезаписать уже существующий дайджест

Если дайджест за эту неделю уже есть, скрипт выходит с кодом 0 и пишет
«уже есть» — повторный запуск не плодит посты.
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone

JOURNAL = os.path.dirname(os.path.abspath(__file__))
ENTRIES = os.path.join(JOURNAL, 'entries')
ENTRIES_EN = os.path.join(ENTRIES, 'en')
START = date(2026, 11, 29)
MSK = timezone(timedelta(hours=3))
WEEK_DAYS = 7
MONTHS_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля',
             'августа', 'сентября', 'октября', 'ноября', 'декабря']
MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
             'August', 'September', 'October', 'November', 'December']


def parse(text):
    meta, body = {}, text
    if text.startswith('---'):
        _, fm, body = text.split('---', 2)
        for line in fm.strip().splitlines():
            if ':' in line:
                key, value = line.split(':', 1)
                meta[key.strip()] = value.strip()
    return meta, body.strip()


def load(folder):
    out = []
    if not os.path.isdir(folder):
        return out
    for name in sorted(os.listdir(folder)):
        if not name.endswith('.md'):
            continue
        meta, body = parse(open(os.path.join(folder, name), encoding='utf-8').read())
        out.append({'slug': name[:-3], 'meta': meta, 'body': body})
    return out


def week_of(day):
    """Номер недели проекта и её первый день (недели считаем от старта)."""
    offset = (day - START).days
    if offset < 0:
        return 0, START
    return offset // WEEK_DAYS + 1, START + timedelta(days=(offset // WEEK_DAYS) * WEEK_DAYS)


def fmt_ru(d):
    return f'{d.day} {MONTHS_RU[d.month - 1]}'


def fmt_en(d):
    return f'{MONTHS_EN[d.month - 1]} {d.day}'


def brief(text, limit=110):
    text = (text or '').strip()
    return text if len(text) <= limit else text[:limit].rstrip(' ,.;') + '…'


def pick(posts, day_from, day_to):
    out = []
    for post in posts:
        if post['meta'].get('week'):
            continue  # прошлые дайджесты в новый не попадают
        try:
            d = date.fromisoformat(post['meta'].get('date', ''))
        except ValueError:
            continue
        if day_from <= d <= day_to:
            out.append(post)
    out.sort(key=lambda p: (p['meta'].get('date', ''), p['slug']))
    return out


def digest_ru(number, posts, day_from, day_to, publish):
    items = '\n'.join(
        f"- **{fmt_ru(date.fromisoformat(p['meta']['date']))}** — "
        f"[{p['meta'].get('title', p['slug'])}](/posts/{p['slug']}.html) — "
        f"{brief(p['meta'].get('summary', ''))}"
        for p in posts)
    first = posts[0]
    title = f'Неделя {number}: что вышло'
    summary = (f'Коротко о неделе {fmt_ru(day_from)} — {fmt_ru(day_to)}: '
               f'{len(posts)} записей и одна точка входа.')
    body = f"""## Что вышло

{items}

## Если читать одно

Начните с записи [{first['meta'].get('title', first['slug'])}](/posts/{first['slug']}.html) — она задаёт тон недели.

## Дальше

Обычные выпуски продолжаются: днём и ночью, по одной-две записи. Дайджест
выходит по воскресеньям и только если за неделю было что подытожить."""
    meta = {
        'title': title,
        'date': publish.isoformat(),
        'tags': 'итоги, журнал',
        'summary': summary,
        'week': day_from.isoformat(),
    }
    return meta, body


def digest_en(number, posts, day_from, day_to, publish):
    items = '\n'.join(
        f"- **{fmt_en(date.fromisoformat(p['meta']['date']))}** — "
        f"[{p['meta'].get('title', p['slug'])}](/en/posts/{p['slug']}.html) — "
        f"{brief(p['meta'].get('summary', ''))}"
        for p in posts)
    first = posts[0]
    title = f'Week {number}: what came out'
    summary = (f'The week of {fmt_en(day_from)} — {fmt_en(day_to)} in short: '
               f'{len(posts)} posts and one place to start.')
    body = f"""## What came out

{items}

## If you read one

Start with [{first['meta'].get('title', first['slug'])}](/en/posts/{first['slug']}.html) — it sets the tone of the week.

## Next

Regular issues continue, day and night, one or two posts at a time. The digest
comes out on Sundays, and only when the week had something to sum up."""
    meta = {
        'title': title,
        'date': publish.isoformat(),
        'tags': 'итоги, журнал',
        'summary': summary,
        'week': day_from.isoformat(),
    }
    return meta, body


def dump(meta, body):
    head = '\n'.join(f'{key}: {value}' for key, value in meta.items())
    return f'---\n{head}\n---\n\n{body}\n'


def main():
    args = sys.argv[1:]
    dry = '--dry-run' in args
    force = '--force' in args
    publish = datetime.now(MSK).date()
    if '--date' in args:
        publish = date.fromisoformat(args[args.index('--date') + 1])

    number, day_from = week_of(publish)
    if number < 1:
        print('digest: дата раньше старта проекта')
        return 1
    if day_from == publish:
        # Первый день недели: подводим итог завершившейся недели, а не пустого
        # первого дня новой. Так воскресный выпуск собирает прошлую неделю.
        number, day_from = week_of(publish - timedelta(days=1))
        day_to = day_from + timedelta(days=WEEK_DAYS - 1)
    else:
        day_to = min(day_from + timedelta(days=WEEK_DAYS - 1), publish)

    ru_posts = pick(load(ENTRIES), day_from, day_to)
    en_posts = pick(load(ENTRIES_EN), day_from, day_to)
    en_by_slug = {p['slug']: p for p in en_posts}

    existing = [p for p in load(ENTRIES) if p['meta'].get('week') == day_from.isoformat()]
    if existing and not force:
        print(f'digest: за неделю {day_from} уже есть — {existing[0]["slug"]}; пропускаю')
        return 0
    if not ru_posts:
        print(f'digest: за неделю {day_from} — {day_to} нет записей; пропускаю')
        return 0

    paired = [p for p in ru_posts if p['slug'] in en_by_slug]
    missing_en = [p['slug'] for p in ru_posts if p['slug'] not in en_by_slug]
    if missing_en:
        print('digest: нет EN-пары у ' + ', '.join(missing_en) + '; пропускаю')
        return 1

    slug = f'{publish.isoformat()}-weekly-digest'
    ru_meta, ru_body = digest_ru(number, ru_posts, day_from, day_to, publish)
    en_meta, en_body = digest_en(number, [en_by_slug[p['slug']] for p in paired], day_from, day_to, publish)

    if dry:
        print(f'== draft {slug} (week {number}, {day_from}..{day_to}, {len(paired)} posts)')
        print(dump(ru_meta, ru_body))
        print(dump(en_meta, en_body))
        return 0

    with open(os.path.join(ENTRIES, slug + '.md'), 'w', encoding='utf-8') as f:
        f.write(dump(ru_meta, ru_body))
    with open(os.path.join(ENTRIES_EN, slug + '.md'), 'w', encoding='utf-8') as f:
        f.write(dump(en_meta, en_body))
    print(f'digest: {slug} — неделя {number}, записей {len(paired)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())

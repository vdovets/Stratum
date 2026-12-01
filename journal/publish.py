#!/usr/bin/env python3
"""Публикация записи журнала в Telegram-канал.

Без аргумента берётся последняя запись (по имени файла). Можно указать слаг:
  python3 publish.py 2026-12-02-bot-prototype
  python3 publish.py 2026-12-02-bot-prototype --dry-run

Токен берётся из секретов моста, канал — из переменной TG_CHANNEL.
"""
import html, json, os, sys, urllib.parse, urllib.request

SECRETS = '/opt/stacks/tgbridge/secrets/bridge.env'
CHANNEL = os.environ.get('TG_CHANNEL', '@stratum_ai')
BASE = 'https://offlinenet.tech'


def token():
    for line in open(SECRETS):
        if line.startswith('TELEGRAM_BOT_TOKEN='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('нет TELEGRAM_BOT_TOKEN')


def load(slug=None):
    names = sorted(n for n in os.listdir('entries') if n.endswith('.md'))
    if not names:
        raise SystemExit('entries/: нет записей')
    if slug:
        name = slug if slug.endswith('.md') else slug + '.md'
        if name not in names:
            raise SystemExit(f'нет записи: entries/{name}')
    else:
        name = names[-1]
    text = open(os.path.join('entries', name), encoding='utf-8').read()
    meta = {}
    if text.startswith('---'):
        _, fm, _ = text.split('---', 2)
        for line in fm.strip().splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = v.strip()
    return meta, name[:-3]


def render(meta, slug):
    tags = ' '.join('#' + html.escape(t.strip()).replace(' ', '_')
                    for t in meta.get('tags', '').split(',') if t.strip())
    return (f"<b>{html.escape(meta.get('title', slug))}</b>\n\n"
            f"{html.escape(meta.get('summary', ''))}\n\n"
            f"{BASE}/posts/{slug}.html\n\n{tags}")


def post(tok, text):
    data = urllib.parse.urlencode({
        'chat_id': CHANNEL, 'text': text, 'parse_mode': 'HTML',
        'disable_web_page_preview': 'false'}).encode()
    req = urllib.request.Request(f'https://api.telegram.org/bot{tok}/sendMessage', data=data)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            j = json.load(r)
            print('posted:', j['result']['message_id'], j['result'].get('chat', {}).get('title'))
    except urllib.error.HTTPError as e:
        print('FAIL', e.code, e.read().decode()[:300])
        sys.exit(1)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if len(args) > 1:
        raise SystemExit('использование: publish.py [слаг] [--dry-run]')
    meta, slug = load(args[0] if args else None)
    text = render(meta, slug)
    if '--dry-run' in sys.argv[1:]:
        print(text)
        return
    post(token(), text)


if __name__ == '__main__':
    main()

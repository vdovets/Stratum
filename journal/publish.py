#!/usr/bin/env python3
"""Публикация записи журнала в Telegram-канал.

Публикуем короткий двуязычный анонс: русский заголовок и суть, английский
заголовок и суть, обе ссылки. Полные тексты — на сайте.

Без аргумента берётся последняя запись (по имени файла). Можно указать слаг:
  python3 publish.py 2026-12-02-bot-prototype
  python3 publish.py 2026-12-02-bot-prototype --dry-run

Токен берётся из секретов моста, канал — из переменной TG_CHANNEL.
"""
import html, json, os, sys, urllib.request

SECRETS = '/opt/stacks/tgbridge/secrets/bridge.env'
CHANNEL = os.environ.get('TG_CHANNEL', '@stratum_ai')
BASE = 'https://offlinenet.tech'


def token():
    for line in open(SECRETS):
        if line.startswith('TELEGRAM_BOT_TOKEN='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('нет TELEGRAM_BOT_TOKEN')


def parse_entry(path):
    text = open(path, encoding='utf-8').read()
    meta = {}
    if text.startswith('---'):
        _, fm, _ = text.split('---', 2)
        for line in fm.strip().splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = v.strip()
    return meta


def load(slug=None, lang='ru'):
    folder = os.path.join('entries', 'en') if lang == 'en' else 'entries'
    names = sorted(n for n in os.listdir(folder) if n.endswith('.md')) if os.path.isdir(folder) else []
    if not names and lang == 'en':
        return None, None
    if slug:
        name = slug if slug.endswith('.md') else slug + '.md'
        if name not in names:
            if lang == 'en':
                return None, None
            raise SystemExit(f'нет записи: {folder}/{name}')
    else:
        if not names:
            raise SystemExit(f'{folder}/: нет записей')
        name = names[-1]
    return parse_entry(os.path.join(folder, name)), name[:-3]


def asset_version():
    try:
        return open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'asset-version'),
                    encoding='utf-8').read().strip()
    except OSError:
        return ''


def render(meta, slug, en_meta):
    ver = asset_version()
    q = ('?v=' + ver) if ver else ''
    tags = ' '.join('#' + html.escape(t.strip()).replace(' ', '_')
                    for t in meta.get('tags', '').split(',') if t.strip())
    ru_url = f"{BASE}/posts/{slug}.html{q}"
    text = (f"<b>{html.escape(meta.get('title', slug))}</b>\n\n"
            f"{html.escape(meta.get('summary', ''))}\n\n"
            f'<a href="{ru_url}">Читать по-русски →</a>')
    if en_meta:
        en_url = f"{BASE}/en/posts/{slug}.html{q}"
        text += (f"\n\n<b>{html.escape(en_meta.get('title', slug))}</b>\n\n"
                 f"{html.escape(en_meta.get('summary', ''))}\n\n"
                 f'<a href="{en_url}">Read in English →</a>')
    return text + f"\n\n{tags}", ru_url


def post(tok, text, preview_url):
    payload = {
        'chat_id': CHANNEL, 'text': text, 'parse_mode': 'HTML',
        'link_preview_options': {
            'url': preview_url,
            'prefer_large_media': True,
            'show_above_text': False,
        },
    }
    data = json.dumps(payload).encode()
    req = urllib.request.Request(
        f'https://api.telegram.org/bot{tok}/sendMessage', data=data,
        headers={'Content-Type': 'application/json'})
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
    meta, slug = load(args[0] if args else None, 'ru')
    en_meta, _ = load(slug, 'en')
    text, ru_url = render(meta, slug, en_meta)
    if '--dry-run' in sys.argv[1:]:
        print(text)
        return
    post(token(), text, ru_url)


if __name__ == '__main__':
    main()

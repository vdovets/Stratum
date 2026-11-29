#!/usr/bin/env python3
"""Публикация последней записи журнала в Telegram-канал.
Токен берётся из секретов моста, канал — из переменной TG_CHANNEL."""
import json, os, re, sys, urllib.parse, urllib.request

SECRETS = '/opt/stacks/tgbridge/secrets/bridge.env'
CHANNEL = os.environ.get('TG_CHANNEL', '@stratum_ai')
BASE = 'https://offlinenet.tech'


def token():
    for line in open(SECRETS):
        if line.startswith('TELEGRAM_BOT_TOKEN='):
            return line.split('=', 1)[1].strip()
    raise SystemExit('нет TELEGRAM_BOT_TOKEN')


def latest():
    entries = sorted(os.listdir('entries'), reverse=True)
    name = entries[0]
    text = open(os.path.join('entries', name), encoding='utf-8').read()
    meta = {}
    if text.startswith('---'):
        _, fm, _ = text.split('---', 2)
        for line in fm.strip().splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip()] = v.strip()
    slug = name[:-3]
    return meta, slug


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
    meta, slug = latest()
    tags = ' '.join('#' + t.strip().replace(' ', '_') for t in meta.get('tags', '').split(',') if t.strip())
    text = (f"<b>{meta.get('title', slug)}</b>\n\n"
            f"{meta.get('summary', '')}\n\n"
            f"{BASE}/posts/{slug}.html\n\n{tags}")
    post(token(), text)


if __name__ == '__main__':
    main()

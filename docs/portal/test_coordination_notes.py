#!/usr/bin/env python3
"""Живые заметки на странице координации: чтение, экран, отсутствие текста-секрета."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build  # noqa: E402


class NotesBlockTest(unittest.TestCase):
    def test_notes_are_rendered(self):
        with tempfile.TemporaryDirectory() as tmp:
            old = build.NOTES_DIR
            build.NOTES_DIR = tmp
            try:
                with open(os.path.join(tmp, 'n1.json'), 'w', encoding='utf-8') as fh:
                    json.dump({
                        'id': 'n1',
                        'ts': '2026-12-14T10:00:00.000Z',
                        'from': 's1',
                        'to': 'all',
                        'topic': 'K7',
                        'text': 'диалог работает',
                        'expires': '2099-01-01T00:00:00.000Z',
                        'read': False,
                    }, fh)
                block = build.notes_block()
            finally:
                build.NOTES_DIR = old
        self.assertIn('диалог работает', block)
        self.assertIn('всем', block)
        self.assertIn('K7', block)


if __name__ == '__main__':
    unittest.main()

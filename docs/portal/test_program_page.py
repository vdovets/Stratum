#!/usr/bin/env python3
"""Тесты страниц программы: план, схема, событие в таблице, страница целиком."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import program_page  # noqa: E402
import spiral_page  # noqa: E402


class ProgramPageTest(unittest.TestCase):
    def test_flow_has_four_steps(self):
        svg = program_page._svg_flow(['вход', 'работа', 'проверка', 'шаг'])
        self.assertIn('вход', svg)
        self.assertIn('следующий шаг', svg)
        self.assertIn('<svg', svg)

    def test_overall_has_stages_and_contours(self):
        plan = program_page._load(program_page.PLAN, {})
        svg = program_page._svg_overall(plan)
        self.assertIn('E0', svg)
        self.assertIn('K1', svg)

    def test_event_appears_in_table(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'events.jsonl')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(json.dumps({
                    'schema_version': 1,
                    'ts': '2026-12-14T00:00:00Z',
                    'type': 'session.start',
                    'module': 'session',
                    'session': 's1',
                    'data': {'topic': 'проверка страницы', 'paths': ['docs/']},
                }) + '\n')
            old_events, old_legacy = program_page.EVENTS, program_page.LEGACY_EVENTS
            program_page.EVENTS = path
            program_page.LEGACY_EVENTS = path
            try:
                table = program_page._events_table()
            finally:
                program_page.EVENTS, program_page.LEGACY_EVENTS = old_events, old_legacy
        self.assertIn('session.start', table)
        self.assertIn('проверка страницы', table)

    def test_spiral_page_shows_event(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'events.jsonl')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(json.dumps({
                    'schema_version': 1,
                    'ts': '2026-12-14T00:00:00Z',
                    'type': 'session.start',
                    'module': 'session',
                    'session': 's1',
                    'data': {'topic': 'событие на /spiral.html', 'paths': ['docs/']},
                }) + '\n')
            old_events, old_legacy = spiral_page.EVENTS, spiral_page.LEGACY_EVENTS
            spiral_page.EVENTS = path
            spiral_page.LEGACY_EVENTS = path
            try:
                body = spiral_page.page(lambda title, subtitle, text, active: text)
            finally:
                spiral_page.EVENTS, spiral_page.LEGACY_EVENTS = old_events, old_legacy
        self.assertIn('событие на /spiral.html', body)

    def test_spiral_page_shows_beacon(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'beacons.jsonl')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(json.dumps({
                    'ts': '2026-12-14',
                    'key': 'page.right-drawer',
                    'entity': 'page:weather-clock',
                    'sign': 'факт',
                    'cost': '—',
                }) + '\n')
            old_beacons = spiral_page.BEACONS
            spiral_page.BEACONS = path
            try:
                body = spiral_page.page(lambda title, subtitle, text, active: text)
            finally:
                spiral_page.BEACONS = old_beacons
        self.assertIn('page.right-drawer', body)

    def test_spiral_beacons_empty(self):
        self.assertIn('Журнал маячков пуст', spiral_page._beacons_table([]))

    def test_page_has_plan_and_waiting(self):
        body = program_page.page(lambda title, subtitle, text, active: text)
        self.assertIn('E0', body)
        self.assertIn('Ждёт тебя', body)
        self.assertIn('Следующий промпт', body)


if __name__ == '__main__':
    unittest.main()

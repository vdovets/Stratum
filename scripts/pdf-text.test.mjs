/**
 * @file test pdf-text.test.mjs
 * @role Проверка `scripts/pdf-text.mjs`: извлечение текста из простого PDF,
 *       определение «текст похож на русский» и «текст битый». Нужна потому,
 *       что в контейнере нет pdftotext/python, и 12.12 разбор PDF писался
 *       самописным скриптом в /tmp (он и пропал).
 * @run node --test scripts/pdf-text.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfText, cyrillicRatio, looksLikeGarbage, macRomanTable } from './pdf-text.mjs';

/** Минимальный PDF с одной страницей и текстом Helvetica (без ToUnicode — MacRoman). */
function tinyPdf(text = 'Hello PDF 123') {
  const content = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let out = '%PDF-1.4\n';
  objs.forEach((body, idx) => {
    out += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  return Buffer.from(`${out}%%EOF\n`, 'latin1');
}

test('одна страница, текст извлекается', () => {
  const { pages, text } = extractPdfText(tinyPdf('Hello PDF 123'));
  assert.equal(pages.length, 1);
  assert.match(text, /Hello PDF 123/);
});

test('несколько страниц идут в порядке дерева, а не номеров объектов', () => {
  const doc = tinyPdf('Page one').toString('latin1').replace(
    '/Kids [3 0 R]',
    '/Kids [3 0 R 6 0 R]',
  );
  const second = [
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
    '<< /Length 33 >>\nstream\nBT /F1 24 Tf 72 700 Td (Second row) Tj ET\nendstream',
  ];
  const withSecond = `${doc}6 0 obj\n${second[0]}\nendobj\n7 0 obj\n${second[1]}\nendobj\n%%EOF\n`;
  const { pages } = extractPdfText(Buffer.from(withSecond, 'latin1'));
  assert.equal(pages.length, 2);
  assert.match(pages[1], /Second row/);
});

test('доля кириллицы: русский текст 1.0, латиница 0, смесь посередине', () => {
  assert.equal(cyrillicRatio('Привет мир'), 1);
  assert.equal(cyrillicRatio('Hello world'), 0);
  const mixed = cyrillicRatio('Привет world');
  assert.ok(mixed > 0.4 && mixed < 0.7, `смесь дала ${mixed}`);
  assert.equal(cyrillicRatio(''), 0);
});

test('битая кодировка распознаётся', () => {
  // `Äåòåë`, `Ñ…È` — так выглядит русский, прочитанный как MacRoman.
  assert.equal(looksLikeGarbage('Äåòåë§ó ÐÄÆ'), true);
  assert.equal(looksLikeGarbage('нормальный текст'), false);
  assert.equal(looksLikeGarbage('замена \uFFFD символа'), true);
});

test('таблица MacRoman: em dash и кавычки на своих местах', () => {
  const table = macRomanTable();
  assert.equal(table[0xd1 - 0x80], '—');
  assert.equal(table[0xc7 - 0x80], '«');
  assert.equal(table[0xc8 - 0x80], '»');
});

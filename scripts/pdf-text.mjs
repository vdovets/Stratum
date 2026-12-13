#!/usr/bin/env node
// pdf-text — вытащить текст из PDF без внешних утилит.
//
// Зачем: в контейнере `dsh` нет `pdftotext` и нет python. 12.12 разбор
// 12-страничного PDF шёл самописным скриптом в /tmp: три итерации на порядок
// страниц, кодировку MacRoman и токенизатор, а после сессии скрипт пропал.
// Теперь это инструмент в репозитории.
//
// Что умеет: FlateDecode-потоки, вложенное дерево страниц, Form XObject (`Do`),
// ToUnicode CMap (bfchar/bfrange, двухбайтовые Type0), MacRoman как запасной
// алфавит, перевод строки по смене `cm`-координаты.
//
// Использование:
//   node scripts/pdf-text.mjs файл.pdf           # текст в stdout
//   node scripts/pdf-text.mjs файл.pdf --stats   # только цифры (страницы, символы, доля кириллицы)
//   node scripts/pdf-text.mjs файл.pdf --pages 1-3
//
// Проверки качества: `cyrillicRatio` ловит кодировку-сюрприз (`Ñ`, `Ç` вместо
// тире и кавычек), `looksLikeGarbage` — `\uFFFD` и обрывки вроде `Äåòåë`.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/** Таблица MacRoman для байтов 0x80…0xFF (её использует Chrome при печати в PDF). */
export function macRomanTable() {
  const td = new TextDecoder('macintosh');
  const table = [];
  for (let i = 0x80; i <= 0xff; i++) table.push(td.decode(new Uint8Array([i])));
  return table;
}

/** Доля кириллицы среди букв: 0 — ни одной, 1 — только кириллица. */
export function cyrillicRatio(text) {
  const letters = String(text).match(/[A-Za-zА-Яа-яЁё]/g) || [];
  if (letters.length === 0) return 0;
  const cyr = letters.filter((ch) => /[А-Яа-яЁё]/.test(ch)).length;
  return cyr / letters.length;
}

/** Признаки битой кодировки: replacement-символ и латинские кракозябры вместо кириллицы. */
export function looksLikeGarbage(text) {
  const s = String(text);
  if (s.includes('\uFFFD')) return true;
  // `Äåòåë`, `Ñâ`, `Ç…È` — типичный признак «прочитали кириллицу как MacRoman».
  const mojibake = s.match(/[À-ÿ]{3,}/g) || [];
  return mojibake.length >= 2;
}

const REF = /(\d+)\s+(\d+)\s+obj\b/g;

function collectObjects(buf) {
  const latin = buf.toString('latin1');
  const starts = [];
  let m;
  while ((m = REF.exec(latin))) starts.push({ num: +m[1], idx: m.index, body: REF.lastIndex });
  const objs = new Map();
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1].idx : latin.length;
    const chunk = latin.slice(s.body, end);
    const eo = chunk.indexOf('endobj');
    const body = eo >= 0 ? chunk.slice(0, eo) : chunk;
    const si = body.indexOf('stream');
    let dict = body;
    let stream = null;
    if (si >= 0 && body.slice(0, si).includes('<<')) {
      dict = body.slice(0, si);
      let ds = s.body + si + 6;
      if (latin[ds] === '\r') ds++;
      if (latin[ds] === '\n') ds++;
      const ei = body.indexOf('endstream', si);
      stream = buf.subarray(ds, ei >= 0 ? s.body + ei : end);
    }
    objs.set(s.num, { dict, stream });
  }
  return objs;
}

function inflate(objs, num) {
  const o = objs.get(num);
  if (!o || !o.stream) return null;
  if (!/FlateDecode/.test(o.dict)) return o.stream;
  try {
    return zlib.inflateSync(o.stream);
  } catch {
    try {
      return zlib.inflateSync(o.stream, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    } catch {
      return null;
    }
  }
}

function refNum(text, key) {
  const m = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(text || '');
  return m ? +m[1] : null;
}

function dictOf(objs, num) {
  const o = objs.get(num);
  return o ? o.dict : '';
}

function hexToStr(hex) {
  if (hex.length <= 2) return String.fromCharCode(parseInt(hex, 16));
  let s = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return s;
}

function parseCMap(text) {
  const map = new Map();
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(p[1], 16), hexToStr(p[2]));
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const q of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g)) {
      const lo = parseInt(q[1], 16);
      const hi = parseInt(q[2], 16);
      if (q[3]) {
        const base = parseInt(q[3], 16);
        const width = q[3].length;
        for (let c = lo; c <= hi; c++) map.set(c, hexToStr((base + c - lo).toString(16).padStart(width, '0')));
      } else if (q[4]) {
        const arr = [...q[4].matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => hexToStr(x[1]));
        for (let c = lo; c <= hi; c++) map.set(c, arr[c - lo] ?? '');
      }
    }
  }
  return map;
}

function fontsOf(objs, res) {
  const fonts = new Map();
  let inner = null;
  const fm = /\/Font\s*<<([\s\S]*?)>>/.exec(res);
  if (fm) inner = fm[1];
  else {
    const ref = refNum(res, 'Font');
    if (ref !== null) inner = dictOf(objs, ref);
  }
  if (!inner) return fonts;
  for (const m of inner.matchAll(/\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R/g)) {
    const d = dictOf(objs, +m[2]);
    const tu = refNum(d, 'ToUnicode');
    const data = tu !== null ? inflate(objs, tu) : null;
    fonts.set(m[1], { cmap: data ? parseCMap(data.toString('latin1')) : null, twoByte: /\/Subtype\s*\/Type0/.test(d) });
  }
  return fonts;
}

function xobjectsOf(objs, res) {
  const map = new Map();
  const xm = /\/XObject\s*<<([\s\S]*?)>>/.exec(res);
  if (xm) for (const m of xm[1].matchAll(/\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R/g)) map.set(m[1], +m[2]);
  return map;
}

function mapString(str, font, table) {
  const mac = (code) => (code >= 0x80 && code <= 0xff ? table[code - 0x80] : String.fromCharCode(code));
  if (font && font.cmap && font.cmap.size > 0) {
    let out = '';
    if (font.twoByte) {
      for (let k = 0; k + 1 < str.length; k += 2) out += font.cmap.get((str.charCodeAt(k) << 8) | str.charCodeAt(k + 1)) ?? '';
    } else {
      for (let k = 0; k < str.length; k++) out += font.cmap.get(str.charCodeAt(k)) ?? mac(str.charCodeAt(k));
    }
    return out;
  }
  let out = '';
  for (let k = 0; k < str.length; k++) out += mac(str.charCodeAt(k));
  return out;
}

function decodeLiteral(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\') {
      out += c;
      continue;
    }
    const n = s[++i];
    if (n === 'n') out += '\n';
    else if (n === 'r') out += '\r';
    else if (n === 't') out += '\t';
    else if (n === '(' || n === ')' || n === '\\') out += n;
    else if (n >= '0' && n <= '7') {
      let oct = n;
      while (oct.length < 3 && s[i + 1] >= '0' && s[i + 1] <= '7') oct += s[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else if (n !== '\n') out += n;
  }
  return out;
}

function render(content, res, ctx, objs, table, depth = 0) {
  if (depth > 6) return;
  const fonts = fontsOf(objs, res);
  const xobjects = xobjectsOf(objs, res);
  const stack = [];
  let current = null;
  let i = 0;
  const n = content.length;
  const markLine = () => {
    if (ctx.lineY === null) ctx.lineY = ctx.cmY;
    else if (Math.abs(ctx.cmY - ctx.lineY) > 0.5) {
      ctx.text = `${ctx.text.replace(/[ \t]+$/, '')}\n`;
      ctx.lineY = ctx.cmY;
    }
  };
  while (i < n) {
    const c = content[i];
    if (c === '%') {
      while (i < n && content[i] !== '\n') i++;
      continue;
    }
    if (c === '(') {
      let depthP = 1;
      let j = i + 1;
      let s = '';
      while (j < n && depthP > 0) {
        const ch = content[j];
        if (ch === '\\') {
          s += ch + (content[j + 1] ?? '');
          j += 2;
          continue;
        }
        if (ch === '(') depthP++;
        if (ch === ')') {
          depthP--;
          if (depthP === 0) break;
        }
        s += ch;
        j++;
      }
      stack.push({ t: 'str', v: decodeLiteral(s) });
      i = j + 1;
      continue;
    }
    if (c === '<' && content[i + 1] === '<') {
      i += 2;
      continue;
    }
    if (c === '>' && content[i + 1] === '>') {
      i += 2;
      continue;
    }
    if (c === '<') {
      let j = i + 1;
      let s = '';
      while (j < n && content[j] !== '>') {
        s += content[j];
        j++;
      }
      const clean = s.replace(/\s+/g, '');
      let v = '';
      for (let k = 0; k + 1 < clean.length; k += 2) v += String.fromCharCode(parseInt(clean.substr(k, 2), 16));
      stack.push({ t: 'str', v });
      i = j + 1;
      continue;
    }
    if (c === '[') {
      stack.push({ t: '[' });
      i++;
      continue;
    }
    if (c === ']') {
      const arr = [];
      while (stack.length && stack[stack.length - 1].t !== '[') arr.unshift(stack.pop());
      if (stack.length) stack.pop();
      stack.push({ t: 'arr', v: arr });
      i++;
      continue;
    }
    if (c === '/') {
      let j = i + 1;
      let s = '';
      while (j < n && !/[\s/[\]<>()%]/.test(content[j])) {
        s += content[j];
        j++;
      }
      stack.push({ t: 'name', v: s });
      i = j;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    let j = i;
    let op = '';
    while (j < n && !/[\s/[\]<>()%{}]/.test(content[j])) {
      op += content[j];
      j++;
    }
    if (j === i) {
      i++;
      continue;
    }
    i = j;
    if (/^[-+.\d]+$/.test(op)) {
      stack.push({ t: 'num', v: parseFloat(op) });
      continue;
    }
    const args = stack.splice(0);
    const nums = args.filter((a) => a.t === 'num').map((a) => a.v);
    const strArg = () => args.filter((a) => a.t === 'str').pop();
    switch (op) {
      case 'cm':
        if (nums.length >= 6) ctx.cmY = nums[5];
        break;
      case 'Tf': {
        const nm = args.filter((a) => a.t === 'name').pop();
        if (nm) current = nm.v;
        break;
      }
      case 'Tj': {
        markLine();
        const st = strArg();
        if (st) ctx.text += mapString(st.v, fonts.get(current), table);
        break;
      }
      case 'TJ': {
        markLine();
        const arr = args.filter((a) => a.t === 'arr').pop();
        for (const el of arr?.v ?? []) {
          if (el.t === 'str') ctx.text += mapString(el.v, fonts.get(current), table);
          else if (el.t === 'num' && el.v < -110) ctx.text += ' ';
        }
        break;
      }
      case 'Do': {
        const nm = args.filter((a) => a.t === 'name').pop();
        const num = nm ? xobjects.get(nm.v) : undefined;
        if (num !== undefined) {
          const data = inflate(objs, num);
          if (data) render(data.toString('latin1'), dictOf(objs, num) || res, ctx, objs, table, depth + 1);
        }
        break;
      }
      default:
        break;
    }
  }
}

/** Страницы в порядке дерева `/Pages` (первый лист — первая страница). */
function pageOrder(objs) {
  const kidsOf = (num) => {
    const d = dictOf(objs, num);
    const k = /\/Kids\s*\[([\s\S]*?)\]/.exec(d);
    return k ? [...k[1].matchAll(/(\d+)\s+\d+\s+R/g)].map((x) => +x[1]) : null;
  };
  let root = null;
  for (const [num, o] of objs) if (/\/Type\s*\/Catalog/.test(o.dict)) {
    root = refNum(o.dict, 'Pages');
    if (root !== null) break;
  }
  if (root === null) return [...objs.keys()].filter((num) => /\/Type\s*\/Page[^s]/.test(dictOf(objs, num)));
  const out = [];
  (function walk(num) {
    const kids = kidsOf(num);
    if (!kids) {
      out.push(num);
      return;
    }
    kids.forEach(walk);
  })(root);
  return out;
}

/** Текст PDF: { pages: string[], text }. */
export function extractPdfText(buf) {
  const objs = collectObjects(buf);
  const table = macRomanTable();
  const pages = pageOrder(objs).map((num) => {
    const d = dictOf(objs, num);
    let res = '';
    const rRef = refNum(d, 'Resources');
    if (rRef !== null) res = dictOf(objs, rRef);
    else {
      const inline = /\/Resources\s*(<<[\s\S]*?>>\s*)/.exec(d);
      if (inline) res = inline[1];
    }
    const contents = [];
    const cRef = refNum(d, 'Contents');
    if (cRef !== null) contents.push(cRef);
    else {
      const arr = /\/Contents\s*\[([\s\S]*?)\]/.exec(d);
      if (arr) for (const x of arr[1].matchAll(/(\d+)\s+\d+\s+R/g)) contents.push(+x[1]);
    }
    const ctx = { text: '', cmY: 0, lineY: null };
    for (const c of contents) {
      const data = inflate(objs, c);
      if (data) render(data.toString('latin1'), res, ctx, objs, table);
    }
    return ctx.text.replace(/\n{3,}/g, '\n\n').trim();
  });
  return { pages, text: pages.join('\n\n') };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const file = process.argv[2];
  if (!file) {
    console.error('использование: node scripts/pdf-text.mjs <файл.pdf> [--stats] [--pages 1-3]');
    process.exit(2);
  }
  const { pages, text } = extractPdfText(fs.readFileSync(path.resolve(file)));
  const argOf = (name) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const range = argOf('--pages');
  let selected = pages;
  if (range) {
    const [from, to] = range.split('-').map(Number);
    selected = pages.slice((from || 1) - 1, to || from || pages.length);
  }
  if (process.argv.includes('--stats')) {
    const joined = selected.join('\n');
    console.log(
      JSON.stringify(
        {
          file: path.basename(file),
          pages: selected.length,
          chars: joined.length,
          cyrillic: Number(cyrillicRatio(joined).toFixed(2)),
          garbage: looksLikeGarbage(joined),
        },
        null,
        1,
      ),
    );
  } else {
    console.log(selected.join('\n\n===== PAGE =====\n\n'));
  }
}

const BOUND = '(?<![\\p{L}\\p{N}])';
const BOUND_END = '(?![\\p{L}\\p{N}])';
const DIRECTION_PATTERNS = {
  long: new RegExp(`${BOUND}(long|лонг|покупк[аи]?|buy|bullish|бычий)${BOUND_END}`, 'giu'),
  short: new RegExp(`${BOUND}(short|шорт|продаж[аи]?|sell|bearish|медвежий)${BOUND_END}`, 'giu'),
};
const STOP_WORD_RE = /(?<![\p{L}\p{N}])(?:стоп|stop(?:[\s-]?loss)?|sl)(?![\p{L}\p{N}])/iu;

const STOP_RE =
  /(?:стоп|stop(?:[-\s]?loss)?|sl)\s*[:\-–—=]?\s*\$?\s*([\d\s.,]+(?:[kк])?)/i;
const TAKE_RE = /(?:тейк[и]?|take[-\s]?profit|tp\d?|цел[ьия]|targets?)\s*[:\-–—=]?\s*([^\n]{0,120})/gi;
const ENTRY_RE =
  /(?:вход[аы]?|заход[аы]?|entry|входим|заходим|buy\s*zone|зона\s+входа)\s*(?:от|по|на)?\s*[:\-–—=]?\s*([^\n]{0,80})/gi;
const TF_RE =
  /(\b15m\b|\b30m\b|\b1h\b|\b2h\b|\b4h\b|\b1d\b|\b1w\b|интред[ей]|intraday|свинг|swing|скальп|scalp|день|недел[юия]|месяц)/i;
const LEVERAGE_RE = /(?:плеч[оа]|leverage|x)\s*[:\-–—]?\s*(\d{1,2})(?:\s*x)?/i;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Число из строки: «58 200», «58,2k», «$58.200», «58.2K». */
export function parseNumber(raw) {
  if (raw === null || raw === undefined) return null;
  let text = String(raw).trim().toLowerCase().replace(/\u00a0/g, ' ');
  const multiplier = /[kк]$/.test(text) ? 1_000 : /[mм]$/.test(text) ? 1_000_000 : 1;
  text = text.replace(/[kкmм]$/, '').replace(/[$€₽]/g, '').trim();
  text = text.replace(/\s+/g, '');
  if (text.includes(',') && text.includes('.')) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if (text.includes(',')) {
    const [, decimals = ''] = text.split(',');
    text = decimals.length === 3 ? text.replace(',', '') : text.replace(',', '.');
  } else if ((text.match(/\./g) ?? []).length > 1) {
    text = text.replace(/\./g, '');
  } else if (/^\d{1,3}\.\d{3}$/.test(text)) {
    text = text.replace('.', '');
  }
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? value * multiplier : null;
}

function numbersIn(segment) {
  const matches = String(segment).match(/\d[\d\s.,]*\d|\d/g) ?? [];
  const values = matches.map(parseNumber).filter((value) => Number.isFinite(value) && value > 0);
  return values;
}

function firstNumbers(segment, limit = 3) {
  return numbersIn(segment)
    .filter((value) => value > 100)
    .slice(0, limit);
}

export function detectDirection(text) {
  const long = (text.match(DIRECTION_PATTERNS.long) ?? []).length;
  const short = (text.match(DIRECTION_PATTERNS.short) ?? []).length;
  if (long === short) return null;
  return long > short ? 'long' : 'short';
}

export function parseSignal(text, { source = 'manual', createdAt = null, url = null } = {}) {
  const clean = String(text ?? '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (clean.length < 12) return null;

  const direction = detectDirection(clean);
  const entrySegment = [...clean.matchAll(ENTRY_RE)][0]?.[1] ?? null;
  const takeSegments = [...clean.matchAll(TAKE_RE)].map((match) => match[1]);
  const stopSegment = clean.match(STOP_RE)?.[1] ?? null;
  const leverage = clean.match(LEVERAGE_RE)?.[1] ?? null;
  const timeframe = clean.match(TF_RE)?.[1] ?? null;

  const entryNumbers = entrySegment ? firstNumbers(entrySegment, 2) : [];
  const targetsRaw = takeSegments
    .map((segment) => segment.split(STOP_WORD_RE)[0])
    .flatMap((segment) => firstNumbers(segment, 4));
  const targets = [...new Set(targetsRaw)];

  const stop = stopSegment ? parseNumber(stopSegment.match(/\d[\d\s.,]*\d|\d/)?.[0]) : null;

  const hasStructure = direction && (entryNumbers.length > 0 || targets.length > 0);
  if (!hasStructure) {
    return {
      kind: 'post',
      direction,
      entry: null,
      stop: null,
      targets: [],
      timeframe,
      leverage: leverage ? Number(leverage) : null,
      confidence: null,
      createdAt: createdAt ?? new Date().toISOString(),
      source: { name: source, kind: source.startsWith('@') ? 'telegram' : 'manual' },
      url,
      text: clean.slice(0, 900),
    };
  }

  const entry =
    entryNumbers.length === 0
      ? null
      : entryNumbers.length === 1
        ? { from: entryNumbers[0], to: entryNumbers[0] }
        : { from: Math.min(...entryNumbers), to: Math.max(...entryNumbers) };

  const tags = [];
  if (/свинг|swing/i.test(clean)) tags.push('свинг');
  if (/скальп|scalp/i.test(clean)) tags.push('скальп');
  if (/интред|intraday/i.test(clean)) tags.push('интрадей');
  if (/пробой|breakout/i.test(clean)) tags.push('пробой');
  if (/отскок|bounce/i.test(clean)) tags.push('отскок');
  if (/ликвидац|liquidation/i.test(clean)) tags.push('ликвидации');

  const completeness =
    (entry ? 1 : 0) + (targets.length > 0 ? 1 : 0) + (stop ? 1 : 0);
  const confidence = entry && targets.length > 0 && stop ? 'high' : completeness >= 2 ? 'medium' : 'low';

  return {
    kind: 'signal',
    direction,
    entry,
    stop,
    targets: targets.slice(0, 5),
    timeframe,
    leverage: leverage ? clamp(Number(leverage), 1, 125) : null,
    confidence,
    createdAt: createdAt ?? new Date().toISOString(),
    source: { name: source, kind: source.startsWith('@') ? 'telegram' : 'manual' },
    url,
    text: clean.slice(0, 900),
    tags,
  };
}

/**
 * @file infra/spiral-finance/extras.mjs
 * @role Budget/alerts, ROI/savings, anomalies and export for finance-snapshot.
 *       Honest empty states; no network/keys; MSK periods (Europe/Moscow, UTC+3).
 * @exports median, buildExtras, buildExport
 */
export function median(values) {
  const list = (values || []).map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  if (!list.length) return null
  const mid = Math.floor(list.length / 2)
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

function money(value) {
  if (value === null || value === undefined || value === '') return null
  return Number.isFinite(Number(value)) ? Number(value) : null
}

export function buildExtras(snapshot, { budget = null, now = Date.now() } = {}) {
  const rows = Array.isArray(snapshot?.sessions) ? snapshot.sessions : []
  const days = Array.isArray(snapshot?.byDay) ? snapshot.byDay : []
  const totals = snapshot?.totals || {}
  const spentUsd = money(totals.costUsd)
  const daysCosts = days.map((d) => d.costUsd).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number)
  const sessionsCosts = rows.map((r) => r.costUsd).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number)
  const dailyMedian = median(daysCosts)
  const sessionMedian = median(sessionsCosts)
  const refUsd = dailyMedian == null ? null : Number((dailyMedian * 2).toFixed(6))

  const monthlyUsd = budget && budget.monthlyUsd != null && Number.isFinite(Number(budget.monthlyUsd)) && Number(budget.monthlyUsd) > 0 ? Number(budget.monthlyUsd) : null
  let state
  if (monthlyUsd == null) {
    state = {
      status: 'не задан',
      monthlyUsd: null,
      spentUsd,
      remainingUsd: null,
      usedShare: null,
      runwayDays: null,
      referenceUsd: refUsd,
      referenceNote: refUsd == null ? '2× медианы дневной стоимости: нет ценных дней — ориентир не рассчитан' : 'ориентир 0019: 2× медианы дневной стоимости (не бюджет)',
    }
  } else {
    const remaining = spentUsd == null ? null : monthlyUsd - spentUsd
    const usedShare = spentUsd == null ? null : spentUsd / monthlyUsd
    const pricedDays = daysCosts.length
    const avgDaily = pricedDays ? spentUsd / pricedDays : null
    state = {
      status: remaining != null && remaining < 0 ? 'превышен' : 'задан',
      monthlyUsd,
      spentUsd,
      remainingUsd: remaining == null ? null : Number(remaining.toFixed(6)),
      usedShare,
      runwayDays: remaining == null || avgDaily == null || avgDaily <= 0 ? null : Math.max(0, Math.floor(remaining / avgDaily)),
      referenceUsd: refUsd,
      referenceNote: 'месячный бюджет из var/finance/budget.json; 2× медианы — ориентир 0019',
    }
  }
  const alerts = []
  if (monthlyUsd == null) {
    alerts.push({ level: 'info', kind: 'budget', message: 'бюджет не задан; 2× медианы — только ориентир' })
  } else if (state.usedShare != null) {
    if (state.usedShare >= 1) alerts.push({ level: 'warn', kind: 'budget', message: `бюджет превышен: ${(state.usedShare * 100).toFixed(0)}%` })
    else if (state.usedShare >= 0.8) alerts.push({ level: 'warn', kind: 'budget', message: `бюджет израсходован на ${(state.usedShare * 100).toFixed(0)}%` })
  }
  const anomalies = []
  if (dailyMedian == null || dailyMedian <= 0) {
    anomalies.push({ level: 'info', kind: 'none', message: 'аномалии не рассчитаны: недостаточно ценных дней/сессий (честно пусто)' })
  } else {
    for (const d of days) {
      if (d.costUsd == null || !Number.isFinite(Number(d.costUsd))) continue
      if (Number(d.costUsd) > refUsd) anomalies.push({ level: 'warn', kind: 'day', id: d.day, costUsd: Number(d.costUsd), medianUsd: dailyMedian, ratio: Number((Number(d.costUsd) / dailyMedian).toFixed(2)), message: `день ${d.day}: $${Number(d.costUsd).toFixed(4)} > 2× медианы $${dailyMedian.toFixed(4)}` })
    }
    const sessionThreshold = sessionMedian == null ? null : sessionMedian * 2
    if (sessionThreshold != null && sessionThreshold > 0) {
      for (const r of rows) {
        if (r.costUsd == null || !Number.isFinite(Number(r.costUsd))) continue
        if (Number(r.costUsd) > sessionThreshold) anomalies.push({ level: 'warn', kind: 'session', id: r.id, title: r.title || r.id, costUsd: Number(r.costUsd), medianUsd: sessionMedian, ratio: Number((Number(r.costUsd) / sessionMedian).toFixed(2)), message: `сессия ${r.title || r.id}: $${Number(r.costUsd).toFixed(4)} > 2× медианы $${sessionMedian.toFixed(4)}` })
      }
    }
    if (!anomalies.length) anomalies.push({ level: 'info', kind: 'none', message: 'аномалий нет: стоимость не выше 2× медианы' })
  }

  const savings = {
    cacheEffectUsd: money(totals.cacheSavingsUsd),
    cacheNote: totals.cacheSavingsUsd == null ? 'нет данных для эффекта кэша (нужны цены вход/кэш)' : 'эффект кэша провайдера: сколько стоило бы без кэш-чтения по цене входа (не заслуга нашего плагина)',
    pluginEffect: { status: 'не измерено', note: 'нужен одинаковый baseline до/после; иначе честно «не измерено»' },
    reglamentShare: snapshot?.scheduled?.share ?? null,
    unclassifiedShare: snapshot?.unclassified?.share ?? null,
    subagentsShare: snapshot?.subagents?.share ?? null,
  }
  return {
    schema: 'finance-extras/1',
    generatedAt: new Date(now).toISOString(),
    timezone: 'Europe/Moscow',
    budget: state,
    alerts,
    anomalies: anomalies.slice(0, 50),
    anomaliesCount: anomalies.filter((a) => a.kind !== 'none').length,
    savings,
    note: 'пустые/неценные данные не заменяются нулём или выдумкой; порог аномалии — 2× медианы (ориентир 0019)',
  }
}

export function buildExport(snapshot, { format = 'json', days = 30, from = '', to = '' } = {}) {
  const fmt = String(format || 'json').toLowerCase()
  const rows = (Array.isArray(snapshot?.sessions) ? snapshot.sessions : []).map((r) => {
    const ms = Number(r.firstAt) || 0
    const day = ms ? new Date(ms + 3 * 3600000).toISOString().slice(0, 10) : ''
    return {
      id: r.id, dateMsk: day, title: r.title || '', model: r.model || '', provider: r.provider || '',
      scheduled: Boolean(r.scheduled), subagent: Boolean(r.subagent), taskId: r.taskId || '',
      requests: Number(r.requests) || 0, tokens: Number(r.tokens?.total) || 0,
      costUsd: r.costUsd == null ? '' : Number(r.costUsd), unpriced: Boolean(r.unpricedRequests),
    }
  }).filter((r) => {
    if (from && r.dateMsk && r.dateMsk < from) return false
    if (to && r.dateMsk && r.dateMsk > to) return false
    if (!from && !to && days && r.dateMsk) {
      const anchor = Date.parse(snapshot?.generatedAt || '') || Date.now()
      const min = new Date(anchor + 3 * 3600000 - days * 86400000).toISOString().slice(0, 10)
      if (r.dateMsk < min) return false
    }
    return true
  })
  const meta = {
    schema: 'finance-export/1',
    generatedAt: snapshot?.generatedAt || null,
    timezone: 'Europe/Moscow',
    period: { days, from: from || null, to: to || null, timezone: 'Europe/Moscow' },
    rowsCount: rows.length,
  }
  if (fmt === 'csv') {
    const header = ['id', 'date_msk', 'title', 'model', 'provider', 'scheduled', 'subagent', 'task_id', 'requests', 'tokens', 'cost_usd', 'unpriced']
    const esc = (v) => {
      const s = v == null ? '' : String(v)
      return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
    }
    const lines = [header.join(',')]
    for (const r of rows) {
      lines.push([r.id, r.dateMsk, r.title, r.model, r.provider, r.scheduled, r.subagent, r.taskId, r.requests, r.tokens, r.costUsd, r.unpriced].map(esc).join(','))
    }
    return { format: 'csv', meta, body: lines.join('\n') + '\n', rows }
  }
  return { format: 'json', meta, body: JSON.stringify({ schema: meta.schema, generatedAt: meta.generatedAt, timezone: meta.timezone, meta, rows }, null, 2) + '\n', rows }
}

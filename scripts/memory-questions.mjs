/**
 * @file scripts/memory-questions.mjs
 * @role Наборы вопросов качества памяти: smoke A (12, неизменный) и расширенный B
 *       (30 положительных + 3 отрицательных, отдельная базовая линия 15.12).
 *       Ожидаемые документы проставлены заранее, независимо от выдачи поиска.
 * @exports SMOKE_QUESTIONS, EXPANDED_QUESTIONS, NEGATIVE_QUESTIONS
 */

/** Набор A: smoke/приёмка. Менять нельзя — сломается сравнение прогонов. */
export const SMOKE_QUESTIONS = [
  { q: 'куда уходят бэкапы и как проверить их целостность', expect: 'docs/offsite-backup.md' },
  { q: 'что писать в карточке сессии', expect: 'docs/spiral/protocol.md' },
  { q: 'как работает поиск по смыслу по документам', expect: 'docs/memory-search.md' },
  { q: 'почему ollama ограничена по ядрам и свопу', expect: 'docs/history/2026-12-13-ollama-limits.md' },
  { q: 'правила веток и версий перед PR', expect: 'docs/branch-guard.md' },
  { q: 'как синхронизируются параллельные сессии', expect: 'docs/parallel-sessions.md' },
  { q: 'что такое стражи сессии и что они проверяют', expect: 'docs/spiral/protocol.md' },
  { q: 'как выдаются и ротируются токены моста', expect: 'docs/stratum-mcp-tokens.md' },
  { q: 'как восстановить сервис после падения', expect: 'docs/recovery.md' },
  { q: 'как устроены кросс-тесты контура', expect: 'docs/recon/PLAN.md' },
  { q: 'какие плагины стоят и почему им доверяем', expect: 'docs/dsh-plugins.md' },
  { q: 'как деплоить телеграм-бота', expect: 'docs/telegram-bridge.md' },
]

/** Набор B: 30 положительных вопросов для отдельной базовой линии (не smoke). */
export const EXPANDED_QUESTIONS = [
  { q: 'какие папки исключаются из ночного бэкапа и почему', expect: 'docs/offsite-backup.md' },
  { q: 'как проверить, что бэкап действительно восстанавливается', expect: 'docs/backup-checks.md' },
  { q: 'что делать, если сервер пропал полностью', expect: 'docs/recovery.md' },
  { q: 'как устроена карта знаний и чем она отличается от смыслового индекса', expect: 'docs/knowledge-map.md' },
  { q: 'почему в проекте отказались от векторной базы данных для памяти', expect: 'docs/decisions/0020-project-memory.md' },
  { q: 'как собирается индекс памяти ночью и что делает таймер', expect: 'docs/memory-search.md' },
  { q: 'как измерить качество поиска памяти и какие пороги', expect: 'docs/memory-quality.md' },
  { q: 'какие контракты у модуля памяти Search/Embed/IndexSnapshot/Provider', expect: 'docs/memory-contracts.md' },
  { q: 'что случилось при переезде сборки памяти из контейнера dsh', expect: 'docs/history/memory-index-2026-12-14.md' },
  { q: 'как устроен мост к ноутбуку и почему он нужен для Perplexity', expect: 'docs/laptop-bridge.md' },
  { q: 'как сузили набор инструментов сенсора через прокси', expect: 'docs/laptop-sensor-lazy.md' },
  { q: 'какие грабли при работе с Windows на ноутбуке владельца', expect: 'docs/windows-desktop.md' },
  { q: 'как устроены темы и чаты в телеграм-мосте', expect: 'docs/telegram-bridge.md' },
  { q: 'как перепривязать тему после сбоя', expect: 'docs/telegram-bridge-rebind.md' },
  { q: 'как устроен реестр тем и зачем он нужен', expect: 'docs/topics-registry.md' },
  { q: 'как Plane и DSH синхронизируют статусы задач', expect: 'docs/plane-engine.md' },
  { q: 'как работает приёмник вебхуков Plane', expect: 'docs/plane-telegram.md' },
  { q: 'что проверяет кросс-тест контура и как читать матрицу', expect: 'docs/recon/PLAN.md' },
  { q: 'какие объекты есть в реестре контура', expect: 'docs/recon/registry.md' },
  { q: 'какие правила у устава Спирали', expect: 'docs/spiral/charter.md' },
  { q: 'как записываются события Спирали и какие типы есть', expect: 'docs/spiral/events.md' },
  { q: 'как ставить цель и план в начале сессии', expect: 'docs/plan-and-goal.md' },
  { q: 'какие границы у контура секретов и как читать секреты', expect: 'docs/secrets-contour.md' },
  { q: 'что такое план тестирования безопасности', expect: 'docs/security-test-plan.md' },
  { q: 'как добавить новый сервис в инфраструктуру', expect: 'docs/runbook.md' },
  { q: 'какие стеки и домены есть в инвентаре', expect: 'docs/inventory.md' },
  { q: 'как ротируются токены моста Stratum', expect: 'docs/stratum-mcp-tokens.md' },
  { q: 'как устроен монитор Kuma и как менять его без UI', expect: 'docs/kuma-monitor.md' },
  { q: 'как проверить ветку и версии перед PR', expect: 'docs/branch-guard.md' },
  { q: 'как выжимка журналов ищет по истории сессий', expect: 'docs/recall.md' },
]

/** Отрицательные вопросы: ответа в корпусе нет; для честной проверки «нет ответа». */
export const NEGATIVE_QUESTIONS = [
  { q: 'какая цена токена у DeepSeek API в феврале 2027 года' },
  { q: 'какой порт у нового сервиса, который ещё не проектировался' },
  { q: 'сколько людей работает в отделе продаж' },
]

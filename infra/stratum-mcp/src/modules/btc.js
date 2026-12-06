/**
 * Модуль «btc» — первый источник данных Stratum. Ядро MCP про BTC не знает:
 * модуль объявляет инструменты, их схемы и обработчики; ядро лишь включает
 * разрешённые модули и фильтрует список по allow-списку клиента.
 */
const MAX_LIMIT = 50;

function invalid(message) {
  const error = new Error(message);
  error.code = 'INVALID_PARAMS';
  return error;
}

export function btcModule({ source }) {
  return {
    id: 'btc',
    version: '0.1.0',
    description: 'BTC: журнал сигналов из каналов и снимок рынка',
    tools: [
      {
        name: 'recent_signals',
        description:
          'Последние сигналы журнала Stratum: направление, вход, цели, источник, время. ' +
          'Только чтение, максимум 50 записей.',
        inputSchema: {
          type: 'object',
          properties: {
            limit: {
              type: 'integer',
              description: 'Сколько последних сигналов вернуть (1..50), по умолчанию 20',
              minimum: 1,
              maximum: MAX_LIMIT,
            },
          },
          additionalProperties: false,
        },
        async call(args = {}) {
          const limit = args.limit === undefined ? 20 : args.limit;
          if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
            throw invalid(`limit должен быть целым 1..${MAX_LIMIT}`);
          }
          return source.signals({ limit });
        },
      },
      {
        name: 'market_snapshot',
        description:
          'Снимок рынка: цена, изменение за сутки, фандинг, открытый интерес, доминация. ' +
          'Только чтение; сейчас поддерживается market=btc.',
        inputSchema: {
          type: 'object',
          properties: {
            market: {
              type: 'string',
              description: 'Рынок; поддерживается только btc',
              enum: ['btc'],
            },
          },
          additionalProperties: false,
        },
        async call(args = {}) {
          const market = args.market ?? 'btc';
          if (market !== 'btc') throw invalid('поддерживается только market=btc');
          return source.snapshot();
        },
      },
    ],
  };
}

export const BTC_META = { id: 'btc', version: '0.1.0' };

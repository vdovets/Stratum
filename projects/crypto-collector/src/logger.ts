export type Level = 'debug' | 'info' | 'warn' | 'error';

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let threshold = ORDER.info;

export function setLevel(level: Level): void {
    threshold = ORDER[level];
}

type Fields = Record<string, unknown>;

function normalize(value: unknown): unknown {
    if (value instanceof Error) {
        return { name: value.name, message: value.message, stack: value.stack };
    }
    return value;
}

function emit(level: Level, msg: string, fields?: Fields): void {
    if (ORDER[level] < threshold) return;

    const payload: Record<string, unknown> = {
        ts: new Date().toISOString(),
        level,
        msg,
    };
    if (fields) {
        for (const [key, value] of Object.entries(fields)) {
            payload[key] = normalize(value);
        }
    }
    process.stdout.write(`${JSON.stringify(payload)}\n`);
}

export const log = {
    debug(msg: string, fields?: Fields): void {
        emit('debug', msg, fields);
    },
    info(msg: string, fields?: Fields): void {
        emit('info', msg, fields);
    },
    warn(msg: string, fields?: Fields): void {
        emit('warn', msg, fields);
    },
    error(msg: string, fields?: Fields): void {
        emit('error', msg, fields);
    },
};

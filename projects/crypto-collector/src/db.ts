import { Pool } from 'pg';
import type { PoolConfig } from 'pg';
import { readSecret } from './secrets.js';

export function buildPoolConfig(overrides: Partial<PoolConfig> = {}): PoolConfig {
    const password = readSecret('PGPASSWORD');
    const config: PoolConfig = {
        host: process.env['PGHOST'] ?? 'db',
        port: Number(process.env['PGPORT'] ?? 5432),
        database: process.env['PGDATABASE'] ?? 'crypto',
        user: process.env['PGUSER'] ?? 'collector',
        max: Number(process.env['PGPOOL_MAX'] ?? 5),
        application_name: 'crypto-collector',
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
    };
    if (password !== undefined) {
        config.password = password;
    }
    return { ...config, ...overrides };
}

export function createPool(overrides: Partial<PoolConfig> = {}): Pool {
    return new Pool(buildPoolConfig(overrides));
}

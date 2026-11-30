import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import type { ClientConfig } from 'pg';
import { readSecret, requireSecret } from './secrets.js';
import { log, setLevel } from './logger.js';

const SQL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql');
const MIGRATION_LOCK = 4_242_001;

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureRole(client: Client, role: string, password: string): Promise<void> {
    const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    const quotedRole = client.escapeIdentifier(role);
    const quotedPassword = client.escapeLiteral(password);

    if (!rowCount) {
        await client.query(`CREATE ROLE ${quotedRole} LOGIN PASSWORD ${quotedPassword}`);
        log.info('role created', { role });
    } else {
        await client.query(`ALTER ROLE ${quotedRole} LOGIN PASSWORD ${quotedPassword}`);
    }
    await client.query(`ALTER ROLE ${quotedRole} NOSUPERUSER NOCREATEDB NOCREATEROLE`);
}

async function applyMigrations(client: Client): Promise<string[]> {
    const files = (await readdir(SQL_DIR)).filter((name) => name.endsWith('.sql')).sort();
    if (files.length === 0) {
        throw new Error(`no migrations found in ${SQL_DIR}`);
    }

    const applied = new Set<string>();
    const { rows } = await client.query<{ version: string }>('SELECT version FROM schema_migrations');
    for (const row of rows) applied.add(row.version);

    const freshly: string[] = [];
    for (const file of files) {
        if (applied.has(file)) continue;
        const sql = await readFile(path.join(SQL_DIR, file), 'utf8');

        await client.query('BEGIN');
        try {
            await client.query(sql);
            await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw new Error(`migration ${file} failed: ${(error as Error).message}`, { cause: error });
        }
        freshly.push(file);
        log.info('migration applied', { file });
    }

    return freshly;
}

async function grantPrivileges(client: Client): Promise<void> {
    const { rows } = await client.query<{ db: string }>('SELECT current_database() AS db');
    const database = rows[0]?.db;
    if (!database) throw new Error('cannot determine database name');
    const quotedDb = client.escapeIdentifier(database);

    await client.query(`GRANT CONNECT ON DATABASE ${quotedDb} TO collector, grafana`);
    await client.query('GRANT USAGE ON SCHEMA public TO collector, grafana');

    await client.query('GRANT SELECT ON ALL TABLES IN SCHEMA public TO grafana');
    await client.query('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO grafana');

    await client.query('GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO collector');
    await client.query(
        'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO collector',
    );
    await client.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO collector');
}

async function connectWithRetry(config: ClientConfig, attempts = 30): Promise<Client> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const client = new Client(config);
        try {
            await client.connect();
            return client;
        } catch (error) {
            lastError = error;
            await client.end().catch(() => undefined);
            log.warn('db is not ready, retrying', { attempt });
            await sleep(2_000);
        }
    }
    throw lastError instanceof Error ? lastError : new Error('cannot connect to the database');
}

async function main(): Promise<void> {
    setLevel('info');

    const clientConfig: ClientConfig = {
        host: process.env['PGHOST'] ?? 'db',
        port: Number(process.env['PGPORT'] ?? 5432),
        database: process.env['PGDATABASE'] ?? 'crypto',
        user: process.env['PGUSER'] ?? 'crypto',
        application_name: 'crypto-migrate',
    };
    const password = readSecret('PGPASSWORD');
    if (password !== undefined) clientConfig.password = password;

    const client = await connectWithRetry(clientConfig);

    try {
        await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
        try {
            await client.query(`
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version    text PRIMARY KEY,
                    applied_at timestamptz NOT NULL DEFAULT now()
                )`);

            const applied = await applyMigrations(client);

            if (process.env['MIGRATE_SKIP_ROLES'] !== '1') {
                const collectorPassword = requireSecret('COLLECTOR_PASSWORD');
                const grafanaPassword = requireSecret('GRAFANA_PASSWORD');
                await ensureRole(client, 'collector', collectorPassword);
                await ensureRole(client, 'grafana', grafanaPassword);
                await grantPrivileges(client);
                log.info('roles and grants ensured');
            }

            log.info('migrations complete', { applied: applied.length, schemaDir: SQL_DIR });
        } finally {
            await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]);
        }
    } finally {
        await client.end();
    }
}

main().catch((error: unknown) => {
    log.error('migration failed', { error });
    process.exit(1);
});

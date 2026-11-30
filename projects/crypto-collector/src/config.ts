import { readFileSync } from 'node:fs';
import { parse as parseYaml } from 'yaml';
import type { Level } from './logger.js';

export interface VenueConfig {
    id: 'binance-spot';
    kind: 'spot';
    restUrl: string;
    wsUrl: string;
}

export interface UniverseConfig {
    mode: 'top' | 'manual';
    size: number;
    quote: string;
    minQuoteVolume24h: number;
    excludeBases: string[];
    denySymbols: string[];
    refreshSeconds: number;
}

export interface BackfillConfig {
    days: number;
    requestsPerMinute: number;
}

export interface HealthConfig {
    port: number;
    staleAfterSeconds: number;
}

export interface Config {
    venue: VenueConfig;
    universe: UniverseConfig;
    symbols: string[];
    backfill: BackfillConfig;
    health: HealthConfig;
    logLevel: Level;
}

type Mapping = Record<string, unknown>;

function mapping(value: unknown, path: string): Mapping {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`config: ${path} must be a mapping`);
    }
    return value as Mapping;
}

function text(value: unknown, path: string, fallback?: string): string {
    if (value === undefined || value === null) {
        if (fallback === undefined) throw new Error(`config: ${path} is required`);
        return fallback;
    }
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error(`config: ${path} must be a non-empty string`);
    }
    return value.trim();
}

function integer(value: unknown, path: string, fallback: number, min: number, max: number): number {
    if (value === undefined || value === null) return fallback;
    if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new Error(`config: ${path} must be an integer`);
    }
    if (value < min || value > max) {
        throw new Error(`config: ${path} must be between ${min} and ${max}`);
    }
    return value;
}

function stringArray(value: unknown, path: string): string[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        throw new Error(`config: ${path} must be an array of strings`);
    }
    return value.map((item) => (item as string).trim().toUpperCase()).filter((item) => item.length > 0);
}

function logLevel(value: unknown): Level {
    const level = text(value, 'log_level', 'info');
    if (level !== 'debug' && level !== 'info' && level !== 'warn' && level !== 'error') {
        throw new Error('config: log_level must be debug, info, warn or error');
    }
    return level;
}

export function parseConfig(raw: unknown): Config {
    const root = mapping(raw, 'root');
    const venueRaw = mapping(root['venue'] ?? {}, 'venue');
    const universeRaw = mapping(root['universe'] ?? {}, 'universe');
    const backfillRaw = mapping(root['backfill'] ?? {}, 'backfill');
    const healthRaw = mapping(root['health'] ?? {}, 'health');

    const venueId = text(venueRaw['id'], 'venue.id', 'binance-spot');
    if (venueId !== 'binance-spot') {
        throw new Error('config: venue.id must be binance-spot for now');
    }

    const kind = text(venueRaw['kind'], 'venue.kind', 'spot');
    if (kind !== 'spot') {
        throw new Error('config: venue.kind must be spot for now');
    }

    const quote = text(universeRaw['quote'], 'universe.quote', 'USDT').toUpperCase();
    const mode = text(universeRaw['mode'], 'universe.mode', 'top');
    if (mode !== 'top' && mode !== 'manual') {
        throw new Error('config: universe.mode must be top or manual');
    }

    const symbols = stringArray(root['symbols'], 'symbols');

    return {
        venue: {
            id: 'binance-spot',
            kind: 'spot',
            restUrl: text(venueRaw['rest_url'], 'venue.rest_url', 'https://api.binance.com'),
            wsUrl: text(venueRaw['ws_url'], 'venue.ws_url', 'wss://stream.binance.com:9443/stream'),
        },
        universe: {
            mode,
            size: integer(universeRaw['size'], 'universe.size', 30, 1, 500),
            quote,
            minQuoteVolume24h: integer(
                universeRaw['min_quote_volume_24h'],
                'universe.min_quote_volume_24h',
                5_000_000,
                0,
                Number.MAX_SAFE_INTEGER,
            ),
            excludeBases: stringArray(universeRaw['exclude_bases'], 'universe.exclude_bases'),
            denySymbols: stringArray(universeRaw['deny_symbols'], 'universe.deny_symbols'),
            refreshSeconds: integer(
                universeRaw['refresh_seconds'],
                'universe.refresh_seconds',
                21_600,
                300,
                86_400,
            ),
        },
        symbols,
        backfill: {
            days: integer(backfillRaw['days'], 'backfill.days', 730, 1, 3_650),
            requestsPerMinute: integer(
                backfillRaw['requests_per_minute'],
                'backfill.requests_per_minute',
                240,
                10,
                1_200,
            ),
        },
        health: {
            port: integer(healthRaw['port'], 'health.port', 8080, 1, 65_535),
            staleAfterSeconds: integer(
                healthRaw['stale_after_seconds'],
                'health.stale_after_seconds',
                180,
                30,
                3_600,
            ),
        },
        logLevel: logLevel(root['log_level']),
    };
}

export function loadConfig(path = process.env['CONFIG_PATH'] ?? '/app/config.yml'): Config {
    const content = readFileSync(path, 'utf8');
    return parseConfig(parseYaml(content));
}

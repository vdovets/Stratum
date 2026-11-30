import { readFileSync } from 'node:fs';

/**
 * Reads a secret from `<NAME>_FILE` (Docker secret / mounted file) when set,
 * otherwise from the environment variable `<NAME>`.
 */
export function readSecret(name: string): string | undefined {
    const file = process.env[`${name}_FILE`];
    if (file) {
        const value = readFileSync(file, 'utf8').trim();
        if (value.length === 0) {
            throw new Error(`secret file ${file} is empty`);
        }
        return value;
    }
    const value = process.env[name];
    return value && value.length > 0 ? value : undefined;
}

export function requireSecret(name: string): string {
    const value = readSecret(name);
    if (!value) {
        throw new Error(`secret ${name} is not set (${name} or ${name}_FILE)`);
    }
    return value;
}

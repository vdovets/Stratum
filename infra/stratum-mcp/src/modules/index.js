import { btcModule } from './btc.js';

/** Модули, которые умеет собирать эта сборка. Новый — отдельным решением. */
export const AVAILABLE_MODULES = ['btc'];

/**
 * Реестр инструментов: включает разрешённые модули (env MODULES) и фильтрует
 * список по allow-списку клиента из tokens.json. Ядро про рынки не знает.
 */
export function createRegistry({ modules, btcDashboard }) {
  const enabled = [];
  if (modules.includes('btc')) enabled.push(btcModule({ source: btcDashboard }));

  const tools = new Map();
  for (const module of enabled) {
    for (const tool of module.tools) {
      if (tools.has(tool.name)) throw new Error(`конфликт имени инструмента: ${tool.name}`);
      tools.set(tool.name, { module: module.id, tool });
    }
  }

  function allows(allow, name, moduleId) {
    return allow.some(
      (entry) => entry === '*' || entry === name || entry === moduleId || entry === `${moduleId}.*`,
    );
  }

  return {
    modules: enabled.map((module) => ({
      id: module.id,
      version: module.version,
      tools: module.tools.map((tool) => tool.name),
    })),
    summary() {
      return enabled.map((module) => `${module.id}@${module.version}`).join(', ') || '—';
    },
    allows,
    find(name) {
      return tools.get(name) ?? null;
    },
    /** Публичные определения инструментов, видимые клиенту с этим allow. */
    list(allow = ['*']) {
      return [...tools.values()]
        .filter((entry) => allows(allow, entry.tool.name, entry.module))
        .map((entry) => ({
          name: entry.tool.name,
          description: entry.tool.description,
          inputSchema: entry.tool.inputSchema,
        }));
    },
  };
}

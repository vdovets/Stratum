import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import zlib, { zstdCompressSync, zstdDecompressSync } from "node:zlib";
import { open } from "node:fs/promises";
import { promisify } from "node:util";
// src/tui-command.ts
const MAX_LINES = 40;
const MAX_WIDTH = 100;
function clip(text, width = MAX_WIDTH) {
	const value = String(text ?? "").replace(/[\r\n]+/g, " ").replace(/\s+$/, "");
	return value.length <= width ? value : `${value.slice(0, width - 1)}…`;
}
function renderLines(lines, limit = MAX_LINES) {
	const clipped = lines.map((line) => clip(line));
	if (clipped.length <= limit) return clipped.join("\n");
	const kept = clipped.slice(0, limit - 1);
	return [...kept, `… ещё ${clipped.length - kept.length} строк, добавьте --all для просмотра`].join("\n");
}
function day(ms) {
	if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "—";
	return new Date(ms).toISOString().slice(0, 10);
}
async function runSessionsCommand(rawInput, deps) {
	const argv = String(rawInput ?? "").trim().split(/\s+/).filter(Boolean);
	const json = argv.includes("--json");
	const all = argv.includes("--all");
	const sub = (argv.find((token) => !token.startsWith("--")) ?? "audit").toLowerCase();
	const limit = all ? 40 : 10;
	const wrap = (result, data) => {
		if (!json) return result;
		const body = result.kind === "error" ? {
			ok: false,
			cmd: "sessions",
			error: { message: result.text.split("\n")[0] ?? result.text }
		} : {
			ok: true,
			cmd: "sessions",
			data
		};
		return {
			kind: result.kind,
			text: JSON.stringify(body)
		};
	};
	if (sub === "help" || sub === "?") return wrap({
		kind: "success",
		text: renderLines([
			"sessions — консоль сессий (только чтение)",
			"  /sessions audit     всего сессий + последние 10 (--all — 40)",
			"  /sessions archived  только архивные сессии",
			"  /sessions prune     dry run: оценка числа архивных сессий к очистке (без удаления)",
			"  flags               --json однострочный JSON",
			"  note                архивация/удаление — по-прежнему в консоли Desktop; локальный /list в TUI показывает только локальный список"
		])
	}, { help: true });
	if (sub === "prune") {
		const listed = await deps.list();
		if (!listed.ok) return wrap({
			kind: "error",
			text: renderLines([`sessions prune: ошибка чтения корпуса: ${listed.error ?? "неизвестная причина"}`, "  next проверьте доступность сервиса sessionQuery"])
		}, {});
		const all = listed.items ?? [];
		const archived = all.filter((row) => row.archived === true);
		const yes = /(^|\s)--yes(\s|$)/.test(String(rawInput ?? ""));
		const lines = [`sessions prune — dry run: будет очищено ${archived.length} архивных сессий (всего ${all.length})`, ...archived.slice(0, 10).map((row) => `  ${String(row.sessionId ?? "").slice(-8)}  ${clip(row.title || "(untitled)", 52)}`)];
		if (archived.length > 10) lines.push(`  … ещё ${archived.length - 10}`);
		if (yes) {
			lines.push("  blocked   на уровне CLI удаление не выполняется: пакетная очистка реально удалит сессии, только вручную в консоли Desktop");
			return wrap({
				kind: "error",
				text: renderLines(lines)
			}, { archived: archived.length });
		}
		lines.push("  next      после подтверждения выполните пакетную очистку в консоли Desktop; команда только оценивает масштаб");
		return wrap({
			kind: "success",
			text: renderLines(lines)
		}, {
			dry: true,
			archived: archived.length,
			total: all.length
		});
	}
	if (sub !== "audit" && sub !== "archived") return wrap({
		kind: "error",
		text: renderLines([`sessions: неизвестная подкоманда «${sub}»`, "  next: /sessions help"])
	}, {});
	const listed = await deps.list();
	if (!listed.ok) return wrap({
		kind: "error",
		text: renderLines([`sessions: ошибка чтения корпуса: ${listed.error ?? "неизвестная причина"}`, "  next проверьте доступность сервиса sessionQuery"])
	}, {});
	const allRows = listed.items ?? [];
	const rows = sub === "archived" ? allRows.filter((row) => row.archived === true) : allRows;
	const archivedCount = allRows.filter((row) => row.archived === true).length;
	if (rows.length === 0) return wrap({
		kind: "success",
		text: sub === "archived" ? "sessions archived — архивных сессий нет" : "sessions audit — сессий нет"
	}, { total: 0 });
	const sorted = [...rows].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
	const lines = [sub === "archived" ? `sessions archived — ${sorted.length} архивных (всего ${allRows.length})` : `sessions audit — всего ${sorted.length} (архивных ${archivedCount}), показаны первые ${Math.min(limit, sorted.length)}`];
	for (const row of sorted.slice(0, limit)) {
		let line = `  ${String(row.sessionId ?? "").slice(-8)}  ${day(row.updatedAt)}  ${clip(row.title || "(untitled)", 52)}`;
		if (sub === "audit" && typeof deps.readAnchor === "function" && row.sessionId) try {
			const anchor = deps.readAnchor(row.sessionId);
			const board = anchor?.board;
			const summary = board?.enabled === true ? board.summary : void 0;
			if (summary) {
				line += `  ${summary.percent}% ${summary.done}/${summary.total}`;
				const eta = anchor?.time?.etaMin;
				if (typeof eta === "number" && Number.isFinite(eta)) line += ` · ETA ${eta}m`;
			}
		} catch {}
		lines.push(line);
	}
	if (sorted.length > limit) lines.push(`  … ещё ${sorted.length - limit}, добавьте --all для просмотра`);
	return wrap({
		kind: "success",
		text: renderLines(lines)
	}, {
		total: allRows.length,
		archived: archivedCount,
		items: sorted.slice(0, limit)
	});
}
function registerSessionsCommand(ctx, deps) {
	const registry = ctx.commands;
	if (!registry || typeof registry.register !== "function") return;
	registry.register({
		definitionId: "spiral-dispatcher",
		name: "sessions",
		description: "Session console: total count + most recent sessions (read-only)",
		input: { hint: "[audit|archived] [--all] [--json]" },
		handler: (invocation) => runSessionsCommand(invocation?.rawInput ?? "", deps)
	});
}
// src/config.ts
/** 缺省值。 */
const DEFAULT_CONFIG = {
	enabled: true,
	historyFiles: true,
	healthCheck: true,
	directDelete: false,
	columns: 3
};
/** host 半身注册的设置命名空间（与 src/index.ts 保持一致）。 */
const STEWARD_SETTINGS_NAMESPACE = "manage-session";
/** 侧边栏入口 id（客户端注册 id）。 */
const STEWARD_ENTRY_ID = "dsh-manage-session";
/** host 路由前缀（管理 + 体检，方法名一律 `session-*`）。 */
const STEWARD_API_PREFIX = "/spiral-dispatcher/api";
/**
* 本插件版本（与 package.json / dsh.plugin.json 同值）。
*
* 为什么不用 `import pkg from '../package.json'`：tsdown 的 dts 面会把 JSON
* import 摊平成 `typeof import`，产物类型里带出一串无用形状；而且版本位是
* 发版时人手确认的字段，单测里比对一次比隐式内联更能拦住漂移。
*/
const STEWARD_PLUGIN_VERSION = "0.2.0";
/** 宿主服务名。 */
const SESSION_DELETION_PROVIDER_SERVICE = "sessionDeletionProvider";
/**
* 拒绝。`code` 供调用方做 HTTP 状态映射；`message` 只进日志，不含路径与转录。
*/
var SessionDeletionRefusal = class extends Error {
	code;
	constructor(code, message) {
		super(message ?? code);
		this.name = "SessionDeletionRefusal";
		this.code = code;
	}
};
const messageOf = (err) => err instanceof Error ? err.message : String(err);
const isActiveRejection$1 = (err) => {
	const name = err instanceof Error ? err.name : "";
	return /active/i.test(name) || /is active|active session/i.test(messageOf(err));
};
const isUnknownSession = (err) => /UnknownSession/i.test(err instanceof Error ? err.name : "") || /unknown session|not found|不存在/i.test(messageOf(err));
const isWriterHeld = (err) => /AlreadyOwned|writer/i.test(err instanceof Error ? err.name : "") || /owned by another writer/i.test(messageOf(err));
/**
* 问一次活动瀑布。
*
* 宿主没有这个面时**不谎报**：返回 `undefined` 表示「查不到」，调用方按放行 +
* 日志处理（老线/精简装配），而不是假装没有活动。
* @returns 活动家族名列表；`undefined` = 宿主没有该面。
*/
async function readActivity(deps, sessionId) {
	const waterfall = deps.ctx?.waterfall;
	if (typeof waterfall !== "function") return void 0;
	const listed = await waterfall.call(deps.ctx, "workspace/session-activity", { sessionId }, () => Promise.resolve([]));
	if (!Array.isArray(listed)) return [];
	return listed.map((entry) => String(entry?.kind ?? ""));
}
/**
* 建立 provider 实例。
*
* `available()` 只看物理删除面是否在位，**不看平台**：Windows 能不能删是
* dsh-go 自己的策略（内置补丁路径短路），provider 路径不该跟着残废。
* @param deps - 宿主最小面（见 {@link SessionDeletionProviderDeps}）。
* @param implementation - 诊断用身份（name/version），不参与判定。
*/
function createSessionDeletionProvider(deps, implementation) {
	const available = () => deps.canDelete !== void 0 ? deps.canDelete() : typeof deps.remove === "function";
	const markDeleted = (sessionId, identity) => {
		const remains = deps.remains?.(sessionId);
		const state = remains !== void 0 && (remains.dir !== void 0 || remains.cacheFile !== void 0) ? "pending-cleanup" : "deleted";
		const record = {
			sessionId,
			retiredAt: (/* @__PURE__ */ new Date()).toISOString(),
			source: "dsh-go-provider",
			state,
			...state === "pending-cleanup" ? { reason: "каталог сессии или кэш проекции ещё существует (занят хостом/права/другой диск)" } : {},
			...identity?.createdAt === void 0 ? {} : { createdAt: identity.createdAt },
			...identity?.cwd === void 0 ? {} : { cwd: identity.cwd }
		};
		try {
			deps.tombstones?.set(sessionId, record);
		} catch {}
		try {
			deps.appendTombstones?.([record]);
		} catch (err) {
			deps.log(`provider tombstone append failed for ${sessionId}: ${messageOf(err)}`);
		}
		if (state === "pending-cleanup") deps.log(`provider delete ${sessionId}: pending-cleanup (сущность ещё существует)`);
	};
	return {
		version: 1,
		implementation,
		async available() {
			return available();
		},
		async delete(sessionId) {
			if (typeof sessionId !== "string" || sessionId === "" || sessionId.length > 256) throw new SessionDeletionRefusal("failed", "sessionId должен быть строкой 1..256");
			if (!available() || deps.remove === void 0) throw new SessionDeletionRefusal("unavailable", "хост не предоставляет API удаления");
			let kinds;
			try {
				kinds = await readActivity(deps, sessionId);
			} catch (err) {
				throw new SessionDeletionRefusal("failed", `ошибка проверки активности: ${messageOf(err)}`);
			}
			if (kinds === void 0) deps.log(`provider delete ${sessionId}: у хоста нет API session-activity, проверка активности пропущена`);
			else if (kinds.includes("schedule")) throw new SessionDeletionRefusal("session-related", "у сессии есть незавершённые запланированные задачи");
			else if (kinds.length > 0) throw new SessionDeletionRefusal("session-active", "у сессии ещё есть работа в процессе");
			let identity;
			try {
				identity = (await deps.identities?.())?.get(sessionId);
			} catch {}
			let skipped = false;
			try {
				skipped = (await deps.remove(sessionId))?.skipped === true;
			} catch (err) {
				if (isWriterHeld(err)) throw new SessionDeletionRefusal("writer-held", "сессию удерживает другой писатель");
				if (isUnknownSession(err)) throw new SessionDeletionRefusal("not-found", "сессия не существует");
				if (isActiveRejection$1(err)) throw new SessionDeletionRefusal("session-active", "у сессии ещё есть работа в процессе");
				throw new SessionDeletionRefusal("failed", messageOf(err));
			}
			if (skipped) throw new SessionDeletionRefusal("not-found", "сессия не существует");
			markDeleted(sessionId, identity);
			try {
				deps.invalidateTitles?.([sessionId]);
			} catch {}
		}
	};
}
// src/host/deletion/registry.ts
/** 多 provider 注册表的宿主服务名。 */
const SESSION_DELETION_PROVIDERS_SERVICE = "sessionDeletionProviders";
/** 注册表实现：只认 `version === 1` 且带 `delete` 的 provider。 */
function createRegistry(initial) {
	const providers = [];
	const register = (provider) => {
		if (provider?.version !== 1 || typeof provider.delete !== "function") return () => {};
		providers.push(provider);
		return () => {
			const index = providers.indexOf(provider);
			if (index >= 0) providers.splice(index, 1);
		};
	};
	register(initial);
	return {
		version: 1,
		list: () => providers.slice(),
		register
	};
}
/** 判断某个值是不是一份可用的注册表（不猜它的实现类）。 */
function asSessionDeletionProviders(value) {
	if (value === null || typeof value !== "object") return void 0;
	const candidate = value;
	if (candidate.version !== 1) return void 0;
	if (typeof candidate.list !== "function") return void 0;
	return candidate;
}
/**
* 把 provider 挂到共享注册表；表不存在就建一张。
*
* 失败一律**不抛**：删除 provider 是增强面，装不上不该连累管理台。调用方拿到
* 布尔值决定是否打日志。
*
* @param host - 宿主上下文（`get` / `provide` 子集）。
* @param provider - 要挂上去的实现。
* @returns `true` 表示已进入注册表（新建或追加）。
*/
function attachSessionDeletionProvider(host, provider) {
	const existing = asSessionDeletionProviders(host.get?.(SESSION_DELETION_PROVIDERS_SERVICE));
	if (existing !== void 0) {
		if (typeof existing.register === "function") {
			existing.register(provider);
			return true;
		}
		return false;
	}
	try {
		host.provide?.(SESSION_DELETION_PROVIDERS_SERVICE, createRegistry(provider));
		return true;
	} catch {
		const raced = asSessionDeletionProviders(host.get?.(SESSION_DELETION_PROVIDERS_SERVICE));
		if (raced !== void 0 && typeof raced.register === "function") {
			raced.register(provider);
			return true;
		}
		return false;
	}
}
// src/host/history/archive-source.ts
/**
* 官方归档集合（archive set）的读取与清理 —— 自 dsh-session-search-toggle
* `src/host/archive-source.ts` **逐字迁入**（只依赖 node:fs/os/path），行为与迁移前等价。
*
* 读取顺序：**优先直接读规范存储文件**（workspace domain 把 `archivedSessionIds`
* 落在 `global` 段：storage-json 即 `~/.dsh/storages/workspace.json`），
* 文件缺失时才回退到进程内 `workspaceRegistry` 服务。
* 之所以不再让 registry 优先：prune 只能改文件，列表若以 registry 为准，
* 清理成功后面板不会发生任何变化。registry 仍被读取，但只用作诊断面
* （`registryIds`：指出「已出文件、仍在内存里生效」的悬挂项）。
* 每次读取独立决定来源；失败降级为「空归档集合」并通过 diagnostics 面暴露。
*
* 写入（清理）：官方后端没有 unarchive 端点，因此按 storage-json 自身的协议直接编辑
* 规范文件 —— 备份、同目录临时文件、原子改名。运行中的宿主只在启动时加载该集合，
* 调用方必须提示需要重启 DSH。
*/
/** workspace domain 的 DSH 存储中枢候选路径（json 后端）。 */
function storageFileCandidates() {
	return [join(homedir(), ".dsh", "storages", "workspace.json")];
}
/** 解析存储文件 global.archivedSessionIds；内容畸形时抛错。 */
function readStorageFile(path) {
	const ids = JSON.parse(readFileSync(path, "utf8")).global?.archivedSessionIds;
	if (!Array.isArray(ids)) throw new Error(`storage hub "${path}" holds no global.archivedSessionIds array`);
	return ids.filter((id) => typeof id === "string");
}
/** 尽力读取宿主内存里的归档集合；不可用时返回 undefined。 */
function readRegistryIds(registry) {
	if (registry === void 0) return void 0;
	try {
		const ids = registry.archivedSessionIds;
		return Array.isArray(ids) ? ids : void 0;
	} catch {
		return;
	}
}
/**
* 解析一次官方归档集合。
*
* **存储文件优先**：prune 唯一能改的就是这份文件，列表必须与「能被改的那份」
* 同源，否则清理成功后面板看起来毫无变化 —— 宿主 registry 是进程启动时的快照，
* 直接编辑文件不会回写它，于是「文件在瘦身、列表纹丝不动」。
* registry 退居为文件缺失时的兜底，同时作为诊断面（`registryIds`）返回。
* @param registry - 惰性 workspaceRegistry 面（可能缺失或抛错）。
* @param searchPaths - 可选候选路径覆盖（DSH_HOME 非默认值或测试注入时使用）。
* @returns 归档 ids、服务它的来源，以及宿主内存里的同一集合。
*/
function readArchiveSet(registry, searchPaths) {
	const registryIds = readRegistryIds(registry);
	for (const path of searchPaths ?? storageFileCandidates()) {
		if (!existsSync(path)) continue;
		try {
			return {
				ids: readStorageFile(path),
				source: "storage-file",
				...registryIds === void 0 ? {} : { registryIds }
			};
		} catch {}
	}
	if (registryIds !== void 0) return {
		ids: registryIds,
		source: "registry",
		registryIds
	};
	return {
		ids: [],
		source: "none"
	};
}
/**
* **本插件写 workspace.json 的唯一入口。**
*
* 任何「改归档集合 / 改工作区成员表」都必须走这里 —— 出现第二个写文件的实现，
* 就会重现「读的人和写的人不是同一份数据」那类问题。
*
* 协议与 storage-json 自身一致：读 → `edit(document)` 就地改 → 备份 → 同目录临时写入
* → 原子改名。`edit` 返回 `false` 表示无需写入（此时**不产生备份**）。
* @param path - 规范存储文件路径。
* @param edit - 就地修改文档；返回是否真的改了。
* @param log - 可选日志出口。
* @returns 编辑结果；失败时给出原因而非抛错。
*/
function editWorkspaceDocument(path, edit, log) {
	if (!existsSync(path)) return {
		ok: false,
		reason: `файл хранилища не существует: ${path}`
	};
	let document;
	try {
		document = JSON.parse(readFileSync(path, "utf8"));
	} catch (err) {
		return {
			ok: false,
			reason: `не удалось разобрать «${path}»: ${String(err instanceof Error ? err.message : err)}`
		};
	}
	let changed;
	try {
		changed = edit(document);
	} catch (err) {
		return {
			ok: false,
			reason: `ошибка редактирования «${path}»: ${String(err instanceof Error ? err.message : err)}`
		};
	}
	if (!changed) return {
		ok: true,
		changed: false,
		file: path
	};
	const backup = `${path}.bak-${Date.now()}`;
	copyFileSync(path, backup);
	const tmp = `${path}.prune-tmp`;
	writeFileSync(tmp, `${JSON.stringify(document, null, 2)}
`, "utf8");
	renameSync(tmp, path);
	log?.(`workspace.json edited; backup=${backup}`);
	return {
		ok: true,
		changed: true,
		file: path
	};
}
/**
* 从存储中枢的 `global.archivedSessionIds` 中移除会话 id（= 取消归档状态）。
*
* 官方后端没有 unarchive 端点，因此直接编辑规范文件；运行中的宿主把集合留在内存里、
* 只在启动时重载 —— 调用方必须提示需要重启 DSH。
* @param ids - 要从归档数组中移除的会话 id。
* @param log - 可选日志出口。
* @param searchPaths - 可选候选路径覆盖（测试注入用）。
* @returns 实际移除数量与剩余数量。
*/
function pruneArchiveFile(ids, log, searchPaths) {
	const wanted = new Set(ids);
	let lastReason = "workspace storage file not found (searched ~/.dsh/storages/workspace.json)";
	for (const path of searchPaths ?? storageFileCandidates()) {
		let removed = 0;
		let remaining = 0;
		const outcome = editWorkspaceDocument(path, (document) => {
			const global = document.global;
			const current = global?.archivedSessionIds;
			if (!Array.isArray(current)) throw new Error(`storage hub "${path}" holds no global.archivedSessionIds array`);
			const kept = current.filter((id) => typeof id === "string" && !wanted.has(id));
			removed = current.length - kept.length;
			remaining = kept.length;
			if (removed === 0) return false;
			document.global = {
				...global,
				archivedSessionIds: kept
			};
			return true;
		}, log);
		if (!outcome.ok) {
			lastReason = outcome.reason;
			continue;
		}
		if (outcome.changed) log?.(`archive prune: removed ${removed} ids; remaining ${remaining}`);
		return {
			removed,
			remaining,
			file: outcome.file
		};
	}
	throw new Error(lastReason);
}
/**
* 把会话 id 加入存储中枢的 `global.archivedSessionIds`（= 归档,prune 的逆操作）。
*
* 与 prune 同一写入口与协议（备份 + 临时文件 + 原子改名）；已在集合中的 id
* 不重复追加。运行中的宿主把集合留在内存里、只在启动时重载 —— 调用方必须
* 提示需要重启 DSH。
* @param ids - 要加入归档数组的会话 id。
* @param log - 可选日志出口。
* @param searchPaths - 可选候选路径覆盖（测试注入用）。
* @returns 实际新增数量与操作后的集合总数。
*/
function archiveArchiveFile(ids, log, searchPaths) {
	new Set(ids);
	let lastReason = "workspace storage file not found (searched ~/.dsh/storages/workspace.json)";
	for (const path of searchPaths ?? storageFileCandidates()) {
		let added = 0;
		let total = 0;
		const outcome = editWorkspaceDocument(path, (document) => {
			const global = document.global;
			const current = global?.archivedSessionIds;
			if (!Array.isArray(current)) throw new Error(`storage hub "${path}" holds no global.archivedSessionIds array`);
			const existing = new Set(current.filter((id) => typeof id === "string"));
			const fresh = ids.filter((id) => !existing.has(id));
			if (fresh.length === 0) {
				added = 0;
				total = existing.size;
				return false;
			}
			document.global = {
				...global,
				archivedSessionIds: [...current, ...fresh]
			};
			added = fresh.length;
			total = existing.size + fresh.length;
			return true;
		}, log);
		if (!outcome.ok) {
			lastReason = outcome.reason;
			continue;
		}
		if (outcome.changed) log?.(`archive: added ${added} ids; total ${total}`);
		return {
			added,
			total,
			file: outcome.file
		};
	}
	throw new Error(lastReason);
}
// src/host/health/decode.ts
/**
* 会话日志读取链路（`log-integrity` gate 与 `lossless-json` gate 的共同底座）。
*
* 链路与 `_tools/dsh-session-invariant-repro.mjs` 的 `decodeSessionLog` 一致：
*   zstd 多帧扫描（撕裂尾帧用 ZSTD_e_flush 抢救）→ 逐行 JSON.parse
*   → provenance 展开（storage 形态的 seq ranges）→ `decodeStorageRecord` 解包
*   （`text-chunks` / `reasoning-chunks` / `tool-call-chunks` 展开回 `assistant/chunk`）
*   → seq 连续性校验（提交区出现缺口即停止并按 prefix 语义处理）。
*
* 解码器优先使用宿主真实的 `@deepseek-ai/dsh-session`（运行时按需软加载，零硬依赖）；
* 不可用时使用本文件内的等价实现（同格式：dt 为**时间**增量、成员数 = dt.length + 1；
* provenance 存储形态为 `[[start,end],…]` 区间编码）。二者的差异会被显式记入
* `decoder` 字段，禁止静默回退。
*/
/** zstd 帧魔数（0xFD2FB528 的小端读取值）。 */
const ZSTD_MAGIC$1 = 4247762216;
/** 打包行类型（读路径必须解包）。 */
const PACKED_ROWS = /* @__PURE__ */ new Set([
	"text-chunks",
	"reasoning-chunks",
	"tool-call-chunks"
]);
/** 扫描拼接的 zstd 多帧；返回完整帧范围与撕裂尾帧起点。 */
function scanZstdFrames(buffer) {
	const frames = [];
	let offset = 0;
	while (offset < buffer.length) {
		const start = offset;
		if (buffer.length - offset < 4) return {
			frames,
			tornStart: start
		};
		if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC$1) return {
			frames,
			tornStart: start
		};
		offset += 4;
		if (offset === buffer.length) return {
			frames,
			tornStart: start
		};
		const descriptor = buffer.readUInt8(offset);
		offset += 1;
		if ((descriptor & 24) !== 0) return {
			frames,
			tornStart: start
		};
		const contentSizeFlag = descriptor >>> 6;
		const singleSegment = (descriptor & 32) !== 0;
		const checksum = (descriptor & 4) !== 0;
		const dictionaryFlag = descriptor & 3;
		const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag;
		const contentSizeBytes = contentSizeFlag === 0 ? singleSegment ? 1 : 0 : 1 << contentSizeFlag;
		const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes;
		if (buffer.length - offset < remainingHeaderBytes) return {
			frames,
			tornStart: start
		};
		offset += remainingHeaderBytes;
		for (;;) {
			if (buffer.length - offset < 3) return {
				frames,
				tornStart: start
			};
			const blockHeader = buffer.readUIntLE(offset, 3);
			offset += 3;
			const lastBlock = (blockHeader & 1) !== 0;
			const blockType = blockHeader >>> 1 & 3;
			const blockSize = blockHeader >>> 3;
			if (blockType === 3) return {
				frames,
				tornStart: start
			};
			const payloadBytes = blockType === 1 ? 1 : blockSize;
			if (buffer.length - offset < payloadBytes) return {
				frames,
				tornStart: start
			};
			offset += payloadBytes;
			if (lastBlock) break;
		}
		if (checksum) {
			if (buffer.length - offset < 4) return {
				frames,
				tornStart: start
			};
			offset += 4;
		}
		frames.push({
			start,
			end: offset
		});
	}
	return { frames };
}
/** 存储形态的 provenance（`[[start,end],…]` 区间编码或直接 seq 数组）展开为递增 seq 列表。 */
function decodeSeqRangesStorage(value, currentSeq) {
	if (!Array.isArray(value)) throw new Error("sourceEventSeqs must be an array when present");
	const out = [];
	for (const entry of value) {
		if (typeof entry === "number") {
			out.push(entry);
			continue;
		}
		if (Array.isArray(entry) && entry.length === 2) {
			const [start, end] = entry;
			if (typeof start !== "number" || typeof end !== "number" || end < start) throw new Error("sourceEventSeqs range is malformed");
			for (let seq = start; seq <= end; seq += 1) out.push(seq);
			continue;
		}
		throw new Error("sourceEventSeqs entry is neither a seq nor a [start,end] range");
	}
	for (const seq of out) if (!Number.isSafeInteger(seq) || seq < 0 || seq >= currentSeq) throw new Error(`sourceEventSeqs must reference earlier events: ${seq} >= ${currentSeq}`);
	return out;
}
/** 本地等价实现：把一行存储记录解包为事件（打包行展开为 assistant/chunk）。 */
function decodeRecordLocal(value) {
	if (typeof value !== "object" || value === null) return [value];
	const record = value;
	const type = record["type"];
	if (typeof type !== "string" || !PACKED_ROWS.has(type)) {
		const seq = record["seq"];
		if (typeof seq === "number" && (!Number.isSafeInteger(seq) || seq < 0)) throw new Error(`session event seq ${String(seq)} is not a non-negative safe integer`);
		return [record];
	}
	const data = record["data"];
	if (data === void 0) throw new Error(`malformed ${type} storage row: data must be an object`);
	const members = type === "tool-call-chunks" ? data["args"] : data["texts"];
	if (!Array.isArray(members) || members.length === 0 || members.some((entry) => typeof entry !== "string")) throw new Error(`malformed ${type} storage row: payload must be a non-empty string array`);
	const dt = data["dt"];
	if (!Array.isArray(dt) || dt.some((gap) => !Number.isSafeInteger(gap))) throw new Error(`malformed ${type} storage row: dt must be an array of safe integers`);
	if (dt.length !== members.length - 1) throw new Error(`malformed ${type} storage row: dt length ${dt.length} does not match ${members.length} members`);
	const seq0 = record["seq0"];
	const time0 = record["time0"];
	if (typeof seq0 !== "number" || typeof time0 !== "number") throw new Error(`malformed ${type} storage row: seq0/time0 must be numbers`);
	const turn = data["turn"];
	const step = data["step"];
	const index = data["index"];
	const out = [];
	let time = time0;
	for (let k = 0; k < members.length; k += 1) {
		if (k > 0) time += dt[k - 1];
		let chunk;
		if (type === "text-chunks") chunk = {
			type: "text-delta",
			index,
			text: members[k]
		};
		else if (type === "reasoning-chunks") chunk = {
			type: "reasoning-delta",
			index,
			text: members[k]
		};
		else chunk = {
			type: "tool-call-delta",
			index,
			id: typeof data["id"] === "string" ? data["id"] : "",
			...typeof data["name"] === "string" ? { name: data["name"] } : {},
			argumentsDelta: members[k]
		};
		out.push({
			type: "assistant/chunk",
			seq: seq0 + k,
			time,
			data: {
				turn,
				step,
				chunk
			}
		});
	}
	return out;
}
/**
* 读取一个会话日志文件（zip 帧扫描 + 解包 + seq 连续性）。
* @param file - 当前代日志的绝对路径（由代次解析得出，不假定具体文件名）。
* @param bytes - 文件内容（调用方读取，便于测试注入）。
* @param decoders - 可选官方解码器（缺省用本地等价实现）。
* @returns 事件、统计与问题清单。
*/
function decodeSessionLogBytes(file, bytes, decoders) {
	const { frames, tornStart } = scanZstdFrames(bytes);
	const parts = [];
	const frameIssues = [];
	for (const frame of frames) try {
		parts.push(zlib.zstdDecompressSync(bytes.subarray(frame.start, frame.end)));
	} catch (err) {
		frameIssues.push(`frame@${frame.start}: ${String(err instanceof Error ? err.message : err)}`);
	}
	let recoveredFromTorn = 0;
	if (tornStart !== void 0) try {
		const recovered = zlib.zstdDecompressSync(bytes.subarray(tornStart), { finishFlush: zlib.constants.ZSTD_e_flush });
		recoveredFromTorn = recovered.length;
		parts.push(recovered);
	} catch {}
	const lines = Buffer.concat(parts).toString("utf8").split("\n").filter((line) => line.trim() !== "");
	const issues = frameIssues.map((why, index) => ({
		line: index + 1,
		why
	}));
	const decodeRecord = decoders?.decodeStorageRecord ?? decodeRecordLocal;
	const events = [];
	for (let index = 1; index < lines.length; index += 1) {
		const line = lines[index];
		let decoded;
		try {
			const parsed = JSON.parse(line);
			decoded = decodeRecord(parsed["sourceEventSeqs"] === void 0 ? parsed : {
				...parsed,
				sourceEventSeqs: decoders?.decodeSeqRanges !== void 0 && typeof parsed["seq"] === "number" ? decoders.decodeSeqRanges(parsed["sourceEventSeqs"], parsed["seq"]) : decodeSeqRangesStorage(parsed["sourceEventSeqs"], Number(parsed["seq"] ?? 0))
			});
		} catch (err) {
			issues.push({
				line: index + 1,
				why: `decode failed: ${String(err instanceof Error ? err.message : err)}`
			});
			break;
		}
		const rowStart = events.length;
		let gapped = false;
		for (const event of decoded) {
			if (event.seq !== events.length) {
				issues.push({
					line: index + 1,
					why: `seq gap (expected ${events.length}, got ${event.seq})`
				});
				events.length = rowStart;
				gapped = true;
				break;
			}
			events.push(event);
		}
		if (gapped) break;
	}
	const openStep = findOpenStep(events);
	let header;
	const headerLine = lines[0];
	if (headerLine !== void 0) try {
		const parsed = JSON.parse(headerLine);
		if (typeof parsed === "object" && parsed !== null) header = parsed;
	} catch {}
	return {
		events,
		frames: frames.length,
		...tornStart === void 0 ? {} : { tornStart },
		recoveredFromTorn,
		issues,
		decoder: decoders === void 0 ? "local" : "official",
		...openStep === void 0 ? {} : { openStep },
		...header === void 0 ? {} : { header }
	};
}
/** 从文件读取并解码。 */
function decodeSessionLogFile(file, decoders) {
	return decodeSessionLogBytes(file, readFileSync(file), decoders);
}
/** 尾部未收尾的 open step（有 step/start 无对应 step/end）。 */
function findOpenStep(events) {
	let open;
	for (const event of events) {
		const data = event.data;
		if (event.type === "step/start" && typeof data?.turn === "number" && typeof data?.step === "number") {
			open = {
				turn: data.turn,
				step: data.step
			};
			continue;
		}
		if (event.type === "step/end") open = void 0;
	}
	return open;
}
// src/host/health/source-kind.ts
/**
* 插件署名格式（source kind）体检门与转换。
*
* ## 背景：会话格式 v4 的署名要求
*
* 宿主 0.1.7-rc.1 起（会话格式 v4）废弃裸 `source: { kind: 'plugin', plugin: '<name>' }`
* 的署名方式，要求每条插件写入的消息使用生产者自有 kind（`plugin:<name>`）。
* 校验失败时**整轮失败**（SessionFormatError），不是丢一条消息。
* 修复模式（与已适配的 aegis、dsh-better-sidebar 一致）：
*   `{ kind: 'plugin', plugin: '<name>' }` → `{ kind: 'plugin:<name>' }`（删除 plugin 字段）。
*
* ## 版本依赖表（各格式代次依赖的宿主固定版本与处置策略）
*
* | 格式代次 | 宿主版本线          | 旧署名行是否合法 | 处置策略                                   |
* |---|---|---|---|
* | v1       | 未考证（早期线）     | 合法             | 不动（leave-asis）                          |
* | v2       | 未考证               | 合法             | 不动                                        |
* | v3       | 0.1.6 时代（待考证） | 合法             | 不动：宿主 v3→v4 迁移负责，插件越权改写属过度操作 |
* | v4       | ≥ 0.1.7-rc.1（已实锤）| **拒绝**（SessionFormatError） | 检测 + 可选转换（本模块） |
*
* 判定依据是**日志 header 的 version 字段**（`decode.ts` 已解析为 `SessionLogRead.header`），
* 不猜文件名、不猜宿主安装版本：同一份磁盘语料可能混有多条版本线的产物，
* 每份日志按它自己的 header 代次走对应的策略线。
*
* ## 红线（与 repair.ts 的红线关系）
*
* repair.ts 的红线是「禁止改写会话日志」。本模块的转换是**经用户显式触发的唯一例外**：
* 只改 `source.kind` / `source.plugin` 两个署名字段，其余字节原样保留；改前整文件备份；
* 日志完整性不合格（撕裂尾帧 / 解码失败 / seq 缺口）或代次不在 v4 线时**拒绝执行**。
* 这三道闸缺一不可，否则就退化成「静默改历史数据」。
*/
/** v4 线起点的宿主版本（会话格式 v4 引入 producer-owned source kind）。 */
const V4_HOST_MIN = "0.1.7-rc.1";
/** 从解码后的日志提取旧署名事实（只读）。 */
function readSourceKindFacts(log) {
	const byPlugin = {};
	const examples = [];
	for (const event of log.events) {
		const source = event.data?.source;
		if (source === void 0 || typeof source !== "object" || source.kind !== "plugin" || typeof source.plugin !== "string" || source.plugin === "") continue;
		byPlugin[source.plugin] = (byPlugin[source.plugin] ?? 0) + 1;
		if (examples.length < 5) examples.push({
			seq: event.seq,
			plugin: source.plugin
		});
	}
	const headerVersion = typeof log.header?.["version"] === "number" ? log.header["version"] : void 0;
	return {
		legacyCount: Object.values(byPlugin).reduce((sum, n) => sum + n, 0),
		byPlugin,
		examples,
		...headerVersion === void 0 ? {} : { headerVersion }
	};
}
/**
* gate 5：插件署名格式（v4 线要求 producer-owned kind）。
*
* 档位判据（有据才抬档）：
* - header.version ≥ 4 且观测到旧署名行 → `warn`：v4 校验拒绝这种署名；存量行让
*   未适配插件的读回判断（`kind === 'plugin' && plugin === name`）失配，转换可消除；
* - header.version < 4 → `ok`：v3 及更早线旧行合法，宿主迁移负责，**不动**（防过度操作）；
* - header.version 无从读取 → `skipped`：无从判定该走哪条版本线。
* @param facts - 旧署名事实；undefined 表示未提供（无日志）。
*/
function gateSourceKind(facts) {
	if (facts === void 0) return {
		id: "source-kind",
		level: "skipped",
		evidence: "результат чтения журнала не предоставлен, проверка невозможна"
	};
	const version = facts.headerVersion;
	const plugins = Object.entries(facts.byPlugin);
	const detail = {
		headerVersion: version,
		legacyCount: facts.legacyCount,
		byPlugin: facts.byPlugin,
		examples: facts.examples,
		v4HostMin: V4_HOST_MIN
	};
	if (version === void 0) return {
		id: "source-kind",
		level: "skipped",
		evidence: "в заголовке журнала нет поля version, невозможно определить линию поколения формата",
		detail
	};
	if (version < 4) return {
		id: "source-kind",
		level: "ok",
		evidence: `поколение формата v${version} (линия до v4): старые подписи допустимы, миграция v3→v4 — ответственность хоста, конвертация не выполняется` + (plugins.length > 0 ? `(обнаружено ${plugins.reduce((s, [, n]) => s + n, 0)} строк старых подписей, по политике не трогаем)` : ""),
		detail
	};
	if (plugins.length === 0) return {
		id: "source-kind",
		level: "ok",
		evidence: `поколение формата v${version}: все подписи плагинов имеют producer-owned kind (plugin:<name>)`,
		detail
	};
	const summary = plugins.map(([name, count]) => `${name}×${count}`).join("、");
	return {
		id: "source-kind",
		level: "warn",
		evidence: `поколение формата v${version}, но есть ${facts.legacyCount} строк старых подписей (${summary}): хост v4 отвергает этот формат, неподготовленные плагины при чтении тоже получат несоответствие; можно выполнить конвертацию подписей`,
		detail
	};
}
/**
* 从旧署名对象构造新署名：`{ kind: 'plugin', plugin: name, …rest }` → `{ kind: 'plugin:name', …rest }`。
* 非 legacy（缺 plugin 字段 / kind 不符）返回 undefined，调用方跳过该行。
*
* ⚠️ 只对**第三方**生产者名成立（第四轮审计 ST1）：宿主 `producerKind`
* （dsh-session-format-v3-to-v4@0.1.7-rc.2 lib/index.js:88-96）对第一方名走改名表
* 或同名裸 kind，本函数无条件加前缀会对那 30 个名字写出宿主永不产出的 kind。
* 第一方名由 `FIRST_PARTY_RENAMED_PRODUCERS` / `FIRST_PARTY_SAME_NAME_PRODUCERS`
* 判定，`migrateSessionSourceKind` 命中即跳过并如实上报（宿主迁移职权，不代转换）。
*/
function migrateLegacySource(source) {
	if (typeof source !== "object" || source === null) return void 0;
	const record = source;
	if (record["kind"] !== "plugin" || typeof record["plugin"] !== "string" || record["plugin"] === "") return void 0;
	const { plugin, ...rest } = record;
	return {
		...rest,
		kind: `plugin:${plugin}`
	};
}
/**
* 宿主 v3→v4 迁移会**改名**的第一方生产者（出处：dsh-session-format-v3-to-v4@
* 0.1.7-rc.2 lib/index.js:51-57 `RENAMED_PRODUCERS`，逐字照录）。
*/
const FIRST_PARTY_RENAMED_PRODUCERS = Object.freeze({
	"compact": "compact-checkpoint",
	"tools-code-mode": "ptc-mode",
	"tools-ptc": "ptc-mode",
	"dsh-compaction-basic": "compact-basic",
	"@deepseek-ai/dsh-system-prompt": "runtime-context"
});
/**
* 宿主迁移后**保留同名裸 kind** 的第一方生产者（出处：同上 lib/index.js:59-84
* `RELEASED_SAME_NAME_PRODUCERS`，逐字照录；注释明言限第一方）。
* 注：`@deepseek-ai/dsh-system-prompt` 还有 role 敏感分支（role=system →
* `system-prompt`），steward 无 role 上下文、结构性不可复刻——这正是第一方名
* 一律跳过、交还宿主迁移的核心理由之一。
*/
const FIRST_PARTY_SAME_NAME_PRODUCERS = /* @__PURE__ */ new Set([
	"agent-instructions",
	"session-reference",
	"team-message",
	"goal",
	"skill-invocation",
	"skill-catalog",
	"coordinator",
	"subagent-report",
	"subagent-settled",
	"webhook",
	"agent-message",
	"model-selection",
	"plan-mode",
	"time-context",
	"tmux-context",
	"user-approval",
	"repeat-tool-reminder",
	"tool-cordis",
	"cordis-host-runner",
	"tool-goal",
	"tool-jobs",
	"hooks-codex",
	"hooks-claude-code",
	"schedule",
	"dsh-session-title-llm"
]);
/** 是否第一方生产者名（宿主迁移职权，steward 不代转换——防归因静默损坏）。 */
function isFirstPartyLegacyProducer(plugin) {
	return Object.hasOwn(FIRST_PARTY_RENAMED_PRODUCERS, plugin) || FIRST_PARTY_SAME_NAME_PRODUCERS.has(plugin);
}
/**
* 转换一个会话日志里的旧署名行（v4 线专用；先备份，只动署名字段）。
*
* 执行闸（任一不满足即拒绝，不写盘）：
* 1. 日志可整体解码且无完整性问题（撕裂尾帧 / 解码失败 / seq 缺口）；
* 2. header.version ≥ 4（v3 及更早的旧行按契约由宿主迁移，不动）；
* 3. 确有旧署名行（没有则空手而归，不做无谓重压缩）。
* @param sessionId - 会话 id（用于结果标注）。
* @param logPath - 当前代日志路径（必须 .zstd 结尾）。
* @param log - 已解码的日志（复用体检结果，闸 1/2 在其上判定）。
* @param dshHome - DSH home（备份不依赖它，参数保留与其它处置一致的面）。
* @param now - 时间源（备份后缀，测试可控）。
*/
function migrateSessionSourceKind(sessionId, logPath, log, dshHome, now = Date.now) {
	const failure = (error) => ({
		ok: false,
		sessionId,
		path: logPath,
		error
	});
	if (!logPath.endsWith(".zstd")) return failure(`не zstd-продукт, обработка отклонена: ${logPath}`);
	if (log.issues.length > 0) return failure(`в журнале ${log.issues.length} проблем целостности, перезапись отклонена (сначала устраните проверку log-integrity)`);
	if (log.tornStart !== void 0) return failure("есть разорванный хвостовой кадр, перезапись отклонена (сначала дайте хосту завершить коммит или устраните проверку log-integrity)");
	const headerVersion = typeof log.header?.["version"] === "number" ? log.header["version"] : void 0;
	if (headerVersion === void 0) return failure("в заголовке журнала нет поля version, нельзя подтвердить линию поколения формата, перезапись отклонена");
	if (headerVersion < 4) return failure(`поколение формата v${headerVersion}: старые подписи в этой линии допустимы, миграция — ответственность хоста, конвертация не выполняется (защита от лишних действий)`);
	let original;
	try {
		original = readPlaintext(logPath);
	} catch (err) {
		return failure(`ошибка чтения журнала: ${String(err instanceof Error ? err.message : err)}`);
	}
	const lines = original.split("\n");
	let changedRows = 0;
	const byPlugin = {};
	const skippedFirstParty = {};
	const rewritten = lines.map((line, index) => {
		if (index === 0 || line.trim() === "") return line;
		let parsed;
		try {
			parsed = JSON.parse(line);
		} catch {
			return line;
		}
		if (typeof parsed !== "object" || parsed === null) return line;
		const record = parsed;
		const data = record["data"];
		if (data === void 0 || typeof data !== "object") return line;
		const legacy = data["source"];
		if (legacy === void 0 || typeof legacy !== "object" || legacy["kind"] !== "plugin" || typeof legacy["plugin"] !== "string" || legacy["plugin"] === "") return line;
		const plugin = legacy["plugin"];
		if (isFirstPartyLegacyProducer(plugin)) {
			skippedFirstParty[plugin] = (skippedFirstParty[plugin] ?? 0) + 1;
			return line;
		}
		const migrated = migrateLegacySource(legacy);
		if (migrated === void 0) return line;
		data["source"] = migrated;
		changedRows += 1;
		byPlugin[plugin] = (byPlugin[plugin] ?? 0) + 1;
		return JSON.stringify(record);
	});
	if (changedRows === 0) return {
		ok: true,
		sessionId,
		path: logPath,
		changedRows: 0,
		byPlugin: {},
		...Object.values(skippedFirstParty).reduce((sum, n) => sum + n, 0) > 0 ? { skippedFirstParty } : {}
	};
	const backup = `${logPath}.pre-sourcemigrate-${now()}`;
	try {
		copyFileSync(logPath, backup);
		const compressed = zlib.zstdCompressSync(Buffer.from(rewritten.join("\n"), "utf8"));
		const tmp = `${logPath}.sourcemigrate-tmp`;
		writeFileSync(tmp, compressed);
		renameSync(tmp, logPath);
		return {
			ok: true,
			sessionId,
			path: logPath,
			backup,
			changedRows,
			byPlugin,
			...Object.keys(skippedFirstParty).length > 0 ? { skippedFirstParty } : {}
		};
	} catch (err) {
		return failure(`ошибка записи результата конвертации (исходный файл не изменён, резервная копия ${existsSync(backup) ? "создана" : "не создана"}): ${String(err instanceof Error ? err.message : err)}`);
	}
}
/** 读出整份 zstd 日志的明文；失败时抛出（调用方拒绝改写并如实上报）。 */
function readPlaintext(logPath) {
	const bytes = readFileSync(logPath);
	const { frames, tornStart } = scanZstdFrames(bytes);
	if (tornStart !== void 0) throw new Error("есть разорванный хвостовой кадр, перезапись отклонена");
	const parts = [];
	for (const frame of frames) parts.push(zlib.zstdDecompressSync(bytes.subarray(frame.start, frame.end)));
	return Buffer.concat(parts).toString("utf8");
}
/** 备份文件的后缀约定（purge/清理工具可据此识别并一并处置）。 */
const SOURCE_MIGRATE_BACKUP_SUFFIX = ".pre-sourcemigrate-";
// src/host/history/purge.ts
/**
* 归档文件清理（**真删除**）—— 会话管理唯一的破坏性操作。
*
* 与「取消归档状态」（`pruneArchiveFile`）是**两件事**，刻意分开：
*
* | | 取消归档状态 | 清理归档文件 |
* |---|---|---|
* | 改什么 | 只改 `global.archivedSessionIds` | 删磁盘实体 **+** 改两处 id |
* | 会话 | 回到侧边栏 | 从世界上消失 |
* | 可逆 | 重启即生效 | 不可逆 |
*
* 「清理归档文件」必须**连带**执行「取消归档状态」：文件删了、id 还留在数组里，
* 就是一条僵尸归档 —— 侧边栏看不见它，一旦被取消归档又会冒出一个打不开的空会话。
*
* 一次清理动 4 处：
* 1. `~/.dsh/sessions/<工作区>/<会话id>/` —— 整个目录（可能含 `session.jsonl.zstd`
*    与旧格式 `session.v3.jsonl.zstd` 两份，所以必须整目录删，不能只删当前格式）
* 2. `~/.dsh/storages/session_projcache/sessions/<会话id>.json` —— 逐条投影缓存
* 3. `workspace.json` → `global.archivedSessionIds`
* 4. `workspace.json` → `tables.workspaces.*.sessionIds`
*
* 执行顺序是**先改文件、后删实体**：改文件是原子的且可整体中止（失败则一个字节都没删）；
* 反过来先删实体再改文件，中途失败会留下僵尸 id。
*/
/** 是否署名转换备份文件（`*.pre-sourcemigrate-<ts>`）。 */
function isSourceMigrateBackupName(name) {
	return name.includes(SOURCE_MIGRATE_BACKUP_SUFFIX);
}
/**
* 列出一个转录目录里的署名转换备份（只扫顶层：备份与日志同目录落盘）。
* @returns 备份绝对路径与合计字节数；目录不存在时为空。
*/
function backupFilesIn(dir) {
	const files = [];
	let bytes = 0;
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return {
			files,
			bytes
		};
	}
	for (const entry of entries) {
		if (!entry.isFile() || !isSourceMigrateBackupName(entry.name)) continue;
		const path = join(dir, entry.name);
		files.push(path);
		try {
			bytes += statSync(path).size;
		} catch {}
	}
	return {
		files,
		bytes
	};
}
/** 转录根目录（`<dshHome>/sessions`）。 */
function sessionsRootFor(dshHome) {
	return join(dshHome, "sessions");
}
/**
* 投影缓存（**逐条布局**）根目录。
*
* 注意另有一个 `<dshHome>/storages/session_projcache.json`（整份布局）——
* 那是布局迁移留下的**化石**，宿主早已不再写它，本插件也不碰它。
*/
function projCacheRootFor(dshHome) {
	return join(dshHome, "storages", "session_projcache", "sessions");
}
/**
* 会话 id 的目录名归一化。
*
* 归档集合里一律是 `session-<uuid>`，但子会话的目录名是不带前缀的 `<uuid>`，
* 两者必须视为同一个会话，否则清理会「找不到文件」而静默什么都没删。
*/
function dirKey(name) {
	return name.startsWith("session-") ? name.slice(8) : name;
}
/**
* 宿主目录名编码（`~XXXX`）：与 `session-persistence-jsonl/src/format.ts::encodeSegment` 同构。
*
* 为什么必需：`im:` / `imu:` 这类会话 id 带 `:` `@`，磁盘目录名是编码后的 `im~003A…~0040im.wechat`。
* 只剥 `session-` 前缀的话永远定位不到目录 —— 删除会“记账清了、目录还在”，
* 标题也读不到（面板显示未命名）。
*/
function encodeSegment(raw) {
	let out = "";
	for (let i = 0; i < raw.length; i += 1) {
		const code = raw.charCodeAt(i);
		const ch = String.fromCharCode(code);
		if (ch !== "~" && /^[A-Za-z0-9._-]$/.test(ch)) out += ch;
		else out += `~${code.toString(16).toUpperCase().padStart(4, "0")}`;
	}
	return out;
}
/** 目录名解码回会话 id（编码里 `~` 不可能字面出现，故可逆）。 */
function decodeSegment(name) {
	return name.replace(/~([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}
/** 一个会话 id 在盘上可能的目录名（原样 / 剥前缀 / 编码 / 编码后剥前缀）。 */
function dirNameCandidates(sessionId) {
	const key = dirKey(sessionId);
	return [.../* @__PURE__ */ new Set([
		sessionId,
		key,
		encodeSegment(sessionId),
		encodeSegment(key)
	])];
}
/** 是不是目录（读不到就当不是）。 */
function isDir(path) {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}
/**
* 扫一遍转录根，建立「会话 id → 目录」索引。
*
* 同一个 id 同时存在带前缀与不带前缀的目录时，**优先带 `session-` 前缀的那个**
* （归档集合里的 id 本身带前缀）。
* @param sessionsRoot - `<dshHome>/sessions`。
* @returns 归一化 id → 目录绝对路径。
*/
function indexSessionDirs(sessionsRoot) {
	const map = /* @__PURE__ */ new Map();
	if (!existsSync(sessionsRoot)) return map;
	for (const workspace of readdirSync(sessionsRoot)) {
		const wsDir = join(sessionsRoot, workspace);
		if (!isDir(wsDir)) continue;
		for (const name of readdirSync(wsDir)) {
			const entry = join(wsDir, name);
			if (!isDir(entry)) continue;
			const decoded = name.startsWith("session-") ? name : decodeSegment(name);
			const keys = /* @__PURE__ */ new Set([
				name,
				dirKey(name),
				decoded,
				dirKey(decoded)
			]);
			for (const key of keys) {
				const existing = map.get(key);
				const prefer = name.startsWith("session-") && existing !== void 0 && !basename(existing).startsWith("session-");
				if (existing === void 0 || prefer) map.set(key, entry);
			}
		}
	}
	return map;
}
/** 递归求目录占用字节数（读不到的条目跳过，不抛错）。 */
function dirSize(dir) {
	let total = 0;
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return 0;
	}
	for (const entry of entries) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) total += dirSize(path);
		else try {
			total += statSync(path).size;
		} catch {}
	}
	return total;
}
/**
* 解析一批会话在磁盘上的实体与占用（**只读，不删任何东西**）。
*
* 列表按行显示体积就走这里 —— 体积差异极大（实测单条缓存可达 23 MB、单条转录可达
* 6 MB，也有 0 字节的），报一个总量对用户没有意义。
* @param ids - 会话 id（带不带 `session-` 前缀都接受）。
* @param dshHome - DSH 主目录。
* @returns 会话 id → 实体位置与占用。
*/
function locateSessionUsage(ids, dshHome) {
	const dirs = indexSessionDirs(sessionsRootFor(dshHome));
	const cacheRoot = projCacheRootFor(dshHome);
	const out = /* @__PURE__ */ new Map();
	for (const sessionId of ids) {
		dirKey(sessionId);
		const usage = {
			sessionId,
			bytes: 0,
			backupBytes: 0,
			backupCount: 0,
			cacheBytes: 0
		};
		let dir;
		for (const candidate of dirNameCandidates(sessionId)) {
			const hit = dirs.get(candidate);
			if (hit !== void 0) {
				dir = hit;
				break;
			}
		}
		if (dir !== void 0) {
			usage.dir = dir;
			usage.bytes = dirSize(dir);
			const backups = backupFilesIn(dir);
			usage.backupBytes = backups.bytes;
			usage.backupCount = backups.files.length;
		}
		for (const name of dirNameCandidates(sessionId)) {
			const candidate = join(cacheRoot, `${name}.json`);
			if (existsSync(candidate)) {
				usage.cacheFile = candidate;
				try {
					usage.cacheBytes = statSync(candidate).size;
				} catch {}
				break;
			}
		}
		out.set(sessionId, usage);
	}
	return out;
}
/**
* 断言目标是 `root` 的**直接子项**（层级也校验）。
*
* 破坏性操作不能只靠「路径拼对了」—— 拼错一层就是删掉整个 sessions 根。
* @param root - 允许的父目录。
* @param target - 待删目标。
* @param depth - 相对 root 的期望层数。
* @returns 是否安全。
*/
function isSafeChild(root, target, depth) {
	const rel = relative(resolve(root), resolve(target));
	if (rel === "" || rel.startsWith("..") || resolve(root, rel) !== resolve(target)) return false;
	return rel.split(sep).filter((part) => part !== "").length === depth;
}
/** 单次清理的最大 id 数（与 prune 一致）。 */
const MAX_PURGE_IDS = 100;
/**
* `session-history-purge`：**真删除**归档会话的磁盘实体，并连带取消其归档状态。
* @param payload - `{ sessionIds: string[] }`。
* @param log - 可选日志出口。
* @param options - `dshHome` 必填；`searchPaths` 可选覆盖。
* @returns 清理条数、释放字节数与逐条失败。
*/
/**
* Проверка перед удалением: только архивные, не открытые и без активной работы.
* Возвращает список блокеров; пустой список = можно удалять.
*/
async function collectPurgeBlockers(runtime, ids, mem) {
	const sessions = runtime.ctx?.get?.("sessions");
	let archived = /* @__PURE__ */ new Set();
	if (Array.isArray(mem?.archivedSessionIds)) archived = new Set(mem.archivedSessionIds);
	else try {
		const read = readArchiveSet(void 0, storagePathsFor(runtime.dshHome));
		archived = new Set(read.ids ?? []);
	} catch {}
	const blockers = [];
	for (const id of ids) {
		const tomb = runtime.tombstones?.get?.(id);
		const pendingCleanup = tomb?.state === "pending-cleanup";
		if (!archived.has(id) && !pendingCleanup) {
			blockers.push({
				sessionId: id,
				reason: "сессия не в архиве: сначала архивируйте"
			});
			continue;
		}
		let live;
		try {
			live = sessions?.get?.(id);
		} catch {}
		if (live !== void 0 && live !== null) {
			blockers.push({
				sessionId: id,
				reason: "сессия открыта: закройте её перед удалением"
			});
			continue;
		}
		let kinds;
		try {
			kinds = await readActivity(runtime, id);
		} catch (err) {
			blockers.push({
				sessionId: id,
				reason: `ошибка проверки активности: ${messageOf(err)}`
			});
			continue;
		}
		if (Array.isArray(kinds) && kinds.length > 0) blockers.push({
			sessionId: id,
			reason: "у сессии ещё есть активная работа"
		});
	}
	return blockers;
}
/** Аудит удаления/предпросмотра — JSONL рядом с хранилищем, best-effort. */
function appendPurgeAudit(runtime, entry) {
	try {
		if (typeof runtime.dshHome !== "string" || runtime.dshHome === "") return;
		mkdirSync(join(runtime.dshHome, "storages"), { recursive: true });
		appendFileSync(join(runtime.dshHome, "storages", "spiral-dispatcher-audit.jsonl"), JSON.stringify({
			ts: (/* @__PURE__ */ new Date()).toISOString(),
			...entry
		}) + "\n");
	} catch (err) {
		runtime.log?.(`purge audit failed: ${messageOf(err)}`);
	}
}
function purgeHistory(payload, log, options) {
	const dshHome = options?.dshHome;
	if (dshHome === void 0 || dshHome === "") return {
		ok: false,
		error: "не указан dshHome: разрушительная очистка отклонена для неизвестного пути"
	};
	const record = payload;
	if (!Array.isArray(record?.sessionIds) || record.sessionIds.length === 0) return {
		ok: false,
		error: "не указан массив sessionIds"
	};
	const ids = [...new Set(record.sessionIds.filter((id) => typeof id === "string" && id !== ""))];
	if (ids.length === 0) return {
		ok: false,
		error: "в sessionIds нет допустимых значений"
	};
	if (ids.length > 5e3) return {
		ok: false,
		error: `за один раз можно очистить максимум ${MAX_PURGE_IDS}`
	};
	const wanted = new Set(ids);
	const usage = locateSessionUsage(ids, dshHome);
	const candidates = options?.searchPaths ?? [join(dshHome, "storages", "workspace.json")];
	let edited = false;
	let lastReason = `файл хранилища workspace не существует (проверены: ${candidates.join("、")})`;
	for (const path of candidates) {
		const outcome = editWorkspaceDocument(path, (document) => {
			let changed = false;
			const global = document.global;
			if (Array.isArray(global?.archivedSessionIds)) {
				const kept = global.archivedSessionIds.filter((id) => typeof id !== "string" || !wanted.has(id));
				if (kept.length !== global.archivedSessionIds.length) {
					document.global = {
						...global,
						archivedSessionIds: kept
					};
					changed = true;
				}
			}
			const tables = document.tables;
			if (tables?.workspaces !== void 0) for (const [workspaceId, workspace] of Object.entries(tables.workspaces)) {
				if (!Array.isArray(workspace?.sessionIds)) continue;
				const kept = workspace.sessionIds.filter((id) => typeof id !== "string" || !wanted.has(id));
				if (kept.length !== workspace.sessionIds.length) {
					tables.workspaces[workspaceId] = {
						...workspace,
						sessionIds: kept
					};
					changed = true;
				}
			}
			return changed;
		}, log);
		if (!outcome.ok) {
			lastReason = outcome.reason;
			continue;
		}
		edited = true;
		break;
	}
	if (!edited) return {
		ok: false,
		error: lastReason
	};
	const sessionsRoot = sessionsRootFor(dshHome);
	const cacheRoot = projCacheRootFor(dshHome);
	const failures = [];
	let purged = 0;
	let freedBytes = 0;
	let backupsRemoved = 0;
	for (const sessionId of ids) {
		const entry = usage.get(sessionId);
		let missing = 0;
		let entryFreed = 0;
		if (entry?.dir !== void 0) {
			if (!isSafeChild(sessionsRoot, entry.dir, 2)) {
				failures.push({
					sessionId,
					reason: `отказ удалять путь за пределами разрешённого: ${entry.dir}`
				});
				continue;
			}
			backupsRemoved += entry.backupCount;
			try {
				rmSync(entry.dir, {
					recursive: true,
					force: true
				});
				entryFreed += entry.bytes;
			} catch (err) {
				failures.push({
					sessionId,
					reason: `ошибка удаления каталога транскриптов: ${String(err instanceof Error ? err.message : err)}`
				});
				continue;
			}
		} else missing++;
		if (entry?.cacheFile !== void 0) {
			if (!isSafeChild(cacheRoot, entry.cacheFile, 1)) {
				failures.push({
					sessionId,
					reason: `отказ удалять кэш за пределами разрешённого: ${entry.cacheFile}`
				});
				continue;
			}
			try {
				entryFreed += entry.cacheBytes;
				rmSync(entry.cacheFile, { force: true });
			} catch (err) {
				failures.push({
					sessionId,
					reason: `ошибка удаления кэша проекции: ${String(err instanceof Error ? err.message : err)}`
				});
				continue;
			}
		} else missing++;
		if (missing === 2) log?.(`purge: ${sessionId} had no on-disk entity; only the archive state was cleared`);
		purged++;
		freedBytes += entryFreed;
	}
	log?.(`archive purge: cleared ${purged} of ${ids.length}; freed ${(freedBytes / 1048576).toFixed(1)}MB; backups ${backupsRemoved}; failures ${failures.length}`);
	return {
		ok: true,
		purged,
		freedBytes,
		backupsRemoved,
		requiresRestart: true,
		...failures.length === 0 ? {} : { failures }
	};
}
// src/host/history/archive.ts
/**
* 会话历史文件（归档）域的服务端处理。
*
* 与 dsh-session-search-toggle 的差异（**刻意且必须记入交付说明**）：
* toggle 的 `list-archived` 从它自己的独立索引里列出归档行（`engine.listArchived()`），
* 而索引已随搜索索引包离开本包。因此本包改为从**官方归档集合**列出来源真值
* （`readArchiveSet`：存储文件优先、registry 兜底），标题等元数据为尽力而为：
* 依次尝试 `sessionQuery.readTitleSnapshots` → 投影缓存记录里的 title。
* 列表与 prune **同源**（都认存储文件），否则清理成功后面板不会刷新；
* registry 与文件的差集作为 `pendingRestart` 返回，面板据此提示重启。
* 清理（prune）路径与迁移前**逐字等价**（备份 + 原子替换 + 需重启提示），
* 另加一道写后校验：读回文件确认目标 id 确实消失。
*/
/** 投影缓存记录里可能存在的标题（同目录第二来源）。 */
function titleFromProjectionCache(sessionId) {
	const path = join(homedir(), ".dsh", "storages", "session_projcache", "sessions", `${sessionId}.json`);
	if (!existsSync(path)) return "";
	try {
		const value = JSON.parse(readFileSync(path, "utf8")).record?.rows?.title?.val;
		return typeof value === "string" ? value : "";
	} catch {
		return "";
	}
}
/**
* `session-history-list`：列出官方归档集合（尽力附带标题等元数据）。
* @param getRegistry - 惰性 workspaceRegistry 面。
* @param query - 可选标题快照面。
* @param searchPaths - 可选存储文件候选路径（DSH_HOME 非默认值/测试注入）。
* @returns 归档行清单。
*/
async function listHistory(getRegistry, query, searchPaths, dshHome) {
	const read = readArchiveSet(getRegistry(), searchPaths);
	if (read.source === "none") return {
		ok: false,
		error: "файл хранилища workspace и workspaceRegistry недоступны, невозможно прочитать набор архивных сессий"
	};
	const ids = [...read.ids];
	const titles = /* @__PURE__ */ new Map();
	let degraded;
	if (query?.readTitleSnapshots !== void 0 && ids.length > 0) try {
		const observations = await query.readTitleSnapshots(ids);
		ids.forEach((id, index) => {
			const title = observations[index]?.value?.title?.title;
			if (typeof title === "string" && title !== "") titles.set(id, title);
		});
	} catch {
		degraded = "снимок заголовков sessionQuery недоступен, заголовок берётся из кэша проекции/пустой";
	}
	else if (ids.length > 0) degraded = "sessionQuery недоступен, заголовок берётся из кэша проекции/пустой";
	const items = ids.map((sessionId) => {
		return {
			sessionId,
			title: titles.get(sessionId) ?? titleFromProjectionCache(sessionId),
			cwd: "",
			updatedAt: 0,
			bytes: 0,
			cacheBytes: 0,
			backupBytes: 0
		};
	});
	if (dshHome !== void 0 && dshHome !== "" && items.length > 0) try {
		const usage = locateSessionUsage(ids, dshHome);
		for (const item of items) {
			const entry = usage.get(item.sessionId);
			if (entry === void 0) continue;
			item.bytes = entry.bytes;
			item.cacheBytes = entry.cacheBytes;
			item.backupBytes = entry.backupBytes;
		}
	} catch {}
	const fileIds = new Set(ids);
	const pendingRestart = (read.registryIds ?? []).filter((id) => !fileIds.has(id)).length;
	return {
		ok: true,
		items,
		source: read.source,
		...degraded === void 0 ? {} : { degraded },
		...pendingRestart === 0 ? {} : { pendingRestart }
	};
}
/** 按 DSH_HOME 解析存储文件候选（与 archive-source 的默认候选保持同一形状）。 */
function storagePathsFor(dshHome) {
	return [join(dshHome, "storages", "workspace.json")];
}
/** 单次清理的最大 id 数（与迁移前一致）。 */
const MAX_PRUNE_IDS = 5e3;
/**
* `session-history-prune`：从官方归档数组中批量移除会话 id。
* 行为与迁移前等价：校验入参 → 备份并原子替换存储文件 → 返回 removed/remaining，
* 并明确要求重启 DSH（宿主内存中的集合只在启动时重载）。
* @param payload - `{ sessionIds: string[] }`。
* @param log - 可选日志出口。
* @param searchPaths - 可选候选路径覆盖（测试注入用）。
*/
function pruneHistory(payload, log, searchPaths) {
	const record = payload;
	if (!Array.isArray(record?.sessionIds) || record.sessionIds.length === 0) return {
		ok: false,
		error: "не указан массив sessionIds"
	};
	const ids = [...new Set(record.sessionIds.filter((id) => typeof id === "string" && id !== ""))];
	if (ids.length === 0) return {
		ok: false,
		error: "в sessionIds нет допустимых значений"
	};
	if (ids.length > 5e3) return {
		ok: false,
		error: `за один раз можно очистить максимум ${MAX_PRUNE_IDS}`
	};
	let result;
	try {
		result = pruneArchiveFile(ids, log, searchPaths);
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const after = readArchiveSet(void 0, searchPaths);
	if (after.source !== "storage-file") return {
		ok: false,
		error: "после записи не удалось перечитать файл хранилища, результат очистки не подтверждён"
	};
	const stillThere = new Set(after.ids);
	const leftover = ids.filter((id) => stillThere.has(id));
	if (leftover.length > 0) return {
		ok: false,
		error: `файл хранилища после записи всё ещё содержит ${leftover.length} целевых id, очистка не сработала`
	};
	log?.(`archive prune requested ${ids.length}, removed ${result.removed}, remaining ${result.remaining}`);
	return {
		ok: true,
		removed: result.removed,
		remaining: result.remaining,
		requiresRestart: true
	};
}
/** 单次归档的最大 id 数（与 prune/purge 一致）。 */
const MAX_ARCHIVE_IDS = 5e3;
/**
* `session-history-archive`：把会话批量加入官方归档集合（prune 的逆操作）。
* 与 prune 同一条纪律：校验入参 → 备份并原子替换存储文件 → 读回校验 →
* 要求重启（宿主内存集合只在启动时重载）。会话文件不动、工作区成员表不动
* （归档只改可见性,与宿主 archiveSession 的文件语义一致）。
* @param payload - `{ sessionIds: string[] }`。
* @param log - 可选日志出口。
* @param searchPaths - 可选候选路径覆盖（测试注入用）。
*/
function archiveHistory(payload, log, searchPaths) {
	const record = payload;
	if (!Array.isArray(record?.sessionIds) || record.sessionIds.length === 0) return {
		ok: false,
		error: "не указан массив sessionIds"
	};
	const ids = [...new Set(record.sessionIds.filter((id) => typeof id === "string" && id !== ""))];
	if (ids.length === 0) return {
		ok: false,
		error: "в sessionIds нет допустимых значений"
	};
	if (ids.length > 5e3) return {
		ok: false,
		error: `за один раз можно архивировать максимум ${MAX_ARCHIVE_IDS}`
	};
	let result;
	try {
		result = archiveArchiveFile(ids, log, searchPaths);
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const after = readArchiveSet(void 0, searchPaths);
	if (after.source !== "storage-file") return {
		ok: false,
		error: "после записи не удалось перечитать файл хранилища, результат архивации не подтверждён"
	};
	const now = new Set(after.ids);
	const missing = ids.filter((id) => !now.has(id));
	if (missing.length > 0) return {
		ok: false,
		error: `в файле хранилища после записи всё ещё нет ${missing.length} целевых id, архивация не сработала`
	};
	log?.(`archive requested ${ids.length}, added ${result.added}, total ${result.total}`);
	return {
		ok: true,
		added: result.added,
		total: result.total,
		requiresRestart: true
	};
}
// src/host/history/favorites.ts
/**
* 收藏域（R6）—— 插件自有的 JSON 文件，与索引文件/官方存储彻底分离：
* 索引会因 schema 重置/影子切换整体更换，收藏不能放里面；官方存储中枢
* 只读不写（唯一写方纪律不破）。文件形如
* `<dshHome>/storages/manage-session-favorites.json`：
* `{ unit: { name, version }, favoriteSessionIds: string[] }`
* 原子写（tmp+rename），丢失可重建（收藏只是标记，不是数据）。
*/
/** 读取收藏集合；文件缺失/畸形一律空数组（收藏只是标记，丢失不致命）。 */
function listFavorites(searchPaths) {
	for (const path of searchPaths ?? []) {
		if (!existsSync(path)) continue;
		try {
			const parsed = JSON.parse(readFileSync(path, "utf8"));
			if (!Array.isArray(parsed.favoriteSessionIds)) return [];
			return parsed.favoriteSessionIds.filter((id) => typeof id === "string");
		} catch {
			return [];
		}
	}
	return [];
}
/** 设置单条收藏状态（原子写）。 */
function setFavoriteState(sessionId, favorite, searchPaths) {
	const path = searchPaths?.[0];
	if (path === void 0 || path === "") return {
		ok: false,
		error: "не указан путь файла избранного"
	};
	let ids = [];
	if (existsSync(path)) try {
		const parsed = JSON.parse(readFileSync(path, "utf8"));
		if (Array.isArray(parsed.favoriteSessionIds)) ids = parsed.favoriteSessionIds.filter((id) => typeof id === "string");
	} catch {}
	const without = ids.filter((id) => id !== sessionId);
	const next = favorite ? [...without, sessionId] : without;
	try {
		mkdirSync(dirname(path), { recursive: true });
		const tmp = `${path}.fav-tmp`;
		writeFileSync(tmp, `${JSON.stringify({
			unit: {
				name: "manage-session-favorites",
				version: 1
			},
			favoriteSessionIds: next
		}, null, 2)}\n`, "utf8");
		renameSync(tmp, path);
		return {
			ok: true,
			total: next.length
		};
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
}
// src/host/history/tombstones.ts
/**
* 退场墓碑台账（2026-10-20 用户定标）：任何 purge 成功路径都往
* `~/.dsh-manage-session-index/retired-tombstones.jsonl` 追加一行
* `{sessionId, retiredAt, source}`，作为离线清残脚本
* （scripts/cleanup-retired.mjs）的驱动清单。
*
* 为什么需要：宿主 `registry.deleteSession` 与 `purgeHistory` 各自覆盖 4 处
* 实体（转录目录/projcache/workspace.json 两处 id），但任一路径中途失败、
* 索引联动（onPurged）进程崩溃、或 collector 同步轮未跑，都会留下残行/残
* 目录。墓碑 = 「这个 id 已被判退场」的持久凭证，DSH 关闭后脚本据此兜底
* 清扫，不靠现场推断。
*
* 纪律：
* - **append-only、best-effort**：写台账失败绝不影响删除结果返回（try/catch
*   吞错并 log），台账是副账不是主账；
* - 每行一个 JSON（JSONL），读侧跳过畸形行——半行（进程崩在 append 中间）
*   不致命；
* - 幂等消费：脚本按 id 集合去重，重复墓碑无害；台账只增不删（体积可忽略，
*   每行 ~120B）。
*/
/** 台账文件名（固定；脚本以默认路径发现）。 */
const TOMBSTONE_FILE = "retired-tombstones.jsonl";
/** 默认台账目录 = 索引缺省落点（与 rebuild.ts 的 ~/.dsh-manage-session-index 同根）。 */
function defaultTombstoneDir() {
	return join(homedir(), ".dsh-manage-session-index");
}
/** 台账文件绝对路径。 */
function tombstonePathFor(dir) {
	return join(dir, TOMBSTONE_FILE);
}
/**
* 追加一批墓碑记录（带身份/状态）。best-effort：盘不可写只经 `log` 报一行，绝不抛。
* @param records - 已构造好的记录（`retiredAt` 缺省补当前时间）。
* @param opts - 目录/时钟/日志出口。
* @returns 实际写出的行数。
*/
function appendTombstoneRecords(records, opts) {
	const valid = records.filter((record) => typeof record.sessionId === "string" && record.sessionId !== "");
	if (valid.length === 0) return 0;
	const dir = opts.dir ?? defaultTombstoneDir();
	const stamp = (opts.now ?? (() => /* @__PURE__ */ new Date()))().toISOString();
	try {
		mkdirSync(dir, { recursive: true });
		const lines = valid.map((record) => `${JSON.stringify({
			...record,
			retiredAt: record.retiredAt === "" ? stamp : record.retiredAt
		})}\n`);
		appendFileSync(join(dir, TOMBSTONE_FILE), lines.join(""), "utf8");
		return lines.length;
	} catch (err) {
		opts.log?.(`tombstone append failed (deletion itself succeeded): ${String(err instanceof Error ? err.message : err)}`);
		return 0;
	}
}
/**
* 读台账并取**每个 id 的最新状态**（append-only 台账的读侧折叠）。
* @param file - 台账绝对路径。
* @returns id → 最新一条记录。
*/
function latestTombstones(file) {
	const latest = /* @__PURE__ */ new Map();
	for (const record of readRetiredTombstones(file)) latest.set(record.sessionId, record);
	return latest;
}
/**
* 原子重写台账（清墓碑/剪枝用）：先写临时文件再覆盖。
* @param file - 台账绝对路径。
* @param records - 保留的记录（不含 `cleared` 的已撤/已剪项）。
* @returns 是否写成功。
*/
function rewriteTombstones(file, records) {
	if (file === "") return false;
	try {
		mkdirSync(dirname(file), { recursive: true });
		const lines = [...records].map((record) => `${JSON.stringify(record)}\n`).join("");
		const temp = `${file}.tmp`;
		writeFileSync(temp, lines, "utf8");
		renameSync(temp, file);
		return true;
	} catch {
		return false;
	}
}
/**
* 从台账里删掉指定 id（撤销墓碑；冷复用探针与脚本 `forget` 共用）。
* @param file - 台账绝对路径。
* @param ids - 要撤销的会话 id。
* @returns 实际移除的条数。
*/
function dropTombstones(file, ids) {
	const wanted = new Set(ids);
	if (wanted.size === 0) return 0;
	const current = latestTombstones(file);
	let removed = 0;
	for (const id of wanted) if (current.delete(id)) removed += 1;
	if (removed === 0) return 0;
	return rewriteTombstones(file, current.values()) ? removed : 0;
}
/**
* 读台账（脚本与单测共用）：畸形行/半行跳过，缺文件回空数组。
*/
function readRetiredTombstones(file) {
	let raw;
	try {
		raw = readFileSync(file, "utf8");
	} catch {
		return [];
	}
	const out = [];
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed === "") continue;
		try {
			const record = JSON.parse(trimmed);
			if (typeof record["sessionId"] === "string" && record["sessionId"] !== "") out.push({
				sessionId: record["sessionId"],
				retiredAt: typeof record["retiredAt"] === "string" ? record["retiredAt"] : "",
				source: typeof record["source"] === "string" ? record["source"] : "",
				...typeof record["createdAt"] === "number" ? { createdAt: record["createdAt"] } : {},
				...typeof record["cwd"] === "string" ? { cwd: record["cwd"] } : {},
				...record["state"] === "deleted" || record["state"] === "pending-cleanup" ? { state: record["state"] } : {},
				...typeof record["reason"] === "string" ? { reason: record["reason"] } : {}
			});
		} catch {}
	}
	return out;
}
// src/host/settings-bridge.ts
/**
* 设置桥（宿主半身）：老宿主（≤0.1.5）保留 register/get/update 三件套，
* 0.1.7+ 换成 describe/update/mutate（**没有 register**）。两代都必须咬合：
*
*  - 老线：register 注册 plain schema → get 读文档 → update 合并写；
*  - 现代线：describe() 的 ns 是 **profile entry id**（本包 `dsh-manage-session`）
*    → 同 ns 行的 value 即权威投影 → update 合并写（不传 expectedRevision）。
*
* 2026-11 实锤：现代线原来只按 `register` 判定咬合，桥永远空 → settings-describe
* 报 writable=false → 设置卡整片禁用（宿主 provider 的 writable 恒 true，只读
* 从来不是宿主给的，是本插件自己的缺陷）。
*
* 设置命名空间只有一个：`manage-session`（搜索子域已拆回 dsh-search-index，
* 搜索字段与命名空间不在本包）。schema 必须
* **纯 plain**（不 withVolatile）—— volatile 节点会被 legacy register 拒收
* （`$.enabled expected boolean`，TL beta.18 教训）。
*
* 同一 settings 服务上重复 apply（HMR/双 loader 行）的防重：Symbol.for 键挂
* 在服务对象上（cordis 同服务的所有代理共享该属性，cci 租约同款），首见者
* 注册，后来者直接共享。
*/
const SHARED_LEASE = Symbol.for("dsh-manage-session/legacy-settings-bridge");
/** 逻辑命名空间 → 宿主 ns 的候选表（顺序即优先级；现代线在前）。 */
const HOST_NS_CANDIDATES = [STEWARD_ENTRY_ID, STEWARD_SETTINGS_NAMESPACE];
/** 管理命名空间 schema（纯 plain，无 volatile —— 老线 register 拒收 volatile 节点）。 */
const StewardNsSchema = {
	"~standard": {
		version: 1,
		vendor: "stratum",
		validate: (value) => ({ value: value !== null && typeof value === "object" ? value : {} })
	}
};
/** settings.get 返回值是否像一份文档（老宿主对未写过的 ns 可能回 undefined）。 */
function asDoc(value) {
	if (value === null || typeof value !== "object" || Array.isArray(value)) return void 0;
	return value;
}
/** 读一次宿主 describe（不可读 / 抛错 = 空表；桥的任何失败都不许拖死插件树）。 */
function describeRows(settings) {
	if (typeof settings.describe !== "function") return [];
	try {
		const rows = settings.describe();
		return Array.isArray(rows) ? rows : [];
	} catch {
		return [];
	}
}
/**
* 现解析宿主 ns 与它的权威文档。
*
* **不许缓存**：现代线的 ns 是 profile entry id（`dsh-manage-session`），老线是
* `manage-session`；而且本插件自己那一行在 apply 期可能还没 ACTIVE（宿主 describe
* 只列 ACTIVE entry），锁死一次就会永久落空。
*/
function resolveHostDoc(settings) {
	const rows = describeRows(settings);
	for (const ns of HOST_NS_CANDIDATES) {
		const doc = asDoc(rows.find((row) => row?.ns === ns)?.value);
		if (doc !== void 0) return {
			ns,
			value: doc
		};
	}
}
/**
* 咬合两代宿主；返回**同步创建的可变 holder**，桥面在 `ctx.inject(['settings'], …)`
* 回调里填入（cordis 作用域注入——settings 服务只在回调的 sctx 上可见，
* `ctx.get('settings')` 在 0.1.0 拿不到）。
*
* 重复 apply 经 Symbol 租约只注册一次 schema；回调体内全部 try/catch——桥的任何
* 失败都不允许拖死插件树（0.1.0 实机教训：严格 ctx 上裸属性读即 fatal）。
*/
function installLegacySettingsBridge(ctx) {
	const state = {
		bridge: void 0,
		revision: 0
	};
	const injectFn = ctx.inject;
	if (typeof injectFn !== "function") return state;
	try {
		injectFn.call(ctx, ["settings"], (sctx) => {
			try {
				const settings = sctx?.settings;
				if (settings === void 0 || settings === null) return;
				if (typeof settings.update !== "function" && typeof settings.mutate !== "function") return;
				if (typeof settings.register === "function") {
					const carrier = settings;
					if (carrier[SHARED_LEASE] !== true) {
						settings.register(STEWARD_SETTINGS_NAMESPACE, StewardNsSchema);
						try {
							Object.defineProperty(carrier, SHARED_LEASE, {
								configurable: false,
								enumerable: false,
								writable: false,
								value: true
							});
						} catch {}
					}
				}
				state.bridge = {
					get: (ns) => {
						const modern = resolveHostDoc(settings);
						if (modern !== void 0) return modern.value;
						try {
							return asDoc(settings.get?.(ns));
						} catch {
							return;
						}
					},
					update: async (ns, patch) => {
						const target = resolveHostDoc(settings)?.ns ?? ns;
						if (typeof settings.update === "function") {
							await settings.update(target, patch);
							return;
						}
						const mutate = settings.mutate;
						if (typeof mutate !== "function") throw new Error("у сервиса settings хоста нет точки записи");
						await mutate(target, Object.entries(patch).map(([field, value]) => ({
							op: "set",
							path: [field],
							value
						})), void 0);
					}
				};
			} catch (err) {
				console.log(`[dsh-manage-session] legacy settings bridge FAILED (cards degrade to read-only): ${String(err instanceof Error ? err.message : err)}`);
			}
		});
	} catch {}
	return state;
}
function asBoolean(v) {
	return typeof v === "boolean" ? {
		ok: true,
		value: v
	} : {
		ok: false,
		error: "ожидается логическое значение"
	};
}
/** 列数校验：1–6 的整数（越界/非整数一律拒绝，不静默夹值）。 */
function asColumns(v) {
	if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 6) return {
		ok: false,
		error: "ожидается целое число 1–6"
	};
	return {
		ok: true,
		value: v
	};
}
/** 各命名空间允许写入的字段与校验（未列出的字段一律拒绝——桥不是任意写缝）。 */
const FIELD_VALIDATORS = { [STEWARD_SETTINGS_NAMESPACE]: {
	enabled: asBoolean,
	historyFiles: asBoolean,
	healthCheck: asBoolean,
	directDelete: asBoolean,
	columns: asColumns
} };
/** 汇总两份命名空间文档：legacy 读盘上文档合并缺省；modern 返回空投影（writable=false）。 */
function describeNamespaces(state) {
	const { bridge } = state;
	if (bridge !== void 0) return { [STEWARD_SETTINGS_NAMESPACE]: {
		...DEFAULT_CONFIG,
		...bridge.get("manage-session") ?? {}
	} };
	return { [STEWARD_SETTINGS_NAMESPACE]: {} };
}
function bridgeOverlay(state) {
	const { bridge } = state;
	if (bridge === void 0) return { steward: {} };
	return { steward: bridge.get("manage-session") ?? {} };
}
/** describe 响应。 */
function settingsDescribe(state) {
	return {
		ok: true,
		namespaces: describeNamespaces(state),
		writable: state.bridge !== void 0,
		revision: state.revision
	};
}
/** 合并写一个命名空间；任何校验/宿主拒绝都显式失败，成功回权威文档。 */
async function settingsMutate(state, payload) {
	if (state.bridge === void 0) return {
		ok: false,
		error: "у этого хоста нет доступной точки записи настроек (нет ни legacy register, ни update/mutate), мост недоступен для записи"
	};
	const request = payload ?? {};
	if (typeof request.ns !== "string" || !(request.ns in FIELD_VALIDATORS)) return {
		ok: false,
		error: `неизвестное пространство имён настроек: ${String(request.ns)}`
	};
	if (request.fields === null || typeof request.fields !== "object" || Array.isArray(request.fields)) return {
		ok: false,
		error: "fields должен быть объектом"
	};
	const validators = FIELD_VALIDATORS[request.ns];
	const clean = {};
	for (const [field, value] of Object.entries(request.fields)) {
		const validate = validators[field];
		if (validate === void 0) return {
			ok: false,
			error: `пространство имён ${request.ns} не принимает поле «${field}»`
		};
		const verdict = validate(value);
		if (!verdict.ok) return {
			ok: false,
			error: `${field}: ${verdict.error}`
		};
		clean[field] = verdict.value;
	}
	if (Object.keys(clean).length === 0) return {
		ok: false,
		error: "fields пуст"
	};
	if (request.expectedRevision !== void 0) {
		if (typeof request.expectedRevision !== "number" || !Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0) return {
			ok: false,
			error: "expectedRevision должен быть неотрицательным целым числом"
		};
		if (request.expectedRevision !== state.revision) return {
			ok: false,
			code: "version-conflict",
			error: `настройки уже изменились (версия ${state.revision}, ожидалась ${request.expectedRevision}); обновите и повторите`,
			revision: state.revision
		};
	}
	try {
		await state.bridge.update(request.ns, clean);
	} catch (err) {
		return {
			ok: false,
			error: `хост отклонил запись: ${String(err instanceof Error ? err.message : err)}`
		};
	}
	state.revision += 1;
	return {
		ok: true,
		namespaces: describeNamespaces(state),
		revision: state.revision
	};
}
/** Файл ревизии мутаций Диспетчерской (rename/move): оптимистичная версия. */
function mutationRevisionFile(runtime) {
	return typeof runtime.dshHome === "string" && runtime.dshHome !== "" ? join(runtime.dshHome, "storages", "spiral-dispatcher-revision.json") : "";
}
/** Текущая ревизия мутаций: из файла (если есть dshHome), иначе in-memory (тесты/без дома). */
function mutationRevision(runtime) {
	const file = mutationRevisionFile(runtime);
	if (file !== "" && existsSync(file)) {
		let parsed;
		try {
			parsed = JSON.parse(readFileSync(file, "utf8"));
		} catch {
			throw new Error(`файл ревизии мутаций повреждён: ${file}`);
		}
		if (!Number.isSafeInteger(parsed?.revision) || parsed.revision < 0) throw new Error(`файл ревизии мутаций повреждён: ${file}`);
		runtime.mutationRevision = parsed.revision;
		return parsed.revision;
	}
	return Number.isSafeInteger(runtime.mutationRevision) && runtime.mutationRevision >= 0 ? runtime.mutationRevision : 0;
}
/** Проверка ожидаемой ревизии до записи: несовпадение → version-conflict без изменений. */
function checkMutationRevision(runtime, request) {
	let current;
	try {
		current = mutationRevision(runtime);
	} catch (err) {
		return {
			ok: false,
			code: "revision-unavailable",
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const expected = request?.expectedRevision;
	if (expected === void 0) return {
		ok: true,
		revision: current
	};
	if (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected < 0) return {
		ok: false,
		error: "expectedRevision должен быть неотрицательным целым числом"
	};
	if (expected !== current) return {
		ok: false,
		code: "version-conflict",
		error: `состояние Диспетчерской уже изменилось (версия ${current}, ожидалась ${expected}); обновите и повторите`,
		revision: current
	};
	return {
		ok: true,
		revision: current
	};
}
/** Следующая ревизия после успешной мутации (in-memory + файл, если доступен). */
function bumpMutationRevision(runtime, current) {
	const next = (Number.isSafeInteger(current) && current >= 0 ? current : 0) + 1;
	runtime.mutationRevision = next;
	const file = mutationRevisionFile(runtime);
	if (file !== "") {
		try {
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, JSON.stringify({ revision: next }) + "\n");
		} catch {}
	}
	return next;
}
// src/host/health/attribution.ts
/**
* 归属：把投影 key 指回产出它的插件包。
*
* 做法是静态扫描 profile 的 `node_modules`：`<pkg>/lib/index.js` 里
* `sessionProjections.register({ key: 'xxx' })`（或其定义工厂）会命中
* `key:\s*['"](\w+)['"]` 正则；据此建立 `投影 key → 包名` 索引。
* `@deepseek-ai/*` 视为内置（core）；扫不到时如实返回 `unknown`，禁止臆测。
*/
/** 默认扫描根：profile 的 node_modules。 */
function defaultProfileNodeModules(dshHome) {
	return join(dshHome ?? join(homedir(), ".dsh"), "profiles", "web", "node_modules");
}
/** 收集候选包目录（含 @scope/pkg 一层）。 */
function candidatePackages(root) {
	const out = [];
	if (!existsSync(root)) return out;
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
		if (entry.name.startsWith(".")) continue;
		const dir = join(root, entry.name);
		if (entry.name.startsWith("@")) {
			let scoped = [];
			try {
				scoped = readdirSync(dir);
			} catch {
				continue;
			}
			for (const child of scoped) out.push({
				name: `${entry.name}/${child}`,
				dir: join(dir, child)
			});
			continue;
		}
		out.push({
			name: entry.name,
			dir
		});
	}
	return out;
}
/** 单个入口文件的最大扫描字节数（超大 bundle 直接跳过，避免无谓内存与耗时）。 */
const MAX_SCAN_BYTES = 12 << 20;
/** 扫描若干候选入口文件里出现的投影 key。 */
function keysInFile(file) {
	if (!existsSync(file)) return [];
	let text;
	try {
		if (statSync(file).size > MAX_SCAN_BYTES) return [];
		text = readFileSync(file, "utf8");
	} catch {
		return [];
	}
	const keys = /* @__PURE__ */ new Set();
	const pattern = /key:\s*['"]([A-Za-z_$][\w$]*)['"]/g;
	let match;
	while ((match = pattern.exec(text)) !== null) {
		const key = match[1];
		if (key !== void 0 && key !== "") keys.add(key);
	}
	return [...keys];
}
/**
* 建立投影 key → 包 的索引。
* @param nodeModulesRoot - profile 的 node_modules 根。
* @returns 归属记录（同一 key 多包命中时保留首个并排序稳定）。
*/
function buildProjectionOwnerIndex(nodeModulesRoot) {
	const records = [];
	const seen = /* @__PURE__ */ new Set();
	for (const pack of candidatePackages(nodeModulesRoot)) {
		const lib = join(pack.dir, "lib");
		let entries = [];
		try {
			if (!statSync(lib).isDirectory()) continue;
			entries = readdirSync(lib).filter((name) => name.endsWith(".js"));
		} catch {
			continue;
		}
		for (const name of entries) {
			const file = join(lib, name);
			for (const key of keysInFile(file)) {
				if (seen.has(key)) continue;
				seen.add(key);
				records.push({
					key,
					package: pack.name,
					kind: pack.name.startsWith("@deepseek-ai/") ? "core" : "plugin",
					entry: `${pack.name}/lib/${name}`
				});
			}
		}
	}
	return records.sort((left, right) => left.key.localeCompare(right.key));
}
/** 索引查询器。 */
function createAttributor(index) {
	const byKey = new Map(index.map((record) => [record.key, record]));
	return (projection) => {
		const owner = byKey.get(projection);
		if (owner === void 0) return {
			projection,
			package: "unknown"
		};
		return {
			projection,
			package: owner.package
		};
	};
}
// src/host/health/cache.ts
/** 进程内体检缓存：分批扫描过程中累积，走完一遍语料才成型。 */
var HealthCache = class {
	ready;
	pending;
	/** 读当前成型的缓存（未成型则 undefined）。 */
	read() {
		return this.ready;
	}
	/** 开始一轮分批扫描（客户端以 `offset: 0` 发起时调用）。 */
	begin(total) {
		this.pending = {
			total: Math.max(0, Math.floor(total)),
			findings: [],
			visited: 0
		};
	}
	/**
	* 追加一批扫描结果。
	*
	* 只有累积的已访问数走满语料总数才成型；语言中途断掉（关面板、报错）不会留下
	* 半份缓存冒充完整结果。
	* @param findings - 本批的非 ok 报告。
	* @param scanned - 本批**已访问**的会话数（不是命中数）。
	* @param now - 时间源（测试可控）。
	* @returns 本批追加后缓存是否刚好成型。
	*/
	append(findings, scanned, now = Date.now) {
		const pending = this.pending;
		if (pending === void 0) return false;
		pending.findings.push(...findings);
		pending.visited += Math.max(0, Math.floor(scanned));
		if (pending.visited < pending.total) return false;
		this.ready = {
			findings: pending.findings,
			total: pending.total,
			generatedAt: now()
		};
		this.pending = void 0;
		return true;
	}
	/**
	* 单条就地回写（单会话体检 / 可逆处置后调用）。
	*
	* 这是缓存的**关键收益**：处置本就重算了 `after` 报告，把它写回即可，
	* 不必为了刷新一行而重扫整个语料。
	* @param report - 重算出的单会话报告。
	* @returns 是否真的改动了缓存（无缓存时为 false）。
	*/
	patch(report) {
		const ready = this.ready;
		if (ready === void 0) return false;
		const index = ready.findings.findIndex((entry) => entry.sessionId === report.sessionId);
		if (report.level === "ok") {
			if (index < 0) return false;
			ready.findings.splice(index, 1);
			return true;
		}
		if (index >= 0) ready.findings[index] = report;
		else ready.findings.push(report);
		return true;
	}
	/** 丢弃缓存与未完成的累积。 */
	clear() {
		this.ready = void 0;
		this.pending = void 0;
	}
};
// src/host/health/generation.ts
/**
* 会话日志的「代次」文件名契约（对齐宿主 session 操作核心）。
*
* 一个会话目录里可以同时存在多份日志产物：
*
*     session.jsonl.zstd                          历史代 0（无版本号）
*     session.v<N>.jsonl.zstd                     当前代 N（N ≥ 1）
*     session.migration.<token>.jsonl.zstd.tmp    迁移暂存（当前代的发布源）
*
* **当前代由目录实测的最高代次决定，不硬编码 `v3`；日志名由代次推导，不硬编码
* `session.jsonl.zstd`。** 硬编码 v0 正是本插件此前「看不见任何已发布当前代的
* 会话」的病根：实测 449 个会话目录中有 61 个只留当前代，旧发现逻辑对它们一条
* 都发现不了，因而既扫不到也修不了。
*
* 宿主侧的代次发布顺序是「写暂存 → fsync → 校验 → 原子发布成当前代」，所以
* **当前代次非 0 等价于「这份日志是从 TMP 里移出来的」**；目录内仍有暂存残留
* 则是发布源仍在原地的物证。本模块据此给出处置优先级。
*
* 语法逐条对齐宿主包，改动它们必须同步这里（`tests/generation.spec.ts` 复刻了
* 宿主的全部拒绝用例，宿主放宽/收紧时该组测试会失败）：
*   - `@deepseek-ai/dsh-session-format/src/filename.ts`
*     `CANONICAL_LOG_FILENAME = /^session(?:\.v([1-9][0-9]*))?\.jsonl$/u`
*   - `@deepseek-ai/dsh-session-persistence-jsonl/src/format.ts` 的压缩后缀
*   - `@deepseek-ai/dsh-session-persistence-jsonl/src/generation.ts:725`
*     暂存名 `session.migration.${randomToken()}${suffix}.tmp`（token 为 16 位小写十六进制）
*/
/**
* 规范日志名的语法（不含压缩后缀）。
*
* 与宿主 `session-format/src/filename.ts` 逐字一致：版本 0 不带版本号，
* 后续代次必须是小写数字且无前导零；`.v0`、`.v01`、`.V1`、`session.v1.backup.jsonl`
* 都不识别为规范代次。
*/
const CANONICAL_LOG_BASENAME = /^session(?:\.v([1-9][0-9]*))?\.jsonl$/u;
/**
* 迁移暂存名的语法（对齐 `generation.ts:725` 的写入名）。
*
* token 的位数与字符集是宿主内部细节，这里只固定**形状**
* `session.migration.<hex>.jsonl[.zstd].tmp`，宿主换 token 长度时本插件不会失明。
*/
const MIGRATION_STAGING_NAME = /^session\.migration\.[0-9a-f]+\.jsonl(?:\.zstd)?\.tmp$/u;
function compressionSuffix(compression) {
	return compression === "zstd" ? ".zstd" : "";
}
/**
* 某代次的规范日志文件名。
* @param version - 非负安全整数的格式代次。
* @param compression - 物理编码（缺省 zstd）。
* @returns 该代次在会话目录内的文件名。
*/
function generationLogFilename(version, compression = "zstd") {
	if (!Number.isSafeInteger(version) || version < 0) throw new Error(`session log generation must be a non-negative safe integer, got ${String(version)}`);
	return `${version === 0 ? "session.jsonl" : `session.v${version}.jsonl`}${compressionSuffix(compression)}`;
}
/**
* 把一个规范日志名解析回代次。
*
* 与宿主 `parseGenerationLogFilename` 同语义：非规范名（临时、大写、前导零、
* `.v0`、别的压缩后缀）一律返回 undefined，**不猜**。
* @param filename - 会话目录里的一个文件名。
* @param compression - 该目录使用的物理编码（缺省 zstd）。
* @returns 其格式代次，或名字不构成规范代次时的 undefined。
*/
function parseGenerationLogFilename(filename, compression = "zstd") {
	const suffix = compressionSuffix(compression);
	if (!filename.endsWith(suffix)) return void 0;
	const match = CANONICAL_LOG_BASENAME.exec(filename.slice(0, filename.length - suffix.length));
	if (match === null) return void 0;
	if (match[1] === void 0) return 0;
	const version = Number(match[1]);
	return Number.isSafeInteger(version) ? version : void 0;
}
/**
* 两种压缩编码都试一遍，判定该名字是不是某代的规范产物。
*
* 发现路径不能假设部署里的 `compression` 配置：配置在 profile 侧，插件读不到，
* 而日志就在磁盘上。因此按名字本身分类，编码作为结果一并带回。
* @param filename - 会话目录里的一个文件名。
* @returns 代次与编码，或该名字不是规范代次时的 undefined。
*/
function classifyGenerationFilename(filename) {
	const zstd = parseGenerationLogFilename(filename, "zstd");
	if (zstd !== void 0) return {
		version: zstd,
		compression: "zstd"
	};
	const none = parseGenerationLogFilename(filename, "none");
	if (none !== void 0) return {
		version: none,
		compression: "none"
	};
}
/**
* 该文件名是否是迁移暂存（当前代的发布源）。
* @param filename - 会话目录里的一个文件名。
* @returns 是否形如 `session.migration.<token>.jsonl[.zstd].tmp`。
*/
function isMigrationStagingFilename(filename) {
	return MIGRATION_STAGING_NAME.test(filename);
}
/**
* 读取一个会话目录的代次事实（只读，不碰任何文件内容）。
* @param dir - 会话目录的绝对路径。
* @returns 规范产物（按代次升序）、当前代、历史代与暂存残留。
*/
function readSessionGenerations(dir) {
	const canonical = [];
	const staging = [];
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return {
			canonical: [],
			staging: [],
			legacyOnly: false
		};
	}
	for (const entry of entries) {
		if (!entry.isFile()) continue;
		const path = join(dir, entry.name);
		let bytes;
		let mtimeMs;
		try {
			const stat = statSync(path);
			bytes = stat.size;
			mtimeMs = stat.mtimeMs;
		} catch {
			continue;
		}
		const artifact = {
			name: entry.name,
			path,
			bytes,
			mtimeMs
		};
		const generation = classifyGenerationFilename(entry.name);
		if (generation !== void 0) {
			canonical.push({
				...artifact,
				version: generation.version,
				compression: generation.compression
			});
			continue;
		}
		if (isMigrationStagingFilename(entry.name)) staging.push(artifact);
	}
	canonical.sort((left, right) => left.version - right.version || left.mtimeMs - right.mtimeMs);
	staging.sort((left, right) => left.mtimeMs - right.mtimeMs);
	const current = canonical.at(-1);
	const legacy = canonical.find((artifact) => artifact.version === 0);
	return {
		canonical,
		staging,
		...current === void 0 ? {} : { current },
		...legacy === void 0 ? {} : { legacy },
		legacyOnly: canonical.length > 0 && current?.version === 0
	};
}
/** 目录内全部已识别产物的最新 mtime。 */
function latestArtifactMtime(facts) {
	const times = [...facts.canonical, ...facts.staging].map((artifact) => artifact.mtimeMs);
	return times.length === 0 ? void 0 : Math.max(...times);
}
/**
* 该会话的处置优先级。
*
* `high` 的判据就是「从 TMP 移出来」本身：当前代次非 0（当前代是经
* `session.migration.*.tmp` 暂存发布出来的），或目录内仍有暂存残留。
* 代次 0 的历史代是宿主按契约保留的未发布会话，旧发现逻辑读的就是它 —— 这类
* 会话既没有发布痕迹、也没有被读错，故为 `normal`。
* @param facts - 会话目录的代次事实。
* @returns 处置优先级。
*/
function sessionPriority(facts) {
	if (facts.staging.length > 0) return "high";
	return (facts.current?.version ?? 0) > 0 ? "high" : "normal";
}
// src/host/health/lossless.ts
/** 单个值是否可无损 JSON 序列化。 */
function isLossless(value) {
	return firstLosslessViolation(value) === void 0;
}
/** 判定一个普通对象是否「普通原型」（Object.prototype 或 null）。 */
function isPlainObjectPrototype(value) {
	const prototype = Object.getPrototypeOf(value);
	return prototype === null || prototype === Object.prototype;
}
/**
* 找出第一个破坏无损 JSON 的值；全部合规时返回 undefined。
* @param value - 待判定的值（通常是投影状态）。
* @param limit - 最多访问的节点数（防御超大对象）。
* @returns 首个违规点位或 undefined。
*/
function firstLosslessViolation(value, limit = 2e5) {
	const ancestors = /* @__PURE__ */ new Set();
	const stack = [{
		node: value,
		path: ""
	}];
	let visited = 0;
	while (stack.length > 0) {
		const task = stack.pop();
		if (task === void 0) break;
		if (task.leave === true) {
			ancestors.delete(task.node);
			continue;
		}
		if (visited >= limit) return {
			path: task.path,
			reason: "cycle",
			actual: `node-limit(${limit})`
		};
		visited += 1;
		const node = task.node;
		if (node === void 0) return {
			path: task.path,
			reason: "undefined",
			actual: "undefined"
		};
		if (node === null) continue;
		switch (typeof node) {
			case "boolean":
			case "string": continue;
			case "number":
				if (Number.isNaN(node)) return {
					path: task.path,
					reason: "NaN",
					actual: "NaN"
				};
				if (node === Infinity) return {
					path: task.path,
					reason: "Infinity",
					actual: "Infinity"
				};
				if (node === -Infinity) return {
					path: task.path,
					reason: "-Infinity",
					actual: "-Infinity"
				};
				if (Object.is(node, -0)) return {
					path: task.path,
					reason: "-0",
					actual: "-0"
				};
				continue;
			case "function": return {
				path: task.path,
				reason: "function",
				actual: "function"
			};
			case "symbol": return {
				path: task.path,
				reason: "symbol",
				actual: "symbol"
			};
			case "bigint": return {
				path: task.path,
				reason: "bigint",
				actual: "bigint"
			};
		}
		const object = node;
		if (ancestors.has(object)) return {
			path: task.path,
			reason: "cycle",
			actual: "object-cycle"
		};
		if (Array.isArray(object)) {
			if (!isPlainArray(object)) return {
				path: task.path,
				reason: "non-plain-prototype",
				actual: "array-subclass"
			};
			for (let index = 0; index < object.length; index += 1) if (!Object.prototype.hasOwnProperty.call(object, index)) return {
				path: `${task.path}[${index}]`,
				reason: "sparse-array-hole",
				actual: "hole"
			};
			ancestors.add(object);
			stack.push({
				node: object,
				path: task.path,
				leave: true
			});
			for (let index = object.length - 1; index >= 0; index -= 1) stack.push({
				node: object[index],
				path: `${task.path}[${index}]`
			});
			continue;
		}
		if (!isPlainObjectPrototype(object)) {
			const name = object.constructor?.name ?? "unknown";
			return {
				path: task.path,
				reason: "non-plain-prototype",
				actual: name
			};
		}
		const keys = Reflect.ownKeys(object);
		for (const key of keys) if (typeof key !== "string" || !Object.prototype.propertyIsEnumerable.call(object, key)) return {
			path: `${task.path}.${String(key)}`,
			reason: "non-enumerable-or-symbol-key",
			actual: typeof key
		};
		ancestors.add(object);
		stack.push({
			node: object,
			path: task.path,
			leave: true
		});
		for (let index = keys.length - 1; index >= 0; index -= 1) {
			const key = keys[index];
			if (key === void 0 || typeof key !== "string") continue;
			stack.push({
				node: object[key],
				path: `${task.path}.${key}`
			});
		}
	}
}
/** 数组是否为普通数组（排除子类）。 */
function isPlainArray(value) {
	const prototype = Object.getPrototypeOf(value);
	return prototype === null || prototype === Array.prototype;
}
// src/host/health/gates.ts
/**
* 五个体检 gate（每个可独立测试）与报告聚合。
*
* 统一输出形状：`{ id, level, evidence, attribution, detail }`；
* 聚合结果 `SessionHealthReport` 供「体检 → 处方 → 出院」三步流程使用。
*
* 只读：gate 不改任何会话数据；写操作只会出现在 repair（可逆、先备份）。
*/
/** 从解码事件推导尾部事实。 */
function readTailFacts(log) {
	const events = log.events;
	let lastTurnEnd;
	let lastUserIndex = -1;
	let assistantAfterLastUser = false;
	for (let index = 0; index < events.length; index += 1) {
		const event = events[index];
		if (event === void 0) continue;
		if (event.type === "user/message") {
			lastUserIndex = index;
			assistantAfterLastUser = false;
			continue;
		}
		if (event.type === "assistant/message" && index > lastUserIndex) assistantAfterLastUser = true;
		if (event.type === "turn/end") {
			const data = event.data;
			lastTurnEnd = {
				turn: typeof data?.turn === "number" ? data.turn : -1,
				reason: typeof data?.reason?.kind === "string" ? data.reason.kind : "unknown"
			};
		}
	}
	const last = events.at(-1);
	return {
		lastSeq: last?.seq ?? -1,
		lastEventType: last?.type ?? "",
		...lastTurnEnd === void 0 ? {} : { lastTurnEnd },
		...log.openStep === void 0 ? {} : { openStep: log.openStep },
		assistantAfterLastUser
	};
}
/**
* gate 0：代次事实（当前代是历史代还是已发布代、有没有暂存残留）。
*
* 存在的理由：一个会话目录里可以有多份日志产物，而**读哪一份**决定了后面所有
* 门的结论。早期版本固定读 `session.jsonl.zstd`，于是对已发布当前代的会话要么
* 读错（读历史代那份，12MB 全量回放）、要么完全发现不了。本门把这个前提显式化成
* 可判定的证据，档位判据只取「有据可依」的三条：
*   - 没有任何规范产物（只剩暂存）→ `fail`：当前代尚未发布；
*   - 有暂存残留 → `warn`：发布源仍在原地（发布完成未清，或尚未发布）；
*   - 文件名代次与 header 代次不一致 → `warn`：发布不变量被破坏。
* 历史代与当前代并存是宿主**契约要求**（已提交代次不删不改），故记 `ok` 并写进
* 证据，不抬档 —— 抬档会把 34 个完全正常的会话变成噪声。
* @param facts - 会话目录的代次事实；缺省表示无从判定。
* @param log - 已解码的日志（用于取 header.version 交叉核对）。
*/
function gateGeneration(facts, log) {
	if (facts === void 0) return {
		id: "generation",
		level: "skipped",
		evidence: "факты поколения не предоставлены, проверка невозможна"
	};
	const current = facts.current;
	const headerVersion = typeof log?.header?.["version"] === "number" ? log.header["version"] : void 0;
	const detail = {
		currentVersion: current?.version,
		currentName: current?.name,
		currentCompression: current?.compression,
		canonicalVersions: facts.canonical.map((artifact) => artifact.version),
		staging: facts.staging.map((artifact) => artifact.name),
		legacyOnly: facts.legacyOnly,
		priority: sessionPriority(facts),
		...headerVersion === void 0 ? {} : { headerVersion }
	};
	if (current === void 0) return {
		id: "generation",
		level: "fail",
		evidence: `в каталоге нет ни одного канонического артефакта поколения, осталось только ${facts.staging.length} временных миграционных файлов: текущее поколение ещё не опубликовано из временного хранилища`,
		detail
	};
	if (facts.staging.length > 0) return {
		id: "generation",
		level: "warn",
		evidence: `рядом с текущим поколением v${current.version} (${current.name}) осталось ${facts.staging.length} временных миграционных файлов:` + facts.staging.map((artifact) => artifact.name).join("、"),
		detail
	};
	if (headerVersion !== void 0 && headerVersion !== current.version) return {
		id: "generation",
		level: "warn",
		evidence: `имя файла поколения не совпадает с поколением в заголовке журнала: ${current.name} имеет v${current.version}, header.version=${headerVersion}`,
		detail
	};
	const note = facts.legacyOnly ? "; в каталоге только исторические поколения, хост опубликует текущее при первой записи" : facts.legacy === void 0 ? "" : "; историческое поколение v0 по контракту сохранено и не удалено";
	return {
		id: "generation",
		level: "ok",
		evidence: `текущее поколение v${current.version} (${current.name})${note}`,
		detail
	};
}
/** gate 1：日志完整性（可解码、seq 连续、无撕裂尾帧）。 */
function gateLogIntegrity(log) {
	if (log.issues.length > 0) {
		const first = log.issues[0];
		return {
			id: "log-integrity",
			level: "fail",
			evidence: `ошибка чтения журнала: строка ${first?.line ?? "?"} ${first?.why ?? ""} (всего ${log.issues.length} проблем)`,
			detail: {
				issues: log.issues.slice(0, 5),
				frames: log.frames,
				decoder: log.decoder
			}
		};
	}
	if (log.tornStart !== void 0) return {
		id: "log-integrity",
		level: "warn",
		evidence: `есть разорванный хвостовой кадр (offset ${log.tornStart}, спасено ${log.recoveredFromTorn} байт); префикс коммита сохранён`,
		detail: {
			frames: log.frames,
			decodedEvents: log.events.length,
			decoder: log.decoder
		}
	};
	return {
		id: "log-integrity",
		level: "ok",
		evidence: `декодирование в порядке: ${log.frames} кадров / ${log.events.length} событий, seq непрерывен, разорванного хвоста нет (decoder=${log.decoder})`,
		detail: {
			frames: log.frames,
			decodedEvents: log.events.length,
			decoder: log.decoder
		}
	};
}
/** 读取投影缓存记录并计算滞后与未结算字段。 */
function readProjectionCache(sessionId, logLastSeq, dshHome) {
	const path = join(dshHome ?? join(homedir(), ".dsh"), "storages", "session_projcache", "sessions", `${sessionId}.json`);
	if (!existsSync(path)) return {
		present: false,
		path,
		unsettled: []
	};
	let record;
	try {
		record = JSON.parse(readFileSync(path, "utf8")).record ?? {};
	} catch (err) {
		return {
			present: true,
			path,
			unsettled: [],
			error: `запись кэша не разбирается: ${String(err instanceof Error ? err.message : err)}`
		};
	}
	const rows = record.rows ?? {};
	const seqs = Object.values(rows).map((row) => row.seq).filter((seq) => typeof seq === "number");
	const cacheSeq = seqs.length > 0 ? Math.min(...seqs) : void 0;
	const unsettled = [];
	const sessionStats = rows["sessionStats"]?.val;
	if (sessionStats?.openStep !== void 0 && sessionStats.openStep !== null) unsettled.push(`sessionStats.openStep=${JSON.stringify(sessionStats.openStep)}`);
	const live = rows["liveTokenStats"]?.val;
	if (live?.activeStep?.active !== void 0 && live.activeStep.active !== null) unsettled.push(`liveTokenStats.activeStep.active=${JSON.stringify(live.activeStep.active)}`);
	const subagent = rows["subagentTiming"]?.val;
	if (subagent?.pendingTurnStart !== void 0) unsettled.push(`subagentTiming.pendingTurnStart=${String(subagent.pendingTurnStart)}`);
	if ((rows["turnBoundary"]?.val)?.lastStepBoundary?.kind === "start") unsettled.push("turnBoundary.lastStepBoundary.kind=start");
	return {
		present: true,
		path,
		...cacheSeq === void 0 ? {} : { cacheSeq },
		rows: Object.keys(rows).length,
		...cacheSeq === void 0 ? {} : { lag: logLastSeq - cacheSeq },
		unsettled
	};
}
/** gate 2：投影缓存水位与结算形态。 */
function gateProjectionCache(facts) {
	if (facts.error !== void 0) return {
		id: "projection-cache",
		level: "warn",
		evidence: facts.error,
		detail: { path: facts.path }
	};
	if (!facts.present) return {
		id: "projection-cache",
		level: "skipped",
		evidence: "записи кэша проекции не существует, проверка невозможна (хост пересоздаст её на следующей контрольной точке; если её долго нет, запись контрольной точки отклоняется)",
		detail: { path: facts.path }
	};
	const lag = facts.lag ?? 0;
	const unsettled = facts.unsettled;
	const detail = {
		path: facts.path,
		cacheSeq: facts.cacheSeq,
		rows: facts.rows,
		lag,
		unsettled
	};
	if (lag > 0 && unsettled.length > 0) return {
		id: "projection-cache",
		level: "fail",
		evidence: `кэш отстаёт от журнала на ${lag} событий и всё ещё содержит незавершённые поля: ${unsettled.join("; ")}`,
		detail
	};
	if (lag > 0 || unsettled.length > 0) return {
		id: "projection-cache",
		level: "warn",
		evidence: `кэш отстаёт на ${lag} событий${unsettled.length > 0 ? `; незавершённые поля: ${unsettled.join("; ")}` : ""}`,
		detail
	};
	return {
		id: "projection-cache",
		level: "ok",
		evidence: `кэш согласован с журналом (seq ${facts.cacheSeq ?? "?"}), незавершённых остатков нет`,
		detail
	};
}
/** gate 3：投影状态的无损 JSON 判定（本次事故核心）。 */
function gateLosslessJson(projectionState, attribute) {
	if (projectionState === void 0) return {
		id: "lossless-json",
		level: "skipped",
		evidence: "не удалось получить состояние горячей проекции (хост не предоставляет sessionProjections); холодная запись после JSON-сериализации заведомо без потерь, проверка невозможна"
	};
	const keys = Object.keys(projectionState);
	if (keys.length === 0) return {
		id: "lossless-json",
		level: "skipped",
		evidence: "состояние горячей проекции пусто, проверка невозможна"
	};
	for (const key of keys) {
		const row = projectionState[key];
		const violation = firstLosslessViolation(row !== void 0 && typeof row === "object" && "val" in row ? row.val : row);
		if (violation === void 0) continue;
		const owned = attribute?.(key);
		return {
			id: "lossless-json",
			level: "fail",
			evidence: `состояние проекции ${key} не является lossless JSON: ${violation.path} равно ${violation.actual} (${violation.reason})`,
			attribution: {
				projection: key,
				package: owned?.package ?? "unknown",
				field: violation.path
			},
			detail: {
				projection: key,
				violation,
				rows: keys.length
			}
		};
	}
	return {
		id: "lossless-json",
		level: "ok",
		evidence: `все ${keys.length} строк состояния проекции — lossless JSON`,
		detail: { rows: keys.length }
	};
}
/** gate 4：冷读成本与可接续性。 */
function gateColdRead(facts) {
	const detail = {
		lastSeq: facts.lastSeq,
		lastEventType: facts.lastEventType,
		lastTurnEnd: facts.lastTurnEnd,
		openStep: facts.openStep,
		assistantAfterLastUser: facts.assistantAfterLastUser
	};
	if (facts.openStep !== void 0) return {
		id: "cold-read",
		level: "fail",
		evidence: `есть незавершённый open step (turn ${facts.openStep.turn}/step ${facts.openStep.step}), продолжение невозможно`,
		detail
	};
	if (facts.lastTurnEnd === void 0) return {
		id: "cold-read",
		level: "skipped",
		evidence: "в журнале нет turn/end, проверка не может подтвердить наличие завершённого раунда для продолжения",
		detail
	};
	if (facts.lastTurnEnd.reason !== "completed") return {
		id: "cold-read",
		level: "warn",
		evidence: `последний раунд завершён с ${facts.lastTurnEnd.reason} (не completed); можно сделать fork на конец этого раунда`,
		detail
	};
	return {
		id: "cold-read",
		level: "ok",
		evidence: `последний раунд завершён completed, сессию можно продолжить на месте (последний seq ${facts.lastSeq})`,
		detail
	};
}
/** 聚合全部 gate 结果为一份报告。 */
function buildSessionReport(context) {
	const log = context.log ?? (context.logPath === void 0 ? void 0 : decodeSessionLogFile(context.logPath));
	const gates = [];
	gates.push(gateGeneration(context.generations, log));
	if (log === void 0) gates.push({
		id: "log-integrity",
		level: "fail",
		evidence: "не предоставлен результат чтения журнала или путь журнала"
	});
	else {
		gates.push(gateLogIntegrity(log));
		const tail = readTailFacts(log);
		gates.push(gateProjectionCache(readProjectionCache(context.sessionId, tail.lastSeq, context.dshHome)));
		gates.push(gateLosslessJson(context.projectionState, context.attribute));
		gates.push(gateColdRead(tail));
		gates.push(gateSourceKind(readSourceKindFacts(log)));
	}
	const level = gates.some((gate) => gate.level === "fail") ? "fail" : gates.some((gate) => gate.level === "warn") ? "warn" : "ok";
	return {
		sessionId: context.sessionId,
		level,
		priority: context.generations === void 0 ? "normal" : sessionPriority(context.generations),
		gates,
		generatedAt: (context.now ?? Date.now)()
	};
}
// src/host/health/repair.ts
/**
* 处方（repair）：**只做三件可逆的事**，且每一件都先备份/可回退。
*
* 1. 隔离损坏的投影缓存记录（移动到 `.quarantine-<ts>`）→ 提示重启宿主重折叠；
* 2. 对含未结算 step 的会话，提示「等待宿主结算」而不是硬改（本模块不提供该动作）；
* 3. 输出可执行命令清单，交给用户手工执行。
*
* 红线：禁止改写会话日志、禁止改历史数据、禁止静默丢弃字段。
*/
/**
* 该门是否构成「可处置的异常」。
*
* 判定标准与 gates.ts 的 GateLevel 文档一致：
*   `warn` / `fail` = **观测到了**异常现象（有据）→ 可开处方；
*   `skipped`       = 无从观测/无从判定（无据）→ 不开方。
*
* 早期版本用 `level !== 'ok'` 判断，把 `skipped` 也算成异常，导致对着
* 「本门无从判定」的证据输出「投影缓存未对齐」，并建议隔离一条不存在的记录。
*/
function isActionable(level) {
	return level === "warn" || level === "fail";
}
/** 投影缓存记录路径。 */
function projectionCachePath(sessionId, dshHome) {
	return join(dshHome ?? join(homedir(), ".dsh"), "storages", "session_projcache", "sessions", `${sessionId}.json`);
}
/**
* 隔离一个会话的投影缓存记录（备份 = 移动本身，可原样搬回）。
* @param sessionId - 会话 id。
* @param dshHome - DSH home（缺省 ~/.dsh）。
* @param now - 时间源（测试可控）。
*/
function quarantineProjectionCache(sessionId, dshHome, now = Date.now) {
	const from = projectionCachePath(sessionId, dshHome);
	if (!existsSync(from)) return {
		ok: false,
		action: "quarantine-projection-cache",
		sessionId,
		from,
		error: "записи кэша проекции не существует, изоляция не требуется"
	};
	const to = `${from}.quarantine-${now()}`;
	try {
		mkdirSync(dirname(from), { recursive: true });
		copyFileSync(from, `${to}.copy`);
		renameSync(from, to);
		return {
			ok: true,
			action: "quarantine-projection-cache",
			sessionId,
			from,
			to,
			requiresRestart: true
		};
	} catch (err) {
		return {
			ok: false,
			action: "quarantine-projection-cache",
			sessionId,
			from,
			error: String(err instanceof Error ? err.message : err)
		};
	}
}
/**
* 依据体检报告给出「处方」（命令清单）。
* @param report - 体检报告。
* @param dshHome - DSH home（用于生成路径提示）。
* @returns 可复制执行的命令与人读说明。
*/
function prescribe(report, dshHome) {
	const lines = [];
	const gate = (id) => report.gates.find((entry) => entry.id === id);
	const generation = gate("generation");
	if (generation?.level === "fail" || generation?.level === "warn") {
		lines.push(`# аномалия поколения: ${generation.evidence}`);
		const currentVersion = generation.detail?.["currentVersion"];
		lines.push(typeof currentVersion === "number" ? `# текущее поколение v${currentVersion}: этот плагин не меняет журнал сессии; публикацию/изоляцию временных остатков нужно делать инструментом поколений сессий` : "# в каталоге только временные миграционные файлы, канонического артефакта ещё нет: сначала опубликуйте текущее поколение инструментом поколений сессий или перезапустите хост для публикации");
		if (report.priority === "high") lines.push("# у сессии приоритет high (текущее поколение опубликовано из временного хранилища), рекомендуется обработать её первой");
	}
	const lossless = gate("lossless-json");
	if (lossless?.level === "fail") {
		const pkg = lossless.attribution?.package ?? "unknown";
		const field = lossless.attribution?.field ?? "?";
		const projection = lossless.attribution?.projection ?? "?";
		lines.push(`# корень проблемы: проекция ${projection}, поле ${field} не lossless JSON (владелец: ${pkg})`);
		if (pkg !== "unknown" && pkg !== "core") {
			lines.push(`# 1) отключите или обновите плагин-производитель (устраните выдачу undefined): ${pkg}`);
			lines.push(`dsh plugin --profile web remove ${pkg}`);
		} else if (pkg === "core") lines.push("# 1) производитель — встроенный пакет, обновите DSH и приложите отчёт проверки к issue");
		else lines.push("# 1) владелец неизвестен: вручную проверьте ключ проекции перед «not lossless JSON» в журнале хоста");
		lines.push("# 2) изолируйте устаревшую запись кэша проекции (обратимо, хост попросят пересобрать)");
		lines.push(`#    POST /spiral-dispatcher/api/session-health-repair {"sessionId":"${report.sessionId}"}`);
		lines.push("# 3) перезапустите хост и повторите проверку, убедитесь, что lossless-json стал ok");
		return lines;
	}
	const cache = gate("projection-cache");
	if (isActionable(cache?.level)) {
		lines.push(`# аномалия кэша проекции: ${cache?.evidence ?? "неизвестно"}`);
		lines.push("# 1) сначала изолируйте устаревшую запись, затем перезапустите хост для пересборки");
		lines.push(`#    POST /spiral-dispatcher/api/session-health-repair {"sessionId":"${report.sessionId}"}`);
	}
	if (gate("cold-read")?.level === "fail") lines.push("# сессия всё ещё в open step: дождитесь расчёта хоста (не меняйте журнал вручную), при необходимости перезапустите хост и повторите проверку");
	if (lines.length === 0) {
		const unjudged = report.gates.filter((entry) => entry.level === "skipped");
		lines.push(unjudged.length === 0 ? "# все проверки пройдены: действий не требуется" : `# нет обрабатываемых пунктов (${unjudged.length} проверок невозможно оценить, это не аномалия): ${unjudged.map((entry) => entry.id).join(" / ")}`);
	}
	return lines;
}
/** 残留门的可读归因：区分「本插件有能力处置」与「按红线只能等 / 交给别的工具」。 */
function residualNote(residual) {
	if (residual.some((entry) => entry.id === "generation")) return "generation здесь — артефакт поколения из каталога сессии (временный остаток или текущее поколение ещё не опубликовано); этот плагин не меняет журнал сессии, нужен инструмент поколений сессий.";
	return "такая аномалия связана с журналом сессии или состоянием хоста; этот плагин не меняет журнал сессии, дождитесь расчёта хоста и повторите проверку.";
}
/**
* 判定一次处置的结果，并给出人读说明。
*
* 存在的理由：处置**只**隔离投影缓存记录，而会话的异常可能来自别处
* （最典型是 `cold-read` 的 open step——插件红线不改会话日志，这类异常
* 本就不该由处置修复）。旧版 UI 只显示 `处置前/处置后` 两个档位，
* 两者都是「异常」时用户无法判断是处置失败还是处置与病灶无关。
*
* @param input - 处置前后的报告与处置执行结果。
*/
function assessRepair(input) {
	const { before, after, repair } = input;
	const residual = after.gates.filter((entry) => entry.level === "warn" || entry.level === "fail").map((entry) => ({
		id: entry.id,
		level: entry.level
	}));
	const residualIds = residual.map((entry) => entry.id).join(" / ");
	if (before.level === "ok") return {
		verdict: "nothing-to-do",
		explanation: "все проверки пройдены, действий не требуется",
		residual: []
	};
	if (repair.ok) return residual.length === 0 ? {
		verdict: "repaired",
		explanation: "действие выполнено: запись кэша проекции изолирована, результат проверки восстановлен",
		residual: []
	} : {
		verdict: "repaired-with-residual",
		explanation: `запись кэша проекции изолирована; но остались аномалии, не связанные с этим кэшем: ${residualIds}. ${residualNote(residual)}`,
		residual
	};
	if (!isActionable(before.gates.find((entry) => entry.id === "projection-cache")?.level)) return {
		verdict: "not-applicable",
		explanation: residualIds === "" ? "текущая аномалия не имеет обратимых действий" : `текущая аномалия не имеет обратимых действий (в кэше проекции нечего изолировать); аномалия связана с ${residualIds}, ${residualNote(residual)}`,
		residual
	};
	return {
		verdict: "failed",
		explanation: `ошибка обработки: ${repair.error ?? "неизвестная причина"}`,
		residual
	};
}
// src/host/health/scan.ts
/**
* 批量体检：枚举会话日志、跑门、给出汇总（供 `session-health-scan` 使用）。
*
* 只读；不激活任何 Agent，也不写任何会话数据。为控制成本，默认限制单次扫描的
* 会话数与并发度，并支持 `limit` / `since` 过滤。
*
* **发现按代次而不是按固定文件名。** 一个会话目录的当前日志名由目录实测的最高
* 代次决定（见 `generation.ts`）：历史代是 `session.jsonl.zstd`，已发布的当前代
* 是 `session.v<N>.jsonl.zstd`。早期版本在这里写死 `session.jsonl.zstd`，于是
* 61 个只留当前代的会话**一条都发现不了** —— 既扫不到，`findSessionLog` 也返回
* undefined，连 `session-health-repair` 都会先报「未找到会话日志」。
*/
/** 会话根目录（`<dshHome>/sessions/<project>/<sessionId>/`）。 */
function sessionsRoot(dshHome) {
	return join(dshHome ?? join(homedir(), ".dsh"), "sessions");
}
/**
* 语料枚举上限。
*
* 这是防御无界遍历的**边界**，不是策略：早期版本写 200，实测语料 449 个会话时
* 它静默截掉了一半（体检进度分母恒为 200，末 249 个会话永远扫不到）。
*/
const DISCOVERY_LIMIT = 1e5;
/**
* 枚举全部会话（按 mtime 倒序），带可选上限。
*
* 「是会话目录」的判据是**目录里有规范代次产物或迁移暂存**，不要求任何具体文件名。
* @param dshHome - DSH home（缺省 ~/.dsh）。
* @param limit - 返回上限（缺省 `DISCOVERY_LIMIT`）。
*/
function discoverSessions(dshHome, limit = DISCOVERY_LIMIT) {
	const root = sessionsRoot(dshHome);
	const out = [];
	if (!existsSync(root)) return out;
	const stack = [root];
	while (stack.length > 0) {
		const dir = stack.pop();
		if (dir === void 0) continue;
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (!entry.isDirectory()) continue;
			const path = join(dir, entry.name);
			const generations = readSessionGenerations(path);
			if (generations.canonical.length === 0 && generations.staging.length === 0) {
				stack.push(path);
				continue;
			}
			const current = generations.current;
			out.push({
				sessionId: entry.name,
				dir: path,
				...current === void 0 ? {} : { logPath: current.path },
				generations,
				priority: sessionPriority(generations),
				updatedAt: latestArtifactMtime(generations) ?? 0,
				bytes: current?.bytes ?? 0
			});
		}
	}
	out.sort((left, right) => right.updatedAt - left.updatedAt);
	return out.slice(0, Math.max(1, limit));
}
/**
* 语料总数：只做目录枚举，**不跑体检**。
*
* 用于判断缓存是否已过期——枚举很便宜，而重扫要解 zstd、跑门。
* 正因为两者代价差着量级，「对账」才不构成缓存失效策略本身。
* @param dshHome - DSH home（缺省 ~/.dsh）。
*/
function countCorpus(dshHome) {
	return discoverSessions(dshHome, DISCOVERY_LIMIT).length;
}
/** 按 id 定位一个会话（跨工程目录查找）。 */
function findSession(sessionId, dshHome) {
	return discoverSessions(dshHome, DISCOVERY_LIMIT).find((session) => session.sessionId === sessionId);
}
/**
* 定位一个会话的**当前代**日志路径（跨工程目录查找）。
*
* 返回 undefined 有两种含义，调用方必须区分：会话不存在，或会话存在但尚未发布
* 当前代（只有迁移暂存）。需要区分时用 `findSession`。
* @param sessionId - 会话 id。
* @param dshHome - DSH home（缺省 ~/.dsh）。
*/
function findSessionLog(sessionId, dshHome) {
	return findSession(sessionId, dshHome)?.logPath;
}
/** 未显式传 limit 时的单批会话数。 */
const DEFAULT_BATCH_LIMIT = 50;
/**
* 批量体检（支持分批）。
*
* 语料先整体列出（按 mtime 倒序，≤ DISCOVERY_LIMIT），再按 `[offset, offset+limit)`
* 切片扫描。这样客户端可以用小批次连续调用、自己累计真实进度，而宿主保持无状态
* ——不必把同步循环改成异步，也不必新增进度轮询端点。
*
* 批内**命中顺序**按处置优先级排（`high` 在前，稳定排序）。分批切片仍按 mtime，
* 所以 offset/total 的算术不受影响：只有同一批里的呈现顺序变了。
* @param options - dshHome / 批大小 / 批起点 / 是否只返回非 ok / 归属查询 / 热态状态提供者。
*/
function scanSessions(options) {
	const discovered = discoverSessions(options.dshHome, DISCOVERY_LIMIT);
	if (discovered.length === 0) return {
		ok: false,
		scanned: 0,
		total: 0,
		offset: 0,
		findings: [],
		error: "журналы сессий не найдены (проверьте DSH home и каталог sessions)"
	};
	const offset = Math.max(0, Math.floor(options.offset ?? 0));
	const limit = Math.max(1, Math.floor(options.limit ?? DEFAULT_BATCH_LIMIT));
	const batch = discovered.slice(offset, offset + limit);
	const findings = [];
	for (const session of batch) {
		const projectionState = options.projectionStateFor?.(session.sessionId);
		const report = buildSessionReport({
			sessionId: session.sessionId,
			...options.dshHome === void 0 ? {} : { dshHome: options.dshHome },
			...session.logPath === void 0 ? {} : { logPath: session.logPath },
			generations: session.generations,
			...projectionState === void 0 ? {} : { projectionState },
			...options.attribute === void 0 ? {} : { attribute: options.attribute },
			...options.now === void 0 ? {} : { now: options.now }
		});
		if (options.onlyProblems === true && report.level === "ok") continue;
		findings.push(report);
	}
	findings.sort((left, right) => left.priority === right.priority ? 0 : left.priority === "high" ? -1 : 1);
	return {
		ok: true,
		scanned: batch.length,
		total: discovered.length,
		offset,
		findings,
		...options.onlyProblems === true ? { filtered: true } : {}
	};
}
// src/host/catalog/title-source.ts
/**
* 零 I/O 标题解析（Tier 0 / Tier 1）+ 进程内 memo。
*
* 真值来源与宿主侧栏 / `@` 补全**同源**（`context/session-reference` 的
* `projectedLabels`）：
*
* | 档 | 来源 | 成本 | 覆盖（本机） |
* |---|---|---|---|
* | live | `sessions.get(id)` + `sessionProjections.snapshot(session,['title'])` | 0 I/O | 全部活跃会话 |
* | cache | `sessionProjectionCache.cachedSnapshot(header,['title'])` | 0 I/O | 243/252 |
* | file | `storages/session_projcache/sessions/<id>.json`（服务缺席/未装载时） | 1 次读 | 同 cache |
* | pending | 都没命中 → 交给分帧流（`frame-title.ts`） | 首窗读 | 其余 |
*
* 三个宿主服务（`sessions` / `sessionProjections` / `sessionProjectionCache`）在
* 兼容区间内全部是**可选**：任一缺席都只降级该档，不抛错、不 500。
*
* memo 只存「已定论的结论」（cache / prefix（分帧命中）/ none（确无标题）），
* **不存 live**：活跃会话的标题随事件推进即时变化，缓存它等于让面板显示旧名。
* 负结论（`none`，如 `im:*` 虚拟会话在磁盘上根本没有日志）同样入 memo —— 否则
* 每次打开面板都要白读一遍必然失败的帧。
*/
/** memo 存活时长：5 min 内二次打开面板零成本；批量操作后主动失效。 */
const CATALOG_TITLE_MEMO_TTL_MS = 3e5;
/** memo 条数上限（超过即整体失效：单进程的会话数远小于此值）。 */
const CATALOG_TITLE_MEMO_MAX_ENTRIES = 2e4;
/** 取一个可选服务：`get` 本身抛错也当缺席（老宿主可能没有该服务面）。 */
function optionalService(ctx, name) {
	try {
		return ctx.get(name) ?? void 0;
	} catch {
		return;
	}
}
/** 从投影快照里取标题字符串（宿主 `title` 投影就是 `string | null`）。 */
function titleOf(snapshot) {
	const value = snapshot?.values?.["title"];
	if (typeof value !== "string") return void 0;
	return value.trim() === "" ? void 0 : value;
}
/** Tier 0：活跃会话的**实时**投影（标题随事件推进即时准）。 */
function liveTitle(record, sessions, projections) {
	if (sessions === void 0 || projections === void 0) return void 0;
	try {
		const session = sessions.get(record.id);
		if (session === void 0 || session === null) return void 0;
		return titleOf(projections.snapshot(session, ["title"]));
	} catch {
		return;
	}
}
/** Tier 1：冷会话的持久化 checkpoint（零 I/O；identity 不匹配时宿主返回 undefined）。 */
function cachedTitle(record, cache) {
	if (cache?.cachedSnapshot === void 0) return void 0;
	try {
		return titleOf(cache.cachedSnapshot(record.header, ["title"]));
	} catch {
		return;
	}
}
/**
* Tier 1 回退：直接读逐条投影缓存文件（服务缺席的老线 / 装配序未到时）。
*
* 缓存文件名可能带 `session-` 前缀也可能不带 —— **两个候选都试**（`dirKey`
* 同款归一化）。只试白名单候选名，不接受任意路径。
*/
function titleFromProjectionCacheFile(sessionId, dshHome) {
	if (dshHome === "") return void 0;
	const root = projCacheRootFor(dshHome);
	const names = dirNameCandidates(sessionId);
	for (const name of names) {
		const path = join(root, `${name}.json`);
		try {
			if (!existsSync(path)) continue;
			const value = JSON.parse(readFileSync(path, "utf8")).record?.rows?.title?.val;
			if (typeof value === "string" && value.trim() !== "") return value;
		} catch {}
	}
}
/**
* 解析一批会话的标题（Tier 0 → Tier 1 → 文件回退 → pending）。
*
* 逐条 try/catch：任何单条异常只把该条降级成 `pending`，绝不炸整表。
* @param ctx - 宿主上下文镜像（`get(name)`）。
* @param records - 待解析会话（header 必须来自 `listSessions()`）。
* @param dshHome - DSH 主目录（文件回退定位用）。
* @returns 已定论标题 + 待分帧读取的会话。
*/
function resolveTitlesFromProjections(ctx, records, dshHome) {
	const titles = /* @__PURE__ */ new Map();
	const pending = [];
	if (records.length === 0) return {
		titles,
		pending
	};
	const sessions = optionalService(ctx, "sessions");
	const projections = optionalService(ctx, "sessionProjections");
	const cache = optionalService(ctx, "sessionProjectionCache");
	for (const record of records) {
		const live = liveTitle(record, sessions, projections);
		if (live !== void 0) {
			titles.set(record.id, {
				title: live,
				source: "live"
			});
			continue;
		}
		const cached = cachedTitle(record, cache) ?? titleFromProjectionCacheFile(record.id, dshHome);
		if (cached !== void 0) {
			titles.set(record.id, {
				title: cached,
				source: "cache"
			});
			continue;
		}
		pending.push(record);
	}
	return {
		titles,
		pending
	};
}
/**
* 进程内标题 memo（5 min TTL）。
*
* 只缓存「已定论的结论」：`cache` / `prefix` / `none`。
* `set(id, title, 'live')` 是显式 no-op —— 活跃会话的标题必须每次重取。
*/
var TitleMemo = class {
	ttlMs;
	now;
	entries = /* @__PURE__ */ new Map();
	constructor(ttlMs = CATALOG_TITLE_MEMO_TTL_MS, now = () => Date.now()) {
		this.ttlMs = ttlMs;
		this.now = now;
	}
	/** 取一条未过期的结论；过期即顺手清掉。 */
	get(sessionId) {
		const entry = this.entries.get(sessionId);
		if (entry === void 0) return void 0;
		if (entry.expiresAt <= this.now()) {
			this.entries.delete(sessionId);
			return;
		}
		return entry;
	}
	/** 记一条结论（`live` 不入 memo；条数超限整体失效）。 */
	set(sessionId, title, source) {
		if (source === "live") return;
		if (this.entries.size >= CATALOG_TITLE_MEMO_MAX_ENTRIES) this.entries.clear();
		const value = typeof title === "string" ? title : "";
		this.entries.set(sessionId, {
			title: value,
			source,
			expiresAt: this.now() + this.ttlMs
		});
	}
	/** 让指定会话失效（清理成功时用：实体没了，负结论也不能留）。 */
	invalidate(sessionIds) {
		for (const sessionId of sessionIds) this.entries.delete(sessionId);
	}
	/** 全量失效（归档/取消归档改变可见性：列表要重排，标题可能也变了）。 */
	invalidateAll() {
		this.entries.clear();
	}
	/** 当前条数（测试与诊断用）。 */
	get size() {
		return this.entries.size;
	}
};
// src/host/catalog/frame-title.ts
/**
* 首帧标题读（Tier 2 兜底）：**只读文件首窗 × 只解压到出现 `session/title` 的帧为止**。
*
* 为什么需要它
* ------------
* 宿主 `sessionQuery.readTitleSnapshots` 的契约是「解压整份日志 + 构造全部事件再
* findLast」，取一个标题等于读完整份会话（本机实测 252 个会话 858 MB / 12.4 s）。
* 管理台首屏只是要一个标题，不需要事件序列。实测按**帧号**统计，242/252 的首个
* `session/title` 落在前 8 帧内 —— 于是「读到命中就停」是可行且安全的优化。
*
* 纪律（与 DRS 分帧解码同构，但**不 vendor 其代码**）
* -------------------------------------------------
* - 帧彼此独立，天然可切分：逐帧 `await` 线程池解压，绝不用同步 zstd 解压 API
*   压住宿主主线程；
* - 每 `CATALOG_TITLE_YIELD_EVERY_FRAMES` 帧 `setImmediate` 让路一次（DRS 的
*   `session-decode-async.ts` 同款粒度：更细会拖垮吞吐，更粗会让主线程尖峰）；
* - 撕裂尾帧（写到一半的帧）只作废该帧，**不抛错**（宿主正在追加写入是常态）；
* - 只读：本模块不写、不改、不重命名任何会话文件。
*
* 命中判据是「首个非空 `session/title`」：缓存路径（checkpoint）取的是最后一次
* fold 结果，前缀读只看前几帧 —— 两者只在「改名很多、且改名发生在首窗之外」时
* 才会不一致，此时宁可显示旧名也不用整份日志去换一个新名字。
*/
/** 首窗大小：实测 256 KB 覆盖 208/252 的首标题。 */
const CATALOG_TITLE_WINDOW_BYTES = 262144;
/** 窗口上限：噪声边界，防止「晚标题」会话把整份日志拖进来（超出按 `none` 回报）。 */
const CATALOG_TITLE_MAX_WINDOW_BYTES = 8388608;
/** 线程池解压（`zlib.zstdDecompress` 的 promisify；禁止同步版出现在读路径）。 */
const decompressAsync = promisify(zlib.zstdDecompress);
/** 让路一帧：把主线程交还给宿主的交互路径。 */
function yieldToHost() {
	return new Promise((resolve) => {
		setImmediate(resolve);
	});
}
/** 从一行 JSONL 里取标题（预筛之后的唯一解析点）。 */
function titleFromLine(line) {
	if (!line.includes("\"session/title\"")) return void 0;
	try {
		const parsed = JSON.parse(line);
		if (parsed.type !== "session/title") return void 0;
		const title = parsed.data?.title;
		if (typeof title !== "string") return void 0;
		return title.trim() === "" ? void 0 : title;
	} catch {
		return;
	}
}
/**
* 把一段解压文本按行切分取标题；跨帧的半行留在 `carry` 里等内容补全。
* @returns 本次是否命中，以及新的未完成行。
*/
function takeTitle(carry, text) {
	const lines = (carry + text).split("\n");
	const carryOut = lines.pop() ?? "";
	for (const line of lines) {
		const title = titleFromLine(line);
		if (title !== void 0) return {
			carry: carryOut,
			title
		};
	}
	return { carry: carryOut };
}
/** 明文产物（`compression=none`）的整窗取标题。 */
function titleInPlaintext(text) {
	for (const line of text.split("\n")) {
		const title = titleFromLine(line);
		if (title !== void 0) return title;
	}
}
/** 读文件的一段（从 `offset` 起补足到 `target` 字节）。 */
async function fill(handle, collected, target) {
	if (target <= collected.length) return {
		collected,
		read: 0
	};
	const want = target - collected.length;
	const chunk = Buffer.allocUnsafe(want);
	const { bytesRead } = await handle.read(chunk, 0, want, collected.length);
	return {
		collected: bytesRead === 0 ? collected : Buffer.concat([collected, chunk.subarray(0, bytesRead)]),
		read: bytesRead
	};
}
/**
* 只读首窗、逐帧解压到出现 `session/title` 即停。
*
* 失败一律降级：打不开文件、窗口内无命中、帧解压失败、尾帧撕裂 —— 都返回
* `source:'none'`（调用方据此如实回报，不得编造标题）。只有 `signal` 中止会抛
* `AbortError`，让上层立刻停止整批读取。
* @param file - 当前代日志的绝对路径（由 `locateSessionLog` 给出，**不做路径拼接**）。
* @param options - 窗口/帧/让路/中止选项。
* @returns 命中的标题、实际读入字节、解压帧数与窗口序列。
*/
async function readTitleByFrames(file, options = {}) {
	const windowBytes = Math.max(4096, Math.floor(options.windowBytes ?? 262144));
	const maxWindowBytes = Math.max(windowBytes, Math.floor(options.maxWindowBytes ?? 8388608));
	const maxFrames = Math.max(1, Math.floor(options.maxFrames ?? 32));
	const yieldEveryFrames = Math.max(1, Math.floor(options.yieldEveryFrames ?? 8));
	const signal = options.signal;
	const windows = [];
	let bytesRead = 0;
	let frames = 0;
	let handle;
	try {
		signal?.throwIfAborted();
		handle = await open(file, "r");
		const size = (await handle.stat()).size;
		if (size === 0) return {
			source: "none",
			bytesRead: 0,
			frames: 0,
			windows: []
		};
		let collected = Buffer.alloc(0);
		/** 已处理到的帧下标（窗口扩张后只处理新增的完整帧）。 */
		let frameIndex = 0;
		let carry = "";
		/** 首个完整帧的魔数判定：不是 zstd 头就按明文 JSONL 处理。 */
		let plaintext;
		let window = Math.min(windowBytes, size);
		for (;;) {
			signal?.throwIfAborted();
			windows.push(window);
			const filled = await fill(handle, collected, Math.min(window, size));
			collected = filled.collected;
			bytesRead += filled.read;
			if (plaintext === void 0 && collected.length > 0) plaintext = collected.length >= 4 ? !isZstdMagic(collected) : false;
			if (plaintext === true) {
				const title = titleInPlaintext(collected.toString("utf8"));
				if (title !== void 0) return {
					title,
					source: "prefix",
					bytesRead,
					frames: 0,
					windows
				};
			} else {
				const scan = scanZstdFrames(collected);
				while (frameIndex < scan.frames.length && frames < maxFrames) {
					const frame = scan.frames[frameIndex];
					frameIndex += 1;
					frames += 1;
					let text;
					try {
						text = (await decompressAsync(collected.subarray(frame.start, frame.end))).toString("utf8");
					} catch {
						continue;
					}
					const step = takeTitle(carry, text);
					carry = step.carry;
					if (step.title !== void 0) return {
						title: step.title,
						source: "prefix",
						bytesRead,
						frames,
						windows
					};
					if (frames % yieldEveryFrames === 0) await yieldToHost();
					signal?.throwIfAborted();
				}
			}
			if (collected.length >= size) break;
			if (window >= maxWindowBytes) break;
			if (frames >= maxFrames) break;
			window = Math.min(maxWindowBytes, window * 4);
		}
		return {
			source: "none",
			bytesRead,
			frames,
			windows
		};
	} catch (err) {
		if (signal?.aborted === true) throw err;
		return {
			source: "none",
			bytesRead,
			frames,
			windows
		};
	} finally {
		if (handle !== void 0) try {
			await handle.close();
		} catch {}
	}
}
/** zstd 帧魔数（0xFD2FB528 的小端读取值），与 `health/decode.ts` 同一常量。 */
function isZstdMagic(buffer) {
	return buffer.length >= 4 && buffer.readUInt32LE(0) === 4247762216;
}
/**
* 扫一遍 `<dshHome>/sessions`，建立「归一化会话 id → 目录」索引。
*
* 复用 `history/purge.ts::indexSessionDirs`（同一套白名单：只认两层目录结构），
* 批处理时**建一次共享**，避免每个会话都重扫一遍语料根。
* @param dshHome - DSH 主目录。
* @returns 归一化 id → 目录绝对路径（读不到时为空表，不抛）。
*/
function buildSessionDirIndex(dshHome) {
	try {
		return indexSessionDirs(sessionsRootFor(dshHome));
	} catch {
		return /* @__PURE__ */ new Map();
	}
}
/**
* 会话 id → 当前代日志文件。
*
* 只走 `indexSessionDirs` 的白名单定位，**绝不按 id 拼路径**：`im:union:*` 这类
* 虚拟会话在索引里查不到就是 `undefined`（如实回报 `source:'none'`），拼路径会让
* 它们变成一次必然失败的 `open`。
* @param sessionId - 会话 id（带不带 `session-` 前缀都接受）。
* @param dshHome - DSH 主目录。
* @param dirs - 可选的预建索引（批处理共享）。
* @returns 当前代产物路径；目录不存在/无规范产物时为 undefined。
*/
function locateSessionLog$1(sessionId, dshHome, dirs) {
	try {
		const dir = (dirs ?? buildSessionDirIndex(dshHome)).get(dirKey(sessionId));
		if (dir === void 0) return void 0;
		return readSessionGenerations(dir).current?.path;
	} catch {
		return;
	}
}
/** 单条读的最大窗口/帧上限：流路径与 catalog 常量同源，避免两处各自漂移。 */
const READ_OPTIONS = {
	windowBytes: CATALOG_TITLE_WINDOW_BYTES,
	maxWindowBytes: CATALOG_TITLE_MAX_WINDOW_BYTES,
	maxFrames: 32
};
/**
* 逐条推标题（每条会话**恰好一个**事件：命中 / `none` / `timeout`）。
*
* 返回时不会再有事件发出：worker 全部退出后调用方才写 `event: done`。
* @param records - 待读会话（按输入顺序消费；结果顺序不保证）。
* @param options - 并发/预算/中止/出口。
*/
async function streamCatalogTitles(records, options) {
	if (records.length === 0) return;
	const concurrency = Math.max(1, Math.floor(options.concurrency ?? 4));
	const budgetMs = Math.max(1, Math.floor(options.budgetMs ?? 8e3));
	const readTitle = options.readTitle ?? readTitleByFrames;
	const locate = options.locate ?? locateSessionLog$1;
	const dirs = buildSessionDirIndex(options.dshHome);
	const startedAt = Date.now();
	let cursor = 0;
	let framesRead = 0;
	let abortedLogged = false;
	const emit = (sessionId, event) => {
		try {
			options.onTitle({
				sessionId,
				...event
			});
		} catch (err) {
			options.log?.(`title event sink failed for ${sessionId}: ${String(err instanceof Error ? err.message : err)}`);
		}
	};
	/** 中止只记一次：既可能在循环头部发现，也可能从在途读的 AbortError 里冒上来。 */
	const stopForAbort = () => {
		if (abortedLogged) return;
		abortedLogged = true;
		options.log?.(`aborted after ${framesRead} frames`);
	};
	const worker = async () => {
		for (;;) {
			if (options.signal.aborted) {
				stopForAbort();
				return;
			}
			if (Date.now() - startedAt > budgetMs) {
				while (cursor < records.length) {
					const record = records[cursor];
					cursor += 1;
					if (record === void 0) break;
					emit(record.id, {
						source: "timeout",
						bytesRead: 0,
						frames: 0
					});
				}
				return;
			}
			const record = records[cursor];
			cursor += 1;
			if (record === void 0) return;
			const file = locate(record.id, options.dshHome, dirs);
			if (file === void 0) {
				emit(record.id, {
					source: "none",
					bytesRead: 0,
					frames: 0
				});
				continue;
			}
			try {
				const hit = await readTitle(file, {
					...READ_OPTIONS,
					signal: options.signal
				});
				framesRead += hit.frames;
				emit(record.id, {
					...hit.title === void 0 ? {} : { title: hit.title },
					source: hit.source,
					bytesRead: hit.bytesRead,
					frames: hit.frames
				});
			} catch (err) {
				if (options.signal.aborted) {
					stopForAbort();
					return;
				}
				options.log?.(`title frame read failed for ${record.id}: ${String(err instanceof Error ? err.message : err)}`);
				emit(record.id, {
					source: "none",
					bytesRead: 0,
					frames: 0
				});
			}
		}
	};
	const workers = Math.min(concurrency, records.length);
	await Promise.all(Array.from({ length: workers }, () => worker()));
}
// src/host/workspace/move.ts
/**
* 会话移动工作区：宿主存储层的读写原语。
*
* **为什么需要自己搬**：官方 `WorkspaceRegistry` 只有 `create/list/get/delete/
* insertBefore/archiveSession/unarchiveSession/pinSession/unpinSession/resolveByPath`，
* **没有任何跨工区转移会话的方法**。工区归属的唯一真源是会话 header 的 `cwd`
* （见 `@deepseek-ai/dsh-workspace/lib/types/entity.d.ts`：成员判定靠「header cwd 的
* canonical-cwd 索引」，`workspaceRecord.sessionIds` 只是记账槽位）。
*
* 所以「移动」只能是：改写日志首帧的 cwd + 把日志目录搬到目标 cwd 对应的
* `--projectKey--` 下。本文件只做**纯函数与磁盘原语**，不做校验决策（那在 index.ts）。
*
* 目录名编码 `projectKey` 逐字符复刻宿主 `session-persistence-jsonl/lib/index.js`
* 的 `projectKey`（含 251 截断与分隔符折叠）—— 有损，不能自创，否则宿主找不到日志。
*/
/** 会话日志文件名（v4 起为 zstd 压缩的 jsonl）。 */
const SESSION_LOG_V4 = "session.v4.jsonl.zstd";
/** 未压缩形态（老会话/直接 jsonl 后端）。 */
const SESSION_LOG_PLAIN = "session.v4.jsonl";
/**
* 宿主目录名编码（`--<readable>--`）。与 `session-persistence-jsonl` 的
* `projectKey()` 逐字符同构：`/ \ :` 折叠成单个 `-`，其余非安全字符 `~XXXX`，
* 截断 251 后去前导 `-`，空则用 `root`。
* @param cwd - 会话的项目目录（绝对路径）。
* @returns 可直接当目录名的 key。
*/
function projectKey(cwd) {
	if (cwd.length === 0) throw new Error("cannot encode an empty project path");
	let readable = "";
	let separatorRun = false;
	for (let i = 0; i < cwd.length; i += 1) {
		const code = cwd.charCodeAt(i);
		const ch = String.fromCharCode(code);
		if (ch === "/" || ch === "\\" || ch === ":") {
			if (!separatorRun) readable += "-";
			separatorRun = true;
		} else if (ch !== "~" && /^[A-Za-z0-9._-]$/.test(ch)) {
			readable += ch;
			separatorRun = false;
		} else {
			readable += `~${code.toString(16).toUpperCase().padStart(4, "0")}`;
			separatorRun = false;
		}
	}
	return `--${(readable.replace(/^-+/, "") || "root").slice(0, 251)}--`;
}
/**
* 读宿主工区表：`<dshHome>/storages/workspace.json` 的 `tables.workspaces`。
*
* 只读、结构畸形时抛错（宁可报错也不给调用方一个假空表 —— 那会让「移动」以为
* 没有可用工区）。
* @param dshHome - DSH 主目录。
* @returns 工区行（按 id 排序稳定）。
*/
function readWorkspaceRows(dshHome) {
	const file = join(dshHome, "storages", "workspace.json");
	if (!existsSync(file)) throw new Error("не найдена таблица рабочих областей workspace.json");
	const table = JSON.parse(readFileSync(file, "utf8")).tables?.workspaces;
	if (table === null || table === void 0 || typeof table !== "object") throw new Error("аномалия структуры таблицы рабочих областей: отсутствует tables.workspaces");
	const rows = [];
	for (const [id, value] of Object.entries(table)) {
		if (value === null || typeof value !== "object") continue;
		const path = typeof value.path === "string" ? value.path : "";
		if (path === "") continue;
		rows.push({
			id,
			path,
			title: typeof value.title === "string" && value.title !== "" ? value.title : path
		});
	}
	return rows.sort((a, b) => a.id.localeCompare(b.id));
}
/** 会话 id 的目录名候选（子会话目录名不带 `session-` 前缀）。 */
function dirCandidates(sessionId) {
	const bare = sessionId.startsWith("session-") ? sessionId.slice(8) : sessionId;
	const encode = (raw) => {
		let out = "";
		for (let i = 0; i < raw.length; i += 1) {
			const code = raw.charCodeAt(i);
			const ch = String.fromCharCode(code);
			if (ch !== "~" && /^[A-Za-z0-9._-]$/.test(ch)) out += ch;
			else out += `~${code.toString(16).toUpperCase().padStart(4, "0")}`;
		}
		return out;
	};
	return [.../* @__PURE__ */ new Set([
		sessionId,
		bare,
		encode(sessionId),
		encode(bare)
	])];
}
/**
* 在 `sessions/` 下定位某会话的日志。
*
* 不信任项目目录名（cwd 可能被改过/被别的进程移动过），所以**扫一遍全部
* projectKey 目录**找会话目录。会话数规模下这是毫秒级。
* @param dshHome - DSH 主目录。
* @param sessionId - 会话 id。
* @returns 定位结果，找不到返回 undefined。
*/
function locateSessionLog(dshHome, sessionId) {
	const root = join(dshHome, "sessions");
	if (!existsSync(root)) return void 0;
	const wanted = new Set(dirCandidates(sessionId));
	let projectDirs;
	try {
		projectDirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
	} catch {
		return;
	}
	for (const projectName of projectDirs) {
		const projectDir = join(root, projectName);
		for (const dirName of wanted) {
			const dir = join(projectDir, dirName);
			if (!existsSync(dir)) continue;
			for (const [name, compressed] of [[SESSION_LOG_V4, true], [SESSION_LOG_PLAIN, false]]) {
				const file = join(dir, name);
				if (!existsSync(file)) continue;
				try {
					if (!statSync(file).isFile()) continue;
				} catch {
					continue;
				}
				return {
					file,
					dir,
					projectDir,
					compressed
				};
			}
		}
	}
}
/** zstd 帧魔数（RFC 8878 §3.1.1）。 */
const ZSTD_MAGIC = 4247762216;
/**
* 是否是 skippable 帧（`0x184D2A50`–`0x184D2A5F`，高 28 位相同）。
* @param frame - 一帧原始字节。
*/
function isSkippableFrame(frame) {
	return frame.length >= 4 && (frame.readUInt32LE(0) & 4294967280) === 407710288;
}
/**
* 把 zstd 容器拆成帧（含 skippable 帧）。
*
* **为什么必须自己拆**：`zstdDecompressSync` 对多帧容器只解第一帧（Node
* 22.22 / 24 实测：拼两帧输入只返回第一帧的内容；流式 API 同样停在首帧）。
* 宿主写会话日志的形态正是「header 一帧 + 每批事件再追加一帧」，所以整文件
* 直接解压会静默丢掉全部事件 —— 这就是 issue #6 里 90 帧会话被写成 187 B 的
* 根因。拆帧只读块头、不解压，成本是 O(帧数)。
* @param raw - 容器字节。
* @returns 逐帧的原始切片（顺序与文件一致）。
* @throws 魔数不符 / 帧头与块头越界 / 保留块类型 —— 宁可报错也不静默截断。
*/
function splitZstdFrames(raw) {
	const frames = [];
	let off = 0;
	while (off < raw.length) {
		const start = off;
		if (off + 4 > raw.length) throw new Error("хвост контейнера zstd оборван: оставшихся байт меньше одного магического числа");
		const magic = raw.readUInt32LE(off);
		off += 4;
		if ((magic & 4294967280) === 407710288) {
			if (off + 4 > raw.length) throw new Error("у skippable-кадра zstd нет поля длины");
			const size = raw.readUInt32LE(off);
			off += 4 + size;
			if (off > raw.length) throw new Error("длина skippable-кадра zstd выходит за границы");
			frames.push(raw.subarray(start, off));
			continue;
		}
		if (magic !== ZSTD_MAGIC) throw new Error(`магическое число кадра zstd не совпадает (смещение ${start})`);
		const descriptor = raw.readUInt8(off);
		off += 1;
		if ((descriptor & 8) !== 0) throw new Error("зарезервированные биты заголовка кадра zstd ненулевые");
		const fcsFlag = descriptor >> 6 & 3;
		const singleSegment = (descriptor & 32) !== 0;
		const hasChecksum = (descriptor & 4) !== 0;
		const dictFlag = descriptor & 3;
		if (!singleSegment) off += 1;
		off += dictFlag === 3 ? 4 : dictFlag;
		off += fcsFlag === 0 ? singleSegment ? 1 : 0 : [
			0,
			2,
			4,
			8
		][fcsFlag];
		for (;;) {
			if (off + 3 > raw.length) throw new Error("заголовок блока zstd выходит за границы");
			const header = raw.readUIntLE(off, 3);
			off += 3;
			const last = (header & 1) === 1;
			const type = header >> 1 & 3;
			const size = header >> 3;
			if (type === 3) throw new Error("тип блока zstd — зарезервированное значение (данным нельзя доверять)");
			off += type === 1 ? 1 : size;
			if (off > raw.length) throw new Error("тело блока zstd выходит за границы");
			if (last) break;
		}
		if (hasChecksum) off += 4;
		if (off > raw.length) throw new Error("хвост кадра zstd (включая контрольную сумму) выходит за границы");
		frames.push(raw.subarray(start, off));
	}
	if (frames.length === 0) throw new Error("в контейнере zstd нет ни одного кадра");
	return frames;
}
/**
* 逐帧解压并拼回完整字节（skippable 帧不贡献内容）。
* @param frames - `splitZstdFrames` 的结果。
*/
function decodeZstdFrames(frames) {
	const parts = [];
	for (const frame of frames) {
		if (isSkippableFrame(frame)) continue;
		parts.push(zstdDecompressSync(frame));
	}
	return Buffer.concat(parts);
}
/**
* 解析并校验首行 session header。
* @param jsonText - 首行文本（不含换行）。
* @param targetCwd - 目标工区路径。
* @returns 原 header / 改写后的 header / 原 cwd。
* @throws 不是合法 JSON / 不是 session header / id 缺失。
*/
function parseHeaderLine(jsonText, targetCwd) {
	let header;
	try {
		header = JSON.parse(jsonText);
	} catch {
		throw new Error("первая строка журнала сессии не является корректным JSON, перезапись отклонена");
	}
	if (header === null || typeof header !== "object" || header.type !== "session") throw new Error("первая строка журнала сессии не является session header, перезапись отклонена");
	if (typeof header.id !== "string" || header.id === "") throw new Error("в session header нет id, перезапись отклонена");
	const fromCwd = typeof header.cwd === "string" ? header.cwd : "";
	return {
		header,
		next: {
			...header,
			cwd: targetCwd
		},
		fromCwd
	};
}
/**
* 改写日志首帧的 `cwd`。
*
* **只碰首帧第一行**：其余行原样保留（包括结尾换行形态），行数必须不变。
* @param text - 日志全文。
* @param targetCwd - 目标工区路径。
* @returns 改写后的全文与解析出的原 header。
* @throws 首帧不是 session header / id 缺失 / 结果行数与原文不同。
*/
function rewriteHeaderCwd(text, targetCwd) {
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(eol);
	const first = lines[0];
	if (first === void 0 || first.trim() === "") throw new Error("первая строка журнала сессии пуста, перезапись отклонена");
	const { header, next, fromCwd } = parseHeaderLine(first, targetCwd);
	const nextLines = [JSON.stringify(next), ...lines.slice(1)];
	const out = nextLines.join(eol);
	if (nextLines.length !== lines.length) throw new Error("после перезаписи изменилось число строк, запись отклонена");
	return {
		text: out,
		header: next,
		previousHeader: header,
		fromCwd
	};
}
/**
* 只改写**解压后字节流**的首行 cwd，首行之后的字节原样保留。
*
* 压缩路径专用：改完重新压成帧，再与其余原始帧拼接，这样「除首帧外每一帧
* 字节不变」是可断言的事实，而不是靠再压一遍赌稳定性。
* @param buf - 单帧解压后的字节。
* @param targetCwd - 目标工区路径。
* @returns 改写后的字节、新 header、原 cwd。
*/
function rewriteFirstLineBytes(buf, targetCwd) {
	const lf = buf.indexOf(10);
	const lineEnd = lf === -1 ? buf.length : lf;
	const hasCr = lineEnd > 0 && buf[lineEnd - 1] === 13;
	const jsonText = buf.subarray(0, hasCr ? lineEnd - 1 : lineEnd).toString("utf8");
	if (jsonText.trim() === "") throw new Error("первая строка журнала сессии пуста, перезапись отклонена");
	const { header, next, fromCwd } = parseHeaderLine(jsonText, targetCwd);
	const eol = lf === -1 ? "" : hasCr ? "\r\n" : "\n";
	const head = Buffer.from(`${JSON.stringify(next)}${eol}`, "utf8");
	const tail = lf === -1 ? Buffer.alloc(0) : buf.subarray(lf + 1);
	return {
		buf: Buffer.concat([head, tail]),
		header: next,
		previousHeader: header,
		fromCwd
	};
}
/**
* 执行移动：写新目录 → 备份旧目录。
*
* 顺序不可反：先让新位置完整可读（先写临时名再 rename），再动旧目录；
* 中途失败时新目录会被清掉，旧目录原封不动。
* @param input - 定位结果 + 目标 cwd + 备份根 + 会话 id。
* @returns 落盘结果。
*/
function moveSessionLog(input) {
	const { log, targetCwd, dshHome, sessionId, backupRoot, stamp } = input;
	const raw = readFileSync(log.file);
	let payload;
	let expectedText;
	let sourceFrames;
	let firstDataFrame = -1;
	let rewrittenHeader;
	let originalHeader;
	let fromCwd;
	if (log.compressed) {
		sourceFrames = splitZstdFrames(raw);
		firstDataFrame = sourceFrames.findIndex((frame) => !isSkippableFrame(frame));
		if (firstDataFrame < 0) throw new Error("в контейнере журнала сессии нет кадров данных, перезапись отклонена");
		const expected = rewriteHeaderCwd(decodeZstdFrames(sourceFrames).toString("utf8"), targetCwd);
		expectedText = expected.text;
		rewrittenHeader = expected.header;
		originalHeader = expected.previousHeader;
		fromCwd = expected.fromCwd;
		const rewrittenFrame = rewriteFirstLineBytes(zstdDecompressSync(sourceFrames[firstDataFrame]), targetCwd);
		const frames = [...sourceFrames];
		frames[firstDataFrame] = zstdCompressSync(rewrittenFrame.buf);
		payload = Buffer.concat(frames);
	} else {
		const expected = rewriteHeaderCwd(raw.toString("utf8"), targetCwd);
		expectedText = expected.text;
		rewrittenHeader = expected.header;
		originalHeader = expected.previousHeader;
		fromCwd = expected.fromCwd;
		payload = Buffer.from(expectedText, "utf8");
	}
	const targetKey = projectKey(targetCwd);
	const fromKey = projectKey(fromCwd === "" ? targetCwd : fromCwd);
	const targetProjectDir = join(dshHome, "sessions", targetKey);
	mkdirSync(targetProjectDir, { recursive: true });
	const dirName = log.dir.slice(log.dir.replace(/[\\/]+$/, "").lastIndexOf(log.projectDir) + log.projectDir.length + 1) || sessionId;
	const targetDir = join(targetProjectDir, dirName);
	const targetFile = join(targetDir, log.compressed ? SESSION_LOG_V4 : SESSION_LOG_PLAIN);
	const tmpFile = join(targetDir, `.${log.compressed ? SESSION_LOG_V4 : SESSION_LOG_PLAIN}.tmp`);
	if (existsSync(targetFile)) throw new Error(`в целевом месте уже есть журнал с тем же именем: ${targetFile}`);
	const bytes = Buffer.byteLength(expectedText, "utf8");
	try {
		mkdirSync(targetDir, { recursive: true });
		writeFileSync(tmpFile, payload);
		renameSync(tmpFile, targetFile);
		const written = readFileSync(targetFile);
		if (log.compressed) {
			const outFrames = splitZstdFrames(written);
			if (outFrames.length !== sourceFrames.length) throw new Error(`изменилось число кадров нового журнала (${sourceFrames.length} → ${outFrames.length}), успех не подтверждается`);
			for (let i = 0; i < outFrames.length; i += 1) {
				if (i === firstDataFrame) continue;
				if (!outFrames[i].equals(sourceFrames[i])) throw new Error(`байты кадра ${i} нового журнала изменились, успех не подтверждается`);
			}
			if (decodeZstdFrames(outFrames).toString("utf8") !== expectedText) throw new Error("распакованное содержимое нового журнала не совпадает с ожидаемым (возможно усечение), успех не подтверждается");
		} else if (written.toString("utf8") !== expectedText) throw new Error("содержимое нового журнала не совпадает с ожидаемым (возможно усечение), успех не подтверждается");
		const firstLine = expectedText.split(expectedText.includes("\r\n") ? "\r\n" : "\n")[0] ?? "";
		const verified = JSON.parse(firstLine);
		if (verified.id !== rewrittenHeader.id || verified.cwd !== targetCwd) throw new Error("ошибка контрольного чтения нового журнала (id или cwd не совпадают)");
	} catch (err) {
		try {
			rmSync(targetDir, {
				recursive: true,
				force: true
			});
		} catch {}
		throw err;
	}
	mkdirSync(backupRoot, { recursive: true });
	const backupDir = join(backupRoot, `${sessionId}-${stamp}`);
	mkdirSync(backupDir, { recursive: true });
	const movedFromPath = log.dir;
	const backupTarget = join(backupDir, dirName);
	try {
		renameSync(log.dir, backupTarget);
	} catch (err) {
		try {
			rmSync(targetDir, {
				recursive: true,
				force: true
			});
		} catch {}
		throw new Error(`не удалось сохранить резервную копию старого каталога, выполнен откат: ${String(err instanceof Error ? err.message : err)}`);
	}
	try {
		if (readdirSync(log.projectDir).length === 0) rmSync(log.projectDir, {
			recursive: true,
			force: true
		});
	} catch {}
	return {
		fromPath: movedFromPath,
		toPath: targetDir,
		fromCwd,
		fromProjectKey: fromKey,
		toProjectKey: targetKey,
		bytes,
		...sourceFrames === void 0 ? {} : { frames: sourceFrames.length },
		backupDir,
		dirName,
		fromProjectDir: log.projectDir,
		header: rewrittenHeader,
		previousHeader: originalHeader
	};
}
/**
* 把一次已落盘的移动原样撤回到移动前的位置。
*
* 顺序：先清掉新位置（那里只是副本的落点），再重建旧的 projectKey 目录（最后一条
* 会话搬走后 `moveSessionLog` 会顺手删掉空目录，回滚时它可能已不存在），最后把
* 备份里的会话目录整目录 rename 回去 —— 移动是 rename 出去的，撤回也只能是
* rename，重写一份字节并不等于原文件。
* @param outcome - `moveSessionLog` 的返回值。
* @throws 任一步失败都抛出 —— 调用方据此报「不可恢复」，绝不吞掉。
*/
function rollbackMoveLog(outcome) {
	rmSync(outcome.toPath, {
		recursive: true,
		force: true
	});
	mkdirSync(dirname(outcome.fromPath), { recursive: true });
	renameSync(join(outcome.backupDir, outcome.dirName), outcome.fromPath);
}
/** 履历文件路径。 */
function moveLedgerPath(dshHome) {
	return join(dshHome, "storages", "manage-session", "move-ledger.jsonl");
}
/**
* 追加一条移动履历（首次调用时创建文件）。
* @param dshHome - DSH 主目录。
* @param entry - 履历条目。
* @returns 履历文件路径。
*/
function appendMoveLedger(dshHome, entry) {
	const file = moveLedgerPath(dshHome);
	mkdirSync(join(dshHome, "storages", "manage-session"), { recursive: true });
	writeFileSync(file, `${JSON.stringify(entry)}\n`, { flag: "a" });
	return file;
}
/**
* 读最近 N 条履历（新的在后）。
* @param dshHome - DSH 主目录。
* @param limit - 条数上限。
*/
function readMoveLedger(dshHome, limit = 50) {
	const file = moveLedgerPath(dshHome);
	if (!existsSync(file)) return [];
	const entries = [];
	for (const line of readFileSync(file, "utf8").split("\n")) {
		if (line.trim() === "") continue;
		try {
			entries.push(JSON.parse(line));
		} catch {}
	}
	return entries.slice(-limit);
}
// src/host/workspace/accounting.ts
/**
* 移动会话后的**工区记账同步**（issue #7）。
*
* **为什么搬完日志还不够**：宿主 `WorkspaceRegistry` 的成员判定不是「header 里写了
* cwd 就算数」，而是「`record.sessionIds` 里、且**能通过 cwd 校验**的项」
* （`get sessionIds() { return this.record.sessionIds.filter(id =>
* host.candidateMatches(id, this.record.path)) }`）。校验读的是**索引里的 canonical
* 路径**（`sessionPaths`），不是 header 原文。于是只改日志 cwd 的结果是：
* 目标工区按 cwd 校验把它过滤掉（看起来「消失/未分组」），源工区仍留着那条记账。
*
* **为什么不能手改 `workspace.json`**：宿主把工区表与索引都缓存在内存里，写文件既
* 不即时、又会在下一次 `mutate` 被内存快照盖回去。正确做法是走宿主自己的写链
* （`attachSession`/`detachSession` → `mutate` → `table.update`），让内存与磁盘
* 一起更新 —— 这也是 `dsh-archive-manager` 已验证的路径。
*
* **为什么必须先预热**：`attachSession` 会 `readSessionHeader(id)` 校验
* `realpath(header.cwd) === record.path`，而 `readSessionHeader` 命中 `headers`
* 缓存就直接返回缓存值。缓存里还是移动前的 header 时，校验必然失败。
*
* 私有面（`sessionPaths`/`headers`/...）全部**可选**：宿主换实现时缺席即降级为
* 文件兜底（数据正确优先，代价是需要重启 DSH）。
*/
/**
* 读实体上的**原始**记账槽位。
*
* 必须读 `record.sessionIds` 而不是 getter：getter 会按 cwd 校验动态过滤，预热之后
* 就读不出「原来记在哪些工区」了。老宿主若没有 `record`，退回 getter。
* @param entity - 宿主工区实体。
* @returns 未过滤的会话 id 列表。
*/
function rawSessionIds(entity) {
	const raw = entity.record?.sessionIds;
	if (Array.isArray(raw)) return raw;
	return entity.sessionIds;
}
/** 列出全部工区；`list` 缺席或抛错时返回 undefined（= 走兜底）。 */
function safeList(registry) {
	if (registry === void 0 || typeof registry.list !== "function") return void 0;
	try {
		const list = registry.list();
		return Array.isArray(list) ? list : void 0;
	} catch {
		return;
	}
}
/** 把 `error` 收敛成一句话（聚合用）。 */
function reason(error) {
	return error instanceof Error ? error.message : String(error);
}
/** 取索引快照。 */
function snapshotIndex(registry, sessionId) {
	return {
		path: registry.sessionPaths?.get(sessionId),
		hasPath: registry.sessionPaths?.has(sessionId) === true,
		header: registry.headers?.get(sessionId),
		hasHeader: registry.headers?.has(sessionId) === true,
		invalid: registry.invalidSessionPaths?.get(sessionId),
		hasInvalid: registry.invalidSessionPaths?.has(sessionId) === true,
		missing: registry.missingSessionPaths?.has(sessionId) === true
	};
}
/** 把索引还原到快照。 */
function restoreIndex(registry, sessionId, prev) {
	if (prev.hasPath) registry.sessionPaths?.set(sessionId, prev.path);
	else registry.sessionPaths?.delete(sessionId);
	if (prev.hasHeader) registry.headers?.set(sessionId, prev.header);
	else registry.headers?.delete(sessionId);
	if (prev.hasInvalid) registry.invalidSessionPaths?.set(sessionId, prev.invalid);
	else registry.invalidSessionPaths?.delete(sessionId);
	if (prev.missing) registry.missingSessionPaths?.add(sessionId);
	else registry.missingSessionPaths?.delete(sessionId);
}
/**
* 兜底：直接编辑 `workspace.json`（老宿主 / 私有面改名时）。
*
* 从所有工区删掉该 id、目标工区头插、其余字段一律不动；写后**回读自检**
* （全表恰好一次、且在目标工区 index 0）—— 文件是我们自己写的，不校验就等于赌。
* @returns 结果（`pendingRestart` 恒为 true：宿主内存没被改到）。
*/
function applyAccountingToFile(input) {
	const { dshHome, sessionId, target } = input;
	const file = join(dshHome, "storages", "workspace.json");
	const tally = {
		healed: 0,
		targetFound: false
	};
	const outcome = editWorkspaceDocument(file, (document) => {
		const table = document.tables?.workspaces;
		if (table === null || table === void 0 || typeof table !== "object") throw new Error("аномалия структуры таблицы рабочих областей: отсутствует tables.workspaces");
		let changed = false;
		let healed = 0;
		let found = false;
		for (const [id, value] of Object.entries(table)) {
			if (value === null || typeof value !== "object") continue;
			const row = value;
			const current = Array.isArray(row.sessionIds) ? row.sessionIds.filter((entry) => typeof entry === "string") : [];
			if (id === target.id) {
				found = true;
				if (current[0] !== sessionId) {
					row.sessionIds = [sessionId, ...current.filter((entry) => entry !== sessionId)];
					changed = true;
				}
				continue;
			}
			if (!current.includes(sessionId)) continue;
			row.sessionIds = current.filter((entry) => entry !== sessionId);
			healed += 1;
			changed = true;
		}
		tally.healed = healed;
		tally.targetFound = found;
		if (!found) throw new Error(`в таблице рабочих областей нет целевой рабочей области: ${target.id}`);
		return changed;
	}, input.log);
	if (!outcome.ok) return {
		ok: false,
		mode: "file-fallback",
		healed: 0,
		pendingRestart: true,
		error: outcome.reason
	};
	let holders;
	let head;
	try {
		const table = JSON.parse(readFileSync(file, "utf8")).tables?.workspaces ?? {};
		holders = [];
		for (const [id, row] of Object.entries(table)) {
			const ids = Array.isArray(row?.sessionIds) ? row.sessionIds.filter((x) => typeof x === "string") : [];
			if (!ids.includes(sessionId)) continue;
			holders.push(id);
			if (id === target.id) head = ids[0];
		}
	} catch (err) {
		return {
			ok: false,
			mode: "file-fallback",
			healed: 0,
			pendingRestart: true,
			error: `не удалось перечитать учёт после записи: ${reason(err)}`
		};
	}
	if (holders.length !== 1 || holders[0] !== target.id || head !== sessionId) return {
		ok: false,
		mode: "file-fallback",
		healed: tally.healed,
		pendingRestart: true,
		error: `самопроверка учёта после записи не прошла (владельцы ${holders.join(",") || "нет"}; первый целевой ${head ?? "нет"})`
	};
	input.log?.(`workspace accounting: file fallback applied (healed ${tally.healed})`);
	return {
		ok: true,
		mode: "file-fallback",
		healed: tally.healed,
		pendingRestart: true
	};
}
/**
* 把一次已落盘的移动同步进宿主工区记账（issue #7 的核心修复）。
*
* 主路径顺序不可调：
*  1. **预热前**取「原来记在哪些工区」（预热后 getter 会按新 cwd 过滤）；
*  2. 预热 `sessionPaths`/`headers` 为**目标实体的 canonical path**（不是
*     `workspace.json` 原文 —— 宿主做的是严格相等比较）；
*  3. `attachSession` 到目标工区，并断言确实头插成功；
*  4. 逐个 `detachSession` 全部原始来源，并断言 raw 里确实没了；
*  5. 断言全表该 id 恰好一次。
*
* 失败时按「索引 → 来源关联 → 目标关联」的顺序回滚，**来源没全部恢复前不 detach
* 目标**，避免出现「两边都没有」。仍失败则返回 `ok:false` + 聚合错误（调用方据
* 此把物理日志也撤回，并报不可恢复）。
* @param input - registry 面 + dshHome + 会话 id + 目标工区 + 改写前后的 header。
* @returns 记账结果；失败是返回值，不抛错。
*/
async function transferAccounting(input) {
	const { registry, sessionId, target } = input;
	const entities = safeList(registry);
	const targetEntity = entities?.find((entity) => entity.id === target.id) ?? entities?.find((entity) => entity.path === target.path);
	if (!(registry !== void 0 && entities !== void 0 && targetEntity !== void 0 && typeof targetEntity.attachSession === "function" && typeof targetEntity.detachSession === "function" && registry.sessionPaths instanceof Map && registry.headers instanceof Map)) {
		// Файловый fallback безопасен только вне работающего DSH: иначе хост
		// держит workspace.json в памяти и перезапишет файл при следующем mutate.
		if (input.allowFileFallback !== true) {
			input.log?.("workspace accounting: host face unavailable while DSH is running; file fallback disabled");
			return {
				ok: false,
				mode: "host-unavailable",
				healed: 0,
				error: "хост не предоставляет API учёта рабочей области; файловый fallback разрешён только при остановленном DSH"
			};
		}
		input.log?.("workspace accounting: host face unavailable, falling back to workspace.json");
		return applyAccountingToFile(input);
	}
	const sources = entities.filter((entity) => entity.id !== targetEntity.id && rawSessionIds(entity).includes(sessionId));
	const prev = snapshotIndex(registry, sessionId);
	const targetHadSession = rawSessionIds(targetEntity).includes(sessionId);
	const detached = [];
	try {
		registry.sessionPaths.set(sessionId, targetEntity.path);
		registry.headers.set(sessionId, {
			...input.header,
			cwd: targetEntity.path
		});
		registry.invalidSessionPaths?.delete(sessionId);
		registry.missingSessionPaths?.delete(sessionId);
		await targetEntity.attachSession(sessionId);
		if (rawSessionIds(targetEntity)[0] !== sessionId) throw new Error(`целевая рабочая область не сохранила связь с сессией (${targetEntity.id})`);
		for (const source of sources) {
			await source.detachSession(sessionId);
			detached.push(source);
			if (rawSessionIds(source).includes(sessionId)) throw new Error(`исходная рабочая область не очистила связь с сессией (${source.id})`);
		}
		const holders = entities.filter((entity) => rawSessionIds(entity).includes(sessionId));
		if (holders.length !== 1 || holders[0].id !== targetEntity.id) throw new Error(`учёт неоднозначен (владельцы: ${holders.map((entity) => entity.id).join(",") || "нет"})`);
		return {
			ok: true,
			mode: "host-api",
			healed: sources.length,
			...sources[0] === void 0 ? {} : { from: {
				workspaceId: sources[0].id,
				path: sources[0].path
			} }
		};
	} catch (err) {
		const errors = [reason(err)];
		restoreIndex(registry, sessionId, prev);
		for (const source of detached) try {
			registry.sessionPaths?.set(sessionId, source.path);
			registry.headers?.set(sessionId, { ...input.previousHeader });
			await source.attachSession(sessionId);
		} catch (reattachError) {
			errors.push(`не удалось восстановить исходную рабочую область ${source.id}: ${reason(reattachError)}`);
		}
		if (errors.length === 1 && !targetHadSession) try {
			await targetEntity.detachSession(sessionId);
		} catch (detachError) {
			errors.push(`не удалось отменить в целевой рабочей области ${targetEntity.id}: ${reason(detachError)}`);
		}
		if (errors.length === 1) restoreIndex(registry, sessionId, prev);
		return {
			ok: false,
			mode: "host-api",
			healed: 0,
			error: errors.join("；")
		};
	}
}
// src/index.ts
/** 本插件声明的宿主服务（与 toggle 相同的注入面）。0.2.1-a.2 起 webRuntime 更名 webStartup，读取面走双名回退链。 */
const inject = ["webServer", "webStartup"];
/** Resolve one possibly-volatile field: a live ref on 0.1.7+, a plain value otherwise. */
function readVolatileValue(value) {
	if (value !== null && typeof value === "object" && typeof value.get === "function") return value.get();
	return value;
}
/**
* `.volatile()` 探针回退（preset-manager 的 volatile breakpoint 同款）：宿主
* schemastery 只在 0.1.7+ 线提供 `.volatile()`，老线上该方法是 undefined ——
* 在模块加载期链式调用直接 TypeError，插件整包起不来。这里探测到才链，探测
* 不到就返回普通字段（老线的配置只来自组合入口，无设置表单，行为正确）。
*/
function withVolatile(field) {
	if (field !== null && (typeof field === "object" || typeof field === "function") && typeof field.volatile === "function") return field.volatile();
	return field;
}
/** 运行时配置 schema（与 src/config.ts 的形状保持一致）。0.1.7+：volatile 字段即设置表单。 */
const Config = void 0;
/** 单次请求体的上限（防御无界读取）。 */
const MAX_BODY_BYTES = 16 << 20;
/** 归一化 Host authority，无法解析时为 undefined。 */
function parseAuthority(authority) {
	try {
		return new URL(`http://${authority}`);
	} catch {
		return;
	}
}
/** 主机名是否本机回环。 */
function isLoopbackHostname(hostname) {
	if (hostname === "localhost" || hostname === "[::1]") return true;
	const parts = hostname.split(".");
	return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
/** Host 是否命中 trustedHosts（精确或省略端口）。 */
function isTrustedAuthority(hostUrl, trustedHosts) {
	return trustedHosts.some((entry) => {
		const entryUrl = parseAuthority(entry);
		if (entryUrl === void 0) return false;
		return (entryUrl.port === "" ? entryUrl.hostname : entryUrl.host) === hostUrl.host;
	});
}
/** 浏览器可信围栏（与 /api 网关行为一致）：DNS 重绑定/跨站防御，不是鉴权。 */
function isTrustedApiRequest(req, trustedHosts) {
	const host = req.headers.host;
	if (host === void 0) return false;
	const hostUrl = parseAuthority(host);
	if (hostUrl === void 0) return false;
	if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts)) return false;
	const fetchSite = req.headers["sec-fetch-site"];
	if (typeof fetchSite === "string" && fetchSite === "cross-site") return false;
	const origin = req.headers.origin;
	if (origin === void 0) return true;
	try {
		return new URL(origin).host === hostUrl.host;
	} catch {
		return false;
	}
}
/** 读原始请求体（有界）。 */
async function readRawBody(req) {
	const chunks = [];
	let total = 0;
	for await (const chunk of req) {
		const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
		total += buffer.length;
		if (total > MAX_BODY_BYTES) throw new Error("request body too large");
		chunks.push(buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}
/** 读 JSON 请求体（空体视为 {}）。 */
async function readJsonBody(req) {
	const text = await readRawBody(req);
	if (text.trim() === "") return {};
	try {
		return JSON.parse(text);
	} catch {
		throw new Error("request body is not JSON");
	}
}
/** 写 JSON 响应。 */
function writeJson(res, status, body) {
	const text = JSON.stringify(body);
	res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
	res.end(text);
}
/** 会话 id 形状校验（拒绝任意字符串进入路径拼接）。 */
function asSessionId(value) {
	if (typeof value !== "string") return void 0;
	const trimmed = value.trim();
	if (trimmed === "" || trimmed.length > 200) return void 0;
	if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return void 0;
	return trimmed;
}
/** 单会话体检的最大扫描上限。 */
const MAX_SCAN_LIMIT = 200;
/**
* 支持的路由方法（按子域分组；用于对外声明与测试断言）。
*
* `session-history-prune` 与 `session-history-purge` 是**两件事**，不可合并：
* prune = 取消归档状态（可逆，会话回到侧边栏）；purge = 清理归档文件（不可逆，真删实体）。
*/
const HISTORY_METHODS = [
	"session-history-list",
	"session-history-archive",
	"session-history-prune",
	"session-history-purge",
	"session-history-favorites-list",
	"session-history-favorite-set",
	"session-tombstones",
	"session-tombstone-forget"
];
/**
* 行内动作方法（不经 history/health 子域开关管：它们是面板基本操作，
* 关掉历史文件子域后仍必须能改名/删除）。
*
* `session-rename` 为什么必须有：客户端旧路径 `sessions.using(id).binding.session.rename()`
* 要**打开会话历史**才拿得到 binding（重且脆），而且成功后宿主 catalog 的标题 memo
* （5 min TTL，见 host/catalog/title-source.ts）不失效 —— 面板任何重取都会把改名
* 覆盖回旧标题，用户看到的就是「改完又变回去」。这里直连宿主 durable 通道
* `sessionController.session.rename()`，并在成功后主动失效 memo。
*/
const ROW_ACTION_METHODS = [
	"session-rename",
	"session-workspaces-list",
	"session-move-workspace",
	"session-move-batch",
	"session-move-ledger-list"
];
const HEALTH_METHODS = [
	"session-health-status",
	"session-health-scan",
	"session-health-session",
	"session-health-repair",
	"session-health-source-migrate"
];
/** Мутирующие методы: одновременно только одна операция записи на плагин. */
const MUTATION_METHODS = [
	"session-history-archive",
	"session-history-prune",
	"session-history-purge",
	"session-history-favorite-set",
	"session-tombstone-forget",
	"session-rename",
	"session-move-workspace",
	"session-move-batch",
	"session-health-repair",
	"session-health-source-migrate",
	"settings-mutate"
];
const MUTATION_LEASE_MS = 5 * 60_000;
/**
* @param runtime - 运行时依赖 (lease живёт в runtime, не в модуле).
* @param method - имя мутирующего метода.
* @param run - операция записи.
* @returns результат run или ok:false busy при активной аренде.
*/
async function withMutationLease(runtime, method, run) {
	const now = Date.now();
	const current = runtime.mutationLease;
	if (current !== void 0 && current.until > now) return {
		ok: false,
		code: "busy",
		busy: true,
		method: current.method,
		error: `выполняется другая операция записи (${current.method}); повторите позже`
	};
	const lease = {
		method,
		at: new Date(now).toISOString(),
		until: now + MUTATION_LEASE_MS
	};
	runtime.mutationLease = lease;
	try {
		return await run();
	} finally {
		if (runtime.mutationLease === lease) runtime.mutationLease = void 0;
	}
}
/** 依据开关判定某方法是否启用。 */
function methodEnabled(method, config) {
	if (method === "session-catalog" || method === "session-catalog-stream") return config.enabled !== false;
	if (ROW_ACTION_METHODS.includes(method)) return config.enabled !== false;
	if (HISTORY_METHODS.includes(method)) return config.historyFiles !== false;
	if (HEALTH_METHODS.includes(method)) return config.healthCheck !== false;
	return false;
}
/** 三服务全缺时的空上下文（`ctx` 缺席与「服务全缺席」同义）。 */
const NO_SERVICE_CTX = { get: () => void 0 };
/**
* session-catalog: 管理台语料（活跃 + 归档同表，无自有索引、无 DRS）。
*
* **秒回**：标题走「memo → live 投影 → checkpoint 快照 → 缓存文件」四级，全是
* 零 I/O 或单文件读；三级都没命中的进 `pending`，由 `session-catalog-stream`
* 分帧补齐。这里绝不调用 `readTitleSnapshots`（那是整份日志的代价）。
*/
/**
* 是否被墓碑隐藏（并执行**冷复用探针**）。
*
* - 墓碑 `deleted` 且身份一致 → 隐藏（进程内/重启后都挡宿主回魂）；
* - 墓碑 `pending-cleanup` → **不隐藏**：文件没删干净，必须露出来让用户看到并清理；
* - 同 id 但 createdAt/cwd 不同 → 判定为“同 id 新会话”，撤销墓碑（落盘）并放行；
* - 老格式墓碑（没有身份字段）无法探测 → 保守隐藏。
*/
function hiddenByTombstone(runtime, header, identityKnown = header.createdAt !== void 0 || header.cwd !== void 0) {
	const tomb = runtime.tombstones?.get(header.id);
	if (tomb === void 0) return false;
	if (tomb.state === "pending-cleanup") return false;
	if (!identityKnown) return true;
	if (tomb.createdAt === void 0 && tomb.cwd === void 0) return true;
	if (tomb.createdAt === header.createdAt && tomb.cwd === header.cwd) return true;
	runtime.tombstones?.delete(header.id);
	const file = runtime.tombstoneFile;
	if (file !== void 0 && file !== "") dropTombstones(file, [header.id]);
	return false;
}
async function buildCatalog(runtime) {
	const sessionQuery = runtime.sessionQuery?.();
	if (sessionQuery === void 0) return {
		ok: false,
		error: "сервис sessionQuery недоступен, невозможно перечислить сессии"
	};
	const archivedIds = new Set(readArchiveSet(runtime.registry(), storagePathsFor(runtime.dshHome)).ids);
	try {
		const records = await sessionQuery.listSessions();
		const memo = runtime.titles;
		const visibleRecords = records.filter((record) => !hiddenByTombstone(runtime, record.header));
		const catalogRecords = visibleRecords.map((record) => ({
			id: record.header.id,
			header: record.header
		}));
		const settled = /* @__PURE__ */ new Map();
		const unresolved = [];
		for (const record of catalogRecords) {
			const hit = memo?.get(record.id);
			if (hit === void 0) unresolved.push(record);
			else settled.set(record.id, {
				title: hit.title,
				source: hit.source === "prefix" ? "cache" : hit.source
			});
		}
		const resolved = resolveTitlesFromProjections(runtime.ctx ?? NO_SERVICE_CTX, unresolved, runtime.dshHome);
		for (const [sessionId, entry] of resolved.titles) {
			settled.set(sessionId, entry);
			memo?.set(sessionId, entry.title, entry.source);
		}
		const seen = /* @__PURE__ */ new Set();
		const items = visibleRecords.map((record) => {
			const sessionId = record.header.id;
			seen.add(sessionId);
			const known = settled.get(sessionId);
			return {
				sessionId,
				title: known?.title ?? "",
				cwd: record.header.cwd ?? "",
				updatedAt: record.header.createdAt,
				archived: archivedIds.has(sessionId),
				titleSource: known?.source ?? "pending"
			};
		});
		for (const sessionId of archivedIds) {
			if (seen.has(sessionId)) continue;
			if (hiddenByTombstone(runtime, { id: sessionId })) continue;
			items.push({
				sessionId,
				title: "",
				cwd: "",
				updatedAt: 0,
				archived: true,
				titleSource: "none"
			});
		}
		return {
			ok: true,
			built: {
				items,
				pending: [...resolved.pending]
			}
		};
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
}
/** session-catalog 的对外形状（向后兼容：只加字段）。 */
async function listSessions(runtime, payload = {}) {
	const outcome = await buildCatalog(runtime);
	if (!outcome.ok) return {
		ok: false,
		error: outcome.error
	};
	let revision = 0;
	try {
		revision = mutationRevision(runtime);
	} catch {}
	const request = payload && typeof payload === "object" ? payload : {};
	let items = outcome.built.items;
	const query = typeof request.query === "string" ? request.query.trim().toLowerCase() : "";
	let needle = query;
	let cwdNeedle = "";
	const workspacePrefix = /^(?:工作区|workspace)\s*[:：]\s*/iu.exec(needle);
	if (workspacePrefix) {
		cwdNeedle = needle.slice(workspacePrefix[0].length).trim();
		needle = "";
	}
	const domain = request.domain === "active" || request.domain === "archived" ? request.domain : "all";
	const workspace = typeof request.workspace === "string" ? request.workspace : "";
	if (needle) items = items.filter((item) => `${item.title}\n${item.sessionId}\n${item.cwd}`.toLowerCase().includes(needle));
	if (cwdNeedle) items = items.filter((item) => item.cwd.toLowerCase().includes(cwdNeedle));
	if (domain !== "all") items = items.filter((item) => domain === "archived" ? item.archived === true : item.archived !== true);
	if (workspace !== "") items = items.filter((item) => item.cwd === workspace);
	if (request.favoritesOnly === true) {
		let favoriteIds = /* @__PURE__ */ new Set();
		try {
			favoriteIds = new Set(listFavorites(favoritesPathsFor(runtime.dshHome)));
		} catch {}
		items = items.filter((item) => favoriteIds.has(item.sessionId));
	}
	const total = items.length;
	const rawOffset = Number(request.offset);
	const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.trunc(rawOffset) : 0;
	const hasLimit = request.limit !== void 0 && request.limit !== null;
	const rawLimit = Number(request.limit);
	if (hasLimit && (!Number.isFinite(rawLimit) || rawLimit < 1)) return {
		ok: false,
		error: "limit должен быть от 1 до 500"
	};
	const limit = hasLimit ? Math.min(Math.trunc(rawLimit), 500) : 0;
	if (offset > 0 || hasLimit) items = items.slice(offset, hasLimit ? offset + limit : void 0);
	return {
		ok: true,
		items,
		// pending — по возвращённой странице; total — по фильтру до среза.
		pending: items.filter((item) => item.titleSource === "pending").length,
		revision,
		total,
		offset,
		limit
	};
}
/** SSE 心跳间隔（防中间层把空闲连接掐掉）。 */
const SSE_HEARTBEAT_MS = 1e4;
/**
* `session-catalog-stream`：逐条推标题（`POST` + `text/event-stream`）。
*
* 为什么不用 `EventSource`：fenced 路由只收 `POST`，而 `EventSource` 只能 GET、
* 不能带自定义头。客户端因此用 `fetch` + `ReadableStream` 自解析（解析函数抽成
* 纯函数，便于 node 单测）。
*
* 中止三处任一触发都要停读：`req`/`res` 的 `close`（面板关闭 / 连接断开）与
* 写失败（客户端已经走了）。
*
* 导出以便单测直接起一个真 HTTP 服务验证帧序列（不需要装配整个宿主）。
*/
async function serveCatalogStream(req, res, payload, runtime) {
	if (!methodEnabled("session-catalog-stream", runtime.config())) {
		writeJson(res, 200, {
			ok: false,
			error: "субдомен отключён (enabled=false): session-catalog-stream не зарегистрирован"
		});
		return;
	}
	const built = await buildCatalog(runtime);
	if (!built.ok) {
		writeJson(res, 200, {
			ok: false,
			error: built.error
		});
		return;
	}
	const requested = validSessionIds(payload?.sessionIds);
	const records = requested === void 0 ? [...built.built.pending] : requested.map((id) => ({
		id,
		header: { id }
	}));
	const controller = new AbortController();
	const abort = () => {
		controller.abort();
	};
	const onRequestClose = () => {
		if (req.destroyed && !res.writableEnded) controller.abort();
	};
	req.on("close", onRequestClose);
	res.on("close", abort);
	const heartbeat = setInterval(() => {
		try {
			res.write(": ping\n\n");
		} catch {}
	}, SSE_HEARTBEAT_MS);
	heartbeat.unref?.();
	let resolved = 0;
	let pending = 0;
	res.writeHead(200, {
		"content-type": "text/event-stream; charset=utf-8",
		"cache-control": "no-cache",
		connection: "keep-alive",
		"x-accel-buffering": "no"
	});
	res.flushHeaders?.();
	try {
		await streamCatalogTitles(records, {
			dshHome: runtime.dshHome,
			signal: controller.signal,
			onTitle: (event) => {
				if (event.source !== "timeout") runtime.titles?.set(event.sessionId, event.title, event.source);
				if (event.title === void 0 || event.title === "") pending += 1;
				else resolved += 1;
				try {
					res.write(`data: ${JSON.stringify(event)}\n\n`);
				} catch {
					abort();
				}
			},
			log: runtime.log
		});
		try {
			res.write(`event: done\ndata: ${JSON.stringify({
				resolved,
				pending
			})}\n\n`);
		} catch {}
	} catch (err) {
		runtime.log(`session-catalog-stream failed: ${String(err instanceof Error ? err.message : err)}`);
	} finally {
		clearInterval(heartbeat);
		controller.abort();
		req.off("close", onRequestClose);
		res.off("close", abort);
		try {
			res.end();
		} catch {}
	}
}
/** 宿主“活跃拒绝”错误名（`WorkspaceActiveSessionError`）。 */
function isActiveRejection(err) {
	const name = err instanceof Error ? err.name : "";
	const message = err instanceof Error ? err.message : String(err);
	return /active/i.test(name) || /is active|active session/i.test(message);
}
/**
* 归档一个会话：活跃会话（开着的 tab / 正在跑回合）会被宿主拒绝，
* 此时按宿主自己的语义「先停活动再归档」重试一次。
*
* 不重试就只剩一条 failure：用户看到的是「点了归档没反应」，而这些会话
* 在下一步也删不掉（活跃会话进不了删除）。
*/
async function archiveWithActivity(registry, sessionId) {
	try {
		await registry.archiveSession.call(registry, sessionId);
	} catch (err) {
		if (!isActiveRejection(err)) throw err;
		await registry.archiveSession.call(registry, sessionId, { stopActivity: true });
	}
}
/** 逐 id 串行调用官方内存方法;失败按会话隔离收集（AM 批量语义）。 */
async function runMemoryArchiveOps(registry, ids, op) {
	const succeeded = [];
	const failures = [];
	for (const id of ids) try {
		if (op === "archive") await archiveWithActivity(registry, id);
		else await registry.unarchiveSession.call(registry, id);
		succeeded.push(id);
	} catch (err) {
		failures.push({
			sessionId: id,
			reason: String(err instanceof Error ? err.message : err)
		});
	}
	return {
		succeeded,
		failures
	};
}
/**
* 删盘前先让宿主忘掉这个活会话。
*
* 不做这一步的后果就是「活跃未命名孤儿」：目录删了，但 `sessions.list()`
* 仍返回它，`sessionQuery.listSessions()` 也因此继续列出——标题源全 miss，
* 面板上就是一条没有标题、也点不开的 uuid 行，直到宿主重启。
* @returns 是否真的 detach 了一个活会话。
*/
async function forgetLiveSession(runtime, sessionId) {
	const sessions = runtime.ctx?.get("sessions");
	if (sessions?.get === void 0) return false;
	const live = sessions.get(sessionId);
	if (live === void 0 || live === null) return false;
	try {
		if (sessions.flush !== void 0) await sessions.flush(live);
		if (sessions.liveEntryFor !== void 0 && sessions.detachEntered !== void 0) sessions.detachEntered(sessions.liveEntryFor(live));
	} catch (err) {
		runtime.log(`forget live session ${sessionId} failed: ${String(err instanceof Error ? err.message : err)}`);
		return false;
	}
	try {
		runtime.ctx.emit?.("api-session/removed", sessionId);
	} catch {}
	return true;
}
/** 把 remote 失败对象折成一句话（错误码优先，便于调用方分辨「服务缺席」）。 */
function remoteErrorMessage(err) {
	if (err !== null && typeof err === "object") {
		const record = err;
		const code = typeof record.code === "string" ? record.code : "";
		const message = typeof record.message === "string" ? record.message : "";
		if (code !== "" || message !== "") return {
			code,
			message: message === "" ? code : message
		};
	}
	return {
		code: "",
		message: String(err instanceof Error ? err.message : err)
	};
}
/**
* 改名（host 侧真源）：`sessionController.session.rename({sessionId, title})`。
*
* 成功后**必须**失效本插件标题 memo —— 否则面板 5 分钟内任何重取都拿回旧标题，
* 表现就是「改名存不住」。这是本次修复的核心一行。
* @param runtime - 运行时依赖（需要 `ctx` 取宿主服务）。
* @param payload - `{sessionId, title}`。
*/
async function renameSessionViaHost(runtime, payload) {
	const request = payload ?? {};
	const sessionId = typeof request.sessionId === "string" ? request.sessionId.trim() : "";
	const title = typeof request.title === "string" ? request.title : "";
	if (sessionId === "") return {
		ok: false,
		error: "не указан sessionId"
	};
	if (title.trim() === "") return {
		ok: false,
		error: "имя не может быть пустым"
	};
	const revisionCheck = checkMutationRevision(runtime, request);
	if (!revisionCheck.ok) return revisionCheck;
	const kinds = await readActivity(runtime, sessionId);
	if (Array.isArray(kinds) && kinds.length > 0) return {
		ok: false,
		code: "session-busy",
		error: `сессия сейчас выполняется (${kinds.join(", ")}); переименование отложено`
	};
	const controller = runtime.ctx?.get("sessionController");
	const rename = controller?.session?.rename;
	if (typeof rename !== "function") return {
		ok: false,
		code: "service-unavailable",
		error: "хост не предоставляет sessionController.session.rename"
	};
	try {
		const value = await rename.call(controller?.session, {
			sessionId,
			title
		}) ?? {};
		const accepted = typeof value.title === "string" ? value.title : title.trim();
		runtime.titles?.invalidate([sessionId]);
		const revision = bumpMutationRevision(runtime, revisionCheck.revision);
		return {
			ok: true,
			sessionId,
			title: accepted,
			revision,
			...typeof value.seq === "number" ? { seq: value.seq } : {}
		};
	} catch (err) {
		const { code, message } = remoteErrorMessage(err);
		return {
			ok: false,
			...code === "" ? {} : { code },
			error: message
		};
	}
}
/**
* 列出可用工区（`session-workspaces-list`）。
*
* 读宿主 `workspace.json` 的表（与「移动」写日志同一份真源），不调
* `workspaceRegistry.list()` —— 后者给的是内存模型对象，序列化形状不稳定，
* 而移动需要的就是磁盘上的 `path`。
* @param runtime - 运行时依赖。
*/
function listWorkspaces(runtime) {
	try {
		return {
			ok: true,
			items: readWorkspaceRows(runtime.dshHome)
		};
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
}
/**
* 取目标工区的 **canonical 路径**（宿主实体上的 `path`）。
*
* 宿主 `attachSession` 校验的是 `realpath(header.cwd) === record.path` 严格相等；
* `workspace.json` 里的原文可能带 junction、8.3 短名或大小写差异，直接用会让预热
* 与校验对不上。实体缺席（registry 未挂载/老宿主）时退回工区表原文。
* @param runtime - 运行时依赖。
* @param target - 目标工区行（来自 `readWorkspaceRows`）。
* @returns 目标路径。
*/
function entityPathFor(runtime, target) {
	try {
		const entity = (runtime.registry()?.list?.())?.find((item) => item.id === target.id);
		if (entity !== void 0 && typeof entity.path === "string" && entity.path !== "") return entity.path;
	} catch {}
	return target.path;
}
/**
* 搬一条会话（③④⑤ 段：定位日志 + `moveSessionLog` + 履历 + 标题失效）。
*
* 从 `moveSessionToWorkspace` 抽出（行为逐字节不变）：批量方法逐条串行调它，
* 不复制搬盘逻辑——`moveSessionLog` 自带帧数/字节/回读三重校验与失败回滚，
* 另写一份就等于把 issue #6 的守护丢掉（findings F1）。
*
* 前置条件由调用方保证：目标工区已校验存在且目录可达、`sessionId` 非空。
* live 判定**不在这里**——批量要逐条重读快照（R2），故留在调用方。
* @param runtime - 运行时依赖。
* @param sessionId - 会话 id（非空）。
* @param target - 目标工区行。
* @param rows - 工区表（用于把移动前的 cwd 反查成 workspaceId）。
*/
async function moveOne(runtime, sessionId, target, rows) {
	const log = locateSessionLog(runtime.dshHome, sessionId);
	if (log === void 0) return {
		ok: false,
		sessionId,
		code: "log-not-found",
		error: "не найден файл журнала этой сессии"
	};
	const stamp = String(Date.now());
	let outcome;
	try {
		outcome = moveSessionLog({
			log,
			targetCwd: target.path,
			dshHome: runtime.dshHome,
			sessionId,
			backupRoot: join(runtime.dshHome, "storages", "manage-session", "move-backup"),
			stamp
		});
	} catch (err) {
		return {
			ok: false,
			sessionId,
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const acct = await transferAccounting({
		registry: runtime.registry(),
		dshHome: runtime.dshHome,
		sessionId,
		target: {
			id: target.id,
			path: entityPathFor(runtime, target)
		},
		header: outcome.header,
		previousHeader: outcome.previousHeader,
		log: runtime.log,
		allowFileFallback: runtime.ctx === void 0
	});
	if (!acct.ok) {
		try {
			rollbackMoveLog(outcome);
		} catch (rollbackError) {
			return {
				ok: false,
				sessionId,
				code: "accounting-unrecoverable",
				error: `ошибка учёта (${acct.error ?? "неизвестная причина"}); откат журнала тоже не удался (${String(rollbackError instanceof Error ? rollbackError.message : rollbackError)}), перезапустите DSH и проверьте рабочую область и положение сессии`
			};
		}
		return {
			ok: false,
			sessionId,
			code: "accounting-failed",
			error: `${acct.error ?? "ошибка учёта рабочей области"}; журнал откатан, сессия осталась в исходной рабочей области`
		};
	}
	const archiveRead = readArchiveSet(runtime.registry());
	const priorArchived = (/* @__PURE__ */ new Set([...archiveRead.ids, ...archiveRead.registryIds ?? []])).has(sessionId);
	const fromWorkspaceId = acct.from?.workspaceId ?? rows.find((row) => row.path === outcome.fromCwd)?.id ?? "";
	const ledgerPath = appendMoveLedger(runtime.dshHome, {
		ts: Number(stamp),
		sessionId,
		fromPath: outcome.fromPath,
		toPath: outcome.toPath,
		fromWorkspaceId,
		toWorkspaceId: target.id,
		fromProjectKey: outcome.fromProjectKey,
		toProjectKey: outcome.toProjectKey,
		bytes: outcome.bytes,
		...outcome.frames === void 0 ? {} : { frames: outcome.frames },
		priorArchived,
		accounting: acct.mode,
		healed: acct.healed
	});
	runtime.titles?.invalidate([sessionId]);
	return {
		ok: true,
		sessionId,
		from: {
			workspaceId: fromWorkspaceId,
			path: outcome.fromPath
		},
		to: {
			workspaceId: target.id,
			title: target.title,
			path: target.path
		},
		ledgerPath,
		backupDir: outcome.backupDir,
		bytes: outcome.bytes,
		...outcome.frames === void 0 ? {} : { frames: outcome.frames },
		priorArchived,
		accounting: acct.mode,
		healed: acct.healed,
		...acct.pendingRestart === true ? { pendingRestart: true } : {}
	};
}
/**
* 把会话移动到另一个工区（`session-move-workspace`）。
*
* **官方没有跨工区接口**：工区归属真源是日志 header 的 `cwd`，所以这里做的是
* 「改写首帧 cwd + 搬目录到目标 projectKey 下 + 旧目录进备份 + 落履历」。
*
* 拒绝条件（任一满足即拒，绝不半截写入）：
* - 会话 live（打开中/有运行回合）—— 宿主正持有写句柄，搬了会双写；
* - 目标工区不存在 / 目录不存在；
* - 源 = 目标（无意义操作）。
*
* 归档会话**可以移动**（#4）：归档集合是 `global.archivedSessionIds` 的平铺列表，
* 按 session id 记账、与工区无关，移动只改日志 header 的 cwd，归档身份不丢；
* 移动前的归档态会记进履历（`priorArchived`）。
* @param runtime - 运行时依赖。
* @param payload - `{sessionId, targetWorkspaceId}`。
*/
async function moveSessionToWorkspace(runtime, payload) {
	const request = payload ?? {};
	const sessionId = typeof request.sessionId === "string" ? request.sessionId.trim() : "";
	const targetWorkspaceId = typeof request.targetWorkspaceId === "string" ? request.targetWorkspaceId.trim() : "";
	if (sessionId === "") return {
		ok: false,
		error: "не указан sessionId"
	};
	if (targetWorkspaceId === "") return {
		ok: false,
		error: "не указан targetWorkspaceId"
	};
	const revisionCheck = checkMutationRevision(runtime, request);
	if (!revisionCheck.ok) return revisionCheck;
	let rows;
	try {
		rows = readWorkspaceRows(runtime.dshHome);
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const target = rows.find((row) => row.id === targetWorkspaceId);
	if (target === void 0) return {
		ok: false,
		error: `целевая рабочая область не существует: ${targetWorkspaceId}`
	};
	if (!existsSync(target.path)) return {
		ok: false,
		error: `каталог целевой рабочей области не существует: ${target.path}`
	};
	if (readLiveSessionIds(runtime)?.has(sessionId) === true) return {
		ok: false,
		code: "session-live",
		error: "сессия сейчас открыта, сначала закройте её перед перемещением"
	};
	const one = await moveOne(runtime, sessionId, target, rows);
	if (one.ok !== true) return {
		ok: false,
		...one.code === void 0 ? {} : { code: one.code },
		error: one.error ?? "ошибка перемещения"
	};
	return {
		ok: true,
		sessionId: one.sessionId,
		from: one.from,
		to: one.to,
		ledgerPath: one.ledgerPath,
		backupDir: one.backupDir,
		bytes: one.bytes,
		...one.frames === void 0 ? {} : { frames: one.frames },
		priorArchived: one.priorArchived,
		...one.accounting === void 0 ? {} : { accounting: one.accounting },
		...one.healed === void 0 ? {} : { healed: one.healed },
		...one.pendingRestart === true ? { pendingRestart: true } : {},
		revision: bumpMutationRevision(runtime, revisionCheck.revision)
	};
}
/**
* 批量把会话移动到另一个工区（`session-move-batch`）。
*
* 与单条方法的差别只有「多条 + 逐条上报」：
* - **目标工区只校验一次**，失败整批 `ok:false`，磁盘零改动（一条都不搬）；
* - **逐条串行 await**（findings F2：并发时旧 projectKey 目录清理会误删同源另一条
*   正在用的目录）；
* - 每条移动前**重读 live 快照**（R2：批量期间用户可能刚打开某条，整批读一次的快照
*   已过期 → 那条会被搬走而宿主内存里还是旧 cwd，正是 issue #6 的截断场景）；
* - live / 日志缺失等单条失败**跳过并记入 `failures`，不整批中止**；
* - `ok` 只在目标工区校验通过时为 true——部分失败靠 `failures` 表达，与
*   `session-history-purge` 的既有口径一致（部分失败不把整批报成失败）。
* @param runtime - 运行时依赖。
* @param payload - `{sessionIds: string[], targetWorkspaceId}`。
*/
async function moveSessionsToWorkspace(runtime, payload) {
	const request = payload ?? {};
	const sessionIds = validSessionIds(request.sessionIds);
	const targetWorkspaceId = typeof request.targetWorkspaceId === "string" ? request.targetWorkspaceId.trim() : "";
	if (sessionIds === void 0) return {
		ok: false,
		error: "не указан массив sessionIds"
	};
	if (targetWorkspaceId === "") return {
		ok: false,
		error: "не указан targetWorkspaceId"
	};
	const revisionCheck = checkMutationRevision(runtime, request);
	if (!revisionCheck.ok) return revisionCheck;
	let rows;
	try {
		rows = readWorkspaceRows(runtime.dshHome);
	} catch (err) {
		return {
			ok: false,
			error: String(err instanceof Error ? err.message : err)
		};
	}
	const target = rows.find((row) => row.id === targetWorkspaceId);
	if (target === void 0) return {
		ok: false,
		error: `целевая рабочая область не существует: ${targetWorkspaceId}`
	};
	if (!existsSync(target.path)) return {
		ok: false,
		error: `каталог целевой рабочей области не существует: ${target.path}`
	};
	const failures = [];
	const items = [];
	let moved = 0;
	for (const sessionId of sessionIds) {
		if (readLiveSessionIds(runtime)?.has(sessionId) === true) {
			failures.push({
				sessionId,
				code: "session-live",
				reason: "сессия сейчас открыта, пропущена"
			});
			continue;
		}
		const one = await moveOne(runtime, sessionId, target, rows);
		items.push(one);
		if (one.ok) moved += 1;
		else failures.push({
			sessionId,
			...one.code === void 0 ? {} : { code: one.code },
			reason: one.error ?? "ошибка перемещения"
		});
	}
	const revision = moved > 0 ? bumpMutationRevision(runtime, revisionCheck.revision) : revisionCheck.revision;
	return {
		ok: true,
		requested: sessionIds.length,
		moved,
		failures,
		items,
		...items.some((item) => item.pendingRestart === true) ? { pendingRestart: true } : {},
		revision
	};
}
/**
* 读 live 会话 id 集合（宿主 `sessions.list()` 快照）。服务缺席返回 undefined。
*
* **宿主 0.2.x 的签名是 `list(): Session[]`**（`@deepseek-ai/dsh-session`
* `lib/types/index.d.ts`），不是 `{ byId }`。此前只读 `snap.byId` → 永远
* `undefined` → live 守卫恒不生效（issue #6）：打开中的会话也能被搬走，宿主
* 内存里还是旧 cwd，正是截断与 `SESSION_QUERY_SOURCE_CONFLICT` 的来源。
* 数组是主形态；`Map` / `{ byId }` 仅作老宿主兼容，且必须显式判空。
* @param runtime - 运行时依赖。
*/
function readLiveSessionIds(runtime) {
	try {
		const snap = (runtime.ctx?.get("sessions"))?.list?.();
		if (snap === void 0 || snap === null) return void 0;
		const collect = (value) => {
			if (typeof value === "string") return [value];
			if (value === null || typeof value !== "object") return [];
			const id = value.id;
			if (typeof id === "string" && id !== "") return [id];
			const sessionId = value.sessionId;
			if (typeof sessionId === "string" && sessionId !== "") return [sessionId];
			return [];
		};
		if (Array.isArray(snap)) return new Set(snap.flatMap(collect));
		if (snap instanceof Map) return new Set([...snap.keys()].filter((k) => typeof k === "string"));
		const byId = snap.byId;
		if (byId instanceof Map) return new Set([...byId.keys()].filter((k) => typeof k === "string"));
		if (byId !== null && typeof byId === "object") return new Set(Object.keys(byId));
		if (typeof snap[Symbol.iterator] === "function") return new Set([...snap].flatMap(collect));
		return;
	} catch {
		return;
	}
}
/** 收藏文件候选（与管家其余域同一 dshHome 纪律）。 */
function favoritesPathsFor(dshHome) {
	return [join(dshHome, "storages", "manage-session-favorites.json")];
}
/** 从 payload 抽合法 sessionIds（与 prune/purge 的入参纪律一致）；不合法返回 undefined。 */
function validSessionIds(value) {
	if (!Array.isArray(value) || value.length === 0) return void 0;
	const ids = [...new Set(value.filter((id) => typeof id === "string" && id !== ""))];
	return ids.length > 0 ? ids : void 0;
}
/**
* 处理一次管家子域 API 调用（导出以便单测直接驱动，不需要起 HTTP）。
* @param method - 路由方法名。
* @param payload - 已解析的请求体。
* @param runtime - 运行时依赖。
*/
/**
* 宿主运行时配置投影（describe 用）：设置服务完全不可用（无 update/mutate）时的
* 兜底回读面 —— 值仍然是真的，只是 writable=false（写不进去）。
*/
function configSnapshotProjection(config) {
	return { [STEWARD_SETTINGS_NAMESPACE]: {
		enabled: config.enabled,
		historyFiles: config.historyFiles,
		healthCheck: config.healthCheck,
		directDelete: config.directDelete,
		columns: config.columns
	} };
}
async function handleMethod(method, payload, runtime) {
	if (MUTATION_METHODS.includes(method)) return await withMutationLease(runtime, method, () => handleMethodInner(method, payload, runtime));
	return await handleMethodInner(method, payload, runtime);
}
async function handleMethodInner(method, payload, runtime) {
	const config = runtime.config();
	const settingsMethods = method === "settings-describe" || method === "settings-mutate";
	if (![
		...ROW_ACTION_METHODS,
		...HISTORY_METHODS,
		...HEALTH_METHODS,
		"session-catalog",
		"session-catalog-stream",
		"settings-describe",
		"settings-mutate"
	].includes(method)) return {
		ok: false,
		error: `неизвестный метод manage-session API «${method}»`
	};
	if (!settingsMethods && !methodEnabled(method, config)) return {
		ok: false,
		error: `субдомен отключён (${HISTORY_METHODS.includes(method) ? "historyFiles" : "healthCheck"}=false): ${method} не зарегистрирован`
	};
	if (method === "settings-describe") {
		const state = runtime.settingsBridge;
		if (state !== void 0 && state.bridge !== void 0) return settingsDescribe(state);
		return {
			ok: true,
			namespaces: configSnapshotProjection(config),
			writable: false,
			revision: state?.revision ?? 0
		};
	}
	if (method === "settings-mutate") return await settingsMutate(runtime.settingsBridge ?? {
		bridge: void 0,
		revision: 0
	}, payload);
	if (method === "session-rename") return await renameSessionViaHost(runtime, payload);
	if (method === "session-workspaces-list") return listWorkspaces(runtime);
	if (method === "session-move-ledger-list") {
		const request = payload ?? {};
		const limit = typeof request.limit === "number" && Number.isFinite(request.limit) && request.limit > 0 ? Math.min(Math.trunc(request.limit), 200) : 50;
		return {
			ok: true,
			items: readMoveLedger(runtime.dshHome, limit)
		};
	}
	if (method === "session-move-workspace") return await moveSessionToWorkspace(runtime, payload);
	if (method === "session-move-batch") return await moveSessionsToWorkspace(runtime, payload);
	if (method === "session-history-list") return await listHistory(runtime.registry, void 0, storagePathsFor(runtime.dshHome), runtime.dshHome);
	if (method === "session-catalog") return await listSessions(runtime, payload);
	if (method === "session-catalog-stream") return {
		ok: false,
		error: "session-catalog-stream — это text/event-stream, вызывается только через fenced-маршрут"
	};
	if (method === "session-history-archive") {
		const ids = validSessionIds((payload ?? {}).sessionIds);
		if (ids === void 0) return {
			ok: false,
			error: "не указан массив sessionIds"
		};
		const mem = runtime.registry();
		if (mem?.archiveSession !== void 0) {
			const before = new Set(mem.archivedSessionIds ?? []);
			const { succeeded, failures } = await runMemoryArchiveOps(mem, ids, "archive");
			const total = (mem.archivedSessionIds ?? []).length;
			runtime.titles?.invalidateAll();
			return {
				ok: true,
				requested: ids.length,
				added: ids.filter((id) => !before.has(id)).length,
				total,
				requiresRestart: false,
				...failures.length === 0 ? {} : { failures }
			};
		}
		const archived = archiveHistory(payload, runtime.log, storagePathsFor(runtime.dshHome));
		if (archived.ok) runtime.titles?.invalidateAll();
		return archived;
	}
	if (method === "session-history-prune") {
		const ids = validSessionIds((payload ?? {}).sessionIds);
		const mem = runtime.registry();
		if (mem?.unarchiveSession !== void 0 && ids !== void 0) {
			const { succeeded, failures } = await runMemoryArchiveOps(mem, ids, "unarchive");
			const remaining = (mem.archivedSessionIds ?? []).length;
			runtime.titles?.invalidateAll();
			return {
				ok: true,
				removed: succeeded.length,
				remaining,
				requiresRestart: false,
				...failures.length === 0 ? {} : { failures }
			};
		}
		const pruned = pruneHistory(payload, runtime.log, storagePathsFor(runtime.dshHome));
		if (pruned.ok) runtime.titles?.invalidateAll();
		return pruned;
	}
	if (method === "session-history-purge") {
		const request = payload ?? {};
		const ids = validSessionIds(request.sessionIds);
		if (ids === void 0) return {
			ok: false,
			error: "не указан массив sessionIds"
		};
		if (ids.length > MAX_PURGE_IDS) return {
			ok: false,
			error: `за один раз можно очистить максимум ${MAX_PURGE_IDS}`
		};
		const mem = runtime.registry();
		const blockers = await collectPurgeBlockers(runtime, ids, mem);
		if (request.dryRun === true) {
			appendPurgeAudit(runtime, {
				action: "purge-preview",
				ids,
				blockers
			});
			return {
				ok: true,
				dryRun: true,
				requested: ids.length,
				eligible: ids.length - blockers.length,
				blockers,
				requiresConfirm: true
			};
		}
		if (blockers.length > 0) {
			appendPurgeAudit(runtime, {
				action: "purge-blocked",
				ids,
				blockers
			});
			return {
				ok: false,
				error: `удаление заблокировано: ${blockers.length} из ${ids.length} — ${blockers[0].reason}`,
				blocked: blockers
			};
		}
		if (request.confirm !== true) return {
			ok: false,
			error: "удаление требует явного подтверждения (confirm:true)",
			requiresConfirm: true
		};
		const archivedBy = Array.isArray(mem?.archivedSessionIds) ? ids.filter((id) => mem.archivedSessionIds.includes(id)) : [];
		const archiveFailures = [];
		const detached = [];
		for (const id of ids) if (await forgetLiveSession(runtime, id)) detached.push(id);
		const identities = /* @__PURE__ */ new Map();
		try {
			const listed = await runtime.sessionQuery?.()?.listSessions();
			for (const record of listed ?? []) identities.set(record.header.id, {
				createdAt: record.header.createdAt,
				cwd: record.header.cwd
			});
		} catch {}
		/**
		* 删后置校验：把“真删干净”与“没删干净”分开落墓碑。
		* - 实体（目录/投影缓存）还在 → `pending-cleanup`（**不隐藏**，必须露出来待清理）；
		* - 否则 → `deleted`（隐藏，跨重启防宿主回魂）。
		*/
		const settleTombstones = () => {
			const usage = locateSessionUsage(ids, runtime.dshHome);
			const pendingCleanup = [];
			const records = [];
			for (const id of ids) {
				const entry = usage.get(id);
				const remains = entry !== void 0 && (entry.dir !== void 0 || entry.cacheFile !== void 0);
				const identity = identities.get(id) ?? {};
				const record = remains ? {
					sessionId: id,
					retiredAt: "",
					source: "purge",
					state: "pending-cleanup",
					reason: "каталог сессии или кэш проекции ещё существует (занят хостом/права/другой диск)",
					...identity
				} : {
					sessionId: id,
					retiredAt: "",
					source: "purge",
					state: "deleted",
					...identity
				};
				if (remains) pendingCleanup.push(id);
				records.push(record);
				runtime.tombstones?.set(id, {
					...record,
					retiredAt: (/* @__PURE__ */ new Date()).toISOString()
				});
			}
			const file = runtime.tombstoneFile;
			if (file !== void 0 && file !== "") appendTombstoneRecords(records, {
				dir: dirname(file),
				log: runtime.log
			});
			return { pendingCleanup };
		};
		if (typeof mem?.deleteSession === "function") {
			mem.dshHome = runtime.dshHome;
			const succeeded = [];
			const failures = [];
			const usage = locateSessionUsage(ids, runtime.dshHome);
			let freedBytes = 0;
			for (const id of ids) {
				const entry = usage.get(id);
				if (entry === void 0) continue;
				freedBytes += entry.bytes + entry.cacheBytes;
			}
			for (const id of ids) try {
				const outcome = await mem.deleteSession(id);
				if (outcome.ok) succeeded.push(id);
				else failures.push({
					sessionId: id,
					reason: outcome.error ?? "ошибка удаления"
				});
			} catch (err) {
				failures.push({
					sessionId: id,
					reason: String(err instanceof Error ? err.message : err)
				});
			}
			runtime.titles?.invalidate(ids);
			const { pendingCleanup } = settleTombstones();
			const result = {
				ok: true,
				purged: succeeded.length,
				freedBytes,
				requiresRestart: false,
				archivedFirst: archivedBy,
				detached,
				...pendingCleanup.length === 0 ? {} : { pendingCleanup },
				...failures.length === 0 ? {} : { failures },
				...archiveFailures.length === 0 ? {} : { archiveFailures }
			};
			appendPurgeAudit(runtime, {
				action: "purge",
				ids,
				purged: result.purged,
				pendingCleanup: result.pendingCleanup ?? [],
				failures: result.failures ?? [],
				archivedFirst: archivedBy
			});
			return result;
		}
		const purged = purgeHistory(payload, runtime.log, {
			dshHome: runtime.dshHome,
			searchPaths: storagePathsFor(runtime.dshHome)
		});
		if (purged.ok) runtime.titles?.invalidate(ids);
		const { pendingCleanup } = settleTombstones();
		const result = {
			...purged,
			archivedFirst: archivedBy,
			detached,
			...pendingCleanup.length === 0 ? {} : { pendingCleanup },
			...archiveFailures.length === 0 ? {} : { archiveFailures }
		};
		appendPurgeAudit(runtime, {
			action: "purge",
			ids,
			purged: result.purged ?? 0,
			pendingCleanup: result.pendingCleanup ?? [],
			failures: result.failures ?? [],
			archivedFirst: archivedBy
		});
		return result;
	}
	if (method === "session-history-favorites-list") return {
		ok: true,
		favorites: listFavorites(favoritesPathsFor(runtime.dshHome))
	};
	if (method === "session-history-favorite-set") {
		const request = payload ?? {};
		const sessionId = asSessionId(request.sessionId);
		if (sessionId === void 0) return {
			ok: false,
			error: "не указан корректный sessionId"
		};
		if (typeof request.favorite !== "boolean") return {
			ok: false,
			error: "не указано логическое значение favorite"
		};
		return setFavoriteState(sessionId, request.favorite, favoritesPathsFor(runtime.dshHome));
	}
	if (method === "session-tombstones") {
		const tombstones = runtime.tombstones ?? /* @__PURE__ */ new Map();
		const usage = locateSessionUsage([...tombstones.keys()], runtime.dshHome);
		const pending = [];
		for (const [id, record] of tombstones) {
			const entry = usage.get(id);
			const remains = entry !== void 0 && (entry.dir !== void 0 || entry.cacheFile !== void 0);
			if (record.state !== "pending-cleanup" && !remains) continue;
			pending.push({
				sessionId: id,
				state: record.state ?? "deleted",
				reason: record.reason ?? "",
				retiredAt: record.retiredAt ?? "",
				cwd: record.cwd ?? "",
				entityExists: remains
			});
		}
		return {
			ok: true,
			ledger: runtime.tombstoneFile ?? "",
			total: tombstones.size,
			pending,
			scriptPath: join(dirname(dirname(fileURLToPath(import.meta.url))), "scripts", "session-purge.mjs"),
			dshHome: runtime.dshHome
		};
	}
	if (method === "session-tombstone-forget") {
		const ids = validSessionIds((payload ?? {}).sessionIds);
		if (ids === void 0) return {
			ok: false,
			error: "не указан массив sessionIds"
		};
		const usage = locateSessionUsage(ids, runtime.dshHome);
		const blocked = ids.filter((id) => {
			const entry = usage.get(id);
			return entry !== void 0 && (entry.dir !== void 0 || entry.cacheFile !== void 0);
		});
		if (blocked.length > 0) return {
			ok: false,
			error: `у этих сессий ещё есть файлы на диске, сначала удалите их (корзина): ${blocked.join(", ")}`
		};
		for (const id of ids) runtime.tombstones?.delete(id);
		const file = runtime.tombstoneFile;
		if (file !== void 0 && file !== "") dropTombstones(file, ids);
		return {
			ok: true,
			forgotten: ids.length
		};
	}
	if (method === "session-health-status") return {
		ok: true,
		namespace: STEWARD_SETTINGS_NAMESPACE,
		prefix: STEWARD_API_PREFIX,
		switches: {
			enabled: config.enabled,
			historyFiles: config.historyFiles,
			healthCheck: config.healthCheck,
			directDelete: config.directDelete,
			columns: config.columns
		},
		historyMethods: [...HISTORY_METHODS],
		healthMethods: [...HEALTH_METHODS],
		home: runtime.dshHome
	};
	if (method === "session-health-scan") {
		const request = payload ?? {};
		const onlyProblems = request.onlyProblems !== false;
		if (request.resume === true) {
			const cached = runtime.cache?.read();
			if (cached === void 0) return {
				ok: true,
				cached: false,
				scanned: 0,
				total: countCorpus(runtime.dshHome),
				offset: 0,
				findings: []
			};
			return {
				ok: true,
				cached: true,
				scanned: 0,
				total: cached.total,
				offset: 0,
				findings: cached.findings,
				generatedAt: cached.generatedAt,
				currentTotal: countCorpus(runtime.dshHome)
			};
		}
		const limit = typeof request.limit === "number" && Number.isFinite(request.limit) ? Math.max(1, Math.min(MAX_SCAN_LIMIT, Math.floor(request.limit))) : 30;
		const offset = typeof request.offset === "number" && Number.isFinite(request.offset) && request.offset > 0 ? Math.floor(request.offset) : 0;
		const result = scanSessions({
			dshHome: runtime.dshHome,
			limit,
			offset,
			onlyProblems,
			attribute: runtime.attribute,
			projectionStateFor: runtime.projectionStateFor
		});
		if (result.ok && onlyProblems) {
			if (offset === 0) runtime.cache?.begin(result.total);
			runtime.cache?.append(result.findings, result.scanned);
		}
		return result;
	}
	const sessionId = asSessionId((payload ?? {}).sessionId);
	if (sessionId === void 0) return {
		ok: false,
		error: "не указан корректный sessionId"
	};
	const session = findSession(sessionId, runtime.dshHome);
	if (session === void 0) return {
		ok: false,
		error: `журнал сессии не найден: ${sessionId}`
	};
	const projectionState = runtime.projectionStateFor(sessionId);
	const reportFor = () => buildSessionReport({
		sessionId,
		dshHome: runtime.dshHome,
		...session.logPath === void 0 ? {} : { logPath: session.logPath },
		generations: session.generations,
		...projectionState === void 0 ? {} : { projectionState },
		attribute: runtime.attribute
	});
	if (method === "session-health-session") {
		const report = reportFor();
		runtime.cache?.patch(report);
		return {
			ok: true,
			report,
			prescriptions: prescribe(report, runtime.dshHome)
		};
	}
	if (method === "session-health-source-migrate") {
		if (session.logPath === void 0) return {
			ok: false,
			error: "текущее поколение журнала сессии ещё не опубликовано, конвертация невозможна (сначала опубликуйте инструментом поколений)"
		};
		const log = decodeSessionLogFile(session.logPath);
		const outcome = migrateSessionSourceKind(sessionId, session.logPath, log, runtime.dshHome);
		const after = buildSessionReport({
			sessionId,
			dshHome: runtime.dshHome,
			logPath: session.logPath,
			generations: session.generations,
			...projectionState === void 0 ? {} : { projectionState },
			attribute: runtime.attribute
		});
		runtime.cache?.patch(after);
		runtime.log(`source-kind migrate ${sessionId}: ok=${outcome.ok} changed=${outcome.changedRows ?? 0}` + (outcome.error === void 0 ? "" : ` error=${outcome.error}`));
		return {
			ok: outcome.ok,
			outcome,
			after,
			report: after,
			error: outcome.error
		};
	}
	const before = reportFor();
	if (before.level === "ok") {
		runtime.cache?.patch(before);
		const clean = assessRepair({
			before,
			after: before,
			repair: {
				ok: false,
				action: "quarantine-projection-cache",
				sessionId,
				from: ""
			}
		});
		return {
			ok: true,
			changed: false,
			before,
			after: before,
			repair: null,
			verdict: clean.verdict,
			explanation: clean.explanation,
			residual: clean.residual,
			prescriptions: ["# все проверки пройдены: действий не требуется"]
		};
	}
	const repair = quarantineProjectionCache(sessionId, runtime.dshHome);
	const after = reportFor();
	const assessment = assessRepair({
		before,
		after,
		repair
	});
	runtime.cache?.patch(after);
	runtime.log(`health repair ${sessionId}: verdict=${assessment.verdict} quarantine=${repair.ok ? "ok" : repair.error ?? "skipped"} before=${before.level} after=${after.level}`);
	return {
		ok: true,
		changed: repair.ok,
		repair,
		before,
		after,
		verdict: assessment.verdict,
		explanation: assessment.explanation,
		residual: assessment.residual,
		prescriptions: prescribe(after, runtime.dshHome)
	};
}
/**
* 插件主体：装配运行时、挂载两条 fenced 路由与索引生命周期。
* @param ctx - host 插件上下文（webServer / webStartup（旧名 webRuntime）/ 可选 sessionQuery、workspaceRegistry）。
* @param config - 组合条目（0.1.7：`.volatile()` 字段为 live ref）。
*/
function apply(ctx, config = {}) {
	const current = () => {
		const { steward } = bridgeOverlay(settingsBridge);
		const bool = (doc, key, v) => typeof doc[key] === "boolean" ? doc[key] : v;
		const num = (doc, key, v) => {
			const raw = doc[key];
			return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 6 ? raw : v;
		};
		return {
			enabled: bool(steward, "enabled", readVolatileValue(config.enabled) ?? DEFAULT_CONFIG.enabled),
			historyFiles: bool(steward, "historyFiles", readVolatileValue(config.historyFiles) ?? DEFAULT_CONFIG.historyFiles),
			healthCheck: bool(steward, "healthCheck", readVolatileValue(config.healthCheck) ?? DEFAULT_CONFIG.healthCheck),
			directDelete: bool(steward, "directDelete", readVolatileValue(config.directDelete) ?? DEFAULT_CONFIG.directDelete),
			columns: num(steward, "columns", readVolatileValue(config.columns) ?? DEFAULT_CONFIG.columns)
		};
	};
	const log = (message) => {
		try {
			ctx.logger?.info?.(`[manage-session] ${message}`);
		} catch {}
	};
	const homeEnv = process.env["DSH_HOME"];
	const resolvedHome = homeEnv !== void 0 && homeEnv !== "" ? homeEnv : join(homedir(), ".dsh");
	const webServer = ctx.webServer;
	const webRuntime = ctx.webStartup ?? ctx.get?.("webRuntime");
	const webReady = webServer !== void 0 && webRuntime !== void 0;
	if (!webReady) log("webServer / webStartup(webRuntime) недоступны: маршруты не регистрируются");
	let ownerIndex;
	const attributor = (projection) => {
		try {
			ownerIndex ??= buildProjectionOwnerIndex(defaultProfileNodeModules(resolvedHome));
		} catch (err) {
			log(`attribution index build failed: ${String(err instanceof Error ? err.message : err)}`);
			ownerIndex = [];
		}
		return createAttributor(ownerIndex)(projection);
	};
	const projectionStateFor = (sessionId) => {
		try {
			const sessions = ctx.get("sessions");
			const projections = ctx.get("sessionProjections");
			if (sessions?.get === void 0 || projections?.checkpoint === void 0) return void 0;
			const session = sessions.get(sessionId);
			if (session === void 0 || session === null) return void 0;
			return projections.checkpoint(session);
		} catch (err) {
			log(`projection checkpoint unavailable for ${sessionId}: ${String(err instanceof Error ? err.message : err)}`);
			return;
		}
	};
	const registry = () => ctx.get("workspaceRegistry");
	const tombstoneFile = tombstonePathFor(defaultTombstoneDir());
	const tombstones = latestTombstones(tombstoneFile);
	const titles = new TitleMemo();
	const settingsBridge = installLegacySettingsBridge(ctx);
	const runtime = {
		config: () => current(),
		settingsBridge,
		dshHome: resolvedHome,
		ctx,
		registry,
		projectionStateFor,
		attribute: attributor,
		log,
		cache: new HealthCache(),
		sessionQuery: () => ctx.get("sessionQuery"),
		titles,
		tombstones,
		tombstoneFile
	};
	const removeOneSession = async (sessionId) => {
		const mem = registry();
		if (typeof mem?.archiveSession === "function") await mem.archiveSession(sessionId);
		await forgetLiveSession(runtime, sessionId);
		if (locateSessionUsage([sessionId], resolvedHome).get(sessionId) === void 0) try {
			if ((await ctx.get("sessionQuery")?.listSessions?.() ?? []).some((record) => record?.header?.id === sessionId) !== true) return { skipped: true };
		} catch {}
		if (typeof mem?.deleteSession === "function") {
			const outcome = await mem.deleteSession(sessionId);
			if (outcome?.skipped === true) return { skipped: true };
			if (outcome?.ok !== true) throw new Error(outcome?.error ?? "ошибка удаления");
			return {};
		}
		const purged = purgeHistory({ sessionIds: [sessionId] }, log, {
			dshHome: resolvedHome,
			searchPaths: storagePathsFor(resolvedHome)
		});
		if (purged.ok !== true) throw new Error(purged.error ?? "ошибка удаления");
		return {};
	};
	const deletionProvider = createSessionDeletionProvider({
		ctx,
		remove: removeOneSession,
		canDelete: () => true,
		log,
		tombstones,
		appendTombstones: (records) => {
			appendTombstoneRecords(records, {
				dir: dirname(tombstoneFile),
				log
			});
		},
		invalidateTitles: (ids) => titles.invalidate(ids),
		identities: async () => {
			const identities = /* @__PURE__ */ new Map();
			try {
				const listed = await ctx.get("sessionQuery")?.listSessions?.();
				for (const record of listed ?? []) {
					const header = record?.header;
					if (typeof header?.id !== "string") continue;
					identities.set(header.id, {
						createdAt: header.createdAt,
						cwd: header.cwd
					});
				}
			} catch {}
			return identities;
		},
		remains: (sessionId) => locateSessionUsage([sessionId], resolvedHome).get(sessionId)
	}, {
		name: "dsh-manage-session",
		version: STEWARD_PLUGIN_VERSION
	});
	if (attachSessionDeletionProvider(ctx, deletionProvider)) log(`provider удаления сессий зарегистрирован (${SESSION_DELETION_PROVIDERS_SERVICE})`);
	else log(`provider удаления сессий не удалось зарегистрировать в общем реестре (${SESSION_DELETION_PROVIDERS_SERVICE})`);
	try {
		ctx.provide?.(SESSION_DELETION_PROVIDER_SERVICE, deletionProvider);
		log(`provider удаления сессий зарегистрирован (${SESSION_DELETION_PROVIDER_SERVICE})`);
	} catch (err) {
		log(`одноимённый сервис ${SESSION_DELETION_PROVIDER_SERVICE} не зарегистрирован: ${String(err instanceof Error ? err.message : err)}`);
	}
	let readAnchor;
	try {
		const service = ctx.get("progressAnchor");
		if (service && typeof service.get === "function") readAnchor = (sid) => service.get(sid);
	} catch {
		readAnchor = void 0;
	}
	ctx.inject?.(["commands"], (scope) => {
		registerSessionsCommand(scope, {
			list: () => listSessions(runtime),
			readAnchor
		});
	});
	if (webReady) ctx.effect(() => webServer.register({
		kind: "prefix",
		path: STEWARD_API_PREFIX,
		handler: async (req, res) => {
			if (!isTrustedApiRequest(req, webRuntime.trustedHosts)) {
				writeJson(res, 403, {
					ok: false,
					error: "forbidden"
				});
				return;
			}
			if (req.method !== "POST") {
				writeJson(res, 405, {
					ok: false,
					error: "method not allowed"
				});
				return;
			}
			const pathname = new URL(req.url ?? "/", "http://dsh.internal").pathname;
			const prefix = `${STEWARD_API_PREFIX}/`;
			const method = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : void 0;
			if (method === void 0 || method === "" || method.includes("/")) {
				writeJson(res, 404, {
					ok: false,
					error: `unknown manage-session API method`
				});
				return;
			}
			try {
				const payload = await readJsonBody(req);
				if (method === "session-catalog-stream") {
					await serveCatalogStream(req, res, payload, runtime);
					return;
				}
				writeJson(res, 200, await handleMethod(method, payload, runtime));
			} catch (err) {
				writeJson(res, 400, {
					ok: false,
					error: err instanceof Error ? err.message : String(err)
				});
			}
		}
	}), "dsh-manage-session: /spiral-dispatcher/api route");
}
export { Config, DEFAULT_CONFIG, HEALTH_METHODS, HISTORY_METHODS, HealthCache, ROW_ACTION_METHODS, SOURCE_MIGRATE_BACKUP_SUFFIX, STEWARD_API_PREFIX, STEWARD_SETTINGS_NAMESPACE, V4_HOST_MIN, apply, archiveArchiveFile, archiveHistory, assessRepair, backupFilesIn, buildProjectionOwnerIndex, buildSessionReport, classifyGenerationFilename, countCorpus, createAttributor, decodeSessionLogBytes, decodeSessionLogFile, dirSize, discoverSessions, editWorkspaceDocument, findSession, findSessionLog, firstLosslessViolation, gateColdRead, gateGeneration, gateLogIntegrity, gateLosslessJson, gateProjectionCache, gateSourceKind, generationLogFilename, handleMethod, indexSessionDirs, inject, isLossless, isMigrationStagingFilename, isSafeChild, isSourceMigrateBackupName, latestArtifactMtime, listHistory, listWorkspaces, locateSessionUsage, methodEnabled, migrateLegacySource, migrateSessionSourceKind, moveSessionToWorkspace, moveSessionsToWorkspace, transferAccounting, parseGenerationLogFilename, prescribe, projCacheRootFor, pruneArchiveFile, pruneHistory, purgeHistory, quarantineProjectionCache, readArchiveSet, readProjectionCache, readSessionGenerations, readSourceKindFacts, readTailFacts, renameSessionViaHost, scanSessions, scanZstdFrames, serveCatalogStream, sessionPriority, sessionsRootFor };

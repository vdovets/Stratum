"use strict";

// Persistent DSH session tree + DSH plugins + VS Code extensions for VS Code.
// Sessions: reads fresh dsh.serverUrl/token from User/settings.json, calls RC
// `session/list`, groups by working directory, and opens via the patched
// `dsh.switchSession` command. Archive ids come from the patched HarcoChen
// runtime catalog (`dsh.getArchivedSessionIds`). The checkbox is exclusive:
// checked = only archived, unchecked = only active.
// Plugins: reads `pluginManager/listBundles` and `pluginInventory/list` through
// the same DSH RC endpoint. Read-only; management opens HarcoChen's own panel.
// Extensions: lists user-installed VS Code extensions with why/how notes.

const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const VIEW_ID = "stratum.dshSessions";
const PLUGINS_VIEW_ID = "stratum.dshPlugins";
const EXTENSIONS_VIEW_ID = "stratum.vscodeExtensions";
const REFRESH_INTERVAL_MS = 60_000;
const AUTH_TIMEOUT_MS = 8_000;
const RPC_TIMEOUT_MS = 15_000;
const ARCHIVE_WAIT_MS = 6_000;
const ARCHIVE_POLL_MS = 500;
const TOGGLE_COMMAND = "stratum.dshSessions.toggleArchived";
const TOGGLE_ITEM_ID = "stratum.dshSessions.toggleArchived";
const PORTAL_VSCODE_URL = "https://core.offlinenet.io/vscode.html";
const ATTACHMENTS_DIR = ".dsh-attachments";
const HIDDEN_WORKSPACE_PATHS = new Set(["/root/ioainet_io"]);
const UNGROUPED_LABEL = "Разгруппировано";

const EXTENSION_NOTES = {
    "harcochen.dsh-vsc-integration": {
        why: "DSH-панель в VS Code: чат, рассуждения, tool-вызовы, картинки, сессии и управление runtime-плагинами.",
        how: "Открыть DSH в боковой панели; сессии выбирать в DSH Sessions; после рестарта DSH — Reload Window.",
    },
    "stratum.dsh-sessions": {
        why: "Постоянное дерево сессий и плагинов в сайдбаре DSH; фильтр «только архивные» / «только активные».",
        how: "Галочка в DSH Sessions: стоит — только архивные, снята — только активные. Клик по сессии открывает её в чате.",
    },
    "eamodio.gitlens": {
        why: "Git blame, история строк, сравнение веток и коммитов прямо в VS Code.",
        how: "Открыть файл — виден blame в строке; панели GitLens в сайдбаре; лицензия/аккаунт по желанию.",
    },
    "kilocode.kilo-code": {
        why: "AI-агент для кода в боковой панели (по умолчанию вне нашего DSH-чата).",
        how: "Открыть панель Kilo Code; провайдера/ключ задать в его настройках (ключи не храним в git).",
    },
    "continue.continue": {
        why: "Ассистент/агент Continue с выбором локальной или внешней модели.",
        how: "Открыть панель Continue; выбрать модель и провайдера в настройках расширения.",
    },
    "github.vscode-pull-request-github": {
        why: "PR и issues GitHub прямо в VS Code.",
        how: "Панель GitHub в сайдбаре; после входа — список PR, создание и ревью.",
    },
    "mhutchie.git-graph": {
        why: "Граф git: ветки, коммиты, слияния и история.",
        how: "Command Palette → Git Graph: View Git Graph (git log).",
    },
    "usernamehw.errorlens": {
        why: "Ошибки и предупреждения подсвечиваются прямо в строках кода.",
        how: "Просто открыть файл с проблемой; подсказка появится на строке.",
    },
    "redhat.vscode-yaml": {
        why: "Подсветка, валидация и схемы YAML.",
        how: "Открыть .yml/.yaml; при наличии схемы ошибки видны сразу.",
    },
    "tamasfe.even-better-toml": {
        why: "Поддержка TOML: подсветка и проверка.",
        how: "Открыть .toml-файл.",
    },
    "gruntfuggly.todo-tree": {
        why: "Список TODO/FIXME/заметок по всему проекту.",
        how: "Панель Todo Tree; путь к ripgrep уже задан в настройках.",
    },
    "humao.rest-client": {
        why: "HTTP-запросы к API из .http-файлов без внешнего клиента.",
        how: "Создать файл .http, написать запрос и нажать Send Request.",
    },
    "alefragnani.project-manager": {
        why: "Быстрое переключение между проектами и папками.",
        how: "Command Palette → Project Manager: Save Project / List Projects.",
    },
    "christian-kohler.path-intellisense": {
        why: "Автодополнение путей к файлам в import/require.",
        how: "Начать печатать путь внутри кавычек.",
    },
    "alefragnani.bookmarks": {
        why: "Закладки в коде для быстрого возврата.",
        how: "Command Palette → Bookmarks: Toggle Bookmark; панель Bookmarks.",
    },
    "bierner.markdown-mermaid": {
        why: "Диаграммы Mermaid в Markdown preview.",
        how: "Открыть .md с блоком ```mermaid и включить preview.",
    },
    "shd101wyy.markdown-preview-enhanced": {
        why: "Улучшенный Markdown preview: таблицы, диаграммы, экспорт.",
        how: "Command Palette → Markdown Preview Enhanced: Open Preview.",
    },
};

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function readSessionTitle(item) {
    const values = item && item.projections && item.projections.values;
    return values && typeof values.title === "string" ? values.title.trim() : "";
}

function normalizeSession(item) {
    return {
        sessionId: String(item.sessionId || ""),
        title: readSessionTitle(item),
        cwd: typeof item.cwd === "string" ? item.cwd : "",
        updatedAt: Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0,
        running: Boolean(item.running),
        blank: Boolean(item.blank),
        origin: typeof item.origin === "string" ? item.origin : "",
        formatStatus: typeof item.formatStatus === "string" ? item.formatStatus : "",
    };
}

function readDshSettingsFromDisk() {
    const candidates = [
        process.env.HOME ? path.join(process.env.HOME, ".local/share/code-server/User/settings.json") : "",
        "/home/coder/.local/share/code-server/User/settings.json",
    ].filter(Boolean);
    for (const candidate of candidates) {
        try {
            const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
            if (parsed && typeof parsed === "object" && typeof parsed["dsh.serverUrl"] === "string") return parsed;
        } catch {
            // settings.json может быть в момент перезаписи; используем конфиг VS Code.
        }
    }
    return undefined;
}

function readDshLaunch() {
    const configuration = vscode.workspace.getConfiguration("dsh");
    const disk = readDshSettingsFromDisk();
    const rawUrl = String((disk && disk["dsh.serverUrl"]) || configuration.get("serverUrl", "") || "").trim();
    if (!rawUrl) throw new Error("dsh.serverUrl не задан");
    let launch;
    try {
        launch = new URL(rawUrl);
    } catch {
        throw new Error("dsh.serverUrl имеет неверный формат");
    }
    const configuredToken = String((disk && disk["dsh.serverToken"]) || configuration.get("serverToken", "") || "").trim();
    const token = configuredToken || launch.searchParams.get("token") || "";
    if (!token) throw new Error("DSH launch token не задан");
    launch.hash = "";
    launch.pathname = "/";
    launch.search = "";
    launch.searchParams.set("token", token);
    const base = new URL(launch.href);
    base.search = "";
    return { url: launch.href, base };
}

async function dshRpc(method, args, timeoutMs = RPC_TIMEOUT_MS) {
    const launch = readDshLaunch();
    const auth = await fetchWithTimeout(launch.url, {
        redirect: "manual",
        headers: { accept: "text/plain" },
    }, AUTH_TIMEOUT_MS);
    let cookie;
    if (auth.status === 303) {
        const setCookie = auth.headers.get("set-cookie");
        cookie = setCookie ? setCookie.split(";", 1)[0].trim() : "";
        if (!cookie) throw new Error("DSH не вернул session cookie");
    } else if (!auth.ok) {
        throw new Error(`DSH auth HTTP ${auth.status}`);
    }
    const rpcId = `stratum-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const headers = { accept: "application/json", "content-type": "application/json" };
    if (cookie) headers.cookie = cookie;
    const response = await fetchWithTimeout(new URL(`/api/${method}`, launch.base).href, {
        method: "POST",
        headers,
        body: JSON.stringify({
            type: "client-request",
            rpcId,
            method,
            payload: { args },
        }),
    }, timeoutMs);
    if (!response.ok) throw new Error(`DSH ${method} HTTP ${response.status}`);
    let body;
    try {
        body = await response.json();
    } catch {
        throw new Error(`DSH ${method}: некорректный JSON`);
    }
    const result = body && body.type === "server-response" && body.rpcId === rpcId ? body.result : undefined;
    if (!result || result.ok !== true) {
        const detail = result && result.error && typeof result.error.message === "string"
            ? result.error.message.slice(0, 220)
            : "неожиданный ответ";
        throw new Error(`DSH ${method}: ${detail}`);
    }
    return result.value;
}

async function fetchSessions() {
    const value = await dshRpc("session/list", { _request: {} });
    if (!value || !Array.isArray(value.items)) throw new Error("DSH session/list: нет items");
    return value.items.filter((item) => item && typeof item.sessionId === "string").map(normalizeSession);
}

function loadWebSocketClient() {
    const candidates = [];
    try {
        const ext = vscode.extensions && typeof vscode.extensions.getExtension === "function"
            ? vscode.extensions.getExtension("harcochen.dsh-vsc-integration")
            : undefined;
        if (ext && ext.extensionPath) candidates.push(path.join(ext.extensionPath, "node_modules", "ws"));
    } catch {
        // fall through to known install path
    }
    candidates.push("/home/coder/.local/share/code-server/extensions/harcochen.dsh-vsc-integration-0.12.0-universal/node_modules/ws");
    candidates.push("ws");
    for (const candidate of candidates) {
        try {
            const mod = require(candidate);
            const Client = mod && (mod.WebSocket || mod);
            if (typeof Client === "function") return Client;
        } catch {
            // try next candidate
        }
    }
    return undefined;
}

async function dshAuth() {
    const launch = readDshLaunch();
    const auth = await fetchWithTimeout(launch.url, {
        redirect: "manual",
        headers: { accept: "text/plain" },
    }, AUTH_TIMEOUT_MS);
    let cookie;
    if (auth.status === 303) {
        const setCookie = auth.headers.get("set-cookie");
        cookie = setCookie ? setCookie.split(";", 1)[0].trim() : "";
        if (!cookie) throw new Error("DSH не вернул session cookie");
    } else if (!auth.ok) {
        throw new Error(`DSH auth HTTP ${auth.status}`);
    }
    return { base: launch.base, cookie };
}

async function fetchWorkspaceBaseline() {
    const WebSocketClient = loadWebSocketClient();
    if (!WebSocketClient) throw new Error("Не найден ws HarcoChen для workspace/follow");
    const { base, cookie } = await dshAuth();
    const wsUrl = new URL("/api/remote.mux", base);
    wsUrl.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    return await new Promise((resolve, reject) => {
        let settled = false;
        let ws;
        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try {
                if (typeof ws.terminate === "function") ws.terminate();
                else ws.close();
            } catch {
                // already closed
            }
            fn(value);
        };
        const timer = setTimeout(() => finish(reject, new Error("workspace/follow: таймаут 12 с")), 12000);
        try {
            ws = new WebSocketClient(wsUrl.href, { headers: { cookie }, handshakeTimeout: 8000 });
        } catch (error) {
            finish(reject, error);
            return;
        }
        ws.on("open", () => {
            try {
                ws.send(JSON.stringify({
                    type: "open",
                    streamId: "stratum-baseline",
                    endpoint: "workspace/follow",
                    payload: { args: {} },
                }));
            } catch (error) {
                finish(reject, error);
            }
        });
        ws.on("message", (raw) => {
            let message;
            try {
                message = JSON.parse(String(raw));
            } catch {
                return;
            }
            if (!message || message.streamId !== "stratum-baseline") return;
            if (message.type === "item") {
                const frame = message.value;
                if (frame && frame.type === "baseline" && frame.value && Array.isArray(frame.value.items)) {
                    finish(resolve, frame.value);
                }
                return;
            }
            if (message.type === "error") {
                const detail = message.error && message.error.message ? String(message.error.message).slice(0, 220) : "ошибка";
                finish(reject, new Error(`workspace/follow: ${detail}`));
            }
        });
        ws.on("error", (error) => finish(reject, new Error(`workspace/follow WS: ${error && error.message ? error.message : error}`)));
        ws.on("close", (code, reason) => {
            if (!settled) finish(reject, new Error(`workspace/follow: соединение закрыто (${code} ${String(reason || "")})`));
        });
    });
}

function relativeTime(timestamp) {
    const seconds = Math.round((Date.now() - timestamp) / 1000);
    if (!Number.isFinite(seconds) || seconds < 0) return "";
    if (seconds < 60) return "только что";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} мин назад`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `${hours} ч назад`;
    return new Date(timestamp).toLocaleDateString("ru-RU");
}

function makeGroup(sessions) {
    const byCwd = new Map();
    for (const session of sessions) {
        const group = byCwd.get(session.cwd || UNGROUPED_LABEL) || [];
        group.push(session);
        byCwd.set(session.cwd || UNGROUPED_LABEL, group);
    }
    const groups = [];
    for (const [cwd, group] of byCwd) {
        group.sort((left, right) => right.updatedAt - left.updatedAt || left.title.localeCompare(right.title));
        const label = cwd === UNGROUPED_LABEL || cwd === "(без рабочей папки)" ? cwd : (path.basename(cwd) || cwd);
        groups.push({ cwd, label, sessions: group });
    }
    groups.sort((left, right) => {
        if (left.cwd === "/workspace") return -1;
        if (right.cwd === "/workspace") return 1;
        if (left.cwd === UNGROUPED_LABEL) return 1;
        if (right.cwd === UNGROUPED_LABEL) return -1;
        return left.label.localeCompare(right.label) || left.cwd.localeCompare(right.cwd);
    });
    return groups;
}

function infoItem(label, description, tooltip) {
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    if (description) item.description = description;
    item.tooltip = tooltip || description || label;
    return item;
}

class SessionsProvider {
    constructor() {
        this._emitter = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._emitter.event;
        this.sessions = [];
        this.archivedIds = new Set();
        this.accountedIds = new Set();
        this.workspacePaths = new Map();
        this.archiveReady = false;
        this.archiveError = undefined;
        this.archiveRetries = 0;
        this.archiveRetry = undefined;
        this.loadedAt = 0;
        this.loading = undefined;
        this.error = undefined;
        this.showArchived = vscode.workspace.getConfiguration("stratum.dshSessions").get("showArchived", false) === true;
        this.showSubagents = vscode.workspace.getConfiguration("stratum.dshSessions").get("showSubagents", false) === true;
    }

    fire() {
        this._emitter.fire();
    }

    setShowArchived(checked) {
        this.showArchived = checked === true;
        this.fire();
    }

    setShowSubagents(checked) {
        this.showSubagents = checked === true;
        this.fire();
    }

    isHidden(session) {
        const cwd = this.workspacePaths.get(session.sessionId) || session.cwd || "";
        return HIDDEN_WORKSPACE_PATHS.has(String(cwd).replace(/\/+$/, ""));
    }

    dispose() {
        if (this.archiveRetry) clearTimeout(this.archiveRetry);
        this.archiveRetry = undefined;
        if (this._emitter.dispose) this._emitter.dispose();
    }

    counts() {
        let active = 0;
        let archived = 0;
        for (const session of this.sessions) {
            if (session.blank || session.origin === "subagent" || this.isHidden(session)) continue;
            if (this.archivedIds.has(session.sessionId)) archived += 1;
            else active += 1;
        }
        return { active, archived };
    }

    visibleSessions() {
        if (!this.archiveReady) return [];
        const out = [];
        for (const session of this.sessions) {
            if (session.blank || session.origin === "subagent" || this.isHidden(session)) continue;
            const archived = this.archivedIds.has(session.sessionId);
            if (this.showArchived ? !archived : archived) continue;
            const ownerPath = this.workspacePaths.get(session.sessionId);
            out.push({ ...session, cwd: ownerPath || UNGROUPED_LABEL });
        }
        return out;
    }

    visibleSubagentSessions() {
        // Отдельная ветка только в архивном режиме: активные субагенты не тянем.
        if (!this.archiveReady || !this.showArchived) return [];
        const out = [];
        for (const session of this.sessions) {
            if (session.blank || session.origin !== "subagent" || this.isHidden(session)) continue;
            if (!this.archivedIds.has(session.sessionId)) continue;
            const ownerPath = this.workspacePaths.get(session.sessionId);
            out.push({ ...session, cwd: ownerPath || UNGROUPED_LABEL });
        }
        return out;
    }

    async load(force = false) {
        if (!force && this.loadedAt && Date.now() - this.loadedAt < REFRESH_INTERVAL_MS) return;
        if (this.loading) return this.loading;
        this.loading = (async () => {
            try {
                const [sessionsResult, workspaceResult] = await Promise.allSettled([fetchSessions(), fetchWorkspaceBaseline()]);
                if (sessionsResult.status === "fulfilled") {
                    this.sessions = sessionsResult.value;
                    this.error = undefined;
                } else {
                    const error = sessionsResult.reason;
                    this.error = error instanceof Error ? error.message : String(error);
                }
                if (workspaceResult.status === "fulfilled") {
                    const baseline = workspaceResult.value;
                    const accounted = new Set();
                    const paths = new Map();
                    for (const workspace of baseline.items || []) {
                        if (!workspace || !Array.isArray(workspace.sessionIds)) continue;
                        for (const id of workspace.sessionIds) {
                            if (typeof id !== "string") continue;
                            accounted.add(id);
                            if (typeof workspace.path === "string" && workspace.path) paths.set(id, workspace.path);
                        }
                    }
                    this.accountedIds = accounted;
                    this.workspacePaths = paths;
                    this.archivedIds = new Set((baseline.archivedSessionIds || []).filter((id) => typeof id === "string"));
                    this.archiveReady = true;
                    this.archiveError = undefined;
                } else {
                    const reason = workspaceResult.reason;
                    this.archiveError = reason instanceof Error ? reason.message : String(reason);
                }
                this.loadedAt = Date.now();
            } finally {
                this.loading = undefined;
                if (this.archiveError) {
                    if (!this.archiveRetry && this.archiveRetries < 6) {
                        this.archiveRetries += 1;
                        this.archiveRetry = setTimeout(() => {
                            this.archiveRetry = undefined;
                            this.loadedAt = 0;
                            void this.load(true);
                        }, 5000);
                    }
                } else {
                    this.archiveRetries = 0;
                    if (this.archiveRetry) {
                        clearTimeout(this.archiveRetry);
                        this.archiveRetry = undefined;
                    }
                }
                this.fire();
            }
        })();
        return this.loading;
    }

    refresh(force = true) {
        this.loadedAt = 0;
        return this.load(force);
    }

    toggleItem() {
        const { active, archived } = this.counts();
        const item = new vscode.TreeItem("Только архивные сессии", vscode.TreeItemCollapsibleState.None);
        item.id = TOGGLE_ITEM_ID;
        item.iconPath = new vscode.ThemeIcon(this.showArchived ? "archive" : "inbox");
        if (this.archiveReady) {
            item.description = this.showArchived
                ? `показаны только архивные · архивных ${archived} · активных ${active}`
                : `показаны только активные · активных ${active} · архивных ${archived}`;
            item.tooltip = "Галочка установлена — видны только архивные. Снята — только активные. Смешанного списка нет. Показаны все обычные сессии, включая вне registry; ioainet-архив скрыт в VS Code.";
        } else {
            item.description = `список DSH не получен · активных ${active} · архивных ${archived}`;
            item.tooltip = `workspace/follow не получен: ${this.archiveError || "причина неизвестна"}. Показан прошлый снимок, если он был.`;
        }
        item.checkboxState = {
            state: this.showArchived ? vscode.TreeItemCheckboxState.Checked : vscode.TreeItemCheckboxState.Unchecked,
            tooltip: "Только архивные / только активные",
        };
        item.command = { command: TOGGLE_COMMAND, title: "Переключить архивный фильтр" };
        item.contextValue = "dshArchiveToggle";
        return item;
    }

    async getChildren(element) {
        if (!element) {
            await this.load();
            const items = [this.toggleItem()];
            const attachmentsItem = infoItem(
                "Вложения DSH (файлы)",
                ".dsh-attachments",
                "Автоматическое зеркало вложений DSH: files/ с исходными именами и media/ с расширениями по содержимому. Обновляется systemd-таймером на хосте.",
            );
            attachmentsItem.iconPath = new vscode.ThemeIcon("paperclip");
            attachmentsItem.command = { command: "stratum.dshSessions.openAttachments", title: "Открыть вложения DSH" };
            items.push(attachmentsItem);
            if (this.error) {
                const errorItem = new vscode.TreeItem("Не удалось загрузить список сессий — нажмите для повтора", vscode.TreeItemCollapsibleState.None);
                errorItem.tooltip = this.error;
                errorItem.description = this.error;
                errorItem.iconPath = new vscode.ThemeIcon("warning");
                errorItem.command = { command: "stratum.dshSessions.refresh", title: "DSH Sessions: Refresh" };
                items.push(errorItem);
            }
            if (!this.archiveReady || this.archiveError) {
                const warning = new vscode.TreeItem(
                    this.archiveReady
                        ? "Обновление списка не удалось — показан прошлый снимок"
                        : "Список активных/архивных сессий не получен — нажмите для повтора",
                    vscode.TreeItemCollapsibleState.None,
                );
                warning.tooltip = this.archiveError || "Нет workspace/follow baseline";
                warning.description = "нажмите для повтора";
                warning.iconPath = new vscode.ThemeIcon("warning");
                warning.command = { command: "stratum.dshSessions.refresh", title: "DSH Sessions: Refresh" };
                items.push(warning);
            }
            if (this.archiveReady) {
                const groups = makeGroup(this.visibleSessions());
                if (!groups.length) {
                    items.push(infoItem(
                        this.showArchived ? "Архивных сессий нет" : "Активных сессий нет",
                        "",
                        "Список пуст для выбранного режима. Учитываются все обычные сессии; subagent/blank скрыты.",
                    ));
                }
                for (const group of groups) {
                    const item = new vscode.TreeItem(group.label, vscode.TreeItemCollapsibleState.Collapsed);
                    item.description = `${group.sessions.length} · ${group.cwd}`;
                    item.tooltip = group.cwd;
                    item.iconPath = new vscode.ThemeIcon("folder");
                    item.contextValue = "dshGroup";
                    item.dshGroup = group;
                    items.push(item);
                }
            }
            if (this.showSubagents && this.showArchived) {
                const subagents = this.visibleSubagentSessions();
                if (subagents.length) {
                    const branch = new vscode.TreeItem(`Субагентные сессии (${subagents.length})`, vscode.TreeItemCollapsibleState.Collapsed);
                    branch.description = "отдельная ветка · только архивные";
                    branch.tooltip = "Субагентные сессии показываются отдельно и только в архивном режиме; активные субагенты не тянутся.";
                    branch.iconPath = new vscode.ThemeIcon("rocket");
                    branch.dshSubagentBranch = subagents;
                    items.push(branch);
                }
            }
            return items;
        }
        if (element.dshSubagentBranch) {
            return makeGroup(element.dshSubagentBranch).map((group) => {
                const item = new vscode.TreeItem(group.label, vscode.TreeItemCollapsibleState.Collapsed);
                item.description = `${group.sessions.length} · ${group.cwd}`;
                item.tooltip = group.cwd;
                item.iconPath = new vscode.ThemeIcon("folder");
                item.contextValue = "dshGroup";
                item.dshGroup = group;
                return item;
            });
        }
        if (element.dshGroup) {
            return element.dshGroup.sessions.map((session) => {
                const label = session.title || (session.blank ? "Новая сессия" : session.sessionId);
                const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
                const status = [];
                if (session.running) status.push("running");
                if (session.formatStatus === "migration-required") status.push("migration");
                if (this.archiveReady && this.archivedIds.has(session.sessionId)) status.push("архив");
                const when = relativeTime(session.updatedAt);
                if (when) status.push(when);
                item.description = status.join(" · ");
                item.tooltip = [
                    session.title || "(без названия)",
                    session.cwd || "(без рабочей папки)",
                    `sessionId: ${session.sessionId}`,
                    this.archiveReady ? `архивная: ${this.archivedIds.has(session.sessionId) ? "да" : "нет"}` : "",
                    session.updatedAt ? `обновлена: ${new Date(session.updatedAt).toLocaleString("ru-RU")}` : "",
                ].filter(Boolean).join("\n");
                item.iconPath = new vscode.ThemeIcon(session.running ? "sync~spin" : this.archivedIds.has(session.sessionId) ? "archive" : "comment-discussion");
                item.contextValue = "dshSession";
                item.command = {
                    command: "stratum.dshSessions.openSession",
                    title: "Открыть сессию DSH",
                    arguments: [session.sessionId],
                };
                return item;
            });
        }
        return [];
    }

    getTreeItem(element) {
        return element;
    }
}

class PluginsProvider {
    constructor() {
        this._emitter = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._emitter.event;
        this.bundles = [];
        this.inventory = undefined;
        this.loadedAt = 0;
        this.loading = undefined;
        this.error = undefined;
    }

    async load(force = false) {
        if (!force && this.loadedAt && Date.now() - this.loadedAt < REFRESH_INTERVAL_MS) return;
        if (this.loading) return this.loading;
        this.loading = (async () => {
            try {
                const [bundlesResult, inventoryResult] = await Promise.allSettled([
                    dshRpc("pluginManager/listBundles", {}),
                    dshRpc("pluginInventory/list", {}),
                ]);
                if (bundlesResult.status === "fulfilled") {
                    if (!Array.isArray(bundlesResult.value)) throw new Error("pluginManager/listBundles: не массив");
                    this.bundles = bundlesResult.value.filter((item) => item && typeof item.name === "string");
                    this.error = undefined;
                } else {
                    const error = bundlesResult.reason;
                    this.error = error instanceof Error ? error.message : String(error);
                }
                this.inventory = inventoryResult.status === "fulfilled" && inventoryResult.value && Array.isArray(inventoryResult.value.entries)
                    ? inventoryResult.value
                    : undefined;
                this.loadedAt = Date.now();
            } finally {
                this.loading = undefined;
                this._emitter.fire();
            }
        })();
        return this.loading;
    }

    refresh(force = true) {
        this.loadedAt = 0;
        return this.load(force);
    }

    bundleItem(bundle) {
        const item = new vscode.TreeItem(bundle.name, vscode.TreeItemCollapsibleState.Collapsed);
        const status = [];
        if (bundle.version) status.push(String(bundle.version));
        status.push(bundle.enabled ? "включён" : "выключен");
        status.push(bundle.installed ? "установлен" : "встроен");
        if (bundle.removable) status.push("удаляемый");
        item.description = status.join(" · ");
        item.tooltip = [bundle.name, bundle.description || "", bundle.errorCode ? `ошибка: ${bundle.errorCode}` : ""].filter(Boolean).join("\n");
        item.iconPath = new vscode.ThemeIcon(bundle.enabled ? "package" : "circle-slash");
        item.contextValue = "dshBundle";
        item.dshBundle = bundle;
        return item;
    }

    async toggleBundle(item) {
        const bundle = item && item.dshBundle;
        if (!bundle || typeof bundle.name !== "string") return;
        if (bundle.readOnlyReason) {
            void vscode.window.showWarningMessage(`DSH: плагин ${bundle.name} только для чтения: ${bundle.readOnlyReason}`);
            return;
        }
        if (bundle.errorCode) {
            void vscode.window.showErrorMessage(`DSH: плагин ${bundle.name} с ошибкой загрузки (${bundle.errorCode}) не переключается`);
            return;
        }
        const enabled = !bundle.enabled;
        try {
            await dshRpc("pluginManager/setBundleEnabled", { name: bundle.name, enabled });
            await this.refresh(true);
            vscode.window.setStatusBarMessage(`DSH: ${bundle.name} — ${enabled ? "включён" : "выключен"}`, 5000);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`DSH: не удалось переключить плагин ${bundle.name}: ${message}`);
        }
    }

    groupItem(label, description, bundles) {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        item.description = description;
        item.iconPath = new vscode.ThemeIcon("layers");
        item.dshBundleGroup = bundles;
        return item;
    }

    async getChildren(element) {
        if (!element) {
            await this.load();
            if (this.error) {
                const item = new vscode.TreeItem("Не удалось загрузить плагины DSH — нажмите для повтора", vscode.TreeItemCollapsibleState.None);
                item.description = this.error;
                item.tooltip = this.error;
                item.iconPath = new vscode.ThemeIcon("warning");
                item.command = { command: "stratum.dshPlugins.refresh", title: "DSH Plugins: Refresh" };
                return [item];
            }
            const items = [];
            if (this.inventory) {
                const presets = Array.isArray(this.inventory.agentPresets) ? this.inventory.agentPresets.length : 0;
                items.push(infoItem("Загрузчик DSH", `${this.inventory.entries.length} плагинов · ${presets} пресетов`, "Снимок pluginInventory/list."));
            }
            if (!this.bundles.length) {
                items.push(infoItem("Плагины не найдены", "", "pluginManager/listBundles вернул пустой список."));
                return items;
            }
            const installed = this.bundles.filter((bundle) => bundle.installed === true);
            const builtin = this.bundles.filter((bundle) => bundle.installed !== true);
            if (installed.length) items.push(this.groupItem(`Установленные плагины (${installed.length})`, "ставились в профиль", installed));
            if (builtin.length) items.push(this.groupItem(`Встроенные компоненты (${builtin.length})`, "входят в DSH/бандлы", builtin));
            return items;
        }
        if (element.dshBundleGroup) {
            return element.dshBundleGroup
                .slice()
                .sort((left, right) => Number(right.enabled) - Number(left.enabled) || String(left.name).localeCompare(String(right.name)))
                .map((bundle) => this.bundleItem(bundle));
        }
        if (element.dshBundle) {
            const bundle = element.dshBundle;
            const items = [];
            if (bundle.description) items.push(infoItem("Описание", String(bundle.description), String(bundle.description)));
            items.push(infoItem("Пакет", bundle.name, bundle.name));
            if (bundle.version) items.push(infoItem("Версия", String(bundle.version), String(bundle.version)));
            const state = [
                bundle.enabled ? "включён" : "выключен",
                bundle.installed ? "установлен" : "встроен",
                bundle.optional ? "опциональный" : "обязательный",
                bundle.removable ? "удаляемый" : "несъёмный",
            ];
            items.push(infoItem("Статус", state.join(" · "), state.join(" · ")));
            if (bundle.errorCode) items.push(infoItem("Ошибка", String(bundle.errorCode), String(bundle.errorCode)));
            if (bundle.readOnlyReason) items.push(infoItem("Только чтение", String(bundle.readOnlyReason), String(bundle.readOnlyReason)));
            const manage = infoItem("Управление плагинами", "открыть DSH: Manage Runtime plugins", "Открывает штатную панель HarcoChen; в боковом дереве можно включать/выключать бандл иконкой справа.");
            manage.iconPath = new vscode.ThemeIcon("gear");
            manage.command = { command: "dsh.managePlugins", title: "Manage Runtime plugins" };
            items.push(manage);
            return items;
        }
        return [];
    }

    getTreeItem(element) {
        return element;
    }
}

function userExtensions() {
    const appRoot = String(vscode.env.appRoot || "").replace(/\/+$/, "");
    return vscode.extensions.all.filter((ext) => {
        const extensionPath = String(ext.extensionPath || "");
        if (appRoot && extensionPath.startsWith(`${appRoot}/extensions/`)) return false;
        const id = String(ext.id || "");
        if (!id || id.startsWith("vscode.")) return false;
        return true;
    }).sort((left, right) => {
        const leftPkg = left.packageJSON || {};
        const rightPkg = right.packageJSON || {};
        return String(resolvePackageString(left, leftPkg.displayName) || left.id).localeCompare(String(resolvePackageString(right, rightPkg.displayName) || right.id));
    });
}

function resolvePackageString(ext, value) {
    if (typeof value !== "string") return "";
    const match = /^%(.+)%$/.exec(value);
    if (!match) return value;
    try {
        const nls = JSON.parse(fs.readFileSync(path.join(ext.extensionPath || "", "package.nls.json"), "utf8"));
        if (typeof nls[match[1]] === "string") return nls[match[1]];
    } catch {
        // fall through to the raw key
    }
    return match[1];
}

class ExtensionsProvider {
    constructor() {
        this._emitter = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._emitter.event;
    }

    refresh() {
        this._emitter.fire();
    }

    extensionItem(ext) {
        const pkg = ext.packageJSON || {};
        const id = String(ext.id || "");
        const label = resolvePackageString(ext, pkg.displayName) || id;
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        const description = pkg.version ? `v${pkg.version}` : "";
        const descriptionText = resolvePackageString(ext, pkg.description);
        item.description = description;
        item.tooltip = [id, descriptionText].filter(Boolean).join("\n");
        item.iconPath = new vscode.ThemeIcon(id === "harcochen.dsh-vsc-integration" ? "comment-discussion" : id === "stratum.dsh-sessions" ? "list-tree" : "extensions");
        item.contextValue = "dshExtension";
        item.dshExtension = { id, ext, pkg };
        return item;
    }

    async getChildren(element) {
        if (!element) {
            const extensions = userExtensions();
            const items = extensions.map((ext) => this.extensionItem(ext));
            const portal = infoItem("Раздел «VS Code» на портале", "core.offlinenet.io/vscode.html", "Все доработки, зачем и как пользоваться");
            portal.iconPath = new vscode.ThemeIcon("globe");
            portal.command = { command: "stratum.vscode.openPortal", title: "Открыть раздел VS Code на портале" };
            items.push(portal);
            return items;
        }
        if (element.dshExtension) {
            const { id, ext, pkg } = element.dshExtension;
            const items = [];
            const extensionDescription = resolvePackageString(ext, pkg.description);
            if (extensionDescription) items.push(infoItem("Что делает", extensionDescription, extensionDescription));
            const notes = EXTENSION_NOTES[id];
            if (notes) {
                items.push(infoItem("Зачем", notes.why, notes.why));
                items.push(infoItem("Как пользоваться", notes.how, notes.how));
            }
            items.push(infoItem("Версия", `${pkg.version || "?"} · ${pkg.publisher || id.split(".")[0]}`, `${id}`));
            const open = infoItem("Открыть карточку расширения", id, "Открыть стандартную страницу расширения в VS Code");
            open.iconPath = new vscode.ThemeIcon("info");
            open.command = { command: "stratum.vscodeExtensions.open", title: "Открыть расширение", arguments: [id] };
            items.push(open);
            const settings = infoItem("Настройки расширения", "открыть фильтр @ext:" + id, "Открыть настройки именно этого расширения");
            settings.iconPath = new vscode.ThemeIcon("gear");
            settings.command = { command: "stratum.vscodeExtensions.settings", title: "Настройки расширения", arguments: [id] };
            items.push(settings);
            return items;
        }
        return [];
    }

    getTreeItem(element) {
        return element;
    }
}

function activate(context) {
    const provider = new SessionsProvider();
    const treeView = vscode.window.createTreeView(VIEW_ID, { treeDataProvider: provider, showCollapseAll: true });
    context.subscriptions.push(treeView);
    context.subscriptions.push(provider);
    let suppressToggleUntil = 0;
    const pluginsProvider = new PluginsProvider();

    async function setShowArchived(checked) {
        const next = checked === true;
        if (provider.showArchived === next) {
            provider.fire();
            return;
        }
        provider.setShowArchived(next);
        try {
            await vscode.workspace.getConfiguration("stratum.dshSessions").update("showArchived", next, vscode.ConfigurationTarget.Global);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`DSH Sessions: не удалось сохранить фильтр: ${message}`);
        }
    }

    if (treeView.onDidChangeVisibility) {
        context.subscriptions.push(treeView.onDidChangeVisibility((event) => {
            if (event.visible) void provider.refresh();
        }));
    }
    if (treeView.onDidChangeCheckboxState) {
        context.subscriptions.push(treeView.onDidChangeCheckboxState((event) => {
            suppressToggleUntil = Date.now() + 400;
            for (const [item, state] of event.items) {
                if (item && item.id === TOGGLE_ITEM_ID) {
                    void setShowArchived(state === vscode.TreeItemCheckboxState.Checked);
                }
            }
        }));
    }

    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshSessions.refresh", () => {
        void provider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand(TOGGLE_COMMAND, async () => {
        // Клик по подписи/иконке в заголовке. Если это был клик по чекбоксу,
        // событие onDidChangeCheckboxState уже применило состояние — не дёргаем дважды.
        if (Date.now() < suppressToggleUntil) return;
        await setShowArchived(!provider.showArchived);
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshSessions.openSession", async (sessionId) => {
        if (typeof sessionId !== "string" || !sessionId) return;
        try {
            await vscode.commands.executeCommand("dsh.switchSession", sessionId);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`DSH: не удалось открыть сессию: ${message}`);
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshSessions.openAttachments", async () => {
        const folders = vscode.workspace.workspaceFolders || [];
        const folder = folders.find((candidate) => candidate.uri.scheme === "file" && fs.existsSync(path.join(candidate.uri.fsPath, ATTACHMENTS_DIR)));
        if (!folder) {
            void vscode.window.showWarningMessage("DSH: папка .dsh-attachments ещё не создана — дождитесь синхронизации");
            return;
        }
        const dir = path.join(folder.uri.fsPath, ATTACHMENTS_DIR);
        const readme = path.join(dir, "README.md");
        try { await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(fs.existsSync(readme) ? readme : dir)); } catch {}
        try { await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(dir)); } catch {}
    }));

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration("dsh.serverUrl") || event.affectsConfiguration("dsh.serverToken")) {
            provider.loadedAt = 0;
            void provider.refresh();
            void pluginsProvider.refresh();
        }
        if (event.affectsConfiguration("stratum.dshSessions.showArchived")) {
            const next = vscode.workspace.getConfiguration("stratum.dshSessions").get("showArchived", false) === true;
            if (provider.showArchived !== next) provider.setShowArchived(next);
        }
        if (event.affectsConfiguration("stratum.dshSessions.showSubagents")) {
            const next = vscode.workspace.getConfiguration("stratum.dshSessions").get("showSubagents", false) === true;
            if (provider.showSubagents !== next) provider.setShowSubagents(next);
        }
    }));

    const pluginsView = vscode.window.createTreeView(PLUGINS_VIEW_ID, { treeDataProvider: pluginsProvider, showCollapseAll: true });
    context.subscriptions.push(pluginsView);
    if (pluginsView.onDidChangeVisibility) {
        context.subscriptions.push(pluginsView.onDidChangeVisibility((event) => {
            if (event.visible) void pluginsProvider.refresh();
        }));
    }
    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshPlugins.refresh", () => {
        void pluginsProvider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshPlugins.openManager", async () => {
        try {
            await vscode.commands.executeCommand("dsh.managePlugins");
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`DSH: не удалось открыть управление плагинами: ${message}`);
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.dshPlugins.toggleBundle", async (item) => {
        await pluginsProvider.toggleBundle(item);
    }));

    const extensionsProvider = new ExtensionsProvider();
    const extensionsView = vscode.window.createTreeView(EXTENSIONS_VIEW_ID, { treeDataProvider: extensionsProvider, showCollapseAll: true });
    context.subscriptions.push(extensionsView);
    context.subscriptions.push(vscode.commands.registerCommand("stratum.vscodeExtensions.refresh", () => {
        extensionsProvider.refresh();
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.vscodeExtensions.open", async (id) => {
        if (typeof id !== "string" || !id) return;
        try {
            await vscode.commands.executeCommand("workbench.extensions.action.showExtensionsWithIds", [id]);
        } catch {
            try {
                await vscode.commands.executeCommand("workbench.action.openSettings", `@ext:${id}`);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                void vscode.window.showErrorMessage(`VS Code: не удалось открыть расширение: ${message}`);
            }
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.vscodeExtensions.settings", async (id) => {
        if (typeof id !== "string" || !id) return;
        try {
            await vscode.commands.executeCommand("workbench.action.openSettings", `@ext:${id}`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`VS Code: не удалось открыть настройки: ${message}`);
        }
    }));
    context.subscriptions.push(vscode.commands.registerCommand("stratum.vscode.openPortal", async () => {
        try {
            await vscode.env.openExternal(vscode.Uri.parse(PORTAL_VSCODE_URL));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            void vscode.window.showErrorMessage(`Портал: ${message}`);
        }
    }));
    if (vscode.extensions.onDidChange) {
        context.subscriptions.push(vscode.extensions.onDidChange(() => extensionsProvider.refresh()));
    }

    const timer = setInterval(() => {
        void provider.refresh();
        void pluginsProvider.refresh();
    }, REFRESH_INTERVAL_MS);
    context.subscriptions.push(new vscode.Disposable(() => clearInterval(timer)));

    void provider.load();
    void pluginsProvider.load();
}

function deactivate() {}

module.exports = { activate, deactivate };

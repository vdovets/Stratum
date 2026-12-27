window.__ModuleLoader__.load({
	id: "@stratum/spiral-dispatcher",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_dom = require("react-dom");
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
		const STEWARD_ENTRY_ID = "spiral-dispatcher";
		// src/client/locales.ts
		/** 简体中文（内置回退字典）。 */
		const zh$1 = {
			"card.title": "会话管理",
			"card.desc": "历史文件 · 健康检查",
			"card.enabled": "启用会话管理",
			"card.enabled.desc": "关闭后不注册任何接口，侧边栏入口整体消失。",
			"card.history": "会话历史文件",
			"card.history.desc": "归档浏览与清理（养老院）。关闭后不注册历史接口、不渲染该页签。",
			"card.health": "健康检查",
			"card.health.desc": "体检 → 处方 → 出院。关闭后不注册体检接口、不渲染该页签。",
			"card.directDelete": "直接删除入口",
			"card.directDelete.desc": "开启后搜索面板结果行出现「删除」按钮（两步确认，与管理端同款链路）。默认关闭。",
			"menu.deleteSession": "删除会话",
			"menu.deleteSession.confirm": "确认删除",
			"card.readonly": "当前会话无法修改设置（只读挂载）。",
			"card.unavailable": "设置服务不可用，无法读取配置。",
			"family.title": "起子插件设置",
			"panel.title": "会话管理",
			"panel.tab.history": "养老院",
			"panel.tab.health": "体检",
			"panel.tab.cleanup": "清理",
			"panel.tab.sessions": "会话",
			"panel.tab.manage": "管理",
			"panel.close": "关闭",
			"panel.settings": "设置",
			"panel.settings.hint": "设置 → 插件 → dsh-manage-session",
			"panel.untitled": "（无标题）",
			"history.loading": "正在读取归档列表…",
			"history.empty": "归档集合为空。",
			"history.edit": "编辑",
			"history.done": "完成",
			"history.selectAll": "全选",
			"history.unselectAll": "取消全选",
			"history.unarchive": "取消归档状态 ({n})",
			"history.unarchiving": "取消归档中…",
			"history.purge": "清理归档文件 ({n}) · 释放 {size}",
			"history.purging": "清理中…",
			"history.editingHint": "编辑模式：勾选会话后二选一 ——「取消归档状态」只把它从官方归档数组移除（可逆，重启后回到侧边栏）；「清理归档文件」真删磁盘上的转录与投影缓存（不可逆）。",
			"history.restartHint": "已从归档数组移除 {removed} 个 id（剩余 {remaining}）。请**立刻重启 DSH**：宿主退出前任何归档或工作区改动都会把整份内存快照写回文件，这次操作会被还原。",
			"history.pendingRestart": "宿主内存里仍有 {n} 个归档未失效：列表已按存储文件显示（这些已不在），但它们对应的会话在重启 DSH 前仍被侧边栏隐藏。",
			"history.count": "共 {n} 条 · 占 {size}",
			"history.size": "转录 {t} · 缓存 {c}",
			"history.sizeUnknown": "磁盘上无实体",
			"history.source.registry": "来源：宿主归档注册表",
			"history.source.storage-file": "来源：存储文件",
			"history.source.none": "两处都读不到归档集合",
			"history.confirmUnarchive": "确认取消这 {n} 个会话的归档状态？\n\n{summary}\n\n只改归档数组（自动备份），磁盘文件不动。重启 DSH 后这些会话回到原工作区。",
			"history.confirmPurge": "确认清理这 {n} 个归档会话的磁盘文件？\n\n{summary}\n\n合计释放约 {size}。\n将删除：转录目录（含旧格式副本）、逐条投影缓存，并从归档数组与工作区成员表中移除。\n\n**此操作不可逆，会话将无法恢复。**",
			"history.purgeResult": "已清理 {purged} 个归档会话，释放 {size}。请重启 DSH 使其彻底消失。",
			"history.purgePartial": "已清理 {purged} 个，释放 {size}；{failed} 个失败（见下方明细）。",
			"history.purgeFailures": "失败明细",
			"health.scan": "开始体检",
			"health.scanning": "体检中…",
			"health.progress": "{done}/{total} · 已用 {sec}s",
			"health.empty": "未发现异常会话。",
			"health.clean": "全部检查通过。",
			"health.level.ok": "正常",
			"health.level.warn": "注意",
			"health.level.skipped": "未检查",
			"health.level.fail": "异常",
			"health.priority.high": "优先",
			"health.gate.generation": "代次产物",
			"health.gate.log-integrity": "日志完整性",
			"health.gate.projection-cache": "投影缓存",
			"health.gate.lossless-json": "无损 JSON",
			"health.gate.cold-read": "可接续性",
			"health.gate.source-kind": "插件署名",
			"health.attribution": "归属",
			"health.field": "字段",
			"health.unknownOwner": "归属未知",
			"health.phase.checkup": "① 体检",
			"health.phase.prescribe": "② 处方",
			"health.phase.discharge": "③ 出院",
			"health.repair": "执行可逆处置",
			"health.repairing": "处置中…",
			"health.sourceMigrate": "转换旧署名",
			"health.sourceMigrating": "转换中…",
			"health.sourceMigrated": "已转换 {n} 行旧署名（备份：{backup}）",
			"health.sourceMigrateNone": "没有需要转换的旧署名行",
			"health.sourceMigrateFail": "转换失败：{error}",
			"health.before": "处置前",
			"health.after": "处置后",
			"health.quarantined": "已隔离投影缓存记录（重启 DSH 后重折叠）",
			"health.commands": "可执行命令",
			"health.copy": "复制",
			"health.copied": "已复制",
			"health.detail": "查看详情",
			"health.back": "返回列表",
			"health.cache.hint": "结果来自缓存 · {ago}",
			"health.cache.refresh": "刷新",
			"health.cache.corpusChanged": "语料已变化（{was} → {now}），建议刷新",
			"health.ago.justNow": "刚刚",
			"health.ago.minutes": "{n} 分钟前",
			"health.ago.hours": "{n} 小时前",
			"health.ago.days": "{n} 天前",
			"card.columns": "每行会话数",
			"card.columns.desc": "1 列用大卡显示：标题更大，信息与动作常显。",
			"card.columns.value": "{n} 列",
			"card.saveFailed": "写入未生效：宿主拒绝了这次修改（已回滚）。"
		};
		/**
		* Todas las locales / 全部语言，按 locale 服务消费的形态组合。
		* 单次注册即可激活全部 10 种语言（zh/en 为宿主内置，其余走同一 map 重载）。
		*/
		const dictionaries$1 = {
			zh: zh$1,
			en: {
				"card.title": "Dispatcher",
				"card.desc": "History files · Health check",
				"card.enabled": "Enable Session Manager",
				"card.enabled.desc": "When off, no API is registered and the sidebar entry disappears.",
				"card.history": "Session history files",
				"card.history.desc": "Archive browsing and cleanup (Retirement Home). When off, history routes and the tab are gone.",
				"card.health": "Health check",
				"card.health.desc": "Checkup → Prescription → Discharge. When off, health routes and the tab are gone.",
				"card.directDelete": "Direct delete entry",
				"card.directDelete.desc": "When on, result rows in the search panel get a Delete button (two-step confirm, same pipeline as the manage view). Off by default.",
				"menu.deleteSession": "Delete session",
				"menu.deleteSession.confirm": "Confirm delete",
				"card.readonly": "This session cannot edit settings (read-only mount).",
				"card.unavailable": "Settings service unavailable; configuration cannot be read.",
				"family.title": "Screwdriver plugin settings",
				"panel.title": "Dispatcher",
				"panel.tab.dispatch": "Queue",
				"panel.tab.history": "Retirement Home",
				"panel.tab.health": "Checkup",
				"panel.tab.cleanup": "Cleanup",
				"panel.tab.sessions": "Sessions",
				"panel.tab.manage": "Queue and sessions",
				"panel.close": "Close",
				"panel.settings": "Settings",
				"panel.settings.hint": "Settings → Plugins → dsh-manage-session",
				"panel.untitled": "(untitled)",
				"history.loading": "Loading archived sessions…",
				"history.empty": "The archive set is empty.",
				"history.edit": "Edit",
				"history.done": "Done",
				"history.selectAll": "Select all",
				"history.unselectAll": "Clear selection",
				"history.unarchive": "Unarchive state ({n})",
				"history.unarchiving": "Unarchiving…",
				"history.purge": "Purge archive files ({n}) · free {size}",
				"history.purging": "Purging…",
				"history.editingHint": "Edit mode: tick sessions, then pick one — \"Unarchive state\" only removes them from the official archive array (reversible; they return to the sidebar after a restart); \"Purge archive files\" really deletes the transcript and projection cache from disk (irreversible).",
				"history.restartHint": "Removed {removed} id(s) from the archive array ({remaining} left). **Restart DSH now**: until the host exits, any archive or workspace change rewrites the whole in-memory snapshot back to the file and undoes this.",
				"history.pendingRestart": "{n} archived id(s) are still live in host memory: the list follows the storage file (they are already gone), but their sessions stay hidden from the sidebar until DSH restarts.",
				"history.count": "{n} total · {size} on disk",
				"history.size": "transcript {t} · cache {c}",
				"history.sizeUnknown": "no on-disk entity",
				"history.source.registry": "Source: host archive registry",
				"history.source.storage-file": "Source: storage file",
				"history.source.none": "The archive set is unreadable from both sources",
				"history.confirmUnarchive": "Unarchive these {n} session(s)?\n\n{summary}\n\nOnly the archive array is edited (auto backup); nothing on disk is touched. After a DSH restart these sessions return to their workspaces.",
				"history.confirmPurge": "Purge the on-disk files of these {n} archived session(s)?\n\n{summary}\n\nAbout {size} will be freed.\nThis deletes: the transcript directory (including older-format copies) and the per-session projection cache, and removes them from the archive array and the workspace membership tables.\n\n**This cannot be undone — the sessions will be unrecoverable.**",
				"history.purgeResult": "Purged {purged} archived session(s), freed {size}. Restart DSH to make them disappear completely.",
				"history.purgePartial": "Purged {purged}, freed {size}; {failed} failed (see details below).",
				"history.purgeFailures": "Failure details",
				"health.scan": "Run checkup",
				"health.scanning": "Running…",
				"health.progress": "{done}/{total} · {sec}s elapsed",
				"health.empty": "No problem session found.",
				"health.clean": "All checks passed.",
				"health.level.ok": "ok",
				"health.level.warn": "warn",
				"health.level.skipped": "Not checked",
				"health.level.fail": "fail",
				"health.priority.high": "Priority",
				"health.gate.generation": "Generation artifact",
				"health.gate.log-integrity": "Log integrity",
				"health.gate.projection-cache": "Projection cache",
				"health.gate.lossless-json": "Lossless JSON",
				"health.gate.cold-read": "Continuability",
				"health.gate.source-kind": "Plugin signature",
				"health.attribution": "Owner",
				"health.field": "Field",
				"health.unknownOwner": "owner unknown",
				"health.phase.checkup": "1) Checkup",
				"health.phase.prescribe": "2) Prescription",
				"health.phase.discharge": "3) Discharge",
				"health.repair": "Apply reversible repair",
				"health.repairing": "Repairing…",
				"health.sourceMigrate": "Migrate legacy signatures",
				"health.sourceMigrating": "Migrating…",
				"health.sourceMigrated": "Migrated {n} legacy signature rows (backup: {backup})",
				"health.sourceMigrateNone": "No legacy signature rows to migrate",
				"health.sourceMigrateFail": "Migration failed: {error}",
				"health.before": "Before",
				"health.after": "After",
				"health.quarantined": "Projection cache quarantined (refolds after a DSH restart)",
				"health.commands": "Commands",
				"health.copy": "Copy",
				"health.copied": "Copied",
				"health.detail": "Details",
				"health.back": "Back",
				"health.cache.hint": "Cached result · {ago}",
				"health.cache.refresh": "Refresh",
				"health.cache.corpusChanged": "Corpus changed ({was} → {now}); refresh recommended",
				"health.ago.justNow": "just now",
				"health.ago.minutes": "{n} min ago",
				"health.ago.hours": "{n} h ago",
				"health.ago.days": "{n} d ago",
				"card.columns": "Sessions per row",
				"card.columns.desc": "1 column uses the large-card layout: bigger title, meta and actions always visible.",
				"card.columns.value": "{n} columns",
				"card.saveFailed": "Not saved: the host rejected this change (rolled back)."
			},
			ja: {
				"card.title": "セッションマネージャー",
				"card.desc": "履歴ファイル · ヘルスチェック",
				"card.enabled": "セッションマネージャーを有効化",
				"card.enabled.desc": "オフにすると API を一切登録せず、サイドバーの入口も消えます。",
				"card.history": "セッション履歴ファイル",
				"card.history.desc": "アーカイブの閲覧とクリーンアップ（老人ホーム）。オフにすると履歴 API を登録せず、このタブも描画しません。",
				"card.health": "ヘルスチェック",
				"card.health.desc": "健診 → 処方 → 退院。オフにすると健診 API を登録せず、このタブも描画しません。",
				"card.directDelete": "直接削除の入口",
				"card.directDelete.desc": "オンにすると検索パネルの結果行に「削除」ボタンが表示されます（二段階確認、管理画面と同じ経路）。デフォルトはオフ。",
				"menu.deleteSession": "セッションを削除",
				"menu.deleteSession.confirm": "削除を確認",
				"card.readonly": "このセッションでは設定を変更できません（読み取り専用マウント）。",
				"card.unavailable": "設定サービスが利用できず、構成を読み取れません。",
				"family.title": "スクリュードライバー プラグイン設定",
				"panel.title": "セッションマネージャー",
				"panel.tab.history": "老人ホーム",
				"panel.tab.health": "健診",
				"panel.close": "閉じる",
				"panel.settings": "設定",
				"panel.settings.hint": "設定 → プラグイン → dsh-manage-session",
				"panel.untitled": "（無題）",
				"history.loading": "アーカイブ一覧を読み込んでいます…",
				"history.empty": "アーカイブ集合は空です。",
				"history.edit": "編集",
				"history.done": "完了",
				"history.selectAll": "すべて選択",
				"history.unselectAll": "全選択を解除",
				"history.unarchive": "アーカイブ状態を解除 ({n})",
				"history.unarchiving": "アーカイブ解除中…",
				"history.purge": "アーカイブファイルを消去 ({n}) · {size} 解放",
				"history.purging": "消去中…",
				"history.editingHint": "編集モード：セッションにチェックを入れ、二者択一 ——「アーカイブ状態を解除」は公式アーカイブ配列から除去するだけ（可逆、再起動後サイドバーに戻る）；「アーカイブファイルを消去」はディスク上のトランスクリプトと投影キャッシュを実削除します（不可逆）。",
				"history.restartHint": "アーカイブ配列から {removed} 件の id を除去しました（残り {remaining}）。**今すぐ DSH を再起動**：ホスト終了前にアーカイブやワークスペースへの変更があると、メモリ全体のスナップショットがファイルへ書き戻され、この操作が巻き戻ります。",
				"history.pendingRestart": "ホストのメモリ内にはまだ {n} 件のアーカイブが無効化されていません：一覧はストレージファイルに従って表示されます（これらは既に存在しない）が、対応するセッションは DSH を再起動するまでサイドバーに隠れたままです。",
				"history.count": "全 {n} 件 · 占有 {size}",
				"history.size": "トランスクリプト {t} · キャッシュ {c}",
				"history.sizeUnknown": "ディスク上に実体なし",
				"history.source.registry": "取得元：ホストのアーカイブレジストリ",
				"history.source.storage-file": "取得元：ストレージファイル",
				"history.source.none": "どちらのソースからもアーカイブ集合を読めません",
				"history.confirmUnarchive": "これら {n} 件のセッションのアーカイブ状態を解除しますか？\n\n{summary}\n\nアーカイブ配列のみを編集します（自動バックアップ）、ディスク上のファイルは動きません。DSH 再起動後、これらのセッションは元のワークスペースに戻ります。",
				"history.confirmPurge": "これら {n} 件のアーカイブ済みセッションのディスク上のファイルを消去しますか？\n\n{summary}\n\n合計約 {size} を解放します。\n削除対象：トランスクリプトディレクトリ（旧形式のコピーを含む）、個別の投影キャッシュ、およびアーカイブ配列とワークスペースメンバーテーブルからの除去。\n\n**この操作は不可逆で、セッションは復元できません。**",
				"history.purgeResult": "{purged} 件のアーカイブ済みセッションを消去し、{size} を解放しました。完全に消失させるには DSH を再起動してください。",
				"history.purgePartial": "{purged} 件を消去し、{size} を解放；{failed} 件が失敗（以下の明細参照）。",
				"history.purgeFailures": "失敗の明細",
				"health.scan": "健診を開始",
				"health.scanning": "健診中…",
				"health.progress": "{done}/{total} · 経過 {sec}s",
				"health.empty": "異常なセッションは見つかりませんでした。",
				"health.clean": "すべてのチェックに合格しました。",
				"health.level.ok": "正常",
				"health.level.warn": "注意",
				"health.level.skipped": "未チェック",
				"health.level.fail": "異常",
				"health.priority.high": "優先",
				"health.gate.generation": "世代アーティファクト",
				"health.gate.log-integrity": "ログ完全性",
				"health.gate.projection-cache": "投影キャッシュ",
				"health.gate.lossless-json": "可逆 JSON",
				"health.gate.cold-read": "継続可能性",
				"health.gate.source-kind": "プラグイン署名",
				"health.attribution": "帰属",
				"health.field": "フィールド",
				"health.unknownOwner": "帰属不明",
				"health.phase.checkup": "① 健診",
				"health.phase.prescribe": "② 処方",
				"health.phase.discharge": "③ 退院",
				"health.repair": "可逆的な処置を実行",
				"health.repairing": "処置中…",
				"health.sourceMigrate": "旧署名を変換",
				"health.sourceMigrating": "変換中…",
				"health.sourceMigrated": "{n} 行の旧署名を変換しました（バックアップ：{backup}）",
				"health.sourceMigrateNone": "変換すべき旧署名行はありません",
				"health.sourceMigrateFail": "変換に失敗：{error}",
				"health.before": "処置前",
				"health.after": "処置後",
				"health.quarantined": "投影キャッシュのレコードを隔離しました（DSH 再起動後に再折り畳み）",
				"health.commands": "実行可能なコマンド",
				"health.copy": "コピー",
				"health.copied": "コピーしました",
				"health.detail": "詳細を見る",
				"health.back": "一覧に戻る",
				"health.cache.hint": "結果はキャッシュ由来 · {ago}",
				"health.cache.refresh": "更新",
				"health.cache.corpusChanged": "コーパスが変化（{was} → {now}）、更新を推奨",
				"health.ago.justNow": "たった今",
				"health.ago.minutes": "{n} 分前",
				"health.ago.hours": "{n} 時間前",
				"health.ago.days": "{n} 日前",
				"card.columns": "1 行あたりのセッション数",
				"card.columns.desc": "1 列は大きいカード表示：タイトル拡大、情報と操作を常時表示。",
				"card.columns.value": "{n} 列",
				"card.saveFailed": "保存できませんでした：ホストが変更を拒否しました（元に戻しました）。"
			},
			ko: {
				"card.title": "세션 매니저",
				"card.desc": "기록 파일 · 건강 점검",
				"card.enabled": "세션 매니저 활성화",
				"card.enabled.desc": "끄면 어떤 API도 등록하지 않고 사이드바 항목이 통째로 사라집니다.",
				"card.history": "세션 기록 파일",
				"card.history.desc": "아카이브 탐색 및 정리(요양소). 끄면 기록 API를 등록하지 않고 이 탭을 렌더링하지 않습니다.",
				"card.health": "건강 점검",
				"card.health.desc": "진료 → 처방 → 퇴원. 끄면 진료 API를 등록하지 않고 이 탭을 렌더링하지 않습니다.",
				"card.directDelete": "직접 삭제 입구",
				"card.directDelete.desc": "켜면 검색 패널 결과 행에 「삭제」 버튼이 표시됩니다(2단계 확인, 관리 화면과 동일한 경로). 기본은 끄기.",
				"menu.deleteSession": "세션 삭제",
				"menu.deleteSession.confirm": "삭제 확인",
				"card.readonly": "이 세션에서는 설정을 수정할 수 없습니다(읽기 전용 마운트).",
				"card.unavailable": "설정 서비스를 사용할 수 없어 구성을 읽을 수 없습니다.",
				"family.title": "스크루드라이버 플러그인 설정",
				"panel.title": "세션 매니저",
				"panel.tab.history": "요양소",
				"panel.tab.health": "진료",
				"panel.close": "닫기",
				"panel.settings": "설정",
				"panel.settings.hint": "설정 → 플러그인 → dsh-manage-session",
				"panel.untitled": "(제목 없음)",
				"history.loading": "아카이브 목록을 읽는 중…",
				"history.empty": "아카이브 집합이 비어 있습니다.",
				"history.edit": "편집",
				"history.done": "완료",
				"history.selectAll": "전체 선택",
				"history.unselectAll": "전체 선택 해제",
				"history.unarchive": "아카이브 상태 해제 ({n})",
				"history.unarchiving": "아카이브 해제 중…",
				"history.purge": "아카이브 파일 정리 ({n}) · {size} 확보",
				"history.purging": "정리 중…",
				"history.editingHint": "편집 모드: 세션을 체크한 뒤 둘 중 하나 —— 「아카이브 상태 해제」는 공식 아카이브 배열에서만 제거(되돌릴 수 있음, 재시작 후 사이드바로 복귀); 「아카이브 파일 정리」는 디스크의 전사본과 투영 캐시를 실제 삭제(되돌릴 수 없음).",
				"history.restartHint": "아카이브 배열에서 id {removed}개를 제거했습니다(남은 {remaining}). **지금 즉시 DSH를 재시작**: 호스트 종료 전 아카이브나 워크스페이스 변경이 있으면 메모리 전체 스냅샷이 파일로 다시 쓰여 이 작업이 되돌려집니다.",
				"history.pendingRestart": "호스트 메모리에 아직 {n}개 아카이브가 유효합니다: 목록은 저장 파일을 따라 표시(이제 없음)하지만, 해당 세션은 DSH 재시작 전까지 사이드바에 숨겨진 채로 남아 있습니다.",
				"history.count": "총 {n}건 · {size} 점유",
				"history.size": "전사본 {t} · 캐시 {c}",
				"history.sizeUnknown": "디스크에 실체 없음",
				"history.source.registry": "출처: 호스트 아카이브 등록부",
				"history.source.storage-file": "출처: 저장 파일",
				"history.source.none": "두 소스 모두에서 아카이브 집합을 읽을 수 없음",
				"history.confirmUnarchive": "이 {n}개 세션의 아카이브 상태를 해제하시겠습니까?\n\n{summary}\n\n아카이브 배열만 편집(자동 백업)하고 디스크 파일은 건드리지 않습니다. DSH 재시작 후 이 세션들은 원래 워크스페이스로 돌아갑니다.",
				"history.confirmPurge": "이 {n}개 아카이브된 세션의 디스크 파일을 정리하시겠습니까?\n\n{summary}\n\n총 약 {size}를 확보합니다.\n삭제 대상: 전사본 디렉터리(구형식 사본 포함)와 건별 투영 캐시, 그리고 아카이브 배열 및 워크스페이스 구성원 표에서 제거.\n\n**이 작업은 되돌릴 수 없으며 세션은 복원되지 않습니다.**",
				"history.purgeResult": "아카이브된 세션 {purged}개를 정리하고 {size}를 확보했습니다. 완전히 사라지게 하려면 DSH를 재시작하세요.",
				"history.purgePartial": "{purged}개 정리, {size} 확보; {failed}개 실패(아래 명세 참조).",
				"history.purgeFailures": "실패 명세",
				"health.scan": "진료 시작",
				"health.scanning": "진료 중…",
				"health.progress": "{done}/{total} · {sec}s 경과",
				"health.empty": "이상 세션을 찾지 못했습니다.",
				"health.clean": "모든 점검을 통과했습니다.",
				"health.level.ok": "정상",
				"health.level.warn": "주의",
				"health.level.skipped": "미점검",
				"health.level.fail": "이상",
				"health.priority.high": "우선",
				"health.gate.generation": "세대 산출물",
				"health.gate.log-integrity": "로그 무결성",
				"health.gate.projection-cache": "투영 캐시",
				"health.gate.lossless-json": "무손실 JSON",
				"health.gate.cold-read": "연속 가능",
				"health.gate.source-kind": "플러그인 서명",
				"health.attribution": "귀속",
				"health.field": "필드",
				"health.unknownOwner": "귀속 불명",
				"health.phase.checkup": "① 진료",
				"health.phase.prescribe": "② 처방",
				"health.phase.discharge": "③ 퇴원",
				"health.repair": "가역적 처치 실행",
				"health.repairing": "처치 중…",
				"health.sourceMigrate": "구 서명 변환",
				"health.sourceMigrating": "변환 중…",
				"health.sourceMigrated": "구 서명 {n}행을 변환했습니다(백업: {backup})",
				"health.sourceMigrateNone": "변환할 구 서명 행이 없습니다",
				"health.sourceMigrateFail": "변환 실패: {error}",
				"health.before": "처치 전",
				"health.after": "처치 후",
				"health.quarantined": "투영 캐시 기록을 격리했습니다(DSH 재시작 후 재접힘)",
				"health.commands": "실행 가능 명령",
				"health.copy": "복사",
				"health.copied": "복사됨",
				"health.detail": "상세 보기",
				"health.back": "목록으로",
				"health.cache.hint": "결과를 캐시에서 · {ago}",
				"health.cache.refresh": "새로고침",
				"health.cache.corpusChanged": "코퍼스 변경({was} → {now}), 새로고침 권장",
				"health.ago.justNow": "방금",
				"health.ago.minutes": "{n}분 전",
				"health.ago.hours": "{n}시간 전",
				"health.ago.days": "{n}일 전",
				"card.columns": "행당 세션 수",
				"card.columns.desc": "1열은 큰 카드로 표시: 제목 확대, 정보와 동작 상시 표시.",
				"card.columns.value": "{n}열",
				"card.saveFailed": "저장되지 않았습니다. 호스트가 변경을 거부했습니다(되돌렸습니다)."
			},
			fr: {
				"card.title": "Gestionnaire de sessions",
				"card.desc": "Fichiers d’historique · Contrôle de santé",
				"card.enabled": "Activer l’intendant de session",
				"card.enabled.desc": "Désactivé, aucune API n’est enregistrée et l’entrée de la barre latérale disparaît.",
				"card.history": "Fichiers d’historique de session",
				"card.history.desc": "Consultation et nettoyage des archives (Maison de retraite). Désactivé, aucune API d’historique n’est enregistrée et cet onglet n’est pas rendu.",
				"card.health": "Contrôle de santé",
				"card.health.desc": "Examen → Ordonnance → Sortie. Désactivé, aucune API de contrôle n’est enregistrée et cet onglet n’est pas rendu.",
				"card.directDelete": "Entrée de suppression directe",
				"card.directDelete.desc": "Activé, les lignes de résultat du panneau de recherche affichent un bouton Supprimer (double confirmation, même pipeline que la gestion). Désactivé par défaut.",
				"menu.deleteSession": "Supprimer la session",
				"menu.deleteSession.confirm": "Confirmer la suppression",
				"card.readonly": "Cette session ne peut pas modifier les réglages (montage en lecture seule).",
				"card.unavailable": "Service de réglages indisponible ; configuration illisible.",
				"family.title": "Réglages du plugin Screwdriver",
				"panel.title": "Gestionnaire de sessions",
				"panel.tab.history": "Maison de retraite",
				"panel.tab.health": "Examen",
				"panel.close": "Fermer",
				"panel.settings": "Réglages",
				"panel.settings.hint": "Réglages → Extensions → dsh-manage-session",
				"panel.untitled": "(sans titre)",
				"history.loading": "Lecture de la liste des archives…",
				"history.empty": "L’ensemble des archives est vide.",
				"history.edit": "Modifier",
				"history.done": "Terminé",
				"history.selectAll": "Tout sélectionner",
				"history.unselectAll": "Tout désélectionner",
				"history.unarchive": "Retirer l’état archivé ({n})",
				"history.unarchiving": "Désarchivage…",
				"history.purge": "Purger les fichiers archivés ({n}) · libérer {size}",
				"history.purging": "Purge…",
				"history.editingHint": "Mode modification : cochez des sessions puis choisissez — « Retirer l’état archivé » ne fait que les retirer du tableau officiel des archives (réversible ; elles reviennent dans la barre latérale après un redémarrage) ; « Purger les fichiers archivés » supprime réellement le transcript et le cache de projection du disque (irréversible).",
				"history.restartHint": "{removed} id retirés du tableau des archives ({remaining} restants). **Redémarrez DSH maintenant** : tant que l’hôte n’est pas fermé, toute modification des archives ou de l’espace de travail réécrit l’intégralité de l’instantané en mémoire vers le fichier et annule cette opération.",
				"history.pendingRestart": "{n} archives sont encore vivantes en mémoire de l’hôte : la liste suit le fichier de stockage (elles n’y sont plus), mais leurs sessions restent masquées de la barre latérale tant que DSH n’a pas redémarré.",
				"history.count": "{n} entrées · {size} occupés",
				"history.size": "transcript {t} · cache {c}",
				"history.sizeUnknown": "aucune entité sur le disque",
				"history.source.registry": "Source : registre d’archives de l’hôte",
				"history.source.storage-file": "Source : fichier de stockage",
				"history.source.none": "L’ensemble des archives est illisible des deux sources",
				"history.confirmUnarchive": "Retirer l’état archivé de ces {n} session(s) ?\n\n{summary}\n\nSeul le tableau des archives est modifié (sauvegarde automatique) ; rien sur le disque n’est touché. Après un redémarrage de DSH, ces sessions reviennent dans leurs espaces de travail.",
				"history.confirmPurge": "Purger les fichiers sur disque de ces {n} session(s) archivée(s) ?\n\n{summary}\n\nEnviron {size} seront libérés.\nSeront supprimés : le répertoire des transcripts (y compris les copies de format antérieur) et le cache de projection par session, puis retrait du tableau des archives et des tables de membres de l’espace de travail.\n\n**Cette opération est irréversible — les sessions seront irrécupérables.**",
				"history.purgeResult": "{purged} session(s) archivée(s) purgée(s), {size} libérés. Redémarrez DSH pour qu’elles disparaissent complètement.",
				"history.purgePartial": "{purged} purgée(s), {size} libérés ; {failed} en échec (voir le détail ci-dessous).",
				"history.purgeFailures": "Détail des échecs",
				"health.scan": "Lancer le contrôle",
				"health.scanning": "Contrôle en cours…",
				"health.progress": "{done}/{total} · {sec}s écoulés",
				"health.empty": "Aucune session problématique trouvée.",
				"health.clean": "Tous les contrôles sont passés.",
				"health.level.ok": "ok",
				"health.level.warn": "attention",
				"health.level.skipped": "Non contrôlé",
				"health.level.fail": "anomalie",
				"health.priority.high": "Priorité",
				"health.gate.generation": "Artefact de génération",
				"health.gate.log-integrity": "Intégrité des journaux",
				"health.gate.projection-cache": "Cache de projection",
				"health.gate.lossless-json": "JSON sans perte",
				"health.gate.cold-read": "Continuité",
				"health.gate.source-kind": "Signature du plugin",
				"health.attribution": "Propriétaire",
				"health.field": "Champ",
				"health.unknownOwner": "propriétaire inconnu",
				"health.phase.checkup": "1) Examen",
				"health.phase.prescribe": "2) Ordonnance",
				"health.phase.discharge": "3) Sortie",
				"health.repair": "Appliquer une réparation réversible",
				"health.repairing": "Réparation…",
				"health.sourceMigrate": "Convertir les signatures héritées",
				"health.sourceMigrating": "Conversion…",
				"health.sourceMigrated": "{n} lignes de signature héritée converties (sauvegarde : {backup})",
				"health.sourceMigrateNone": "Aucune ligne de signature héritée à convertir",
				"health.sourceMigrateFail": "Échec de la conversion : {error}",
				"health.before": "Avant",
				"health.after": "Après",
				"health.quarantined": "Enregistrement du cache de projection mis en quarantaine (replié après un redémarrage de DSH)",
				"health.commands": "Commandes exécutables",
				"health.copy": "Copier",
				"health.copied": "Copié",
				"health.detail": "Voir le détail",
				"health.back": "Retour à la liste",
				"health.cache.hint": "Résultat issu du cache · {ago}",
				"health.cache.refresh": "Rafraîchir",
				"health.cache.corpusChanged": "Corpus modifié ({was} → {now}) ; rafraîchissement conseillé",
				"health.ago.justNow": "à l’instant",
				"health.ago.minutes": "il y a {n} min",
				"health.ago.hours": "il y a {n} h",
				"health.ago.days": "il y a {n} j",
				"card.columns": "Sessions par ligne",
				"card.columns.desc": "1 colonne = grande carte : titre plus grand, infos et actions toujours visibles.",
				"card.columns.value": "{n} colonnes",
				"card.saveFailed": "Non enregistré\xA0: l’hôte a refusé cette modification (annulée)."
			},
			de: {
				"card.title": "Sitzungsmanager",
				"card.desc": "Verlaufsdateien · Health-Check",
				"card.enabled": "Sitzungsmanager aktivieren",
				"card.enabled.desc": "Wenn aus, wird keine API registriert und der Seitenleisten-Eintrag verschwindet komplett.",
				"card.history": "Sitzungsverlaufsdateien",
				"card.history.desc": "Archivansicht und Bereinigung (Altersheim). Wenn aus, werden keine Verlaufs-Routen registriert und dieser Tab nicht gerendert.",
				"card.health": "Health-Check",
				"card.health.desc": "Untersuchung → Rezept → Entlassung. Wenn aus, werden keine Check-Routen registriert und dieser Tab nicht gerendert.",
				"card.directDelete": "Direkt-Lösch-Eingang",
				"card.directDelete.desc": "Wenn aktiviert, zeigen Ergebniszeilen im Suchpanel eine Löschen-Schaltfläche (Bestätigung in zwei Schritten, gleiche Pipeline wie die Verwaltung). Standardmäßig aus.",
				"menu.deleteSession": "Sitzung löschen",
				"menu.deleteSession.confirm": "Löschen bestätigen",
				"card.readonly": "Diese Sitzung kann Einstellungen nicht ändern (schreibgeschützter Mount).",
				"card.unavailable": "Einstellungsdienst nicht verfügbar; Konfiguration kann nicht gelesen werden.",
				"family.title": "Screwdriver-Plugin-Einstellungen",
				"panel.title": "Sitzungsmanager",
				"panel.tab.history": "Altersheim",
				"panel.tab.health": "Untersuchung",
				"panel.close": "Schließen",
				"panel.settings": "Einstellungen",
				"panel.settings.hint": "Einstellungen → Plugins → dsh-manage-session",
				"panel.untitled": "(ohne Titel)",
				"history.loading": "Archivliste wird gelesen…",
				"history.empty": "Die Archivmenge ist leer.",
				"history.edit": "Bearbeiten",
				"history.done": "Fertig",
				"history.selectAll": "Alle auswählen",
				"history.unselectAll": "Auswahl aufheben",
				"history.unarchive": "Archivstatus aufheben ({n})",
				"history.unarchiving": "Aufheben des Archivstatus…",
				"history.purge": "Archivdateien löschen ({n}) · {size} freigeben",
				"history.purging": "Löschen…",
				"history.editingHint": "Bearbeitungsmodus: Sitzungen anhaken, dann eine von beiden — „Archivstatus aufheben“ entfernt sie nur aus dem offiziellen Archiv-Feld (umkehrbar; nach einem Neustart zurück in der Seitenleiste); „Archivdateien löschen“ löscht Transkript und Projektions-Cache wirklich von der Disk (unumkehrbar).",
				"history.restartHint": "{removed} id(s) aus dem Archiv-Feld entfernt ({remaining} verbleiben). **DSH jetzt neu starten**: Bevor der Host beendet wird, schreibt jede Archiv- oder Workspace-Änderung den kompletten Speicher-Snapshot zurück in die Datei und macht diese Operation zunichte.",
				"history.pendingRestart": "Im Host-Speicher sind noch {n} Archive aktiv: Die Liste folgt der Speicherdatei (sie sind dort nicht mehr), aber ihre Sitzungen bleiben bis zu einem DSH-Neustart in der Seitenleiste verborgen.",
				"history.count": "{n} Einträge · {size} belegt",
				"history.size": "Transkript {t} · Cache {c}",
				"history.sizeUnknown": "kein Objekt auf der Disk",
				"history.source.registry": "Quelle: Host-Archivregister",
				"history.source.storage-file": "Quelle: Speicherdatei",
				"history.source.none": "Die Archivmenge ist aus beiden Quellen nicht lesbar",
				"history.confirmUnarchive": "Den Archivstatus dieser {n} Sitzung(en) aufheben?\n\n{summary}\n\nNur das Archiv-Feld wird bearbeitet (automatische Sicherung); nichts auf der Disk wird angetastet. Nach einem DSH-Neustart kehren diese Sitzungen in ihre Workspaces zurück.",
				"history.confirmPurge": "Die Dateien auf der Disk dieser {n} archivierten Sitzung(en) löschen?\n\n{summary}\n\nInsgesamt werden etwa {size} freigegeben.\nGelöscht werden: das Transkript-Verzeichnis (inkl. Kopien im Altformat) und der sitzungsweite Projektions-Cache, zudem Entfernung aus dem Archiv-Feld und den Workspace-Mitgliedstabellen.\n\n**Dieser Vorgang ist unumkehrbar — die Sitzungen sind nicht wiederherstellbar.**",
				"history.purgeResult": "{purged} archivierte Sitzung(en) gelöscht, {size} freigegeben. DSH neu starten, damit sie endgültig verschwinden.",
				"history.purgePartial": "{purged} gelöscht, {size} freigegeben; {failed} fehlgeschlagen (Details unten).",
				"history.purgeFailures": "Fehlerdetails",
				"health.scan": "Untersuchung starten",
				"health.scanning": "Untersuchung läuft…",
				"health.progress": "{done}/{total} · {sec}s vergangen",
				"health.empty": "Keine Problem-Sitzung gefunden.",
				"health.clean": "Alle Prüfungen bestanden.",
				"health.level.ok": "ok",
				"health.level.warn": "Achtung",
				"health.level.skipped": "Nicht geprüft",
				"health.level.fail": "Anomalie",
				"health.priority.high": "Priorität",
				"health.gate.generation": "Generations-Artefakt",
				"health.gate.log-integrity": "Protokoll-Integrität",
				"health.gate.projection-cache": "Projektions-Cache",
				"health.gate.lossless-json": "Verlustfreies JSON",
				"health.gate.cold-read": "Fortsetzbarkeit",
				"health.gate.source-kind": "Plugin-Signatur",
				"health.attribution": "Zugehörigkeit",
				"health.field": "Feld",
				"health.unknownOwner": "Zugehörigkeit unbekannt",
				"health.phase.checkup": "1) Untersuchung",
				"health.phase.prescribe": "2) Rezept",
				"health.phase.discharge": "3) Entlassung",
				"health.repair": "Umkehrbaren Eingriff ausführen",
				"health.repairing": "Eingriff läuft…",
				"health.sourceMigrate": "Alt-Signaturen umwandeln",
				"health.sourceMigrating": "Umwandlung…",
				"health.sourceMigrated": "{n} Zeilen Alt-Signaturen umgewandelt (Sicherung: {backup})",
				"health.sourceMigrateNone": "Keine umzuwandelnden Alt-Signatur-Zeilen",
				"health.sourceMigrateFail": "Umwandlung fehlgeschlagen: {error}",
				"health.before": "Vorher",
				"health.after": "Nachher",
				"health.quarantined": "Projektions-Cache-Datensatz in Quarantäne (faltet nach einem DSH-Neustart neu)",
				"health.commands": "Ausführbare Befehle",
				"health.copy": "Kopieren",
				"health.copied": "Kopiert",
				"health.detail": "Details anzeigen",
				"health.back": "Zurück zur Liste",
				"health.cache.hint": "Ergebnis aus dem Cache · {ago}",
				"health.cache.refresh": "Aktualisieren",
				"health.cache.corpusChanged": "Korpus geändert ({was} → {now}); Aktualisierung empfohlen",
				"health.ago.justNow": "gerade eben",
				"health.ago.minutes": "vor {n} Min",
				"health.ago.hours": "vor {n} Std",
				"health.ago.days": "vor {n} Tg",
				"card.columns": "Sitzungen pro Zeile",
				"card.columns.desc": "1 Spalte = große Karte: größerer Titel, Infos und Aktionen immer sichtbar.",
				"card.columns.value": "{n} Spalten",
				"card.saveFailed": "Nicht gespeichert: Der Host hat die Änderung abgelehnt (zurückgesetzt)."
			},
			it: {
				"card.title": "Gestore sessioni",
				"card.desc": "File della cronologia · Controllo di salute",
				"card.enabled": "Abilita l’amministratore di sessione",
				"card.enabled.desc": "Se disattivato, non registra alcuna API e la voce nella barra laterale scompare del tutto.",
				"card.history": "File della cronologia delle sessioni",
				"card.history.desc": "Consultazione e pulizia degli archivi (Casa di riposo). Se disattivato, non registra API di cronologia e non rende questa scheda.",
				"card.health": "Controllo di salute",
				"card.health.desc": "Visita → Prescrizione → Dimissione. Se disattivato, non registra API di controllo e non rende questa scheda.",
				"card.directDelete": "Ingresso eliminazione diretta",
				"card.directDelete.desc": "Se attivo, le righe dei risultati nel pannello di ricerca mostrano un pulsante Elimina (conferma in due passaggi, stessa pipeline della gestione). Predefinito disattivo.",
				"menu.deleteSession": "Elimina sessione",
				"menu.deleteSession.confirm": "Conferma eliminazione",
				"card.readonly": "Questa sessione non può modificare le impostazioni (montaggio in sola lettura).",
				"card.unavailable": "Servizio di impostazioni non disponibile; impossibile leggere la configurazione.",
				"family.title": "Impostazioni del plugin Screwdriver",
				"panel.title": "Gestore sessioni",
				"panel.tab.history": "Casa di riposo",
				"panel.tab.health": "Visita",
				"panel.close": "Chiudi",
				"panel.settings": "Impostazioni",
				"panel.settings.hint": "Impostazioni → Plugin → dsh-manage-session",
				"panel.untitled": "(senza titolo)",
				"history.loading": "Lettura dell’elenco degli archivi…",
				"history.empty": "L’insieme degli archivi è vuoto.",
				"history.edit": "Modifica",
				"history.done": "Fatto",
				"history.selectAll": "Seleziona tutto",
				"history.unselectAll": "Deseleziona tutto",
				"history.unarchive": "Rimuovi lo stato di archivio ({n})",
				"history.unarchiving": "Rimozione dell’archivio…",
				"history.purge": "Elimina i file archiviati ({n}) · libera {size}",
				"history.purging": "Eliminazione…",
				"history.editingHint": "Modalità modifica: seleziona le sessioni, poi scegli uno dei due — «Rimuovi lo stato di archivio» le toglie solo dall’array ufficiale degli archivi (reversibile; dopo un riavvio tornano nella barra laterale); «Elimina i file archiviati» cancella davvero la trascrizione e la cache di proiezione dal disco (irreversibile).",
				"history.restartHint": "Rimossi {removed} id dall’array degli archivi ({remaining} rimanenti). **Riavvia subito DSH**: finché l’host non è terminato, qualsiasi modifica ad archivi o workspace riscrive l’intera istantanea in memoria nel file e annulla l’operazione.",
				"history.pendingRestart": "Nella memoria dell’host ci sono ancora {n} archivi attivi: l’elenco segue il file di archiviazione (non ci sono più), ma le loro sessioni restano nascoste nella barra laterale finché DSH non viene riavviato.",
				"history.count": "{n} voci · {size} occupati",
				"history.size": "trascrizione {t} · cache {c}",
				"history.sizeUnknown": "nessun elemento su disco",
				"history.source.registry": "Origine: registro degli archivi dell’host",
				"history.source.storage-file": "Origine: file di archiviazione",
				"history.source.none": "L’insieme degli archivi è illeggibile da entrambe le origini",
				"history.confirmUnarchive": "Rimuovere lo stato di archivio di queste {n} sessioni?\n\n{summary}\n\nViene modificato solo l’array degli archivi (backup automatico); nulla su disco viene toccato. Dopo un riavvio di DSH queste sessioni tornano nei rispettivi workspace.",
				"history.confirmPurge": "Eliminare i file su disco di queste {n} sessioni archiviate?\n\n{summary}\n\nVerranno liberati circa {size} in totale.\nVerranno eliminati: la directory delle trascrizioni (comprese le copie in formato vecchio) e la cache di proiezione per singolo elemento, e la rimozione dall’array degli archivi e dalle tabelle dei membri del workspace.\n\n**Questa operazione è irreversibile: le sessioni non saranno recuperabili.**",
				"history.purgeResult": "Eliminate {purged} sessioni archiviate, liberati {size}. Riavvia DSH perché scompaiano del tutto.",
				"history.purgePartial": "Eliminate {purged}, liberati {size}; {failed} fallite (vedi dettagli sotto).",
				"history.purgeFailures": "Dettagli dei fallimenti",
				"health.scan": "Avvia il controllo",
				"health.scanning": "Controllo in corso…",
				"health.progress": "{done}/{total} · {sec}s impiegati",
				"health.empty": "Nessuna sessione problematica trovata.",
				"health.clean": "Tutti i controlli superati.",
				"health.level.ok": "ok",
				"health.level.warn": "attenzione",
				"health.level.skipped": "Non controllato",
				"health.level.fail": "anomalia",
				"health.priority.high": "Priorità",
				"health.gate.generation": "Artefatto di generazione",
				"health.gate.log-integrity": "Integrità dei log",
				"health.gate.projection-cache": "Cache di proiezione",
				"health.gate.lossless-json": "JSON senza perdita",
				"health.gate.cold-read": "Continuità",
				"health.gate.source-kind": "Firma del plugin",
				"health.attribution": "Appartenenza",
				"health.field": "Campo",
				"health.unknownOwner": "appartenenza sconosciuta",
				"health.phase.checkup": "1) Visita",
				"health.phase.prescribe": "2) Prescrizione",
				"health.phase.discharge": "3) Dimissione",
				"health.repair": "Esegui intervento reversibile",
				"health.repairing": "Intervento…",
				"health.sourceMigrate": "Converti firme ereditate",
				"health.sourceMigrating": "Conversione…",
				"health.sourceMigrated": "Convertite {n} righe di firme ereditate (backup: {backup})",
				"health.sourceMigrateNone": "Nessuna riga di firma ereditata da convertire",
				"health.sourceMigrateFail": "Conversione fallita: {error}",
				"health.before": "Prima",
				"health.after": "Dopo",
				"health.quarantined": "Record della cache di proiezione messo in quarantena (si ripiega dopo un riavvio di DSH)",
				"health.commands": "Comandi eseguibili",
				"health.copy": "Copia",
				"health.copied": "Copiato",
				"health.detail": "Vedi dettagli",
				"health.back": "Torna all’elenco",
				"health.cache.hint": "Risultato dalla cache · {ago}",
				"health.cache.refresh": "Aggiorna",
				"health.cache.corpusChanged": "Corpo testuale modificato ({was} → {now}); aggiornamento consigliato",
				"health.ago.justNow": "proprio ora",
				"health.ago.minutes": "{n} min fa",
				"health.ago.hours": "{n} h fa",
				"health.ago.days": "{n} g fa",
				"card.columns": "Sessioni per riga",
				"card.columns.desc": "1 colonna = scheda grande: titolo più grande, info e azioni sempre visibili.",
				"card.columns.value": "{n} colonne",
				"card.saveFailed": "Non salvato\xA0: l’host ha rifiutato la modifica (annullata)."
			},
			ru: {
				"card.title": "Диспетчерская",
				"card.desc": "Файлы истории · Проверка здоровья",
				"card.enabled": "Включить распорядителя сессий",
				"card.enabled.desc": "При выключении не регистрируется ни один API, и пункт боковой панели полностью исчезает.",
				"card.history": "Файлы истории сессий",
				"card.history.desc": "Просмотр и очистка архивов (Пансионат). При выключении не регистрируются API истории и эта вкладка не отображается.",
				"card.health": "Проверка здоровья",
				"card.health.desc": "Осмотр → Рецепт → Выписка. При выключении не регистрируются API проверки и эта вкладка не отображается.",
				"card.directDelete": "Точка прямого удаления",
				"card.directDelete.desc": "Если включено, в строках результатов панели поиска появляется кнопка «Удалить» (двухшаговое подтверждение, тот же конвейер, что и в администраторе). По умолчанию выключено.",
				"menu.deleteSession": "Удалить сессию",
				"menu.deleteSession.confirm": "Подтвердить удаление",
				"card.readonly": "Эта сессия не может изменять настройки (монтирование только для чтения).",
				"card.unavailable": "Сервис настроек недоступен; конфигурацию невозможно прочитать.",
				"family.title": "Настройки плагинов Screwdriver",
				"panel.title": "Диспетчерская",
				"panel.tab.dispatch": "Очередь",
				"panel.tab.manage": "Очередь и сессии",
				"panel.tab.history": "Пансионат",
				"panel.tab.health": "Осмотр",
				"panel.close": "Закрыть",
				"panel.settings": "Настройки",
				"panel.settings.hint": "Настройки → Плагины → dsh-manage-session",
				"panel.untitled": "(без названия)",
				"history.loading": "Чтение списка архивов…",
				"history.empty": "Множество архивов пусто.",
				"history.edit": "Изменить",
				"history.done": "Готово",
				"history.selectAll": "Выбрать все",
				"history.unselectAll": "Снять выбор",
				"history.unarchive": "Снять статус архива ({n})",
				"history.unarchiving": "Снятие с архива…",
				"history.purge": "Удалить файлы архива ({n}) · освободить {size}",
				"history.purging": "Удаление…",
				"history.editingHint": "Режим правки: отметьте сессии, затем выберите одно — «Снять статус архива» лишь убирает их из официального массива архивов (обратимо; после перезапуска вернутся в боковую панель); «Удалить файлы архива» реально стирает транскрипт и кэш проекций с диска (необратимо).",
				"history.restartHint": "Из массива архивов удалено {removed} id (осталось {remaining}). **Немедленно перезапустите DSH**: пока хост не завершился, любые изменения архивов или рабочего пространства перезаписывают весь снимок из памяти обратно в файл, и эта операция будет отменена.",
				"history.pendingRestart": "В памяти хоста ещё {n} архивов остаются действительными: список следует файлу хранения (их уже нет), но соответствующие сессии скрыты из боковой панели до перезапуска DSH.",
				"history.count": "Всего {n} · занято {size}",
				"history.size": "транскрипт {t} · кэш {c}",
				"history.sizeUnknown": "на диске сущностей нет",
				"history.source.registry": "Источник: реестр архивов хоста",
				"history.source.storage-file": "Источник: файл хранения",
				"history.source.none": "Множество архивов не читается из обоих источников",
				"history.confirmUnarchive": "Снять статус архива у этих {n} сессий?\n\n{summary}\n\nРедактируется только массив архивов (автоматическое резервное копирование); файлы на диске не трогаются. После перезапуска DSH эти сессии вернутся в свои рабочие пространства.",
				"history.confirmPurge": "Удалить файлы на диске у этих {n} архивированных сессий?\n\n{summary}\n\nВсего освободится около {size}.\nБудут удалены: каталог транскриптов (включая копии старого формата) и поэлементный кэш проекций, а также удаление из массива архивов и таблиц участников рабочего пространства.\n\n**Эта операция необратима — сессии невозможно будет восстановить.**",
				"history.purgeResult": "Удалено {purged} архивированных сессий, освобождено {size}. Перезапустите DSH, чтобы они исчезли окончательно.",
				"history.purgePartial": "Удалено {purged}, освобождено {size}; {failed} с ошибками (подробности ниже).",
				"history.purgeFailures": "Подробности ошибок",
				"health.scan": "Начать осмотр",
				"health.scanning": "Идёт осмотр…",
				"health.progress": "{done}/{total} · прошло {sec}с",
				"health.empty": "Проблемных сессий не найдено.",
				"health.clean": "Все проверки пройдены.",
				"health.level.ok": "норма",
				"health.level.warn": "внимание",
				"health.level.skipped": "не проверено",
				"health.level.fail": "аномалия",
				"health.priority.high": "Приоритет",
				"health.gate.generation": "Артефакт поколения",
				"health.gate.log-integrity": "Целостность журнала",
				"health.gate.projection-cache": "Кэш проекций",
				"health.gate.lossless-json": "JSON без потерь",
				"health.gate.cold-read": "Возможность продолжения",
				"health.gate.source-kind": "Подпись плагина",
				"health.attribution": "Принадлежность",
				"health.field": "Поле",
				"health.unknownOwner": "принадлежность неизвестна",
				"health.phase.checkup": "1) Осмотр",
				"health.phase.prescribe": "2) Рецепт",
				"health.phase.discharge": "3) Выписка",
				"health.repair": "Выполнить обратимое воздействие",
				"health.repairing": "Воздействие…",
				"health.sourceMigrate": "Преобразовать старые подписи",
				"health.sourceMigrating": "Преобразование…",
				"health.sourceMigrated": "Преобразовано {n} строк старых подписей (резервная копия: {backup})",
				"health.sourceMigrateNone": "Нет строк старых подписей для преобразования",
				"health.sourceMigrateFail": "Ошибка преобразования: {error}",
				"health.before": "До",
				"health.after": "После",
				"health.quarantined": "Запись кэша проекций помещена в карантин (пересоберётся после перезапуска DSH)",
				"health.commands": "Выполнимые команды",
				"health.copy": "Копировать",
				"health.copied": "Скопировано",
				"health.detail": "Показать подробности",
				"health.back": "К списку",
				"health.cache.hint": "Результат из кэша · {ago}",
				"health.cache.refresh": "Обновить",
				"health.cache.corpusChanged": "Корпус изменился ({was} → {now}); рекомендуется обновление",
				"health.ago.justNow": "только что",
				"health.ago.minutes": "{n} мин назад",
				"health.ago.hours": "{n} ч назад",
				"health.ago.days": "{n} дн назад",
				"card.columns": "Сессий в строке",
				"card.columns.desc": "1 колонка = крупная карточка: крупнее заголовок, информация и действия всегда видны.",
				"card.columns.value": "{n} столбцов",
				"card.saveFailed": "Не сохранено: хост отклонил изменение (откат выполнен)."
			,
				"panel.tab.cleanup": "Очистка",
				"panel.tab.sessions": "Сессии"
			},
			es: {
				"card.title": "Gestor de sesiones",
				"card.desc": "Archivos de historial · Comprobación de salud",
				"card.enabled": "Activar el gestor de sesiones",
				"card.enabled.desc": "Al desactivarlo no se registra ninguna API y la entrada de la barra lateral desaparece por completo.",
				"card.history": "Archivos de historial de sesión",
				"card.history.desc": "Visualización y limpieza del archivo (Residencia). Al desactivarlo no se registran rutas de historial ni se muestra esa pestaña.",
				"card.health": "Comprobación de salud",
				"card.health.desc": "Revisión → Receta → Alta. Al desactivarlo no se registran rutas de revisión ni se muestra esa pestaña.",
				"card.directDelete": "Entrada de borrado directo",
				"card.directDelete.desc": "Al activarlo, las filas de resultados del panel de búsqueda muestran un botón Eliminar (confirmación en dos pasos, misma ruta que la gestión). Desactivado de forma predeterminada.",
				"menu.deleteSession": "Eliminar sesión",
				"menu.deleteSession.confirm": "Confirmar eliminación",
				"card.readonly": "Esta sesión no puede modificar la configuración (montaje de solo lectura).",
				"card.unavailable": "Servicio de configuración no disponible; no se puede leer la configuración.",
				"family.title": "Ajustes del plugin Screwdriver",
				"panel.title": "Gestor de sesiones",
				"panel.tab.history": "Residencia",
				"panel.tab.health": "Revisión",
				"panel.close": "Cerrar",
				"panel.settings": "Ajustes",
				"panel.settings.hint": "Ajustes → Complementos → dsh-manage-session",
				"panel.untitled": "(sin título)",
				"history.loading": "Leyendo la lista de archivos…",
				"history.empty": "El conjunto de archivos está vacío.",
				"history.edit": "Editar",
				"history.done": "Listo",
				"history.selectAll": "Seleccionar todo",
				"history.unselectAll": "Deseleccionar todo",
				"history.unarchive": "Quitar el estado de archivo ({n})",
				"history.unarchiving": "Quitando del archivo…",
				"history.purge": "Purgar archivos del archivo ({n}) · liberar {size}",
				"history.purging": "Purgando…",
				"history.editingHint": "Modo edición: marca sesiones y elige una de dos — «Quitar el estado de archivo» solo las retira de la matriz oficial de archivos (reversible; vuelven a la barra lateral tras reiniciar); «Purgar archivos del archivo» borra de verdad la transcripción y la caché de proyección del disco (irreversible).",
				"history.restartHint": "Se retiraron {removed} id de la matriz de archivos (quedan {remaining}). **Reinicia DSH ahora**: hasta que el host se cierre, cualquier cambio en archivos o espacio de trabajo reescribe toda la instantánea en memoria al archivo y deshace esta operación.",
				"history.pendingRestart": "En la memoria del host aún hay {n} archivos vigentes: la lista sigue el archivo de almacenamiento (ya no están), pero sus sesiones quedan ocultas de la barra lateral hasta reiniciar DSH.",
				"history.count": "{n} en total · {size} ocupados",
				"history.size": "transcripción {t} · caché {c}",
				"history.sizeUnknown": "sin entidad en el disco",
				"history.source.registry": "Origen: registro de archivos del host",
				"history.source.storage-file": "Origen: archivo de almacenamiento",
				"history.source.none": "El conjunto de archivos no se puede leer desde ninguno de los dos orígenes",
				"history.confirmUnarchive": "¿Quitar el estado de archivo de estas {n} sesiones?\n\n{summary}\n\nSolo se edita la matriz de archivos (copia de seguridad automática); no se toca nada en el disco. Tras reiniciar DSH, estas sesiones vuelven a sus espacios de trabajo.",
				"history.confirmPurge": "¿Purgar los archivos en disco de estas {n} sesiones archivadas?\n\n{summary}\n\nSe liberarán unos {size} en total.\nSe borrarán: el directorio de transcripciones (incluidas las copias de formato antiguo) y la caché de proyección por elemento, y se retirarán de la matriz de archivos y de las tablas de miembros del espacio de trabajo.\n\n**Esta operación es irreversible; las sesiones no se podrán recuperar.**",
				"history.purgeResult": "Purgadas {purged} sesiones archivadas, liberados {size}. Reinicia DSH para que desaparezcan por completo.",
				"history.purgePartial": "Purgadas {purged}, liberados {size}; {failed} fallidas (ver detalles abajo).",
				"history.purgeFailures": "Detalles de los fallos",
				"health.scan": "Iniciar revisión",
				"health.scanning": "Revisando…",
				"health.progress": "{done}/{total} · {sec}s transcurridos",
				"health.empty": "No se encontró ninguna sesión problemática.",
				"health.clean": "Todas las comprobaciones pasaron.",
				"health.level.ok": "correcto",
				"health.level.warn": "atención",
				"health.level.skipped": "No comprobado",
				"health.level.fail": "anomalía",
				"health.priority.high": "Prioridad",
				"health.gate.generation": "Artefacto de generación",
				"health.gate.log-integrity": "Integridad del registro",
				"health.gate.projection-cache": "Caché de proyección",
				"health.gate.lossless-json": "JSON sin pérdida",
				"health.gate.cold-read": "Continuidad",
				"health.gate.source-kind": "Firma del plugin",
				"health.attribution": "Titular",
				"health.field": "Campo",
				"health.unknownOwner": "titular desconocido",
				"health.phase.checkup": "1) Revisión",
				"health.phase.prescribe": "2) Receta",
				"health.phase.discharge": "3) Alta",
				"health.repair": "Aplicar reparación reversible",
				"health.repairing": "Reparando…",
				"health.sourceMigrate": "Convertir firmas heredadas",
				"health.sourceMigrating": "Convirtiendo…",
				"health.sourceMigrated": "Convertidas {n} filas de firmas heredadas (copia de seguridad: {backup})",
				"health.sourceMigrateNone": "No hay filas de firmas heredadas que convertir",
				"health.sourceMigrateFail": "Conversión fallida: {error}",
				"health.before": "Antes",
				"health.after": "Después",
				"health.quarantined": "Registro de la caché de proyección puesto en cuarentena (se repliega tras reiniciar DSH)",
				"health.commands": "Comandos ejecutables",
				"health.copy": "Copiar",
				"health.copied": "Copiado",
				"health.detail": "Ver detalles",
				"health.back": "Volver a la lista",
				"health.cache.hint": "Resultado desde la caché · {ago}",
				"health.cache.refresh": "Actualizar",
				"health.cache.corpusChanged": "El corpus cambió ({was} → {now}); se recomienda actualizar",
				"health.ago.justNow": "ahora mismo",
				"health.ago.minutes": "hace {n} min",
				"health.ago.hours": "hace {n} h",
				"health.ago.days": "hace {n} d",
				"card.columns": "Sesiones por fila",
				"card.columns.desc": "1 columna = tarjeta grande: título mayor, información y acciones siempre visibles.",
				"card.columns.value": "{n} columnas",
				"card.saveFailed": "No guardado: el host rechazó este cambio (revertido)."
			},
			pt: {
				"card.title": "Gerenciador de sessões",
				"card.desc": "Arquivos de histórico · Verificação de saúde",
				"card.enabled": "Ativar o gerenciador de sessões",
				"card.enabled.desc": "Ao desativar, nenhuma API é registrada e a entrada da barra lateral desaparece por completo.",
				"card.history": "Arquivos de histórico de sessão",
				"card.history.desc": "Visualização e limpeza do arquivo (Residência). Ao desativar, nenhuma rota de histórico é registrada e essa aba não aparece.",
				"card.health": "Verificação de saúde",
				"card.health.desc": "Revisão → Receita → Alta. Ao desativar, nenhuma rota de revisão é registrada e essa aba não aparece.",
				"card.directDelete": "Entrada de exclusão direta",
				"card.directDelete.desc": "Ativado, as linhas de resultados do painel de busca mostram um botão Excluir (confirmação em dois passos, mesma rota da gestão). Desativado por padrão.",
				"menu.deleteSession": "Excluir sessão",
				"menu.deleteSession.confirm": "Confirmar exclusão",
				"card.readonly": "Esta sessão não pode alterar a configuração (montagem somente leitura).",
				"card.unavailable": "Serviço de configuração indisponível; não dá para ler a configuração.",
				"family.title": "Configurações do plugin Screwdriver",
				"panel.title": "Gerenciador de sessões",
				"panel.tab.history": "Residência",
				"panel.tab.health": "Revisão",
				"panel.close": "Fechar",
				"panel.settings": "Configurações",
				"panel.settings.hint": "Configurações → Plugin → dsh-manage-session",
				"panel.untitled": "(sem título)",
				"history.loading": "Lendo a lista de arquivos…",
				"history.empty": "O conjunto de arquivos está vazio.",
				"history.edit": "Editar",
				"history.done": "Concluído",
				"history.selectAll": "Selecionar tudo",
				"history.unselectAll": "Desmarcar tudo",
				"history.unarchive": "Remover o estado de arquivo ({n})",
				"history.unarchiving": "Removendo do arquivo…",
				"history.purge": "Purgar arquivos do arquivo ({n}) · liberar {size}",
				"history.purging": "Purgando…",
				"history.editingHint": "Modo de edição: marque sessões e escolha uma de duas — «Remover o estado de arquivo» só as retira da matriz oficial de arquivos (reversível; voltam à barra lateral após reiniciar); «Purgar arquivos do arquivo» apaga de verdade a transcrição e o cache de projeção do disco (irreversível).",
				"history.restartHint": "{removed} ids retirados da matriz de arquivos (restam {remaining}). **Reinicie o DSH agora**: enquanto o host estiver aberto, qualquer mudança em arquivos ou espaço de trabalho regrava a instantânea inteira da memória no arquivo e desfaz esta operação.",
				"history.pendingRestart": "Ainda há {n} arquivados vigentes na memória do host: a lista segue o arquivo de armazenamento (eles não estão mais lá), mas as sessões ficam ocultas da barra lateral até reiniciar o DSH.",
				"history.count": "{n} no total · {size} ocupados",
				"history.size": "transcrição {t} · cache {c}",
				"history.sizeUnknown": "sem entidade no disco",
				"history.source.registry": "Origem: registro de arquivos do host",
				"history.source.storage-file": "Origem: arquivo de armazenamento",
				"history.source.none": "O conjunto de arquivos não pode ser lido de nenhuma das duas origens",
				"history.confirmUnarchive": "Remover o estado de arquivo destas {n} sessões?\n\n{summary}\n\nSó a matriz de arquivos é editada (cópia de segurança automática); nada no disco é tocado. Após reiniciar o DSH, estas sessões voltam aos seus espaços de trabalho.",
				"history.confirmPurge": "Purgar os arquivos em disco destas {n} sessões arquivadas?\n\n{summary}\n\nSerão liberadas cerca de {size} no total.\nSerão apagados: o diretório de transcrições (incluídas as cópias de formato antigo) e o cache de projeção por item, e eles serão retirados da matriz de arquivos e das tabelas de membros do espaço de trabalho.\n\n**Esta operação é irreversível; as sessões não poderão ser recuperadas.**",
				"history.purgeResult": "Purgadas {purged} sessões arquivadas, liberados {size}. Reinicie o DSH para que desapareçam por completo.",
				"history.purgePartial": "Purgadas {purged}, liberados {size}; {failed} falharam (veja os detalhes abaixo).",
				"history.purgeFailures": "Detalhes das falhas",
				"health.scan": "Iniciar revisão",
				"health.scanning": "Revisando…",
				"health.progress": "{done}/{total} · {sec}s decorridos",
				"health.empty": "Nenhuma sessão problemática encontrada.",
				"health.clean": "Todas as verificações passaram.",
				"health.level.ok": "correto",
				"health.level.warn": "atenção",
				"health.level.skipped": "Não verificado",
				"health.level.fail": "anomalia",
				"health.priority.high": "Prioridade",
				"health.gate.generation": "Artefato de geração",
				"health.gate.log-integrity": "Integridade do registro",
				"health.gate.projection-cache": "Cache de projeção",
				"health.gate.lossless-json": "JSON sem perdas",
				"health.gate.cold-read": "Continuidade",
				"health.gate.source-kind": "Assinatura do plugin",
				"health.attribution": "Titular",
				"health.field": "Campo",
				"health.unknownOwner": "titular desconhecido",
				"health.phase.checkup": "1) Revisão",
				"health.phase.prescribe": "2) Receita",
				"health.phase.discharge": "3) Alta",
				"health.repair": "Aplicar reparo reversível",
				"health.repairing": "Reparando…",
				"health.sourceMigrate": "Converter assinaturas legadas",
				"health.sourceMigrating": "Convertendo…",
				"health.sourceMigrated": "Convertidas {n} linhas de assinaturas legadas (cópia de segurança: {backup})",
				"health.sourceMigrateNone": "Não há linhas de assinaturas legadas para converter",
				"health.sourceMigrateFail": "Falha na conversão: {error}",
				"health.before": "Antes",
				"health.after": "Depois",
				"health.quarantined": "Registro do cache de projeção posto em quarentena (recolhe após reiniciar o DSH)",
				"health.commands": "Comandos executáveis",
				"health.copy": "Copiar",
				"health.copied": "Copiado",
				"health.detail": "Ver detalhes",
				"health.back": "Voltar à lista",
				"health.cache.hint": "Resultado do cache · {ago}",
				"health.cache.refresh": "Atualizar",
				"health.cache.corpusChanged": "O corpus mudou ({was} → {now}); recomenda-se atualizar",
				"health.ago.justNow": "agora mesmo",
				"health.ago.minutes": "há {n} min",
				"health.ago.hours": "há {n} h",
				"health.ago.days": "há {n} d",
				"card.columns": "Sessões por linha",
				"card.columns.desc": "1 coluna = cartão grande: título maior, informações e ações sempre visíveis.",
				"card.columns.value": "{n} colunas",
				"card.saveFailed": "Não salvo: o host recusou esta alteração (revertida)."
			}
		};
		/**
		* 字典查找（缺 key 时回退到内置 zh，再回退 key 本身）。
		*
		* 宿主 `t` 对**未注册的键原样返回 key**（不抛异常、也不返回空串）。所以「有返回值」
		* 不能当作「翻译成功」：返回空串或返回 key 本身都必须落到内置 zh，否则界面直接
		* 露出 `move.menuLabel` 这类原始键名（2.1.3-rc.0 实机回归）。`manage-locales.ts`
		* 的 translate 早就按这个口径判，这里补齐。
		*/
		function dispatcherLang() {
			try {
				const saved = window.localStorage.getItem("spiral.lang");
				if (saved === "en") return "en";
				if (saved === "ru") return "ru";
			} catch {}
			try {
				const doc = (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) || "";
				if (doc.toLowerCase().startsWith("en")) return "en";
			} catch {}
			return "ru";
		}
		function translate(t, key, params) {
			const dict = dictionaries$1[dispatcherLang()] || dictionaries$1.ru;
			const raw = dict && typeof dict[key] === "string" ? dict[key] : (dictionaries$1.en && dictionaries$1.en[key]) || key;
			return format(raw, params);
		}
		/** 极简 `{name}` 替换。 */
		function format(template, params) {
			if (params === void 0) return template;
			return template.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ""));
		}
		// src/client/star-row-copy.ts
		/**
		* star-row 真源（面板 star 快车道行，v1）——纯 DOM 实现，零依赖。
		*
		* 副本约束：生成文件名 star-row-copy.ts，头部须保留 /** 块注释，单行 ≤140
		* 字宽（sidebar-fold 仓 lint 门禁：max-line + file-header）。
		*
		* 契约（对齐 panel-star-row spec）：
		*  - 渲染一行 <a>：GitHub 单色 SVG + `owner/name`；variant A 追加一句工程话术；
		*  - 整行即链接（A/L 档），新标签页打开；不做弹窗、不做按钮交互；
		*  - 文案内嵌 10 语，按 `document.documentElement.lang` 前缀自选
		*    （同 sidebar-fold `pickDictionary` 口径），不依赖宿主 locale 服务，
		*    避免逐仓动字典文件；
		*  - 样式一次性注入 <style data-dsh-star-row>，色随 currentColor，深浅主题自适应；
		*  - 副本由 _tools/star-row/sync.mjs 生成到各仓 `src/client/star-row-copy.ts`
		*    （文件名含 copy，locale 守卫豁免规则命中），改副本无效，改真源后重跑 sync。
		*
		* 每仓生成时在文件头部烘焙 REPO_URL / STAR_NS / STAR_VARIANT 三个常量。
		*/
		/** 生成段：REPO_URL / STAR_NS / STAR_VARIANT 由 sync 注入。 */
		const REPO_URL = "https://github.com/drscrewdriver/dsh-manage-session";
		const STAR_NS = "manage-session";
		const STAR_LANGS = [
			"zh",
			"en",
			"ja",
			"ko",
			"fr",
			"de",
			"it",
			"ru",
			"es",
			"pt"
		];
		/** GitHub mark（Simple Icons / octicon 轮廓，24 视口），fill 随 currentColor。 */
		const GITHUB_MARK_PATH = "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332 -5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";
		const STYLE_ID$2 = "dsh-star-row-style";
		const STYLE_CSS = [
			".dsh-star-row{display:flex;align-items:center;gap:7px;font-size:12px;",
			"line-height:1.5;color:inherit;text-decoration:none;opacity:.72;padding:3px 0;",
			"margin-top:6px;min-width:0;flex-wrap:wrap}",
			".dsh-star-row:hover{opacity:1;text-decoration:underline}",
			".dsh-star-row svg{width:14px;height:14px;flex:none;display:block}",
			".dsh-star-row .dsh-star-ask{opacity:.85;font-weight:400}"
		].join("");
		const STAR_FOOT_COPY = {
			zh: {
				ask: "觉得好用？",
				star: "去 GitHub 点个 Star",
				issue: "反馈建议 / 提 issue",
				support: "我已支持"
			},
			en: {
				ask: "Finding it useful?",
				star: "Star on GitHub",
				issue: "Feedback / open an issue",
				support: "Supported, thanks"
			},
			ja: {
				ask: "お役に立っていますか？",
				star: "GitHub でスター",
				issue: "ご意見・不具合報告",
				support: "サポートしました"
			},
			ko: {
				ask: "유용한가요?",
				star: "GitHub 에서 스타",
				issue: "피드백 / 이슈 열기",
				support: "지원했습니다"
			},
			fr: {
				ask: "Utile ?",
				star: "Une étoile sur GitHub",
				issue: "Retour / ouvrir un ticket",
				support: "Déjà soutenu"
			},
			de: {
				ask: "Hilfreich?",
				star: "Stern auf GitHub",
				issue: "Feedback / Issue öffnen",
				support: "Unterstützt, danke"
			},
			it: {
				ask: "Ti è utile?",
				star: "Stella su GitHub",
				issue: "Feedback / apri una issue",
				support: "Ho già supportato"
			},
			ru: {
				ask: "Полезно?",
				star: "Звезда на GitHub",
				issue: "Отзыв / открыть issue",
				support: "Уже поддержал"
			},
			es: {
				ask: "¿Te resulta útil?",
				star: "Danos una estrella",
				issue: "Sugerencias / abrir issue",
				support: "Ya lo apoyé"
			},
			pt: {
				ask: "Achou útil?",
				star: "Dê uma estrela no GitHub",
				issue: "Feedback / abrir uma issue",
				support: "Já apoiei"
			}
		};
		const STAR_FOOT_STYLE_ID = "dsh-star-foot-style";
		const STAR_FOOT_STYLE = [
			".dsh-star-foot{display:flex;flex-direction:column;align-items:flex-start;gap:6px;",
			"font-size:12px;line-height:1.6;color:inherit;opacity:.85;margin-top:10px}",
			".dsh-star-foot:hover{opacity:1}",
			".dsh-star-foot-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}",
			".dsh-star-foot .dsh-star-ver{opacity:.6;font-variant-numeric:tabular-nums}",
			".dsh-star-foot .dsh-star-dot{opacity:.4}",
			".dsh-star-foot .dsh-star-ask{opacity:.8;font-weight:400}",
			".dsh-star-btn{display:inline-flex;align-items:center;gap:4px;flex:none;appearance:none;",
			"font:inherit;font-size:11px;line-height:1.5;padding:2px 10px;border-radius:999px;",
			"border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;",
			"text-decoration:none;opacity:.75}",
			".dsh-star-btn:hover{opacity:1;text-decoration:none}",
			".dsh-star-foot-collapsed{display:flex;align-items:center;gap:8px;flex-wrap:wrap;",
			"font-size:12px;line-height:1.6;color:inherit;opacity:.72;margin-top:10px}",
			".dsh-star-foot-collapsed .dsh-star-row{display:inline-flex;align-items:center;gap:7px;",
			"color:inherit;text-decoration:none}",
			".dsh-star-foot-collapsed a{color:inherit;text-decoration:none}"
		].join("");
		/** 宿主语言标签归一：取 `documentElement.lang` 的前缀，命中 STAR_LANGS 即用。 */
		function starLang() {
			const low = (typeof document !== "undefined" && document.documentElement.lang || "").toLowerCase();
			for (const cand of STAR_LANGS) if (low.startsWith(cand)) return cand;
			return "en";
		}
		/** v4 确认键：只有按「我已支持」才写（v3 的 `v3.supported` 已作废，加载即清）。 */
		const STAR_SUPPORT_KEY = "dsh.star." + STAR_NS + ".v4.supported";
		/** 三个作废旧键：读到即清、不迁值。 */
		const STAR_SUPPORTED_KEY_V3 = "dsh.star." + STAR_NS + ".v3.supported";
		const STAR_DISMISS_KEY_V2 = "dsh.star." + STAR_NS + ".v2.dismissed";
		const STAR_DISMISS_KEY_V1 = "dsh.star." + STAR_NS + ".dismissed";
		/** 是否已确认支持过。隐私模式读失败按未确认处理（只影响本次会话）。 */
		function starSupported() {
			try {
				return localStorage.getItem(STAR_SUPPORT_KEY) === "1";
			} catch {
				return false;
			}
		}
		/** 加载即清三个旧键（v3.supported + v2 误点自动收敛的脏数据），不迁值。 */
		function cleanLegacyStarKeys() {
			try {
				if (localStorage.getItem(STAR_SUPPORTED_KEY_V3) !== null) localStorage.removeItem(STAR_SUPPORTED_KEY_V3);
				if (localStorage.getItem(STAR_DISMISS_KEY_V2) !== null) localStorage.removeItem(STAR_DISMISS_KEY_V2);
				if (localStorage.getItem(STAR_DISMISS_KEY_V1) !== null) localStorage.removeItem(STAR_DISMISS_KEY_V1);
			} catch {}
		}
		/** 记住「我已支持」。隐私模式写失败不报错：本次收敛、刷新复活。 */
		function starSupport() {
			try {
				localStorage.setItem(STAR_SUPPORT_KEY, "1");
			} catch {}
		}
		/** 一次性注入页脚样式。 */
		function injectFootStyle(d) {
			if (d.getElementById(STAR_FOOT_STYLE_ID)) return;
			const style = d.createElement("style");
			style.id = STAR_FOOT_STYLE_ID;
			style.textContent = STAR_FOOT_STYLE;
			d.head.appendChild(style);
		}
		/** 页脚里的一段：可点即 <a>，纯文字即 <span>。 */
		function footItem(d, tag, text, href) {
			const el = d.createElement(tag);
			el.className = "dsh-star-ask";
			if (tag === "a" && href) {
				const a = el;
				a.href = href;
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			}
			el.textContent = text;
			return el;
		}
		/** 描边胶囊动作：链接与按钮共用一套外观（issue 也不再是裸链接）。 */
		function footBtn(d, tag, text, href) {
			const el = d.createElement(tag);
			el.className = "dsh-star-btn";
			if (tag === "a" && href) {
				const a = el;
				a.href = href;
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			}
			if (tag === "button") el.type = "button";
			el.textContent = text;
			return el;
		}
		/** 分隔点。 */
		function footDot(d) {
			const dot = d.createElement("span");
			dot.className = "dsh-star-dot";
			dot.textContent = "·";
			return dot;
		}
		/** 收敛态：仓库地址（中性链接）+ 独立 💬 issue；星号话术与按钮都不再出现。 */
		function collapsedFoot(neutral, d, issuesUrl) {
			const box = d.createElement("div");
			box.className = "dsh-star-foot-collapsed";
			neutral.className = "dsh-star-row";
			box.appendChild(neutral);
			box.appendChild(footBtn(d, "a", "💬 " + (STAR_FOOT_COPY[starLang()] ?? STAR_FOOT_COPY.en).issue, issuesUrl));
			return box;
		}
		/**
		* S 档：两行页脚；非 S 档返回 null（走裸链接原路径）。
		* 已确认支持 → 收敛态；⭐ / 💬 仅跳转不收敛；只有「我已支持」按钮写 v4 新键并收敛。
		*/
		function extendedStarRow(neutral, d) {
			cleanLegacyStarKeys();
			const copy = STAR_FOOT_COPY[starLang()] ?? STAR_FOOT_COPY.en;
			const issuesUrl = REPO_URL.replace(/\/+$/, "") + "/issues/new";
			if (starSupported()) return collapsedFoot(neutral, d, issuesUrl);
			injectFootStyle(d);
			const row = d.createElement("div");
			row.className = "dsh-star-foot";
			const line1 = d.createElement("div");
			line1.className = "dsh-star-foot-line";
			const ver = d.createElement("span");
			ver.className = "dsh-star-ver";
			ver.textContent = "v2.1.4";
			line1.appendChild(ver);
			line1.appendChild(footDot(d));
			line1.appendChild(footItem(d, "span", copy.ask));
			line1.appendChild(footBtn(d, "a", "⭐ " + copy.star, REPO_URL));
			line1.appendChild(footDot(d));
			const support = d.createElement("button");
			support.type = "button";
			support.className = "dsh-star-btn dsh-star-support";
			support.textContent = copy.support;
			support.addEventListener("click", function() {
				starSupport();
				if (row.parentNode) row.parentNode.replaceChild(collapsedFoot(neutral, d, issuesUrl), row);
			});
			line1.appendChild(support);
			const line2 = d.createElement("div");
			line2.className = "dsh-star-foot-line";
			line2.appendChild(footBtn(d, "a", "💬 " + copy.issue, issuesUrl));
			row.appendChild(line1);
			row.appendChild(line2);
			return row;
		}
		/** 在目标文档上建出快车道行（一次性注入样式）。纯 DOM，React 仓经 ref 回调挂载。 */
		function mountStarRow(doc) {
			const d = doc ?? document;
			if (!d.getElementById(STYLE_ID$2)) {
				const tag = d.createElement("style");
				tag.id = STYLE_ID$2;
				tag.textContent = STYLE_CSS;
				d.head.appendChild(tag);
			}
			const match = REPO_URL.match(/github\.com\/([^/]+\/[^/#?]+)/);
			const repo = match ? match[1] : "drscrewdriver";
			const a = d.createElement("a");
			a.className = "dsh-star-row";
			a.href = REPO_URL;
			a.target = "_blank";
			a.rel = "noreferrer";
			a.dataset.starNs = STAR_NS;
			const svg = d.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("viewBox", "0 0 24 24");
			svg.setAttribute("aria-hidden", "true");
			const path = d.createElementNS("http://www.w3.org/2000/svg", "path");
			path.setAttribute("fill", "currentColor");
			path.setAttribute("d", GITHUB_MARK_PATH);
			svg.appendChild(path);
			a.appendChild(svg);
			const label = d.createElement("span");
			label.textContent = repo;
			a.appendChild(label);
			const row = extendedStarRow(a, d);
			if (row) return row;
			return a;
		}
		// src/client/columns.ts
		/**
		* 列布局求解（纯函数）。
		*
		* 设置里存的是「用户希望的每行个数」1–6；窗口宽度可能装不下，所以真正用的列数
		* 由本函数裁决：窄屏一律降到 1 列，中等宽度最多 2 列。
		*
		* 为什么要 JS 算而不是纯 CSS：`grid-template-columns: repeat(...)` 的重复次数
		* **必须是整数**，写不成 `repeat(min(var(--cols),2), …)`。CSS 只吃算好的结果。
		*/
		/** 用户可选的每行个数。 */
		const COLUMN_CHOICES = [
			1,
			2,
			3,
			4,
			5,
			6
		];
		/** 把任意输入收敛成合法档位（设置文件可能被手改/来自旧版）。 */
		function normalizeColumns(value) {
			const n = typeof value === "number" ? value : Number(value);
			if (!Number.isFinite(n)) return 3;
			const rounded = Math.round(n);
			return COLUMN_CHOICES.includes(rounded) ? rounded : 3;
		}
		/**
		* 求有效列数。
		* @param setting - 设置里的每行个数（非法值按缺省 3 处理）。
		* @param width - 容器宽度（px）；非有限值视为「未知」，直接采信设置值。
		* @returns 1–6 的有效列数。
		*/
		function resolveColumns(setting, width) {
			const wanted = normalizeColumns(setting);
			if (!Number.isFinite(width) || width <= 0) return wanted;
			if (width < 760) return 1;
			if (width < 1180) return Math.min(wanted, 2);
			return wanted;
		}
		// src/client/card.tsx
		/**
		* 设置卡（插件配置行）：一个可折叠抽屉 —— 会话历史文件 / 健康检查。
		*
		* **chrome 必须自己渲染**：宿主不为贡献卡提供任何外壳，标题、说明、
		* 展开/收起全归插件自己所有。早期版本只渲染裸行，与同分区其它插件
		* 的抽屉形态不一致，还让 `card.title` / `card.desc` 成为死文案。
		*
		* 读写走 configForms（`configForms.get(STEWARD_ENTRY_ID)`，以本插件 entry 为键；
		* 旧宿主回退 settingsScope 绑定）的显式 `set`。
		*
		* **乐观回显（2026-11-26 用户报「开关不跟手」）**：原生 configForms 的 `set` 是
		* 「发请求 → 等宿主回镜像 → 才更新快照」，一个来回期间 UI 完全不动，拨了像没拨。
		* 本卡自带一层 pending 覆盖：控件立刻按新值渲染，权威快照追上后自动撤覆盖；
		* 写失败（宿主拒收）则撤覆盖回滚并以可见文案提示。
		*
		* 0.1.7 起本卡挂在插件族共用
		* 设置节（`dsh-family.tab`，dsh-thinking-levels 顶级「起子插件设置」节声明）里，
		* 与同节其它抽屉一样默认展开。
		*/
		/** 一行设置项。 */
		function Row(props) {
			return (0, react.createElement)("div", { className: "dms_setRow" }, [(0, react.createElement)("div", {
				key: "text",
				className: "dms_setText"
			}, [(0, react.createElement)("span", {
				key: "t",
				className: "dms_setTitle"
			}, props.title), props.desc !== void 0 && (0, react.createElement)("span", {
				key: "d",
				className: "dms_setDesc"
			}, props.desc)]), (0, react.createElement)("div", { key: "ctl" }, props.control)]);
		}
		/** 一个布尔开关（原生 checkbox 语义，样式由本插件 CSS 提供）。 */
		function Toggle(props) {
			return (0, react.createElement)("label", { className: `dms_toggle${props.checked ? " dms_toggleOn" : ""}` }, [(0, react.createElement)("input", {
				key: "i",
				type: "checkbox",
				checked: props.checked,
				disabled: props.disabled === true,
				onChange: (event) => {
					props.onChange(event.target.checked);
				}
			}), (0, react.createElement)("span", {
				key: "s",
				className: "dms_toggleTrack"
			}, (0, react.createElement)("span", { className: "dms_toggleKnob" }))]);
		}
		/** 抽屉头：标题 + 说明 + chevron，整块可点。 */
		function Header(props) {
			return (0, react.createElement)("button", {
				key: "head",
				type: "button",
				className: "dms_setHead",
				"aria-expanded": props.open,
				onClick: props.onToggle
			}, [(0, react.createElement)("span", {
				key: "text",
				className: "dms_setHeadText"
			}, [(0, react.createElement)("span", {
				key: "t",
				className: "dms_setCardTitle"
			}, translate(props.t, "card.title")), (0, react.createElement)("span", {
				key: "d",
				className: "dms_setCardDesc"
			}, translate(props.t, "card.desc"))]), (0, react.createElement)("svg", {
				key: "chev",
				className: "dms_setChev",
				width: 16,
				height: 16,
				viewBox: "0 0 16 16",
				"aria-hidden": true
			}, (0, react.createElement)("path", {
				d: "M4 6l4 4 4-4",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.5,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}))]);
		}
		/** 面板常驻 star 快车道：挂载即建行，React 只负责给容器。 */
		const mountStarRef = (node) => {
			if (node && !node.firstChild) node.appendChild(mountStarRow());
		};
		/** 插件设置卡主体（抽屉）。默认展开，family 设置节内直接呈现完整面板。 */
		function StewardSettingsCard({ t, scope }) {
			const snapshot = (0, react.useSyncExternalStore)((listener) => scope.subscribe(listener), () => scope.getSnapshot());
			const [open, setOpen] = (0, react.useState)(true);
			const value = snapshot.value ?? {};
			const writable = snapshot.writable;
			const [pending, setPending] = (0, react.useState)({});
			const [failedField, setFailedField] = (0, react.useState)(null);
			/** 显示的字段值：pending 优先，否则取快照，最后落缺省。 */
			const shown = (field) => {
				if (field in pending) return pending[field];
				return value[field] ?? DEFAULT_CONFIG[field];
			};
			(0, react.useEffect)(() => {
				setPending((current) => {
					const fields = Object.keys(current);
					if (fields.length === 0) return current;
					const next = {};
					let changed = false;
					for (const field of fields) {
						if (snapshot.value !== void 0 && snapshot.value[field] === current[field]) {
							changed = true;
							continue;
						}
						next[field] = current[field];
					}
					return changed ? next : current;
				});
			}, [snapshot.value]);
			/** 写一个字段：先乐观上屏，失败则回滚并标记。 */
			const commit = (field, next) => {
				setFailedField(null);
				setPending((current) => ({
					...current,
					[field]: next
				}));
				scope.set(field, next).catch(() => {
					setPending((current) => {
						const nextPending = { ...current };
						delete nextPending[field];
						return nextPending;
					});
					setFailedField(field);
				});
			};
			const draftRef = (0, react.useRef)(null);
			const sliderMove = (raw) => {
				const next = normalizeColumns(raw);
				draftRef.current = next;
				setPending((current) => ({
					...current,
					columns: next
				}));
			};
			const sliderCommit = () => {
				const next = draftRef.current;
				if (next === null) return;
				draftRef.current = null;
				if (next === normalizeColumns(value.columns ?? DEFAULT_CONFIG.columns)) return;
				commit("columns", next);
			};
			const rows = [];
			if (snapshot.status === "unavailable") rows.push((0, react.createElement)("div", {
				key: "unavailable",
				className: "dms_setDesc"
			}, translate(t, "card.unavailable")));
			else {
				rows.push((0, react.createElement)(Row, {
					key: "enabled",
					title: translate(t, "card.enabled"),
					desc: translate(t, "card.enabled.desc"),
					control: (0, react.createElement)(Toggle, {
						checked: shown("enabled") === true,
						disabled: !writable,
						onChange: (checked) => {
							commit("enabled", checked);
						}
					})
				}), (0, react.createElement)(Row, {
					key: "health",
					title: translate(t, "card.health"),
					desc: translate(t, "card.health.desc"),
					control: (0, react.createElement)(Toggle, {
						checked: shown("healthCheck") !== false,
						disabled: !writable,
						onChange: (checked) => {
							commit("healthCheck", checked);
						}
					})
				}), (0, react.createElement)(Row, {
					key: "directDelete",
					title: translate(t, "card.directDelete"),
					desc: translate(t, "card.directDelete.desc"),
					control: (0, react.createElement)(Toggle, {
						checked: shown("directDelete") === true,
						disabled: !writable,
						onChange: (checked) => {
							commit("directDelete", checked);
						}
					})
				}));
				const columnValue = normalizeColumns(shown("columns"));
				rows.push((0, react.createElement)(Row, {
					key: "columns",
					title: translate(t, "card.columns"),
					desc: translate(t, "card.columns.desc"),
					control: (0, react.createElement)("div", { className: "dms_sliderBox" }, [(0, react.createElement)("input", {
						key: "r",
						type: "range",
						className: "dms_slider",
						min: COLUMN_CHOICES[0],
						max: COLUMN_CHOICES[COLUMN_CHOICES.length - 1],
						step: 1,
						value: columnValue,
						disabled: !writable,
						"aria-label": translate(t, "card.columns"),
						"aria-valuetext": translate(t, "card.columns.value", { n: columnValue }),
						onChange: (event) => {
							sliderMove(event.target.value);
						},
						onPointerUp: () => {
							sliderCommit();
						},
						onPointerCancel: () => {
							sliderCommit();
						},
						onKeyUp: () => {
							sliderCommit();
						},
						onBlur: () => {
							sliderCommit();
						}
					}), (0, react.createElement)("span", {
						key: "v",
						className: "dms_sliderVal"
					}, String(columnValue))])
				}));
				if (failedField !== null) rows.push((0, react.createElement)("div", {
					key: "fail",
					className: "dms_setFail"
				}, translate(t, "card.saveFailed")));
				if (!writable) rows.push((0, react.createElement)("div", {
					key: "ro",
					className: "dms_setDesc"
				}, translate(t, "card.readonly")));
			}
			return (0, react.createElement)("div", { className: `dms_setCard${open ? " dms_setCardOpen" : ""}` }, [(0, react.createElement)(Header, {
				key: "head",
				t,
				open,
				onToggle: () => {
					setOpen((current) => !current);
				}
			}), open && (0, react.createElement)("div", {
				key: "body",
				className: "dms_setBody"
			}, [...rows, (0, react.createElement)("div", {
				key: "star",
				className: "dms_setStar",
				ref: mountStarRef
			})])]);
		}
		// src/client/host-api.ts
		/** 单次 host 调用超时（导入类大响应可单独放宽）。 */
		const FETCH_TIMEOUT = 2e4;
		/** POST 一个 JSON body，返回整条记录。 */
		function callHostAny(method, body, timeout = FETCH_TIMEOUT) {
			const controller = typeof AbortController === "undefined" ? void 0 : new AbortController();
			const timer = typeof setTimeout === "function" ? setTimeout(() => {
				controller?.abort();
			}, timeout) : void 0;
			return fetch(`/spiral-dispatcher/api/${method}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
				signal: controller?.signal
			}).then((res) => res.ok ? res.json() : Promise.reject(/* @__PURE__ */ new Error(`HTTP ${res.status}`))).catch((err) => ({
				ok: false,
				error: err instanceof DOMException && err.name === "AbortError" ? "Таймаут запроса" : String(err instanceof Error ? err.message : err)
			})).finally(() => {
				if (timer !== void 0) clearTimeout(timer);
			});
		}
		/**
		* 兼容别名：合并包时代的 `callSteward` 与 `callHostAny` 同实现（同一 fenced
		* 路由、同一返回形状），保留调用面不迁移。
		*/
		const callSteward = callHostAny;
		/** Ревизия мутаций Диспетчерской из последнего каталога/ответа хоста. */
		let lastCatalogRevision;
		/** Запомнить ревизию из ответа хоста (успех или version-conflict). */
		function rememberRevision(res) {
			if (res !== null && typeof res === "object" && typeof res.revision === "number") lastCatalogRevision = res.revision;
			return res;
		}
		/** Мутация с optimistic version: шлёт ожидаемую ревизию и обновляет её из ответа. */
		function callRevisionMutation(method, body) {
			return callHostAny(method, {
				...body,
				...typeof lastCatalogRevision === "number" ? { expectedRevision: lastCatalogRevision } : {}
			}).then(rememberRevision);
		}
		/** POST 到 items 形状的 fenced 方法（管理台语料 session-catalog 用）。 */
		async function callStewardItems(method, body) {
			const res = rememberRevision(await callHostAny(method, body));
			if (res.ok === true && Array.isArray(res.items)) return {
				ok: true,
				items: res.items
			};
			return {
				ok: false,
				items: [],
				error: res.error ?? "Ошибка запроса"
			};
        }
        /** Серверная пагинация каталога: страницы по 500, пока offset < total. */
        async function loadCatalogPaged(body = {}, pageSize = 500) {
          const items = [];
          let offset = 0;
          let total = Infinity;
          for (let guard = 0; guard < 100 && offset < total; guard += 1) {
            const res = rememberRevision(await callHostAny("session-catalog", { ...body, offset, limit: pageSize }));
            if (!(res && res.ok === true && Array.isArray(res.items))) return { ok: false, items: [], error: res?.error ?? "Ошибка запроса" };
            items.push(...res.items);
            if (res.items.length === 0) break;
            offset += res.items.length;
            if (!Number.isFinite(Number(res.total))) break;
            total = Number(res.total);
          }
          if (Number.isFinite(total) && offset < total) return { ok: false, items, error: "каталог больше 50 000 записей — нужна более узкая выборка" };
          return { ok: true, items };
        }
        /** Одна страница каталога (по умолчанию limit 500): весь каталог заранее не тянем. */
        async function loadCatalogPage(body = {}, offset = 0, pageSize = 500) {
          const res = rememberRevision(await callHostAny("session-catalog", { ...body, offset, limit: pageSize }));
          if (!(res && res.ok === true && Array.isArray(res.items))) return { ok: false, items: [], total: 0, error: res?.error ?? "Ошибка запроса" };
          const total = Number.isFinite(Number(res.total)) ? Number(res.total) : res.items.length;
          return { ok: true, items: res.items, total, offset, limit: pageSize };
        }
		/**
		* 解析**一个** SSE 帧（不含结尾空行分隔）。
		*
		* 容错约定：容忍 `\r\n`；`:` 开头是注释（心跳 `: ping`）；空行忽略；多行 `data:`
		* 按规范用 `\n` 拼接；没有 `data:` 字段（如纯心跳）返回 undefined。
		* **不 JSON.parse、不抛**：解析与业务解码分开，才好在 node 里单测。
		*/
		function parseSseBlock(raw) {
			let event = "";
			const data = [];
			for (const line of raw.split(/\r?\n/)) {
				if (line === "" || line.startsWith(":")) continue;
				const colon = line.indexOf(":");
				const field = colon === -1 ? line : line.slice(0, colon);
				let value = colon === -1 ? "" : line.slice(colon + 1);
				if (value.startsWith(" ")) value = value.slice(1);
				if (field === "event") event = value;
				else if (field === "data") data.push(value);
			}
			if (data.length === 0) return void 0;
			return {
				event: event === "" ? "message" : event,
				data: data.join("\n")
			};
		}
		/**
		* 标题分帧流（`session-catalog-stream`，POST + text/event-stream）。
		*
		* 不用 `EventSource`：fenced 路由只收 POST，`EventSource` 只能 GET 且带不了 body。
		* 因此自己读 `ReadableStream`，自己按 `\n\n` 切块。
		* 失败一律经 `onError` 汇报（不抛）：列表在流失败时必须保持可用。
		* @param sessionIds - 待补标题的会话（首屏里的 `titleSource: 'pending'`）。
		* @param handlers - 逐条标题 / 结束 / 错误回调。
		* @returns `{ abort }`：组件卸载或重取时必须调用，宿主会立刻停读。
		*/
		function streamCatalogTitles(sessionIds, handlers) {
			const controller = typeof AbortController === "undefined" ? void 0 : new AbortController();
			let cancelled = false;
			const dispatch = (block) => {
				const message = parseSseBlock(block);
				if (message === void 0) return;
				if (message.event === "done") {
					try {
						handlers.onDone?.(JSON.parse(message.data));
					} catch {
						handlers.onDone?.({
							resolved: 0,
							pending: 0
						});
					}
					return;
				}
				if (message.event !== "message" && message.event !== "title") return;
				try {
					const parsed = JSON.parse(message.data);
					if (typeof parsed.sessionId === "string") handlers.onTitle(parsed);
				} catch {}
			};
			const run = async () => {
				try {
					const res = await fetch("/spiral-dispatcher/api/session-catalog-stream", {
						method: "POST",
						headers: {
							"content-type": "application/json",
							accept: "text/event-stream"
						},
						body: JSON.stringify({ sessionIds: [...sessionIds] }),
						signal: controller?.signal
					});
					if (!res.ok || res.body === null) {
						handlers.onError?.(`HTTP ${res.status}`);
						return;
					}
					const reader = res.body.getReader();
					const decoder = new TextDecoder();
					let buffer = "";
					try {
						for (;;) {
							const { value, done } = await reader.read();
							if (done) break;
							buffer += decoder.decode(value, { stream: true });
							for (;;) {
								const match = /\r?\n\r?\n/.exec(buffer);
								if (match === null) break;
								const block = buffer.slice(0, match.index);
								buffer = buffer.slice(match.index + match[0].length);
								dispatch(block);
							}
						}
						buffer += decoder.decode();
						if (buffer.trim() !== "") dispatch(buffer);
					} finally {
						try {
							await reader.cancel();
						} catch {}
					}
				} catch (err) {
					if (cancelled) return;
					handlers.onError?.(String(err instanceof Error ? err.message : err));
				}
			};
			run();
			return { abort: () => {
				cancelled = true;
				controller?.abort();
			} };
		}
		/**
		* 删除入口**双开关**探针（F3 修，新老两臂共用）：一次 `session-health-status`
		* 同时取回 `directDelete` 与 `historyFiles`，交给 `deleteEntryVisible` 判定。
		* 探针失败 / 字段缺席一律返回隐藏方向（directDelete=false、historyFiles=false）。
		*/
		async function probeDeleteSwitches() {
			const res = await callHostAny("session-health-status", {});
			if (res.ok !== true) return {
				directDelete: false,
				historyFiles: false
			};
			return {
				directDelete: res.switches?.directDelete === true,
				historyFiles: res.switches?.historyFiles !== false
			};
		}
		/**
		* Open a session through whichever face the running host offers:
		* `uiWorkspace.openSession` first (0.1.7+), the pre-0.1.7 `sessions.open` as
		* fallback. Neither present → silent no-op.
		*/
		function openSessionThrough(get, sessionId) {
			const uiWorkspace = get("uiWorkspace");
			if (uiWorkspace !== void 0 && typeof uiWorkspace.openSession === "function") {
				uiWorkspace.openSession(sessionId);
				return;
			}
			const sessions = get("sessions");
			if (sessions !== void 0 && typeof sessions.open === "function") sessions.open(sessionId);
		}
		/** 下一帧（无 rAF 环境回退 setTimeout 0）。 */
		function nextFrame(run) {
			if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => {
				run();
			});
			else setTimeout(run, 0);
		}
		/**
		* 从管理台打开会话（面板页 / 对话框共用）。
		*
		* 三件事让它只需**一次点击**，且不会把面板“坑”掉：
		*
		* 1. **先退面板页再导航**（可选再延到下一帧，见 `defer`）：避免“第一次点击只关页”；
		* 2. **先判能力再动手**：导航服务缺席时提前失败，不会出现“面板已关、会话没打开”；
		* 3. **全程 try/catch**：失败回一条错误（或触发 `restorePanel` + `onDeferredError`），
		*    绝不把整个管理台报错白屏或异常弹出去。
		* @param get - 宿主服务取值器（`ctx.get`）。
		* @param sessionId - 目标会话 id。
		* @param options - 退页/恢复/延迟选项。
		* @returns `ok`、失败原因与是否已延迟。
		*/
		function openSessionSafely(get, sessionId, options = {}) {
			const id = typeof sessionId === "string" ? sessionId.trim() : "";
			if (id === "") return {
				ok: false,
				error: "Не указан корректный id сессии"
			};
			let canNavigate = false;
			try {
				const uiWorkspace = get("uiWorkspace");
				const sessions = get("sessions");
				canNavigate = uiWorkspace !== void 0 && typeof uiWorkspace.openSession === "function" || sessions !== void 0 && typeof sessions.open === "function";
			} catch {
				canNavigate = false;
			}
			if (!canNavigate) return {
				ok: false,
				error: "Сервис навигации хоста недоступен (нет uiWorkspace / sessions)"
			};
			const navigate = () => {
				try {
					openSessionThrough(get, id);
					return { ok: true };
				} catch (err) {
					const message = String(err instanceof Error ? err.message : err);
					try {
						options.restorePanel?.();
					} catch {}
					return {
						ok: false,
						error: message
					};
				}
			};
			try {
				options.exitPanel?.();
			} catch {}
			if (options.defer !== true) return navigate();
			nextFrame(() => {
				const outcome = navigate();
				if (outcome.ok === false) options.onDeferredError?.(outcome.error ?? "");
			});
			return {
				ok: true,
				deferred: true
			};
		}
		// src/client/bridge-scope.ts
		/** 与宿主 settings-bridge.ts 的命名空间键一致（存储键稳定承诺）。 */
		const STEWARD_NS = "manage-session";
		const shared = {
			steward: {},
			status: "loading",
			writable: false,
			revision: void 0
		};
		const listeners = /* @__PURE__ */ new Set();
		let describeInFlight;
		function notify() {
			for (const listener of [...listeners]) try {
				listener();
			} catch {}
		}
		function replaceDoc(next) {
			Object.assign(shared, next);
			notify();
		}
		/** 首个订阅触发一次 describe；并发调用共享同一 in-flight promise。 */
		function ensureDescribe() {
			if (describeInFlight !== void 0) return describeInFlight;
			describeInFlight = callHostAny("settings-describe", {}).then((res) => {
				if (res.ok === true && res.namespaces !== null && typeof res.namespaces === "object") replaceDoc({
					steward: res.namespaces[STEWARD_NS] ?? {},
					status: "ready",
					writable: res.writable === true,
					revision: typeof res.revision === "number" ? res.revision : void 0
				});
				else replaceDoc({
					status: "unavailable",
					writable: false
				});
			}).catch(() => {
				replaceDoc({
					status: "unavailable",
					writable: false
				});
			}).finally(() => {
				describeInFlight = void 0;
			});
			return describeInFlight;
		}
		/** 组装一个视图 scope。`ns` 决定读/写哪个命名空间文档。 */
		function makeBridgeScope(ns, keyOf) {
			let snapshot = {
				status: "loading",
				value: void 0,
				revision: void 0,
				writable: false
			};
			const refresh = () => {
				const next = {
					status: shared.status,
					value: shared.status === "ready" ? { ...keyOf(shared) } : void 0,
					revision: shared.revision,
					writable: shared.writable
				};
				if (next.status !== snapshot.status || next.writable !== snapshot.writable || next.revision !== snapshot.revision || JSON.stringify(next.value ?? null) !== JSON.stringify(snapshot.value ?? null)) snapshot = next;
			};
			return {
				getSnapshot: () => {
					refresh();
					return snapshot;
				},
				subscribe: (listener) => {
					listeners.add(listener);
					ensureDescribe();
					return () => {
						listeners.delete(listener);
					};
				},
				set: async (field, value) => {
					if (shared.status !== "ready" || shared.writable === false) throw new Error("Мост настроек недоступен для записи (describe не готов или хост только для чтения)");
					const before = keyOf(shared)[field];
					keyOf(shared)[field] = value;
					refresh();
					const res = await callHostAny("settings-mutate", {
						ns,
						fields: { [field]: value },
						...shared.revision === void 0 ? {} : { expectedRevision: shared.revision }
					});
					if (res.ok !== true && res.code === "version-conflict" && typeof res.revision === "number") shared.revision = res.revision;
					if (res.ok === true && res.namespaces !== null && typeof res.namespaces === "object") replaceDoc({
						steward: res.namespaces[STEWARD_NS] ?? shared.steward,
						revision: typeof res.revision === "number" ? res.revision : shared.revision
					});
					else {
						keyOf(shared)[field] = before;
						refresh();
						throw new Error(res.error ?? "Не удалось записать настройки");
					}
				}
			};
		}
		let stewardScope;
		/** 管家卡/管家入口的桥 scope（命名空间 manage-session）。 */
		function stewardBridgeScope() {
			stewardScope ??= makeBridgeScope(STEWARD_NS, (doc) => doc.steward);
			return stewardScope;
		}
		/**
		* 原生句柄 + 桥的合成 scope：原生快照**在任意时刻**观测到 unavailable（出生
		* 死或 loading→死，0.1.7 上 steward 条目的 configForms 实测后者）就地读桥，
		* 不做 apply 期时序猜测。写侧同理：原生 unavailable 即走桥（桥在无 legacy
		* settings 服务的宿主上 set 会显式拒绝，卡片保持只读真值）。双订阅：桥的
		* describe 全页一次（模块单例），代价可忽略。
		*/
		function withBridgeFallback(native, bridge) {
			if (native === void 0) return bridge;
			return {
				getSnapshot: () => {
					const snap = native.getSnapshot();
					return snap.status === "unavailable" ? bridge.getSnapshot() : snap;
				},
				subscribe: (listener) => {
					const offNative = native.subscribe(listener);
					const offBridge = bridge.subscribe(listener);
					return () => {
						offNative();
						offBridge();
					};
				},
				set: async (field, value) => {
					if (native.getSnapshot().status === "unavailable") return bridge.set(field, value);
					return native.set(field, value);
				}
			};
		}
		/** All shipped dictionaries by locale id. */
		const dictionaries = {
			zh: {
				"domain.all": "全部",
				"filter.favorites": "收藏",
				"group.collapse": "收拢/展开本组",
				"group.collapseAll": "全部收拢",
				"group.expandAll": "全部展开",
				"manage.batch.archive": "归档",
				"manage.batch.confirm": "确认删除",
				"manage.batch.delete": "删除",
				"manage.batch.unarchive": "取消归档",
				"manage.batch.working": "执行中…",
				"manage.done.archive": "已归档 {n} 个会话。",
				"manage.done.error": "操作失败：{error}",
				"manage.done.failed": " · {n} 个未生效：{reason}",
				"manage.done.pending": " · {n} 个没删干净，已留在墓碑区（脚本 tombstones 可清理）",
				"manage.cleanup.title": "清理区",
				"manage.cleanup.pending": "{n} 条待清理",
				"manage.cleanup.empty": "无残留（墓碑区为空）",
				"manage.cleanup.retry": "重试删除",
				"manage.cleanup.forget": "撤销墓碑",
				"manage.cleanup.forgot": "已撤销 {n} 条墓碑",
				"manage.cleanup.copy": "复制命令",
				"manage.cleanup.copied": "已复制",
				"manage.cleanup.script": "确定性清理脚本（先完全退出 DSH，再直接执行；以下为当前安装路径）：",
				"manage.cleanup.commandsHint": "只读 = 不改任何文件；写入·可还原 = 搬回收站 / 压缩归档 / 还原；破坏性 = 不可恢复。",
				"manage.cleanup.kind.read": "只读",
				"manage.cleanup.kind.write": "写入·可还原",
				"manage.cleanup.kind.destroy": "破坏性",
				"manage.cleanup.cmd.list": "分类清单：哪些能清理、哪些是空会话/编码名会话（不写任何东西）",
				"manage.cleanup.cmd.tombstones": "墓碑区：只看没删干净的条目",
				"manage.cleanup.cmd.ledger": "台账：历史清理 / 压缩 / 还原记录",
				"manage.cleanup.cmd.trash": "搬进回收站：先归档，再移动会话目录与投影缓存（可还原）",
				"manage.cleanup.cmd.compact": "按周期压缩：合并成 .tar.zst 并清空散目录（可从归档还原）",
				"manage.cleanup.cmd.restore": "还原：从回收站或归档搬回原路径",
				"manage.cleanup.cmd.destroy": "永久销毁批次：不可恢复，必须带 --yes",
				"manage.cleanup.copyOne": "复制",
				"manage.done.purge": "已清理 {n} 个会话。",
				"manage.done.restart": "需重启 DSH 后在侧栏完全生效。",
				"manage.done.unarchive": "已取消归档 {n} 个会话。",
				"manage.group.nocwd": "（未分组）",
				"manage.hint": "按工作区分组，勾选后批量操作；删除不可撤销。",
				"manage.hint.open": "单击只选中卡片，双击才打开会话（误点不会把你抛出管理台）。",
				"manage.open.dismiss": "关闭提示",
				"manage.open.failed": "打不开会话「{id}」",
				"manage.row.openHint": "「{title}」— 双击打开会话",
				"manage.restartHint": "优先走宿主内存 API 即时生效（0.1.7+ 归档/取消归档免重启）；不可用时直写存储文件，重启后侧栏生效。",
				"manage.search": "搜索会话…",
				"manage.selected": "已选 {n}",
				"manage.selectGroup": "全选/取消本组",
				"manage.title.pending": "正在读取标题…",
				"panel.loadingSessions": "正在读取会话列表…",
				"panel.noMatch": "没有匹配的会话。",
				"panel.noSessions": "暂无会话",
				"panel.untitled": "(未命名)",
				"tag.archived": "归档",
				"workspace.label": "工作区",
				"workspace.less": "收起",
				"workspace.more": "还有 {n} 个",
				"star.on": "已收藏",
				"star.off": "未收藏",
				"domain.active": "活跃",
				"domain.archived": "归档",
				"row.pin": "已置顶",
				"row.unpin": "已取消置顶",
				"row.rename": "已重命名",
				"row.renameEmpty": "名称不能为空",
				"row.renameFailed": "重命名失败",
				"row.pinAction": "置顶",
				"row.unpinAction": "取消置顶",
				"row.renameAction": "重命名",
				"row.cloneAction": "分叉会话",
				"row.clone": "已分叉为新会话 {id}",
				"row.cloneFailed": "分叉会话失败",
				"row.copyId": "复制 UUID",
				"row.idCopied": "已复制 UUID",
				"row.explorer": "资源管理器",
				"row.git": "Git 工具",
				"row.pinFailed": "置顶失败",
				"row.unpinFailed": "取消置顶失败",
				"row.archivedHint": "归档会话不支持此操作",
				"row.openFailed": "打开失败",
				"move.action": "移动到工作区",
				"move.done": "已移动到「{title}」，移动履历已记录",
				"move.failed": "移动失败：{error}",
				"move.loadFailed": "读取工区列表失败：{error}",
				"move.liveHint": "会话打开中，关闭后可移动",
				"move.batch": "移动到工作区",
				"move.done.batch": "已移动 {n} 个会话到「{title}」，移动履历已记录",
				"move.done.partial": "成功 {moved} 个，失败 {n} 个（{reason}）",
				"move.none": "没有可移动的会话",
				"move.menuLabel": "移动到工作区",
				"move.submenuEmpty": "没有可用的工作区",
				"move.liveSkipped": "会话打开中，已跳过",
				"move.pickerSubBatch": "已选 {n} 个",
				"move.toast.failedList": "失败 {n} 个",
				"move.restartNeeded": "（工区记账只写入了文件，重启 DSH 后侧栏才归位）",
				"move.close": "取消",
				"row.deleteAction": "删除会话",
				"row.deleteConfirm": "确认删除",
				"row.moveCancel": "取消",
				"card.columns": "每行会话数",
				"card.columns.desc": "1 列用大卡显示：标题更大、信息与动作常显。"
			},
			en: {
				"domain.all": "All",
				"filter.favorites": "Favorites",
				"group.collapse": "Collapse/expand group",
				"group.collapseAll": "Collapse all",
				"group.expandAll": "Expand all",
				"manage.batch.archive": "Archive",
				"manage.batch.confirm": "Confirm delete",
				"manage.batch.delete": "Delete",
				"manage.batch.unarchive": "Unarchive",
				"manage.batch.working": "Working…",
				"manage.done.archive": "Archived {n} sessions.",
				"manage.done.error": "Operation failed: {error}",
				"manage.done.failed": " · {n} not applied: {reason}",
				"manage.done.pending": " · {n} not fully deleted, kept in the tombstone area (clean up via script tombstones)",
				"manage.cleanup.title": "Cleanup",
				"manage.cleanup.pending": "{n} awaiting cleanup",
				"manage.cleanup.empty": "No leftovers (tombstone area is empty)",
				"manage.cleanup.retry": "Retry delete",
				"manage.cleanup.forget": "Drop tombstone",
				"manage.cleanup.forgot": "Dropped {n} tombstone(s)",
				"manage.cleanup.copy": "Copy commands",
				"manage.cleanup.copied": "Copied",
				"manage.cleanup.script": "Deterministic cleanup script (quit DSH first, then run directly; paths below are the current install):",
				"manage.cleanup.commandsHint": "Read-only = touches nothing; Write/restorable = recycle bin / compaction / restore; Destructive = cannot be undone.",
				"manage.cleanup.kind.read": "read-only",
				"manage.cleanup.kind.write": "write/restorable",
				"manage.cleanup.kind.destroy": "destructive",
				"manage.cleanup.cmd.list": "Classified inventory: what can be cleaned, what are empty or encoded-id sessions (writes nothing)",
				"manage.cleanup.cmd.tombstones": "Tombstone area: only sessions that were not fully deleted",
				"manage.cleanup.cmd.ledger": "Ledger: history of cleanup / compaction / restore actions",
				"manage.cleanup.cmd.trash": "Move to the recycle bin: archive first, then move the session dir and projection cache (restorable)",
				"manage.cleanup.cmd.compact": "Compact by period: merge into .tar.zst and empty the loose dirs (restorable from the archive)",
				"manage.cleanup.cmd.restore": "Restore: move back from the bin or the archive",
				"manage.cleanup.cmd.destroy": "Destroy a batch permanently: cannot be undone, requires --yes",
				"manage.cleanup.copyOne": "Copy",
				"manage.done.purge": "Purged {n} sessions.",
				"manage.done.restart": "Restart DSH for the sidebar to fully reflect this.",
				"manage.done.unarchive": "Unarchived {n} sessions.",
				"manage.group.nocwd": "(no workspace)",
				"manage.hint": "Grouped by workspace; tick rows then batch-operate. Deletion is irreversible.",
				"manage.hint.open": "Single click only selects a card; double-click opens the session — a stray click won't throw you out of the console.",
				"manage.open.dismiss": "Dismiss",
				"manage.open.failed": "Couldn't open session \"{id}\"",
				"manage.row.openHint": "\"{title}\" — double-click to open the session",
				"manage.restartHint": "Prefers host in-memory APIs (0.1.7+ archive/unarchive apply instantly); falls back to direct storage-file edits, which need a restart.",
				"manage.search": "Search sessions…",
				"manage.selected": "{n} selected",
				"manage.selectGroup": "Toggle the whole group",
				"manage.title.pending": "Reading title…",
				"panel.loadingSessions": "Loading sessions…",
				"panel.noMatch": "No matching sessions.",
				"panel.noSessions": "No sessions",
				"panel.untitled": "(untitled)",
				"tag.archived": "Archived",
				"workspace.label": "Workspace",
				"workspace.less": "Collapse",
				"workspace.more": "{n} more",
				"star.on": "Favorited",
				"star.off": "Not favorited",
				"domain.active": "Active",
				"domain.archived": "Archived",
				"row.pin": "Pinned",
				"row.unpin": "Unpinned",
				"row.rename": "Renamed",
				"row.renameEmpty": "Name cannot be empty",
				"row.renameFailed": "Rename failed",
				"row.pinAction": "Pin",
				"row.unpinAction": "Unpin",
				"row.renameAction": "Rename",
				"row.cloneAction": "Fork session",
				"row.clone": "Forked as new session {id}",
				"row.cloneFailed": "Fork failed",
				"row.copyId": "Copy UUID",
				"row.idCopied": "UUID copied",
				"row.explorer": "Explorer",
				"row.git": "Git tool",
				"row.pinFailed": "Pin failed",
				"row.unpinFailed": "Unpin failed",
				"row.archivedHint": "Archived session: not supported",
				"row.openFailed": "Open failed",
				"move.action": "Move to workspace",
				"move.done": "Moved to “{title}”; move log recorded",
				"move.failed": "Move failed: {error}",
				"move.loadFailed": "Failed to load workspaces: {error}",
				"move.liveHint": "Session is open; close it to move",
				"move.batch": "Move to workspace",
				"move.done.batch": "Moved {n} sessions to “{title}”; move log recorded",
				"move.done.partial": "Moved {moved}, failed {n} ({reason})",
				"move.none": "No sessions to move",
				"move.menuLabel": "Move to workspace",
				"move.submenuEmpty": "No workspaces available",
				"move.liveSkipped": "Session is open; skipped",
				"move.pickerSubBatch": "{n} selected",
				"move.toast.failedList": "{n} failed",
				"move.restartNeeded": "(workspace accounting was written to disk only; the sidebar settles after a DSH restart)",
				"move.close": "Cancel",
				"row.deleteAction": "Delete session",
				"row.deleteConfirm": "Confirm delete",
				"row.moveCancel": "Cancel",
				"card.columns": "Sessions per row",
				"card.columns.desc": "1 column uses the large-card layout: bigger title, meta and actions always visible."
			},
			ja: {
				"panel.loadingSessions": "セッション一覧を読み込み中…",
				"panel.noMatch": "一致するセッションがありません。",
				"panel.noSessions": "セッションなし",
				"panel.untitled": "（無題）",
				"star.on": "お気に入り済み",
				"star.off": "未お気に入り",
				"domain.active": "活跃",
				"domain.archived": "归档",
				"row.pin": "ピン留め済み",
				"row.unpin": "ピン留め解除",
				"row.rename": "名前変更済み",
				"row.pinAction": "ピン留め",
				"row.unpinAction": "ピン留め解除",
				"row.renameAction": "名前変更",
				"row.cloneAction": "セッションを分岐",
				"row.copyId": "UUID コピー",
				"row.explorer": "エクスプローラー",
				"row.git": "Git ツール",
				"move.action": "ワークスペースへ移動",
				"move.done": "「{title}」へ移動しました（移動履歴を記録）",
				"move.failed": "移動に失敗しました：{error}",
				"move.loadFailed": "ワークスペース一覧の取得に失敗しました：{error}",
				"move.liveHint": "セッションが開いています。閉じてから移動してください",
				"move.batch": "ワークスペースへ移動",
				"move.done.batch": "{n} 件のセッションを「{title}」へ移動しました（移動履歴を記録）",
				"move.done.partial": "{moved} 件成功、{n} 件失敗（{reason}）",
				"move.none": "移動できるセッションがありません",
				"move.menuLabel": "ワークスペースへ移動",
				"move.submenuEmpty": "利用できるワークスペースがありません",
				"move.liveSkipped": "セッションが開いているためスキップしました",
				"move.pickerSubBatch": "{n} 件選択中",
				"move.toast.failedList": "{n} 件失敗",
				"move.close": "キャンセル",
				"row.deleteAction": "セッションを削除",
				"row.deleteConfirm": "削除を確定",
				"row.moveCancel": "キャンセル",
				"card.columns": "1 行あたりのセッション数",
				"card.columns.desc": "1 列は大きいカード表示：タイトル拡大、情報と操作を常時表示。",
				"row.clone": "新しいセッションとして分岐しました {id}",
				"row.cloneFailed": "分岐に失敗しました"
			},
			ko: {
				"panel.loadingSessions": "세션 목록 읽는 중…",
				"panel.noMatch": "일치하는 세션이 없습니다.",
				"panel.noSessions": "세션 없음",
				"panel.untitled": "(제목 없음)",
				"star.on": "즐겨찾기됨",
				"star.off": "즐겨찾기 안 됨",
				"domain.active": "활성",
				"domain.archived": "보관됨",
				"row.pin": "고정됨",
				"row.unpin": "고정 해제",
				"row.rename": "이름 변경됨",
				"row.pinAction": "고정",
				"row.unpinAction": "고정 해제",
				"row.renameAction": "이름 변경",
				"row.cloneAction": "세션 분기",
				"row.copyId": "UUID 복사",
				"row.explorer": "탐색기",
				"row.git": "Git 도구",
				"move.action": "워크스페이스로 이동",
				"move.done": "‘{title}’(으)로 이동했습니다. 이동 기록을 남겼습니다",
				"move.failed": "이동 실패: {error}",
				"move.loadFailed": "워크스페이스 목록을 읽지 못했습니다: {error}",
				"move.liveHint": "세션이 열려 있습니다. 닫은 뒤 이동하세요",
				"move.batch": "워크스페이스로 이동",
				"move.done.batch": "세션 {n}개를 ‘{title}’(으)로 이동했습니다. 이동 기록을 남겼습니다",
				"move.done.partial": "{moved}개 성공, {n}개 실패({reason})",
				"move.none": "이동할 세션이 없습니다",
				"move.menuLabel": "워크스페이스로 이동",
				"move.submenuEmpty": "사용할 수 있는 워크스페이스가 없습니다",
				"move.liveSkipped": "세션이 열려 있어 건너뛰었습니다",
				"move.pickerSubBatch": "{n}개 선택됨",
				"move.toast.failedList": "{n}개 실패",
				"move.close": "취소",
				"row.deleteAction": "세션 삭제",
				"row.deleteConfirm": "삭제 확인",
				"row.moveCancel": "취소",
				"card.columns": "행당 세션 수",
				"card.columns.desc": "1열은 큰 카드로 표시: 제목 확대, 정보와 동작 상시 표시.",
				"row.clone": "새 세션으로 분기했습니다 {id}",
				"row.cloneFailed": "분기 실패"
			},
			fr: {
				"panel.loadingSessions": "Chargement des sessions…",
				"panel.noMatch": "Aucune session correspondante.",
				"panel.noSessions": "Aucune session",
				"panel.untitled": "(sans titre)",
				"star.on": "En favori",
				"star.off": "Pas en favori",
				"domain.active": "Actives",
				"domain.archived": "Archivees",
				"row.pin": "Epinglee",
				"row.unpin": "Decrochee",
				"row.rename": "Renommee",
				"row.pinAction": "Épingler",
				"row.unpinAction": "Désépingler",
				"row.renameAction": "Renommer",
				"row.cloneAction": "Créer un embranchement",
				"row.copyId": "Copier UUID",
				"row.explorer": "Explorateur",
				"row.git": "Outil Git",
				"move.action": "Déplacer vers un espace",
				"move.done": "Déplacé vers « {title} » ; journal de déplacement enregistré",
				"move.failed": "Échec du déplacement : {error}",
				"move.loadFailed": "Impossible de lire les espaces : {error}",
				"move.liveHint": "Session ouverte ; fermez-la pour la déplacer",
				"move.batch": "Déplacer vers un espace de travail",
				"move.done.batch": "{n} sessions déplacées vers « {title} » ; journal enregistré",
				"move.done.partial": "{moved} réussies, {n} échouées ({reason})",
				"move.none": "Aucune session à déplacer",
				"move.menuLabel": "Déplacer vers un espace de travail",
				"move.submenuEmpty": "Aucun espace de travail disponible",
				"move.liveSkipped": "Session ouverte ; ignorée",
				"move.pickerSubBatch": "{n} sélectionnées",
				"move.toast.failedList": "{n} échouées",
				"move.close": "Annuler",
				"row.deleteAction": "Supprimer la session",
				"row.deleteConfirm": "Confirmer la suppression",
				"row.moveCancel": "Annuler",
				"card.columns": "Sessions par ligne",
				"card.columns.desc": "1 colonne = grande carte : titre plus grand, infos et actions toujours visibles.",
				"row.clone": "Nouvelle session créée par embranchement {id}",
				"row.cloneFailed": "Échec de l'embranchement"
			},
			de: {
				"panel.loadingSessions": "Sitzungen werden geladen…",
				"panel.noMatch": "Keine passenden Sitzungen.",
				"panel.noSessions": "Keine Sitzungen",
				"panel.untitled": "(unbenannt)",
				"star.on": "Favorit",
				"star.off": "Kein Favorit",
				"domain.active": "Aktive",
				"domain.archived": "Archiviert",
				"row.pin": "Angeheftet",
				"row.unpin": "Nicht angeheftet",
				"row.rename": "Umbenannt",
				"row.pinAction": "Anheften",
				"row.unpinAction": "Lösen",
				"row.renameAction": "Umbenennen",
				"row.cloneAction": "Sitzung abzweigen",
				"row.copyId": "UUID kopieren",
				"row.explorer": "Datei-Explorer",
				"row.git": "Git-Tool",
				"move.action": "In Arbeitsbereich verschieben",
				"move.done": "Nach „{title}“ verschoben; Verschiebeprotokoll gespeichert",
				"move.failed": "Verschieben fehlgeschlagen: {error}",
				"move.loadFailed": "Arbeitsbereiche konnten nicht geladen werden: {error}",
				"move.liveHint": "Session ist offen; zum Verschieben schließen",
				"move.batch": "In Arbeitsbereich verschieben",
				"move.done.batch": "{n} Sitzungen nach „{title}“ verschoben; Protokoll geschrieben",
				"move.done.partial": "{moved} erfolgreich, {n} fehlgeschlagen ({reason})",
				"move.none": "Keine Sitzungen zum Verschieben",
				"move.menuLabel": "In Arbeitsbereich verschieben",
				"move.submenuEmpty": "Keine Arbeitsbereiche verfügbar",
				"move.liveSkipped": "Sitzung ist offen; übersprungen",
				"move.pickerSubBatch": "{n} ausgewählt",
				"move.toast.failedList": "{n} fehlgeschlagen",
				"move.close": "Abbrechen",
				"row.deleteAction": "Session löschen",
				"row.deleteConfirm": "Löschen bestätigen",
				"row.moveCancel": "Abbrechen",
				"card.columns": "Sitzungen pro Zeile",
				"card.columns.desc": "1 Spalte = große Karte: größerer Titel, Infos und Aktionen immer sichtbar.",
				"row.clone": "Als neue Sitzung abgezweigt {id}",
				"row.cloneFailed": "Abzweigen fehlgeschlagen"
			},
			it: {
				"panel.loadingSessions": "Caricamento sessioni…",
				"panel.noMatch": "Nessuna sessione corrispondente.",
				"panel.noSessions": "Nessuna sessione",
				"panel.untitled": "(senza titolo)",
				"star.on": "Nei preferiti",
				"star.off": "Non nei preferiti",
				"domain.active": "Attive",
				"domain.archived": "Arcoviate",
				"row.pin": "Fissata",
				"row.unpin": "Non fissata",
				"row.rename": "Rinominata",
				"row.pinAction": "Fissa",
				"row.unpinAction": "Rimuovi fissaggio",
				"row.renameAction": "Rinomina",
				"row.cloneAction": "Crea diramazione",
				"row.copyId": "Copia UUID",
				"row.explorer": "Esplora risorse",
				"row.git": "Strumento Git",
				"move.action": "Sposta nell'area di lavoro",
				"move.done": "Spostata in «{title}»; registro dello spostamento salvato",
				"move.failed": "Spostamento non riuscito: {error}",
				"move.loadFailed": "Impossibile leggere le aree di lavoro: {error}",
				"move.liveHint": "Sessione aperta; chiudila per spostarla",
				"move.batch": "Sposta nell'area di lavoro",
				"move.done.batch": "{n} sessioni spostate in «{title}»; registro aggiornato",
				"move.done.partial": "{moved} riuscite, {n} fallite ({reason})",
				"move.none": "Nessuna sessione da spostare",
				"move.menuLabel": "Sposta nell'area di lavoro",
				"move.submenuEmpty": "Nessuna area di lavoro disponibile",
				"move.liveSkipped": "Sessione aperta; saltata",
				"move.pickerSubBatch": "{n} selezionate",
				"move.toast.failedList": "{n} fallite",
				"move.close": "Annulla",
				"row.deleteAction": "Elimina sessione",
				"row.deleteConfirm": "Conferma eliminazione",
				"row.moveCancel": "Annulla",
				"card.columns": "Sessioni per riga",
				"card.columns.desc": "1 colonna = scheda grande: titolo più grande, info e azioni sempre visibili.",
				"row.clone": "Diramata in una nuova sessione {id}",
				"row.cloneFailed": "Diramazione non riuscita"
			},
			ru: {
				"panel.loadingSessions": "Загрузка сессий…",
				"panel.noMatch": "Нет подходящих сессий.",
				"panel.noSessions": "Нет сессий",
				"panel.untitled": "(без названия)",
				"star.on": "В избранном",
				"star.off": "Не в избранном",
				"domain.active": "Активные",
				"domain.archived": "Архивированные",
				"row.pin": "Закреплено",
				"row.unpin": "Откреплено",
				"row.rename": "Переименовано",
				"row.pinAction": "Закрепить",
				"row.unpinAction": "Открепить",
				"row.renameAction": "Переименовать",
				"row.cloneAction": "Ответвить сессию",
				"row.copyId": "Копировать UUID",
				"row.explorer": "Проводник",
				"row.git": "Git-инструмент",
				"move.action": "Переместить в рабочую область",
				"move.done": "Перемещено в «{title}»; журнал перемещений записан",
				"move.failed": "Не удалось переместить: {error}",
				"move.loadFailed": "Не удалось прочитать рабочие области: {error}",
				"move.liveHint": "Сессия открыта; закройте её для перемещения",
				"move.batch": "Переместить в рабочую область",
				"move.done.batch": "Перемещено сессий: {n} в «{title}»; журнал записан",
				"move.done.partial": "Успешно {moved}, с ошибкой {n} ({reason})",
				"move.none": "Нет сессий для перемещения",
				"move.menuLabel": "Переместить в рабочую область",
				"move.submenuEmpty": "Нет доступных рабочих областей",
				"move.liveSkipped": "Сессия открыта; пропущена",
				"move.pickerSubBatch": "Выбрано: {n}",
				"move.toast.failedList": "С ошибкой: {n}",
				"move.close": "Отмена",
				"row.deleteAction": "Удалить сессию",
				"row.deleteConfirm": "Подтвердить удаление",
				"row.moveCancel": "Отмена",
				"card.columns": "Сессий в строке",
				"card.columns.desc": "1 колонка = крупная карточка: крупнее заголовок, информация и действия всегда видны.",
				"row.clone": "Ответвлено в новую сессию {id}",
				"row.cloneFailed": "Не удалось ответвить"
			,
				"domain.all": "Все",
				"filter.favorites": "Избранное",
				"group.collapse": "Свернуть/развернуть группу",
				"group.collapseAll": "Свернуть все",
				"group.expandAll": "Развернуть все",
				"manage.batch.archive": "Архивировать",
				"manage.batch.confirm": "Подтвердить удаление",
				"manage.batch.delete": "Удалить",
				"manage.batch.unarchive": "Разархивировать",
				"manage.batch.working": "Выполняю…",
				"manage.done.archive": "Архивировано сессий: {n}.",
				"manage.done.error": "Ошибка операции: {error}",
				"manage.done.failed": " · не применено: {n} ({reason})",
				"manage.done.pending": " · не удалось удалить {n}, оставлены в зоне tombstone (очистка скриптом tombstones)",
				"manage.cleanup.title": "Очистка",
				"manage.cleanup.pending": "Ожидают очистки: {n}",
				"manage.cleanup.empty": "Остатков нет (зона tombstone пуста)",
				"manage.cleanup.retry": "Повторить удаление",
				"manage.cleanup.forget": "Убрать tombstone",
				"manage.cleanup.forgot": "Убрано tombstone: {n}",
				"manage.cleanup.copy": "Копировать команды",
				"manage.cleanup.copied": "Скопировано",
				"manage.cleanup.script": "Детерминированный скрипт очистки (сначала полностью выйдите из DSH, затем запустите; ниже — текущий путь установки):",
				"manage.cleanup.commandsHint": "Только чтение = файлы не меняются; запись·обратимо = корзина / сжатие / восстановление; разрушительно = необратимо.",
				"manage.cleanup.kind.read": "только чтение",
				"manage.cleanup.kind.write": "запись·обратимо",
				"manage.cleanup.kind.destroy": "разрушительно",
				"manage.cleanup.cmd.list": "Классификация: что можно очистить, какие сессии пустые или с закодированными именами (ничего не записывает)",
				"manage.cleanup.cmd.tombstones": "Зона tombstone: только не до конца удалённые сессии",
				"manage.cleanup.cmd.ledger": "Журнал: история очисток / сжатия / восстановления",
				"manage.cleanup.cmd.trash": "В корзину: сначала архивировать, затем перенести каталог сессии и кэш проекции (можно восстановить)",
				"manage.cleanup.cmd.compact": "Сжатие по периодам: объединить в .tar.zst и очистить россыпь каталогов (можно восстановить из архива)",
				"manage.cleanup.cmd.restore": "Восстановить: вернуть из корзины или архива по исходному пути",
				"manage.cleanup.cmd.destroy": "Уничтожение пакета: необратимо, требуется --yes",
				"manage.cleanup.copyOne": "Копировать",
				"manage.done.purge": "Очищено сессий: {n}.",
				"manage.done.restart": "Перезапустите DSH, чтобы изменения полностью отразились в боковой панели.",
				"manage.done.unarchive": "Разархивировано сессий: {n}.",
				"manage.group.nocwd": "(без рабочей области)",
				"manage.hint": "Группировка по рабочей области; отметьте сессии и выполняйте пакетные действия; удаление необратимо.",
				"manage.hint.open": "Одиночный клик только выбирает карточку, двойной — открывает сессию (случайный клик не выбросит из консоли).",
				"manage.open.dismiss": "Закрыть подсказку",
				"manage.open.failed": "Не удалось открыть сессию «{id}»",
				"manage.row.openHint": "«{title}» — двойной клик для открытия сессии",
				"manage.restartHint": "Предпочтительно используются API памяти хоста (с 0.1.7 архивация/разархивация без перезапуска); если недоступны — запись в файлы хранилища, нужен перезапуск.",
				"manage.search": "Поиск сессий…",
				"manage.selected": "Выбрано: {n}",
				"manage.selectGroup": "Выбрать/снять всю группу",
				"manage.title.pending": "Чтение заголовка…",
				"tag.archived": "Архивировано",
				"workspace.label": "Рабочая область",
				"workspace.less": "Свернуть",
				"workspace.more": "ещё {n}",
				"row.renameEmpty": "Имя не может быть пустым",
				"row.renameFailed": "Не удалось переименовать",
				"row.idCopied": "UUID скопирован",
				"row.pinFailed": "Не удалось закрепить",
				"row.unpinFailed": "Не удалось открепить",
				"row.archivedHint": "Для архивной сессии операция недоступна",
				"row.openFailed": "Не удалось открыть",
				"move.restartNeeded": "(учёт рабочей области записан только в файл; боковая панель обновится после перезапуска DSH)"
			},
			es: {
				"panel.loadingSessions": "Cargando sesiones…",
				"panel.noMatch": "Sin sesiones coincidentes.",
				"panel.noSessions": "Sin sesiones",
				"panel.untitled": "(sin título)",
				"star.on": "En favoritos",
				"star.off": "No en favoritos",
				"domain.active": "Activas",
				"domain.archived": "Archivadas",
				"row.pin": "Fijada",
				"row.unpin": "No fijada",
				"row.rename": "Renombrada",
				"row.pinAction": "Fijar",
				"row.unpinAction": "Desfijar",
				"row.renameAction": "Renombrar",
				"row.cloneAction": "Bifurcar sesión",
				"row.copyId": "Copiar UUID",
				"row.explorer": "Explorador",
				"row.git": "Herramienta Git",
				"move.action": "Mover al espacio de trabajo",
				"move.done": "Movida a «{title}»; registro de movimiento guardado",
				"move.failed": "Error al mover: {error}",
				"move.loadFailed": "No se pudieron leer los espacios: {error}",
				"move.liveHint": "La sesión está abierta; ciérrala para moverla",
				"move.batch": "Mover al espacio de trabajo",
				"move.done.batch": "Se movieron {n} sesiones a «{title}»; registro guardado",
				"move.done.partial": "{moved} correctas, {n} fallidas ({reason})",
				"move.none": "No hay sesiones para mover",
				"move.menuLabel": "Mover al espacio de trabajo",
				"move.submenuEmpty": "No hay espacios de trabajo disponibles",
				"move.liveSkipped": "Sesión abierta; omitida",
				"move.pickerSubBatch": "{n} seleccionadas",
				"move.toast.failedList": "{n} fallidas",
				"move.close": "Cancelar",
				"row.deleteAction": "Eliminar sesión",
				"row.deleteConfirm": "Confirmar eliminación",
				"row.moveCancel": "Cancelar",
				"card.columns": "Sesiones por fila",
				"card.columns.desc": "1 columna = tarjeta grande: título mayor, información y acciones siempre visibles.",
				"row.clone": "Bifurcada como nueva sesión {id}",
				"row.cloneFailed": "Error al bifurcar"
			},
			pt: {
				"panel.loadingSessions": "Carregando sessões…",
				"panel.noMatch": "Nenhuma sessão correspondente.",
				"panel.noSessions": "Sem sessões",
				"panel.untitled": "(sem título)",
				"star.on": "Nos favoritos",
				"star.off": "Fora dos favoritos",
				"domain.active": "Ativas",
				"domain.archived": "Arquivadas",
				"row.pin": "Fixada",
				"row.unpin": "Desafixada",
				"row.rename": "Renomeada",
				"row.pinAction": "Fixar",
				"row.unpinAction": "Desafixar",
				"row.renameAction": "Renomear",
				"row.cloneAction": "Bifurcar sessão",
				"row.copyId": "Copiar UUID",
				"row.explorer": "Explorador",
				"row.git": "Ferramenta Git",
				"move.action": "Mover para a área de trabalho",
				"move.done": "Movida para «{title}»; registro de movimentação salvo",
				"move.failed": "Falha ao mover: {error}",
				"move.loadFailed": "Não foi possível ler as áreas de trabalho: {error}",
				"move.liveHint": "A sessão está aberta; feche-a para mover",
				"move.batch": "Mover para a área de trabalho",
				"move.done.batch": "{n} sessões movidas para “{title}”; registro gravado",
				"move.done.partial": "{moved} com sucesso, {n} com falha ({reason})",
				"move.none": "Nenhuma sessão para mover",
				"move.menuLabel": "Mover para a área de trabalho",
				"move.submenuEmpty": "Nenhuma área de trabalho disponível",
				"move.liveSkipped": "Sessão aberta; ignorada",
				"move.pickerSubBatch": "{n} selecionadas",
				"move.toast.failedList": "{n} com falha",
				"move.close": "Cancelar",
				"row.deleteAction": "Excluir sessão",
				"row.deleteConfirm": "Confirmar exclusão",
				"row.moveCancel": "Cancelar",
				"card.columns": "Sessões por linha",
				"card.columns.desc": "1 coluna = cartão grande: título maior, informações e ações sempre visíveis.",
				"row.clone": "Bifurcada como nova sessão {id}",
				"row.cloneFailed": "Falha ao bifurcar"
			}
		};
		/** Translate with {param} interpolation; falls back to zh, then the key itself. */
		function uiText(ru, en) {
			return dispatcherLang() === "en" ? en : ru;
		}
		const MAX_BATCH_SELECTION = 100;
		function translate$1(locale, key, params) {
			const dict = dictionaries[dispatcherLang()] || dictionaries.ru;
			const raw = dict && typeof dict[key] === "string" ? dict[key] : (dictionaries.en && dictionaries.en[key]) || key;
			if (params === void 0) return raw;
			return raw.replace(/\{(\w+)\}/gu, (_, name) => String(params[name] ?? `{${name}}`));
		}
		// src/client/locale-registry.ts
		/**
		* 注册给宿主 `locale` 服务的**合并字典**。
		*
		* 为什么需要这一层：本插件有两份客户端字典，各持半套键 ——
		*  - `locales.ts`：设置卡、面板外壳、体检、归档（宿主 `t` 与卡片 label 都读它）；
		*  - `manage-locales.ts`：管理台、清理区、**移动动作**（`move.*`）。
		*
		* 两者共用同一个命名空间 `dsh-manage-session`，而宿主 `locale.register(ns, dicts)`
		* 一个 NS 只认最后一次注册的字典。此前只注册了 `locales.ts`，于是 `manage-locales.ts`
		* 独有的键在宿主 `t` 里查不到 —— 宿主对缺键**原样返回 key**，界面就出现
		* `move.menuLabel`、`move.close` 这类原始键名（2.1.3-rc.0 实机：「…」菜单移动行）。
		*
		* 所以按 NS 合并后再注册。同名键以 `locales.ts` 为准：那批文案已在现有界面在用，
		* 不让合并顺手改掉它们的措辞（实测重叠仅 3 个键）。
		*/
		/**
		* 合并两份字典（`locales.ts` 优先）。
		* @returns locale id → { key → 文案 }，键集为两份字典的并集。
		*/
		function mergeDictionaries(base, extra) {
			const merged = {};
			for (const [id, dict] of Object.entries(base)) merged[id] = { ...dict };
			for (const [id, dict] of Object.entries(extra)) merged[id] = {
				...dict,
				...merged[id] ?? {}
			};
			return merged;
		}
		/** 交给 `locale.register(NS, …)` 的字典（两份字典的并集）。 */
		const registeredDictionaries = mergeDictionaries(dictionaries$1, dictionaries);
		// src/client/cleanup-panel.tsx
		/**
		* 清理页签（与「体检」并列的后台标签）：只看没删干净的墓碑 + 确定性清理命令。
		*
		* 为什么在这里而不是管理台底部（用户定标 2026-11-25）：管理台主视图只放会话本身；
		* 墓碑区是「删除没做干净」的运维面，和体检同属后台，集中在一个页签里更好找。
		*
		* 数据源（host 只返回待处理项）：
		* - `session-tombstones`：`pending-cleanup`（目录/缓存仍在）或墓碑失效的条目；
		* - `session-tombstone-forget`：实体已无才允许撤墓碑（实体还在必须走回收站）。
		*/
		/** 安装包内的脚本相对位置（host 拿不到绝对路径时的兜底）。 */
		const FALLBACK_SCRIPT = "node_modules/dsh-manage-session/scripts/session-purge.mjs";
		/** 路径含空白时加双引号（Windows/macOS 都能直接用）。 */
		function quotePath(path) {
			return /\s/.test(path) ? `"${path}"` : path;
		}
		/**
		* 按实际安装路径拼命令表（自适应）：
		* - 优先用 host 返回的 `scriptPath`（绝对路径，无需 cd）；
		* - 缺省回退到 profile 内的 node_modules 相对路径。
		*/
		function cleanupCommands(scriptPath) {
			const script = quotePath(scriptPath === "" ? FALLBACK_SCRIPT : scriptPath);
			return [
				{
					cmd: `node ${script} list`,
					kind: "read",
					descKey: "manage.cleanup.cmd.list"
				},
				{
					cmd: `node ${script} tombstones`,
					kind: "read",
					descKey: "manage.cleanup.cmd.tombstones"
				},
				{
					cmd: `node ${script} ledger`,
					kind: "read",
					descKey: "manage.cleanup.cmd.ledger"
				},
				{
					cmd: `node ${script} trash --class empty-session --archive-first`,
					kind: "write",
					descKey: "manage.cleanup.cmd.trash"
				},
				{
					cmd: `node ${script} compact --older-than 7 --window week`,
					kind: "write",
					descKey: "manage.cleanup.cmd.compact"
				},
				{
					cmd: `node ${script} restore --archive <period> [--ids <id,...>]`,
					kind: "write",
					descKey: "manage.cleanup.cmd.restore"
				},
				{
					cmd: `node ${script} purge --batch <batch> --yes`,
					kind: "destroy",
					descKey: "manage.cleanup.cmd.destroy"
				}
			];
		}
		/** 复制全部时的纯文本（顺序与面板一致）。 */
		function cleanupCommandsText(scriptPath) {
			return cleanupCommands(scriptPath).map((row) => row.cmd).join("\n");
		}
		const STYLE_ID$1 = "dmsc-cleanup-style";
		const CLEANUP_CSS = `
.dmsc_root{display:flex;flex-direction:column;gap:0;flex:1 1 auto;min-height:0;overflow:auto;padding:10px 12px 14px}
.dmsc_head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dmsc_title{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dmsc_tag{flex:none;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums}
.dmsc_tagPend{flex:none;color:var(--dsw-alias-state-warn-label,var(--dsw-alias-label-caption));font-size:10px;line-height:16px;border:1px solid currentColor;border-radius:999px;padding:0 6px;white-space:nowrap}
.dmsc_btn{height:26px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;border-radius:8px;padding:0 10px;font-size:12px;line-height:24px;white-space:nowrap}
.dmsc_btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dmsc_btn:disabled{cursor:not-allowed;opacity:.5}
.dmsc_btnDanger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dmsc_row{display:flex;align-items:center;gap:8px;margin-top:8px;min-width:0;padding:7px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px}
.dmsc_id{flex:none;font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dmsc_reason{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dmsc_cmd{margin:8px 0 0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));color:var(--dsw-alias-label-secondary);font-family:ui-monospace,Consolas,monospace;font-size:11px;line-height:17px;white-space:pre;overflow:auto;max-height:150px}
.dmsc_cmdRow{margin-top:8px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px}
.dmsc_cmdLine{display:flex;align-items:center;gap:8px;min-width:0}
.dmsc_kind{flex:none;font-size:10px;line-height:16px;border:1px solid currentColor;border-radius:999px;padding:0 6px;white-space:nowrap}
.dmsc_kindRead{color:var(--dsw-alias-label-caption)}
.dmsc_kindWrite{color:var(--dsw-alias-state-business-primary,var(--dsw-alias-label-secondary))}
.dmsc_kindDestroy{color:var(--dsw-alias-state-error-primary)}
.dmsc_cmdText{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dmsc_cmdDesc{margin-top:4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}
.dmsc_hint{margin-top:8px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;word-break:break-all}
.dmsc_msg{margin-top:8px;font-size:12px;line-height:18px}
.dmsc_ok{color:var(--dsw-alias-label-secondary)}
.dmsc_err{color:var(--dsw-alias-state-error-primary)}
`;
		/** 注入清理页签样式（卸载即移除）。 */
		function useCleanupStyles() {
			(0, react.useEffect)(() => {
				if (document.getElementById(STYLE_ID$1) !== null) return;
				const tag = document.createElement("style");
				tag.id = STYLE_ID$1;
				tag.textContent = CLEANUP_CSS;
				document.head.appendChild(tag);
				return () => {
					if (tag.parentNode !== null) tag.parentNode.removeChild(tag);
				};
			}, []);
		}
		/** 清理页签主体。 */
		function CleanupPanel() {
			const [rows, setRows] = (0, react.useState)(null);
			const [ledger, setLedger] = (0, react.useState)("");
			const [scriptPath, setScriptPath] = (0, react.useState)("");
			const [busy, setBusy] = (0, react.useState)(false);
			const [message, setMessage] = (0, react.useState)(null);
			const [copied, setCopied] = (0, react.useState)(false);
			const [copiedCmd, setCopiedCmd] = (0, react.useState)("");
			useCleanupStyles();
			/** 只读拉一次：host 只返回没删干净的条目，并带上脚本绝对路径。 */
			const refresh = () => {
				callSteward("session-tombstones", {}).then((res) => {
					if (!res.ok) return;
					setRows(Array.isArray(res.pending) ? res.pending : []);
					setLedger(res.ledger ?? "");
					setScriptPath(typeof res.scriptPath === "string" ? res.scriptPath : "");
				});
			};
			(0, react.useEffect)(refresh, []);
			/** 重试删除：复用 purge（先归档 → detach → 删盘 → 后置校验）。 */
			const retry = (sessionId) => {
				if (busy) return;
				setBusy(true);
				callSteward("session-history-purge", { sessionIds: [sessionId], confirm: true }).then((res) => {
					setBusy(false);
					const residual = res.pendingCleanup ?? [];
					const reason = res.failures?.[0]?.reason;
					const text = res.ok !== true ? translate$1(void 0, "manage.done.error", { error: res.error ?? "?" }) : residual.length > 0 ? translate$1(void 0, "manage.done.pending", { n: residual.length }) : `${translate$1(void 0, "manage.done.purge", { n: 1 })}${reason === void 0 ? "" : ` · ${reason}`}`;
					setMessage({
						text,
						ok: res.ok !== false
					});
					refresh();
				});
			};
			/** 撤墓碑：仅实体已无时允许（host 侧会再校验）。 */
			const forget = (sessionId) => {
				if (busy) return;
				setBusy(true);
				callSteward("session-tombstone-forget", { sessionIds: [sessionId] }).then((res) => {
					setBusy(false);
					setMessage({
						text: res.ok ? translate$1(void 0, "manage.cleanup.forgot", { n: res.forgotten ?? 1 }) : translate$1(void 0, "manage.done.error", { error: res.error ?? "?" }),
						ok: res.ok
					});
					refresh();
				});
			};
			/** 一键复制全部命令（剪贴板被拒时静默）。 */
			const copy = () => {
				const clipboard = typeof navigator === "undefined" ? void 0 : navigator.clipboard;
				if (clipboard === void 0) return;
				clipboard.writeText(cleanupCommandsText(scriptPath)).then(() => {
					setCopied(true);
					setTimeout(() => {
						setCopied(false);
					}, 1500);
				}).catch(() => {});
			};
			/** 复制单条命令（便于只跑查看类命令）。 */
			const copyOne = (cmd) => {
				const clipboard = typeof navigator === "undefined" ? void 0 : navigator.clipboard;
				if (clipboard === void 0) return;
				clipboard.writeText(cmd).then(() => {
					setCopiedCmd(cmd);
					setTimeout(() => {
						setCopiedCmd("");
					}, 1500);
				}).catch(() => {});
			};
			const list = rows ?? [];
			const commands = cleanupCommands(scriptPath);
			return (0, react.createElement)("section", { className: "dmsc_root" }, [
				(0, react.createElement)("div", {
					key: "head",
					className: "dmsc_head"
				}, [
					(0, react.createElement)("span", {
						key: "title",
						className: "dmsc_title"
					}, translate$1(void 0, "manage.cleanup.title")),
					list.length > 0 ? (0, react.createElement)("span", {
						key: "count",
						className: "dmsc_tagPend"
					}, translate$1(void 0, "manage.cleanup.pending", { n: list.length })) : (0, react.createElement)("span", {
						key: "count",
						className: "dmsc_tag"
					}, translate$1(void 0, "manage.cleanup.empty")),
					(0, react.createElement)("button", {
						key: "copy",
						type: "button",
						className: "dmsc_btn",
						title: cleanupCommandsText(scriptPath),
						onClick: copy
					}, translate$1(void 0, copied ? "manage.cleanup.copied" : "manage.cleanup.copy"))
				]),
				...message === null ? [] : [(0, react.createElement)("div", {
					key: "msg",
					className: `dmsc_msg ${message.ok ? "dmsc_ok" : "dmsc_err"}`,
					role: "status"
				}, message.text)],
				...list.map((row) => (0, react.createElement)("div", {
					key: row.sessionId,
					className: "dmsc_row"
				}, [
					(0, react.createElement)("span", {
						key: "id",
						className: "dmsc_id",
						title: row.sessionId
					}, row.sessionId.length > 34 ? `${row.sessionId.slice(0, 34)}…` : row.sessionId),
					(0, react.createElement)("span", {
						key: "state",
						className: "dmsc_tagPend"
					}, row.entityExists ? row.state : "stale"),
					(0, react.createElement)("span", {
						key: "reason",
						className: "dmsc_reason",
						title: row.reason !== "" ? row.reason : row.cwd
					}, row.reason !== "" ? row.reason : row.cwd !== "" ? row.cwd : "—"),
					(0, react.createElement)("button", {
						key: "retry",
						type: "button",
						className: "dmsc_btn",
						disabled: busy,
						onClick: () => {
							retry(row.sessionId);
						}
					}, translate$1(void 0, "manage.cleanup.retry")),
					...row.entityExists ? [] : [(0, react.createElement)("button", {
						key: "forget",
						type: "button",
						className: "dmsc_btn dmsc_btnDanger",
						disabled: busy,
						onClick: () => {
							forget(row.sessionId);
						}
					}, translate$1(void 0, "manage.cleanup.forget"))]
				])),
				(0, react.createElement)("div", {
					key: "scriptHead",
					className: "dmsc_hint"
				}, translate$1(void 0, "manage.cleanup.script")),
				(0, react.createElement)("div", {
					key: "scriptHint",
					className: "dmsc_hint",
					style: { marginTop: "4px" }
				}, translate$1(void 0, "manage.cleanup.commandsHint")),
				...commands.map((row) => (0, react.createElement)("div", {
					key: row.cmd,
					className: "dmsc_cmdRow"
				}, [(0, react.createElement)("div", {
					key: "line",
					className: "dmsc_cmdLine"
				}, [
					(0, react.createElement)("span", {
						key: "kind",
						className: `dmsc_kind ${row.kind === "read" ? "dmsc_kindRead" : row.kind === "write" ? "dmsc_kindWrite" : "dmsc_kindDestroy"}`
					}, translate$1(void 0, row.kind === "read" ? "manage.cleanup.kind.read" : row.kind === "write" ? "manage.cleanup.kind.write" : "manage.cleanup.kind.destroy")),
					(0, react.createElement)("code", {
						key: "cmd",
						className: "dmsc_cmdText",
						title: row.cmd
					}, row.cmd),
					(0, react.createElement)("button", {
						key: "copyOne",
						type: "button",
						className: "dmsc_btn",
						onClick: () => {
							copyOne(row.cmd);
						}
					}, translate$1(void 0, copiedCmd === row.cmd ? "manage.cleanup.copied" : "manage.cleanup.copyOne"))
				]), (0, react.createElement)("div", {
					key: "desc",
					className: "dmsc_cmdDesc"
				}, translate$1(void 0, row.descKey))])),
				...ledger === "" ? [] : [(0, react.createElement)("div", {
					key: "ledger",
					className: "dmsc_hint"
				}, ledger)]
			]);
		}
		// src/client/health-panel.tsx
		/**
		* 体检面板：体检（五门）→ 处方（命令清单）→ 出院（可逆处置 + before/after 对照）。
		*
		* 三态流转完全由 host 侧报告驱动，客户端只做展示与触发；重型动作都在 host，
		* 渲染周期内不发同步重活。
		*/
		const GATE_LABEL = {
			"generation": "health.gate.generation",
			"log-integrity": "health.gate.log-integrity",
			"projection-cache": "health.gate.projection-cache",
			"lossless-json": "health.gate.lossless-json",
			"cold-read": "health.gate.cold-read",
			"source-kind": "health.gate.source-kind"
		};
		const LEVEL_LABEL = {
			ok: "health.level.ok",
			warn: "health.level.warn",
			skipped: "health.level.skipped",
			fail: "health.level.fail"
		};
		/**
		* 单批扫描的会话数。
		*
		* 宿主侧 `scanSessions` 是同步循环，一次批太大就长时间占住事件循环、界面全无反馈。
		* 小批次连续调用把控制权交回客户端：每批之间有真实的进度与计时，且宿主无需持有
		* 跨请求状态（见 host/health/scan.ts 的 offset 语义）。
		*/
		const SCAN_BATCH = 5;
		/**
		* 把缓存生成时刻折成一个粗粒度的相对时间 key。
		*
		* 不引第三方 i18n/时间库：四档粒度足够表达「这是刚才的 / 是昨天的」，
		* 而这正是用户判断「要不要刷新」所需的全部信息。
		*/
		function relativeAgo(generatedAt, now) {
			const seconds = Math.max(0, Math.round((now - generatedAt) / 1e3));
			if (seconds < 60) return {
				key: "health.ago.justNow",
				n: 0
			};
			const minutes = Math.floor(seconds / 60);
			if (minutes < 60) return {
				key: "health.ago.minutes",
				n: minutes
			};
			const hours = Math.floor(minutes / 60);
			if (hours < 24) return {
				key: "health.ago.hours",
				n: hours
			};
			return {
				key: "health.ago.days",
				n: Math.floor(hours / 24)
			};
		}
		/** 体检面板。 */
		function HealthPanel({ t, onClose }) {
			const [scanning, setScanning] = (0, react.useState)(false);
			const [findings, setFindings] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [detail, setDetail] = (0, react.useState)(null);
			const [repairing, setRepairing] = (0, react.useState)(false);
			const [migrating, setMigrating] = (0, react.useState)(false);
			/** 署名转换结果提示（一次性；点击转换或返回列表时清除）。 */
			const [migrateNote, setMigrateNote] = (0, react.useState)(null);
			const [discharge, setDischarge] = (0, react.useState)(null);
			const [copied, setCopied] = (0, react.useState)(null);
			/** 分批扫描进度：done = 已访问会话数，total = 语料总数（0 表示尚未拿到分母）。 */
			const [progress, setProgress] = (0, react.useState)(null);
			const [startedAt, setStartedAt] = (0, react.useState)(0);
			const [elapsedMs, setElapsedMs] = (0, react.useState)(0);
			/** 缓存命中时的元信息；非 null 即「当前列表来自缓存」，必须露出生成时间。 */
			const [cacheInfo, setCacheInfo] = (0, react.useState)(null);
			/** 相对时间的走字刻度：缓存提示里的「N 分钟前」需要自己更新。 */
			const [, setClockTick] = (0, react.useState)(0);
			(0, react.useEffect)(() => {
				const onKey = (event) => {
					if (event.key === "Escape") onClose();
				};
				document.addEventListener("keydown", onKey);
				return () => {
					document.removeEventListener("keydown", onKey);
				};
			}, [onClose]);
			(0, react.useEffect)(() => {
				callHostAny("session-health-scan", { resume: true }, 3e4).then((res) => {
					if (res.ok === true && res.cached === true) {
						setFindings(res.findings ?? []);
						setCacheInfo({
							generatedAt: res.generatedAt ?? 0,
							total: res.total ?? 0,
							currentTotal: res.currentTotal ?? res.total ?? 0
						});
					}
				});
			}, []);
			(0, react.useEffect)(() => {
				if (cacheInfo === null) return;
				const timer = setInterval(() => {
					setClockTick((tick) => tick + 1);
				}, 3e4);
				return () => {
					clearInterval(timer);
				};
			}, [cacheInfo]);
			(0, react.useEffect)(() => {
				if (!scanning || startedAt === 0) return;
				const timer = setInterval(() => {
					setElapsedMs(Date.now() - startedAt);
				}, 100);
				return () => {
					clearInterval(timer);
				};
			}, [scanning, startedAt]);
			const runScan = (options) => {
				const forceRefresh = options?.forceRefresh === true;
				setScanning(true);
				setError(null);
				setDetail(null);
				setDischarge(null);
				setMigrateNote(null);
				setFindings(null);
				setCacheInfo(null);
				setProgress({
					done: 0,
					total: 0
				});
				setStartedAt(Date.now());
				setElapsedMs(0);
				(async () => {
					const collected = [];
					let offset = 0;
					try {
						for (;;) {
							const res = await callHostAny("session-health-scan", {
								limit: SCAN_BATCH,
								offset,
								onlyProblems: true,
								...offset === 0 && !forceRefresh ? { resume: true } : {}
							}, 12e4);
							if (res.ok !== true) {
								setError(res.error ?? "Ошибка проверки");
								return;
							}
							if (res.cached === true) {
								setFindings(res.findings ?? []);
								setCacheInfo({
									generatedAt: res.generatedAt ?? 0,
									total: res.total ?? 0,
									currentTotal: res.currentTotal ?? res.total ?? 0
								});
								setProgress(null);
								return;
							}
							const total = res.total ?? 0;
							const scanned = res.scanned ?? 0;
							collected.push(...res.findings ?? []);
							offset += scanned;
							setProgress({
								done: offset,
								total
							});
							if (scanned === 0 || offset >= total) break;
						}
						setFindings(collected);
					} catch (err) {
						setError(String(err instanceof Error ? err.message : err));
					} finally {
						setScanning(false);
					}
				})();
			};
			/**
			* 把单会话的最新报告同步进列表。
			*
			* 宿主侧缓存已就地回写（见 index.ts 的 `cache?.patch`），客户端列表必须同步，
			* 否则退回列表时会看到已被处置的行还挂着旧档位。
			*/
			const reconcileRow = (next) => {
				setFindings((prev) => {
					if (prev === null) return prev;
					const index = prev.findIndex((item) => item.sessionId === next.sessionId);
					if (next.level === "ok") return index < 0 ? prev : prev.filter((item) => item.sessionId !== next.sessionId);
					return index < 0 ? [...prev, next] : prev.map((item) => item.sessionId === next.sessionId ? next : item);
				});
			};
			const openDetail = (sessionId) => {
				setError(null);
				setDischarge(null);
				setMigrateNote(null);
				callHostAny("session-health-session", { sessionId }, 12e4).then((res) => {
					if (res.ok === true) {
						setDetail(res);
						if (res.report !== void 0) reconcileRow(res.report);
					} else setError(res.error ?? "Не удалось прочитать детали проверки");
				}).catch((err) => setError(String(err instanceof Error ? err.message : err)));
			};
			const runRepair = (sessionId) => {
				setRepairing(true);
				setError(null);
				callHostAny("session-health-repair", { sessionId }, 12e4).then((res) => {
					if (res.ok === true) {
						setDischarge(res);
						if (res.after !== void 0) {
							setDetail({
								ok: true,
								report: res.after,
								prescriptions: res.prescriptions
							});
							reconcileRow(res.after);
						}
					} else setError(res.error ?? "Ошибка обработки");
				}).catch((err) => setError(String(err instanceof Error ? err.message : err))).finally(() => setRepairing(false));
			};
			const copy = (text) => {
				try {
					navigator.clipboard?.writeText(text);
					setCopied(text);
				} catch {}
			};
			const runSourceMigrate = (sessionId) => {
				setMigrating(true);
				setError(null);
				setMigrateNote(null);
				callHostAny("session-health-source-migrate", { sessionId }, 12e4).then((res) => {
					if (res.after !== void 0) {
						setDetail({
							ok: true,
							report: res.after,
							prescriptions: detail?.prescriptions ?? []
						});
						reconcileRow(res.after);
					}
					const changed = res.outcome?.changedRows ?? 0;
					if (res.ok === true && changed > 0) setMigrateNote(translate(t, "health.sourceMigrated", {
						n: changed,
						backup: res.outcome?.backup ?? ""
					}));
					else if (res.ok === true) setMigrateNote(translate(t, "health.sourceMigrateNone"));
					else setMigrateNote(translate(t, "health.sourceMigrateFail", { error: res.outcome?.error ?? res.error ?? "Неизвестная причина" }));
				}).catch((err) => setError(String(err instanceof Error ? err.message : err))).finally(() => setMigrating(false));
			};
			const report = detail?.report ?? discharge?.after;
			const lines = [];
			lines.push((0, react.createElement)("div", {
				key: "phase1",
				className: "dms_phaseRow"
			}, [(0, react.createElement)("span", {
				key: "l",
				className: "dms_phase"
			}, translate(t, "health.phase.checkup")), (0, react.createElement)("button", {
				key: "scan",
				type: "button",
				className: "dms_actBtn",
				disabled: scanning,
				onClick: runScan
			}, scanning ? translate(t, "health.scanning") : translate(t, "health.scan"))]));
			if (scanning && progress !== null) {
				const total = progress.total;
				const pct = total > 0 ? Math.min(100, Math.round(progress.done / total * 100)) : 0;
				lines.push((0, react.createElement)("div", {
					key: "progress",
					className: "dms_progressRow"
				}, [(0, react.createElement)("div", {
					key: "track",
					className: "dms_progressTrack"
				}, (0, react.createElement)("div", {
					key: "fill",
					className: total > 0 ? "dms_progressFill" : "dms_progressFill dms_progressIndeterminate",
					...total > 0 ? { style: { width: `${pct}%` } } : {}
				})), (0, react.createElement)("span", {
					key: "read",
					className: "dms_meta"
				}, translate(t, "health.progress", {
					done: progress.done,
					total: total > 0 ? total : "?",
					sec: (elapsedMs / 1e3).toFixed(1)
				}))]));
			}
			if (cacheInfo !== null && !scanning && detail === null && discharge === null) {
				const ago = relativeAgo(cacheInfo.generatedAt, Date.now());
				lines.push((0, react.createElement)("div", {
					key: "cache",
					className: "dms_cacheRow"
				}, [
					(0, react.createElement)("span", {
						key: "h",
						className: "dms_meta"
					}, translate(t, "health.cache.hint", { ago: translate(t, ago.key, { n: ago.n }) })),
					cacheInfo.currentTotal !== cacheInfo.total && (0, react.createElement)("span", {
						key: "chg",
						className: "dms_why"
					}, translate(t, "health.cache.corpusChanged", {
						was: cacheInfo.total,
						now: cacheInfo.currentTotal
					})),
					(0, react.createElement)("button", {
						key: "r",
						type: "button",
						className: "dms_actBtn",
						onClick: () => {
							runScan({ forceRefresh: true });
						}
					}, translate(t, "health.cache.refresh"))
				]));
			}
			if (error !== null) lines.push((0, react.createElement)("div", {
				key: "err",
				className: "dms_error"
			}, error));
			if (detail !== null || discharge !== null) lines.push((0, react.createElement)("div", {
				key: "back",
				className: "dms_btnRow"
			}, [(0, react.createElement)("button", {
				key: "b",
				type: "button",
				className: "dms_actBtn",
				onClick: () => {
					setDetail(null);
					setDischarge(null);
				}
			}, translate(t, "health.back"))]));
			if (report !== void 0) lines.push((0, react.createElement)("div", {
				key: "gates",
				className: "dms_gateList"
			}, report.gates.map((gate) => (0, react.createElement)("div", {
				key: gate.id,
				className: `dms_gate dms_gate_${gate.level}`
			}, [
				(0, react.createElement)("span", {
					key: "n",
					className: "dms_gateName"
				}, translate(t, GATE_LABEL[gate.id])),
				(0, react.createElement)("span", {
					key: "lv",
					className: `dms_levelPill dms_level_${gate.level}`
				}, translate(t, LEVEL_LABEL[gate.level])),
				(0, react.createElement)("span", {
					key: "ev",
					className: "dms_gateEvidence"
				}, gate.evidence),
				gate.attribution !== void 0 && (0, react.createElement)("span", {
					key: "at",
					className: "dms_meta"
				}, `${translate(t, "health.attribution")}: ${gate.attribution.package ?? "unknown"}${gate.attribution.projection !== void 0 ? ` · ${gate.attribution.projection}` : ""}${gate.attribution.field !== void 0 ? ` · ${translate(t, "health.field")} ${gate.attribution.field}` : ""}`)
			]))));
			else if (findings !== null) {
				if (findings.length === 0) lines.push((0, react.createElement)("div", {
					key: "clean",
					className: "dms_empty"
				}, translate(t, "health.empty")));
				else lines.push((0, react.createElement)("ul", {
					key: "list",
					className: "dms_list",
					role: "list"
				}, findings.map((item) => {
					const reasons = item.gates.filter((gate) => gate.level !== "ok").map((gate) => `${translate(t, GATE_LABEL[gate.id])}·${translate(t, LEVEL_LABEL[gate.level])}`).join(" · ");
					return (0, react.createElement)("li", {
						key: item.sessionId,
						className: "dms_row"
					}, [
						(0, react.createElement)("span", {
							key: "lv",
							className: `dms_levelPill dms_level_${item.level}`
						}, translate(t, LEVEL_LABEL[item.level])),
						item.priority === "high" && (0, react.createElement)("span", {
							key: "p",
							className: "dms_meta"
						}, translate(t, "health.priority.high")),
						(0, react.createElement)("span", {
							key: "id",
							className: "dms_meta dms_uuid"
						}, item.sessionId),
						reasons !== "" && (0, react.createElement)("span", {
							key: "why",
							className: "dms_why"
						}, reasons),
						(0, react.createElement)("button", {
							key: "d",
							type: "button",
							className: "dms_actBtn",
							onClick: () => {
								openDetail(item.sessionId);
							}
						}, translate(t, "health.detail"))
					]);
				})));
			}
			if (report !== void 0) {
				lines.push((0, react.createElement)("div", {
					key: "phase2",
					className: "dms_phaseRow"
				}, [(0, react.createElement)("span", {
					key: "l",
					className: "dms_phase"
				}, translate(t, "health.phase.prescribe")), (0, react.createElement)("button", {
					key: "repair",
					type: "button",
					className: "dms_actBtn",
					disabled: repairing || report.level === "ok",
					onClick: () => {
						runRepair(report.sessionId);
					}
				}, [repairing ? (0, react.createElement)("span", {
					key: "sp",
					className: "dms_spinner",
					"aria-hidden": "true"
				}) : null, (0, react.createElement)("span", { key: "tx" }, repairing ? translate(t, "health.repairing") : translate(t, "health.repair"))])]));
				if (report.gates.some((gate) => gate.id === "source-kind" && gate.level === "warn")) lines.push((0, react.createElement)("div", {
					key: "migrate",
					className: "dms_phaseRow"
				}, [(0, react.createElement)("button", {
					key: "m",
					type: "button",
					className: "dms_actBtn",
					disabled: migrating,
					onClick: () => {
						runSourceMigrate(report.sessionId);
					}
				}, [migrating ? (0, react.createElement)("span", {
					key: "sp",
					className: "dms_spinner",
					"aria-hidden": "true"
				}) : null, (0, react.createElement)("span", { key: "tx" }, migrating ? translate(t, "health.sourceMigrating") : translate(t, "health.sourceMigrate"))]), migrateNote !== null && (0, react.createElement)("span", {
					key: "note",
					className: "dms_status"
				}, migrateNote)]));
				const prescriptions = detail?.prescriptions ?? discharge?.prescriptions ?? [];
				if (prescriptions.length > 0) lines.push((0, react.createElement)("div", {
					key: "cmds",
					className: "dms_cmdBlock"
				}, [(0, react.createElement)("div", {
					key: "h",
					className: "dms_meta"
				}, translate(t, "health.commands")), ...prescriptions.map((line, index) => (0, react.createElement)("div", {
					key: `c${index}`,
					className: "dms_cmdLine"
				}, [(0, react.createElement)("code", {
					key: "code",
					className: "dms_cmd"
				}, line), (0, react.createElement)("button", {
					key: "cp",
					type: "button",
					className: "dms_actBtn",
					onClick: () => {
						copy(line);
					}
				}, copied === line ? translate(t, "health.copied") : translate(t, "health.copy"))]))]));
			}
			if (discharge !== null) {
				lines.push((0, react.createElement)("div", {
					key: "phase3",
					className: "dms_phaseRow"
				}, [
					(0, react.createElement)("span", {
						key: "l",
						className: "dms_phase"
					}, translate(t, "health.phase.discharge")),
					(0, react.createElement)("span", {
						key: "b",
						className: `dms_levelPill dms_level_${discharge.before?.level ?? "warn"}`
					}, `${translate(t, "health.before")}: ${translate(t, LEVEL_LABEL[discharge.before?.level ?? "warn"])}`),
					(0, react.createElement)("span", {
						key: "a",
						className: `dms_levelPill dms_level_${discharge.after?.level ?? "warn"}`
					}, `${translate(t, "health.after")}: ${translate(t, LEVEL_LABEL[discharge.after?.level ?? "warn"])}`)
				]));
				if (discharge.explanation !== void 0 && discharge.explanation !== "") lines.push((0, react.createElement)("div", {
					key: "verdict",
					className: `dms_verdict dms_verdict_${discharge.verdict ?? "failed"}`
				}, discharge.explanation));
				if (discharge.repair?.ok === true) lines.push((0, react.createElement)("div", {
					key: "repairNote",
					className: "dms_status"
				}, `${translate(t, "health.quarantined")} → ${discharge.repair.to ?? ""}`));
				else if (discharge.repair?.error !== void 0) lines.push((0, react.createElement)("div", {
					key: "repairErr",
					className: "dms_status"
				}, discharge.repair.error));
			}
			return (0, react.createElement)("div", { className: "dms_tabBody" }, lines);
		}
		// src/client/move-picker.tsx
		/**
		* 工作区选择浮层（共用组件）。
		*
		* 两条入口共用同一份浮层与同一份样式：
		*  - 管理台行内「移动」按钮 + 批量条「移动到工作区」（`manage.tsx`）；
		*  - legacy 会话菜单席位行（0.1.7–0.2.1，`session-menu.tsx`）——那条线拿不到宿主的
		*    原生子菜单能力，只能点开浮层选目标。
		*
		* 组件本身**无状态**：目标工区表、置灰判定、选中后的执行全由调用方给。
		* 这样单条移动与批量移动只是 `isDisabled` 与 `onPick` 的差别，不需要两套状态机
		* （spec §B 决策记录）。
		*
		* 样式自带幂等注入（独立 style 标签 + 独立 id）：legacy 臂不在管理台 React 根下，
		* 依赖管理台的 `<style>` 会整块无样式。
		*/
		/** 本组件样式串（幂等注入用；manage.tsx 不再持有这些规则）。 */
		const MOVE_PICKER_CSS = `
.dmss_moveMask{position:absolute;inset:0;background:rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center;z-index:20}
.dmss_moveMaskFixed{position:fixed;z-index:2147483000}
.dmss_moveCard{min-width:320px;max-width:min(520px,92%);max-height:70%;display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);box-shadow:0 18px 48px rgba(0,0,0,.28)}
.dmss_moveTitle{font-size:13px;font-weight:600;line-height:20px}
.dmss_moveSub{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary);word-break:break-all}
.dmss_moveList{display:flex;flex-direction:column;gap:6px;overflow:auto;min-height:0;padding:2px}
.dmss_moveRow{display:flex;flex-direction:column;gap:2px;text-align:left;padding:8px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:inherit;cursor:pointer;font:inherit}
.dmss_moveRow:hover{border-color:var(--dsw-alias-state-business-primary)}
.dmss_moveRow:disabled{opacity:.45;cursor:not-allowed}
.dmss_moveRowTitle{font-size:12px;line-height:18px;font-weight:500}
.dmss_moveRowPath{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary);word-break:break-all}
.dmss_moveCancel{align-self:flex-end;height:26px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:inherit;cursor:pointer;border-radius:8px;padding:0 12px;font-size:12px}
.dmss_moveEmpty{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);padding:6px 2px}
`;
		/** 样式标签 id（独立于管理台样式，避免同 id 被幂等闸吞掉）。 */
		const STYLE_ID = "dsh-manage-session-move-picker";
		/**
		* 幂等注入浮层样式（每个 React 根各注入一次即可）。
		* @returns 清理函数（本组件不主动卸载样式：多入口共享，卸载时机不可判定）。
		*/
		function injectMovePickerStyles() {
			if (typeof document === "undefined") return () => {};
			if (document.getElementById(STYLE_ID) !== null) return () => {};
			const tag = document.createElement("style");
			tag.id = STYLE_ID;
			tag.dataset.plugin = "dsh-manage-session";
			tag.textContent = MOVE_PICKER_CSS;
			document.head.appendChild(tag);
			return () => {};
		}
		/**
		* 工作区选择浮层。
		* @param props - 见 {@link MovePickerOverlayProps}。
		* @returns 遮罩 + 卡片。
		*/
		function MovePickerOverlay(props) {
			const { title, subtitle, rows, isDisabled, onPick, onCancel, cancelLabel, emptyLabel } = props;
			(0, react.useEffect)(() => {
				injectMovePickerStyles();
			}, []);
			const maskClass = props.position === "fixed" ? "dmss_moveMask dmss_moveMaskFixed" : "dmss_moveMask";
			return (0, react.createElement)("div", {
				key: "moveMask",
				className: maskClass,
				onClick: () => {
					onCancel();
				}
			}, (0, react.createElement)("div", {
				key: "moveCard",
				className: "dmss_moveCard",
				onClick: (e) => {
					e.stopPropagation();
				}
			}, [
				(0, react.createElement)("div", {
					key: "title",
					className: "dmss_moveTitle"
				}, title),
				(0, react.createElement)("div", {
					key: "sub",
					className: "dmss_moveSub"
				}, subtitle),
				(0, react.createElement)("div", {
					key: "list",
					className: "dmss_moveList"
				}, rows.length === 0 && emptyLabel !== void 0 ? [(0, react.createElement)("div", {
					key: "empty",
					className: "dmss_moveEmpty"
				}, emptyLabel)] : rows.map((row) => (0, react.createElement)("button", {
					key: row.id,
					type: "button",
					className: "dmss_moveRow",
					disabled: isDisabled?.(row) === true,
					onClick: () => {
						onPick(row);
					}
				}, [(0, react.createElement)("span", {
					key: "t",
					className: "dmss_moveRowTitle"
				}, row.title), (0, react.createElement)("span", {
					key: "p",
					className: "dmss_moveRowPath"
				}, row.path)]))),
				(0, react.createElement)("button", {
					key: "cancel",
					type: "button",
					className: "dmss_moveCancel",
					onClick: () => {
						onCancel();
					}
				}, cancelLabel)
			]));
		}
		// src/client/move-toast.ts
		/**
		* 由批量移动的返回面组装 toast。
		*
		* 口径：
		*  - 零失败 → 单条用 `move.done`、批量用 `move.done.batch`；
		*  - 有失败 → `move.done.partial`（成功数 + 失败数 + 首个原因）；
		*  - 一条都没搬成 → 前面加 `move.none`（避免「成功 0 个」读起来像操作没生效）；
		*  - 失败里有 `session-live` → 追加 `move.liveSkipped`（那是用户开着会话，不是错误）；
		*  - 失败多于 1 条 → 追加 `move.toast.failedList`（首个原因只代表一条）；
		*  - `pendingRestart` → 追加 `move.restartNeeded`（记账只落到文件，重启后才对得上；
		*    **不改成败色**：移动本身成功了，这是补充说明不是错误）。
		* @param input - 返回面 + 目标工区标题 + 请求条数 + 译器。
		* @returns 文案与成败色（有任意一条搬成即算 ok）。
		*/
		function composeMoveToast(input) {
			const { requested, moved, failures, targetTitle, pendingRestart, t } = input;
			const restart = pendingRestart === true ? ` ${t("move.restartNeeded")}` : "";
			if (failures.length === 0) return {
				text: t(requested === 1 ? "move.done" : "move.done.batch", {
					title: targetTitle,
					n: moved
				}) + restart,
				ok: true
			};
			const base = t("move.done.partial", {
				moved,
				n: failures.length,
				reason: failures[0]?.reason ?? failures[0]?.code ?? "?"
			});
			const liveSkipped = failures.some((f) => f.code === "session-live");
			return {
				text: (moved === 0 ? `${t("move.none")} ${base}` : base) + (liveSkipped ? ` ${t("move.liveSkipped")}` : "") + (failures.length > 1 ? ` ${t("move.toast.failedList", { n: failures.length })}` : "") + restart,
				ok: moved > 0
			};
		}
		// src/client/manage-icons.tsx
		/**
		* 管理台行内动作的图标与按钮（从 `manage.tsx` 抽出）。
		*
		* 抽出的原因只有一个：`manage.tsx` 逼近 AGENTS.md 硬规 1 的 1000 行上限
		* （移动浮层抽走后仍需再减负）。这里全是无状态纯渲染函数，抽走不影响行为。
		*/
		/** 行内动作小图标按钮通用渲染函数。 */
		function iconBtn(key, label, svg, disabled, disabledTitle, onClick) {
			return (0, react.createElement)("button", {
				key,
				type: "button",
				className: "dmss_iconBtn",
				"aria-label": label,
				title: disabled ? disabledTitle : label,
				disabled,
				onClick: (e) => {
					e.stopPropagation();
					onClick(e);
				},
				onDoubleClick: (e) => {
					e.stopPropagation();
				}
			}, svg);
		}
		/** 单色 SVG 动作图标容器（stroke:currentColor，随主题）。 */
		function svgIcon(children, filled = false) {
			return (0, react.createElement)("svg", {
				width: 14,
				height: 14,
				viewBox: "0 0 16 16",
				fill: filled ? "currentColor" : "none",
				stroke: "currentColor",
				strokeWidth: 1.5,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": true
			}, children);
		}
		function iconPin(filled) {
			return svgIcon((0, react.createElement)("path", { d: "M8 2.5l3.5 3.5-2 1 1 4.5L8 9.7l-2.5 2.3 1-4.5-2-1z" }), filled);
		}
		function iconRename() {
			return svgIcon((0, react.createElement)("path", { d: "M11 2.5l2.5 2.5L6 12.5 3 13.5l1-3z" }));
		}
		function iconClone() {
			return svgIcon([
				(0, react.createElement)("circle", {
					cx: 4.5,
					cy: 4,
					r: 1.6,
					key: "a"
				}),
				(0, react.createElement)("circle", {
					cx: 4.5,
					cy: 12,
					r: 1.6,
					key: "b"
				}),
				(0, react.createElement)("circle", {
					cx: 11.5,
					cy: 8,
					r: 1.6,
					key: "c"
				}),
				(0, react.createElement)("path", {
					d: "M4.5 5.6v4.8M6.1 4h2.4a1.5 1.5 0 011.5 1.5v.9",
					key: "d"
				})
			]);
		}
		function iconCopy() {
			return svgIcon([(0, react.createElement)("rect", {
				x: 5.5,
				y: 5.5,
				width: 8,
				height: 8,
				rx: 1.5,
				key: "a"
			}), (0, react.createElement)("path", {
				d: "M10.5 3.5h-8v8",
				key: "b"
			})]);
		}
		function iconFolder() {
			return svgIcon((0, react.createElement)("path", { d: "M2 4.5h4l1.2 1.4H14V12H2z" }));
		}
		function iconGit() {
			return svgIcon([
				(0, react.createElement)("circle", {
					cx: 5,
					cy: 4,
					r: 1.5,
					key: "a"
				}),
				(0, react.createElement)("circle", {
					cx: 5,
					cy: 12,
					r: 1.5,
					key: "b"
				}),
				(0, react.createElement)("circle", {
					cx: 11,
					cy: 8,
					r: 1.5,
					key: "c"
				}),
				(0, react.createElement)("path", {
					d: "M5 5.5v5M6.5 4H9a1.5 1.5 0 011.5 1.5v1",
					key: "d"
				})
			]);
		}
		/** 移动到工区：文件夹 + 右箭头。 */
		function iconMove() {
			return svgIcon([(0, react.createElement)("path", {
				d: "M2 4.5h4l1.2 1.4H14V12H2z",
				key: "a"
			}), (0, react.createElement)("path", {
				d: "M6.5 8.4h3.4M8.6 7l1.4 1.4-1.4 1.4",
				key: "b"
			})]);
		}
		/** 删除：垃圾桶。 */
		function iconTrash() {
			return svgIcon([(0, react.createElement)("path", {
				d: "M3 4.5h10M6.5 4.5V3h3v1.5",
				key: "a"
			}), (0, react.createElement)("path", {
				d: "M4.5 4.5l.7 8h5.6l.7-8",
				key: "b"
			})]);
		}
		// src/client/session-filter.ts
		const WORKSPACE_PREFIX = /^(?:工作区|workspace)\s*[:：]\s*/iu;
		/**
		* 按查询串判定一行是否命中。
		* @param item - 待判定行（只读 title/cwd）。
		* @param query - 原始搜索框内容。
		* @returns 是否命中。
		*/
		function matchesCatalogText(item, query) {
			const needle = query.trim().toLowerCase();
			if (needle === "") return true;
			const prefix = WORKSPACE_PREFIX.exec(needle);
			if (prefix !== null) {
				const term = needle.slice(prefix[0].length).trim();
				return term === "" ? true : item.cwd.toLowerCase().includes(term);
			}
			return item.title.toLowerCase().includes(needle) || item.cwd.toLowerCase().includes(needle);
		}
		// src/client/session-actions.ts
		/**
		* 会话动作适配层（纯函数 + 注入 getter，无 React 依赖）。
		*
		* 读面：从官方客户端服务快照提取置顶/归档/live 集合；能力判定；置顶优先排序。
		* 写面：改名优先走 host durable 路由（`session-rename`），置顶与 fork 经官方服务。
		*
		* 约束：所有 get() 包 try/catch，异常转 {ok:false,error}，绝不抛到 React。
		* 零 value-import 官方包：只经注入的 getter 取结构化镜像（与硬约束一致）。
		*/
		/**
		* 从 workspaces.list() 快照读取置顶 session id 集合。
		* 服务缺席/异常 → 空集。
		*/
		function readPinnedIds(get) {
			try {
				const snap = get("workspaces")?.list?.();
				if (!snap || !Array.isArray(snap.pinnedSessionIds)) return /* @__PURE__ */ new Set();
				return new Set(snap.pinnedSessionIds);
			} catch {
				return /* @__PURE__ */ new Set();
			}
		}
		/**
		* 从 workspaces.list() 快照读取归档 session id 集合。
		* 服务缺席/异常 → 空集。
		*/
		function readArchivedIds(get) {
			try {
				const snap = get("workspaces")?.list?.();
				if (!snap || !Array.isArray(snap.archivedSessionIds)) return /* @__PURE__ */ new Set();
				return new Set(snap.archivedSessionIds);
			} catch {
				return /* @__PURE__ */ new Set();
			}
		}
		/**
		* 从 sessions.list() 快照读取 live session id 集合。
		* 服务缺席/异常 → undefined（表示"未知"，由 capabilitiesOf 处理）。
		*
		* 宿主 0.2.x 的 `list()` 返回 `Session[]`（数组），不是 `{ byId }`；只认 byId
		* 会让 live 判定恒为「无」→ 打开中的会话被当成可操作（与 host 侧同一处
		* 错误，issue #6）。
		*/
		function readLiveIds(get) {
			try {
				const snap = get("sessions")?.list?.();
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
				return;
			} catch {
				return;
			}
		}
		/**
		* 行能力判定。
		* @param archived  - 行是否处于归档状态
		* @param live      - live 集合（undefined = sessions 服务缺席）
		*/
		function capabilitiesOf(input) {
			const { archived, live } = input;
			return {
				pin: !archived,
				rename: !archived && live !== false,
				fork: !archived && live !== false
			};
		}
		/**
		* 将置顶行提到列表前，保持组内相对顺序（稳定排序）。
		*/
		function sortPinnedFirst(items, pinned) {
			if (pinned.size === 0) return [...items];
			const pinnedItems = [];
			const rest = [];
			for (const item of items) if (pinned.has(item.sessionId)) pinnedItems.push(item);
			else rest.push(item);
			return [...pinnedItems, ...rest];
		}
		/**
		* 置顶/取消置顶。归档会话直接返回错误。
		* 调用 uiWorkspace.pinSession / unpinSession。
		*/
		async function togglePin(get, id, pinned) {
			if (readArchivedIds(get).has(id)) return {
				ok: false,
				error: "Для архивной сессии закрепление недоступно"
			};
			try {
				const uiWorkspace = get("uiWorkspace");
				if (pinned) {
					if (typeof uiWorkspace?.pinSession !== "function") return {
						ok: false,
						error: "Хост не предоставляет сервис pinSession"
					};
					await uiWorkspace.pinSession(id);
				} else {
					if (typeof uiWorkspace?.unpinSession !== "function") return {
						ok: false,
						error: "Хост не предоставляет сервис unpinSession"
					};
					await uiWorkspace.unpinSession(id);
				}
				return { ok: true };
			} catch (err) {
				return {
					ok: false,
					error: String(err instanceof Error ? err.message : err)
				};
			}
		}
		/**
		* 重命名会话（trim 空名拒绝）。
		*
		* **优先走 host 半身的 `session-rename`**（`sessionController.session.rename`，
		* 不打开会话历史、成功后宿主侧标题 memo 会失效）。之所以不再默认走
		* `sessions.using(...).binding.session.rename()`：那条路要 retain 并打开会话历史，
		* 且改名后本插件 host 的标题 memo（5 min TTL）不知道要失效 —— 面板任何重取都会
		* 把标题覆盖回旧值，用户体感就是「改完又变回去」。
		*
		* 老宿主（无 `sessionController`）返回 `service-unavailable`，此时降级到旧路径，
		* 保证旧线仍能改名（代价是那个已知的 memo 时序问题）。
		*/
		async function renameSession(get, id, title) {
			const trimmed = title.trim();
			if (trimmed === "") return {
				ok: false,
				error: "Имя не может быть пустым"
			};
			const viaHost = await renameViaHostRoute(id, trimmed);
			if (viaHost.ok) return viaHost;
			if (viaHost.code !== "service-unavailable" && viaHost.code !== "route-unavailable") return viaHost;
			return renameViaClientService(get, id, trimmed);
		}
		/**
		* 经本插件 host 路由改名。
		*
		* 可降级的两类失败（返回 `service-unavailable` / `route-unavailable`）：
		* - 宿主没有 `sessionController`（老宿主，host 方法自己回 `service-unavailable`）；
		* - 路由本身不可达（老版本 host 半身没这个方法 → HTTP 4xx；或 fetch 层异常）。
		* 其它失败（宿主明确拒绝，如标题非法）不降级 —— 降级只会把同一个错误再抛一次。
		* @param id - 会话 id。
		* @param title - 已 trim 的标题。
		* @returns 动作结果；`code` 供调用方判断能否降级。
		*/
		async function renameViaHostRoute(id, title) {
			const res = await callRevisionMutation("session-rename", {
				sessionId: id,
				title
			});
			if (res.ok === true) return {
				ok: true,
				...typeof res.title === "string" ? { title: res.title } : {}
			};
			const code = typeof res.code === "string" && res.code !== "" ? res.code : "";
			if (code !== "") return {
				ok: false,
				error: res.error ?? "Не удалось переименовать",
				code
			};
			const error = res.error ?? "Не удалось переименовать";
			if (/^HTTP \d+$/i.test(error) || /fetch|network|parse URL|invalid URL/i.test(error)) return {
				ok: false,
				error,
				code: "route-unavailable"
			};
			return {
				ok: false,
				error
			};
		}
		/**
		* 旧路径（老宿主降级）：`sessions.using(id, {source:'workspaceOperation'}, r => r.binding.session.rename(title))`。
		*/
		async function renameViaClientService(get, id, trimmed) {
			try {
				const sessions = get("sessions");
				if (typeof sessions?.using !== "function") return {
					ok: false,
					error: "Хост не предоставляет сервис sessions.using"
				};
				const res = await sessions.using(id, { source: "workspaceOperation" }, (r) => {
					return r.binding.session.rename(trimmed);
				});
				if (res?.ok === false) return {
					ok: false,
					error: res.error?.message ?? "Не удалось переименовать"
				};
				const renameResult = res;
				if (renameResult?.ok === false) return {
					ok: false,
					error: renameResult.error?.message ?? "Не удалось переименовать"
				};
				return { ok: true };
			} catch (err) {
				return {
					ok: false,
					error: String(err instanceof Error ? err.message : err)
				};
			}
		}
		/**
		* Fork 会话，返回子会话 id。
		* 调用 uiWorkspace.forkSession(id, cb)。
		*/
		async function forkSession(get, id) {
			try {
				const uiWorkspace = get("uiWorkspace");
				if (typeof uiWorkspace?.forkSession !== "function") return {
					ok: false,
					error: "Хост не предоставляет сервис forkSession"
				};
				return new Promise((resolve) => {
					uiWorkspace.forkSession(id, (err, childId) => {
						if (err) resolve({
							ok: false,
							error: String(err instanceof Error ? err.message : err)
						});
						else resolve({
							ok: true,
							childId
						});
					});
				});
			} catch (err) {
				return {
					ok: false,
					error: String(err instanceof Error ? err.message : err)
				};
			}
		}
		// src/client/open-in-app.ts
		/**
		* 官方 open-in-app 路由适配层（纯函数，无 React 依赖）。
		*
		* 路由来源：host/open-in-app/src/shared.ts
		* - GET  /open-in-app/apps   → { apps: string[] }
		* - POST /open-in-app/open   → { ok:true } | { code, message }
		*
		* 缺席/未授权：fetchOpenInApps 返回空集 → 分组头按钮不出现。
		* 只在 path 非空且绝对路径时发起 launch。
		*/
		/** 路由常量。 */
		const OPEN_IN_APP_APPS_ROUTE = "open-in-app/apps";
		const OPEN_IN_APP_OPEN_ROUTE = "open-in-app/open";
		/** 资源管理器候选 id（优先级：Windows → macOS → Linux）。 */
		const EXPLORER_APPS = [
			"explorer",
			"finder",
			"filemanager"
		];
		/** Git 工具候选 id（gitbash 优先，退 GitHub Desktop/Fork/SourceTree 等）。 */
		const GIT_APPS = [
			"gitbash",
			"github",
			"fork",
			"sourcetree",
			"gitkraken",
			"smartgit",
			"sublimemerge"
		];
		/**
		* 从 /apps payload 选资源管理器 app id。
		* payload 非数组或无可选项 → undefined。
		*/
		function pickExplorerApp(payload) {
			return pickFirstFromPayload(payload, EXPLORER_APPS);
		}
		/**
		* 从 /apps payload 选 Git 工具 app id（gitbash 优先）。
		*/
		function pickGitApp(payload) {
			return pickFirstFromPayload(payload, GIT_APPS);
		}
		function pickFirstFromPayload(payload, candidates) {
			if (payload === null || typeof payload !== "object") return void 0;
			const apps = payload.apps;
			if (!Array.isArray(apps)) return void 0;
			const set = new Set(apps.filter((x) => typeof x === "string"));
			for (const id of candidates) if (set.has(id)) return id;
		}
		/**
		* 将 /open 路由失败映射为可读字符串。
		* 401 → 宿主未启用；其余取 payload.message。
		*/
		function openInAppFailure(status, payload) {
			if (status === 401) return "В хосте не включено «Открыть в приложении»";
			if (payload !== null && typeof payload === "object") {
				const msg = payload.message;
				if (typeof msg === "string" && msg !== "") return msg;
				const code = payload.code;
				if (typeof code === "string" && code !== "") return code;
			}
			return `open-in-app 请求失败（HTTP ${status}）`;
		}
		/**
		* 获取可用应用集合。401/404/网络错 → 空集。
		* @param fetchImpl - 可注入的 fetch 实现（测试用），缺省用全局 fetch。
		*/
		async function fetchOpenInApps(fetchImpl) {
			const doFetch = fetchImpl ?? globalThis.fetch;
			try {
				const res = await doFetch(`/${OPEN_IN_APP_APPS_ROUTE}`, { method: "GET" });
				if (!res.ok) return /* @__PURE__ */ new Set();
				const payload = await res.json();
				if (payload === null || typeof payload !== "object") return /* @__PURE__ */ new Set();
				const apps = payload.apps;
				if (!Array.isArray(apps)) return /* @__PURE__ */ new Set();
				return new Set(apps.filter((x) => typeof x === "string"));
			} catch {
				return /* @__PURE__ */ new Set();
			}
		}
		/**
		* 用 app 打开 path。
		* 只在 path 非空且为绝对路径时发起；否则直接返回错误。
		* @param fetchImpl - 可注入 fetch（测试用）。
		*/
		async function launchOpenInApp(app, path, fetchImpl) {
			if (app === "") return {
				ok: false,
				error: "Приложение не указано"
			};
			if (path === "" || !isAbsolutePath(path)) return {
				ok: false,
				error: "Путь пустой или не абсолютный"
			};
			const doFetch = fetchImpl ?? globalThis.fetch;
			try {
				const res = await doFetch(`/${OPEN_IN_APP_OPEN_ROUTE}`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						app,
						path
					})
				});
				let payload;
				try {
					payload = await res.json();
				} catch {
					payload = void 0;
				}
				if (res.ok) return { ok: true };
				return {
					ok: false,
					error: openInAppFailure(res.status, payload)
				};
			} catch (err) {
				return {
					ok: false,
					error: String(err instanceof Error ? err.message : err)
				};
			}
		}
		/** 简单绝对路径检测：Windows 盘符或 / 开头。 */
		function isAbsolutePath(p) {
			return /^[A-Za-z]:[/\\]/u.test(p) || p.startsWith("/");
		}
		// src/client/manage.tsx
		/**
		* 批量管理台（workspace 视角）—— 管家面板「管理」页签的主体。
		*
		* beta.5 评审:管理是管家职能,不该出现在搜索面板的模式切换里;本组件从
		* search/panel.tsx 抽出,挂在 StewardPanel 第三页签。样式自带注入（幂等）,
		* 与搜索面板是否启用解耦。
		*
		* 数据面:list-sessions 读统一索引语料（活跃+归档,archived 随行）;
		* 动作面:session-history-archive / prune / purge（写官方存储文件,重启后
		* 侧栏完全生效——宿主半在成功路径上已同步联动索引）。
		*/
		/** 剪贴板失败后的 textarea 内回退。 */
		function fallbackCopy(text, onOk) {
			try {
				const ta = document.createElement("textarea");
				ta.value = text;
				ta.style.position = "fixed";
				ta.style.opacity = "0";
				document.body.appendChild(ta);
				ta.select();
				document.execCommand("copy");
				document.body.removeChild(ta);
				onOk();
			} catch {}
		}
		/** 样式（幂等注入;类名沿用 dmss_ 前缀,与搜索面板共享视觉语言）。 */
		function injectManageStyles() {
			if (typeof document === "undefined") return () => {};
			if (document.querySelector("style[data-plugin-css=\"dsh-manage-session/manage\"]") !== null) return () => {};
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-manage-session";
			tag.dataset.pluginCss = "dsh-manage-session/manage";
			tag.textContent = `
.dmss_manageRoot{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;padding:0}
.dmss_manageList{flex:1 1 auto;min-height:0;overflow-y:auto;margin:8px 0 0;padding:0 6px 10px}
.dmss_group{margin-bottom:10px}
.dmss_groupHead{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;padding:6px 8px;background:var(--dsw-specific-tip);border-bottom:1px solid var(--dsw-alias-border-l2);cursor:pointer;user-select:none}
.dmss_groupTitle{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.dmss_groupCount{flex:none;color:var(--dsw-alias-label-caption);font-size:11px;font-variant-numeric:tabular-nums}
/* 会话卡片网格：一行三张（1/3 宽），窄屏降两列 / 单列。 */
/* 列数由 JS resolveColumns 算出后写成 --dmss-cols（repeat() 只吃整数，没法用 min(var(),2)）。
   断点降档也在那里裁决，所以这里不再要媒体查询。 */
.dmss_grid{display:grid;grid-template-columns:repeat(var(--dmss-cols,3),minmax(0,1fr));gap:8px;padding:8px}
/* 1 列 = 大卡：标题放大、信息与动作常显（用户定标的「单独优化」形态）。 */
.dmss_grid.dmss_gridOne .dmss_titleText{font-size:14px;line-height:20px;font-weight:600}
.dmss_grid.dmss_gridOne .dmss_row{min-height:52px;padding:11px 13px;gap:5px}
.dmss_grid.dmss_gridOne .dmss_meta{font-size:11.5px}
.dmss_grid.dmss_gridOne .dmss_rowActions{opacity:1;justify-content:flex-end;gap:5px}
.dmss_grid.dmss_gridOne .dmss_iconBtn{width:24px;height:24px}
/* 卡片本体：标题行 + 工作区元信息两行，整块可点（打开会话）。 */
.dmss_row{box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:0;height:auto;margin:0;padding:9px 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.05));color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;user-select:none;transition:border-color .14s ease-out,background-color .14s ease-out;content-visibility:auto;contain-intrinsic-size:auto 84px}
.dmss_row:hover{border-color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-interactive-bg-hover)}
/* 单击选中态：告诉用户「点到了但没跳转」，双击才会打开会话。 */
.dmss_rowActive{border-color:var(--dsw-alias-state-business-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary)}
.dmss_rowTitle{display:flex;align-items:center;gap:6px;min-width:0;width:100%}
.dmss_titleText{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;font-weight:500}
.dmss_tag{flex:none;color:var(--dsw-alias-label-caption);font-size:11px;line-height:16px;white-space:nowrap;font-variant-numeric:tabular-nums}
.dmss_meta{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}
.dmss_check{flex:none;display:inline-flex;align-items:center}
.dmss_check input{width:13px;height:13px;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer}
.dmss_tagArch{flex:none;color:var(--dsw-alias-state-warn-label,var(--dsw-alias-label-caption));font-size:10px;line-height:16px;border:1px solid currentColor;border-radius:999px;padding:0 6px;white-space:nowrap}
.dmss_batchBar{flex:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 8px 10px;padding:9px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.06));box-shadow:0 6px 16px rgba(0,0,0,.10);position:relative;z-index:3}
.dmss_batchInfo{flex:0 1 auto;min-width:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap}
.dmss_openError{display:flex;align-items:center;gap:8px;margin:6px 8px 0;padding:7px 10px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:10px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.dmss_openErrorText{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dmss_openErrorClose{flex:none;border:none;background:transparent;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px}
.dmss_actBtn{height:26px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;border-radius:8px;padding:0 10px;font-size:12px;line-height:24px;white-space:nowrap}
.dmss_actBtn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dmss_actBtn:disabled{cursor:not-allowed;opacity:.5}
.dmss_btnDanger{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.dmss_btnDangerSolid{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:#fff;font-weight:600}
.dmss_btnDangerSolid:hover{background:var(--dsw-alias-state-error-primary);filter:brightness(1.08);color:#fff}
.dmss_manageHint{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;padding:8px 10px 0}
.dmss_chips{display:flex;align-items:center;gap:6px;padding:8px 10px 0;flex:none;flex-wrap:wrap}
.dmss_chip{height:24px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;border-radius:999px;padding:0 10px;font-size:12px;font-weight:500;line-height:22px;white-space:nowrap}
.dmss_chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dmss_chipActive{background:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary)}
.dmss_search{height:24px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 8px;font-size:12px;line-height:22px}
.dmss_search:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}
.dmss_status{color:var(--dsw-alias-label-tertiary);padding:10px 8px 8px;font-size:12px;line-height:18px}
.dmss_empty{color:var(--dsw-alias-label-tertiary);padding:10px 8px 8px;font-size:12px;line-height:18px}
.dmss_error{color:var(--dsw-alias-state-error-primary);padding:8px;font-size:12px;line-height:18px}
/* 行内动作区：hover/focus-within 显示；触屏常显。 */
.dmss_rowActions{display:flex;align-items:center;gap:3px;opacity:0;transition:opacity .12s;margin-top:2px}
.dmss_row:hover .dmss_rowActions,.dmss_row:focus-within .dmss_rowActions{opacity:1}
@media (hover:none){.dmss_rowActions{opacity:1}}
/* 移动浮层的规则在 move-picker.tsx 的 MOVE_PICKER_CSS（独立 style 标签，legacy 臂共用）。 */
.dmss_iconBtn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:none;border-radius:5px;background:transparent;cursor:pointer;padding:0;color:var(--dsw-alias-label-tertiary);flex:none}
.dmss_iconBtn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dmss_iconBtn:disabled{cursor:not-allowed;opacity:.4}
.dmss_uuid{font-size:10px;color:var(--dsw-alias-label-caption);cursor:default;user-select:all}
/* 分组头右侧按钮 */
.dmss_groupActions{display:flex;align-items:center;gap:4px;flex:none}
/* 置顶图钉 */
.dmss_pinnedIcon{flex:none;color:var(--dsw-alias-state-warn-label,#d97706);font-size:11px;line-height:1}
/* 就地成功/失败提示 */
.dmss_toast{display:flex;align-items:center;gap:6px;margin:4px 8px 0;padding:6px 10px;border-radius:8px;font-size:12px;line-height:18px}
.dmss_toastOk{background:rgba(22,163,74,.10);color:#15803d;border:1px solid rgba(22,163,74,.28)}
.dmss_toastErr{background:rgba(220,38,38,.10);color:#b91c1c;border:1px solid rgba(220,38,38,.28)}
`;
			document.head.appendChild(tag);
			return () => {
				if (tag.parentNode !== null) tag.parentNode.removeChild(tag);
			};
		}
		/** 最近一次跳转失败的原因（跨重挂保留：退页失败后恢复面板页时还能看到）。 */
		let lastOpenError = null;
		/** 批量管理台主体（自持语料/勾选/批量状态）。 */
		function ManageConsole({ t, open, deferOpen = false, services, columns }) {
			const [sessions, setSessions] = (0, react.useState)(null);
			const [sessionsError, setSessionsError] = (0, react.useState)(null);
			const [openError, setOpenError] = (0, react.useState)(lastOpenError);
			const [selected, setSelected] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [batch, setBatch] = (0, react.useState)({
				busy: false,
				message: "",
				ok: true
			});
			const [confirmPurge, setConfirmPurge] = (0, react.useState)(false);
			const [visibleLimit, setVisibleLimit] = (0, react.useState)(120);
			const [catalogTotal, setCatalogTotal] = (0, react.useState)(null);
			const [loadingMore, setLoadingMore] = (0, react.useState)(false);
			const [activeId, setActiveId] = (0, react.useState)(null);
			const [domain, setDomain] = (0, react.useState)("all");
			const [favorites, setFavorites] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [favoritesOnly, setFavoritesOnly] = (0, react.useState)(false);
			const [workspaceFilter, setWorkspaceFilter] = (0, react.useState)("");
			const [textFilter, setTextFilter] = (0, react.useState)("");
			const [showAllWorkspaces, setShowAllWorkspaces] = (0, react.useState)(false);
			const [collapsedGroups, setCollapsedGroups] = (0, react.useState)(/* @__PURE__ */ new Set());
			const get = services ?? (() => void 0);
			const [pinnedIds, setPinnedIds] = (0, react.useState)(() => readPinnedIds(get));
			const [archivedIds, setArchivedIds] = (0, react.useState)(() => readArchivedIds(get));
			const [liveIds, setLiveIds] = (0, react.useState)(() => readLiveIds(get));
			(0, react.useEffect)(() => {
				let alive = true;
				const refresh = () => {
					if (!alive) return;
					setPinnedIds(readPinnedIds(get));
					setArchivedIds(readArchivedIds(get));
					setLiveIds(readLiveIds(get));
				};
				refresh();
				let offWs;
				let offSess;
				try {
					offWs = get("workspaces")?.subscribe?.(refresh);
				} catch {}
				try {
					offSess = get("sessions")?.subscribe?.(refresh);
				} catch {}
				return () => {
					alive = false;
					try {
						offWs?.();
					} catch {}
					try {
						offSess?.();
					} catch {}
				};
			}, []);
			const [openApps, setOpenApps] = (0, react.useState)(/* @__PURE__ */ new Set());
			(0, react.useEffect)(() => {
				let cancelled = false;
				fetchOpenInApps().then((apps) => {
					if (!cancelled) setOpenApps(apps);
				});
				return () => {
					cancelled = true;
				};
			}, []);
			const explorerApp = pickExplorerApp({ apps: [...openApps] });
			const gitApp = pickGitApp({ apps: [...openApps] });
			const [editing, setEditing] = (0, react.useState)(null);
			/** 有效列数（设置值 × 容器宽度，由 resolveColumns 裁决）。 */
			const [cols, setCols] = (0, react.useState)(3);
			/** 用户设置里的每行个数（来自设置面 `columns`）。 */
			const [colSetting, setColSetting] = (0, react.useState)(() => normalizeColumns(columns ?? 3));
			const gridHostRef = (0, react.useRef)(null);
			/** 移动目标选择浮层（null = 关闭）。集合形态：单条行内移动传 `[id]`，批量传 `[...selected]`。 */
			const [movePicker, setMovePicker] = (0, react.useState)(null);
			/** 行内删除的两步确认（存正等待第二次点击的会话 id）。 */
			const [deleteConfirm, setDeleteConfirm] = (0, react.useState)(null);
			const [toast, setToast] = (0, react.useState)(null);
			const toastTimer = (0, react.useRef)(null);
			const showToast = (text, ok) => {
				if (toastTimer.current !== null) clearTimeout(toastTimer.current);
				setToast({
					text,
					ok
				});
				toastTimer.current = setTimeout(() => {
					setToast(null);
					toastTimer.current = null;
				}, 3e3);
			};
			(0, react.useEffect)(() => () => {
				if (toastTimer.current !== null) clearTimeout(toastTimer.current);
			}, []);
			(0, react.useEffect)(() => {
				let cancelled = false;
				callSteward("session-history-favorites-list", {}).then((res) => {
					if (cancelled || !res.ok || !Array.isArray(res.favorites)) return;
					setFavorites(new Set(res.favorites));
				});
				return () => {
					cancelled = true;
				};
			}, []);
			/** 星标切换:写 host 收藏域,就地更新本地集合。 */
			const toggleFavorite = (sessionId) => {
				const next = !favorites.has(sessionId);
				setFavorites((prev) => {
					const copy = new Set(prev);
					if (next) copy.add(sessionId);
					else copy.delete(sessionId);
					return copy;
				});
				callSteward("session-history-favorite-set", {
					sessionId,
					favorite: next
				});
			};
			const titleStream = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				let cancelled = false;
				let timer = 0;
				const params = {};
				const query = textFilter.trim();
				if (query !== "") params.query = query;
				if (domain !== "all") params.domain = domain;
				if (favoritesOnly) params.favoritesOnly = true;
				const load = () => {
					setSessionsError(null);
					loadCatalogPage(params, 0, 500).then((res) => {
						if (cancelled) return;
						if (res.ok) {
							setCatalogTotal(res.total);
							setSessions(res.items);
							setSelected(/* @__PURE__ */ new Set());
							setConfirmPurge(false);
							const pending = res.items.filter((item) => item.titleSource === "pending").map((item) => item.sessionId);
							titleStream.current?.abort();
							titleStream.current = null;
							if (pending.length === 0) return;
							titleStream.current = streamCatalogTitles(pending, {
								onTitle: (event) => {
									setSessions((prev) => prev === null ? prev : prev.map((row) => row.sessionId === event.sessionId ? {
										...row,
										...typeof event.title === "string" && event.title !== "" ? { title: event.title } : {},
										titleSource: event.source === "prefix" ? "cache" : event.source === "none" ? "none" : row.titleSource
									} : row));
								},
								onError: () => {
									setSessions((prev) => prev === null ? prev : prev.map((row) => row.titleSource === "pending" ? {
										...row,
										titleSource: "none"
									} : row));
								}
							});
						} else setSessionsError(res.error ?? "Не удалось прочитать список сессий");
					});
				};
				timer = setTimeout(load, query === "" ? 0 : 250);
				return () => {
					cancelled = true;
					clearTimeout(timer);
					titleStream.current?.abort();
					titleStream.current = null;
				};
			}, [domain, favoritesOnly, textFilter]);
			/** Догрузка следующей серверной страницы (или +120 к уже загруженным). */
			const loadMoreCatalog = () => {
				if (sessions === null || loadingMore) return;
				if (catalogTotal !== null && sessions.length >= catalogTotal) {
					setVisibleLimit((n) => n + 120);
					return;
				}
				const params = {};
				const query = textFilter.trim();
				if (query !== "") params.query = query;
				if (domain !== "all") params.domain = domain;
				if (favoritesOnly) params.favoritesOnly = true;
				setLoadingMore(true);
				loadCatalogPage(params, sessions.length, 500).then((res) => {
					setLoadingMore(false);
					if (!res.ok) {
						setSessionsError(res.error ?? "Не удалось догрузить список сессий");
						return;
					}
					setCatalogTotal(res.total);
					setSessions((prev) => [...(prev ?? []), ...res.items]);
					setVisibleLimit((n) => n + 120);
				});
			};
			(0, react.useEffect)(() => () => {
				titleStream.current?.abort();
				titleStream.current = null;
			}, []);
			const manageGroups = (0, react.useMemo)(() => {
				if (sessions === null) return [];
				const byCwd = /* @__PURE__ */ new Map();
				for (const item of sessions) {
					if (domain === "active" && item.archived === true) continue;
					if (domain === "archived" && item.archived !== true) continue;
					if (favoritesOnly && !favorites.has(item.sessionId)) continue;
					if (workspaceFilter !== "" && item.cwd !== workspaceFilter) continue;
					const list = byCwd.get(item.cwd);
					if (list === void 0) byCwd.set(item.cwd, [item]);
					else list.push(item);
				}
				return [...byCwd.entries()].sort((a, b) => (a[0] === "" ? 1 : 0) - (b[0] === "" ? 1 : 0) || a[0].localeCompare(b[0])).map(([cwd, items]) => ({
					cwd,
					items: sortPinnedFirst(items, pinnedIds)
				}));
			}, [
				sessions,
				domain,
				favoritesOnly,
				favorites,
				workspaceFilter,
				pinnedIds
			]);
			/** workspace chip 数据:全部/各 workspace 计数,按计数降序,未分组最后。 */
			const workspaceChips = (0, react.useMemo)(() => {
				if (sessions === null) return [];
				const counts = /* @__PURE__ */ new Map();
				for (const item of sessions) {
					if (domain === "active" && item.archived === true) continue;
					if (domain === "archived" && item.archived !== true) continue;
					if (favoritesOnly && !favorites.has(item.sessionId)) continue;
					counts.set(item.cwd, (counts.get(item.cwd) ?? 0) + 1);
				}
				return [...counts.entries()].sort((a, b) => (a[0] === "" ? 1 : 0) - (b[0] === "" ? 1 : 0) || b[1] - a[1]).map(([cwd, count]) => ({
					cwd,
					count,
					label: cwd === "" ? translate$1(t, "manage.group.nocwd") : cwd.split(/[\/]/).pop() ?? cwd
				}));
			}, [
				sessions,
				domain,
				favoritesOnly,
				favorites,
				t
			]);
			/** chip 折叠:默认最多 8 个,超出折叠进「还有 N 个」。 */
			const visibleChips = (0, react.useMemo)(() => {
				if (showAllWorkspaces) return {
					chips: workspaceChips,
					hidden: 0
				};
				return {
					chips: workspaceChips.slice(0, 8),
					hidden: Math.max(0, workspaceChips.length - 8)
				};
			}, [workspaceChips, showAllWorkspaces]);
			/** 文本过滤：支持 `工作区:` / `workspace:` 前缀（只比 cwd）；其余按标题/cwd 子串。 */
			const matchesText = (item) => matchesCatalogText(item, textFilter);
			const visibleGroups = (0, react.useMemo)(() => {
				let left = visibleLimit;
				const out = [];
				for (const group of manageGroups) {
					const matched = group.items.filter((item) => matchesCatalogText(item, textFilter));
					if (matched.length === 0) continue;
					const shown = matched.slice(0, Math.max(0, left));
					left -= shown.length;
					out.push({
						group,
						items: shown,
						matchedCount: matched.length
					});
				}
				return out;
			}, [manageGroups, textFilter, visibleLimit]);
			const matchedTotal = manageGroups.reduce((sum, group) => sum + group.items.filter((item) => matchesCatalogText(item, textFilter)).length, 0);
			const shownTotal = visibleGroups.reduce((sum, entry) => sum + entry.items.length, 0);
			(0, react.useEffect)(() => {
				setVisibleLimit(120);
			}, [textFilter, domain, favoritesOnly, workspaceFilter]);
			const toggleCollapsed = (key) => {
				setCollapsedGroups((prev) => {
					const next = new Set(prev);
					if (next.has(key)) next.delete(key);
					else next.add(key);
					return next;
				});
			};
			const setAllCollapsed = (collapsed) => {
				setCollapsedGroups(collapsed ? new Set(manageGroups.map((group) => group.cwd)) : /* @__PURE__ */ new Set());
			};
			(0, react.useEffect)(() => {
				if (workspaceFilter === "") return;
				setCollapsedGroups((prev) => {
					if (!prev.has(workspaceFilter)) return prev;
					const next = new Set(prev);
					next.delete(workspaceFilter);
					return next;
				});
			}, [workspaceFilter]);
			(0, react.useEffect)(() => {
				if (columns !== void 0) {
					setColSetting(normalizeColumns(columns));
					return;
				}
				let alive = true;
				callSteward("session-health-status", {}).then((res) => {
					if (!alive || !res.ok) return;
					const raw = res.switches?.columns;
					if (typeof raw === "number") setColSetting(normalizeColumns(raw));
				}).catch(() => {});
				return () => {
					alive = false;
				};
			}, [columns]);
			(0, react.useEffect)(() => {
				const host = gridHostRef.current;
				if (host === null || typeof ResizeObserver === "undefined") {
					setCols(resolveColumns(colSetting, typeof window === "undefined" ? NaN : window.innerWidth));
					return;
				}
				const observer = new ResizeObserver((entries) => {
					const width = entries[0]?.contentRect.width ?? host.clientWidth;
					setCols(resolveColumns(colSetting, width));
				});
				observer.observe(host);
				return () => {
					observer.disconnect();
				};
			}, [colSetting]);
			/** 行标题：`pending` 先占位（会被流覆盖），`none` 就是真的无标题。 */
			const rowTitle = (item) => {
				if (item.title !== "") return item.title;
				if (item.titleSource === "pending") return translate$1(t, "manage.title.pending");
				return translate$1(t, "panel.untitled");
			};
			/** Предпросмотр удаления: только архивные, не открытые, без активной работы. */
			const previewPurge = (ids, onReady) => {
				setBatch({
					busy: true,
					message: uiText("Проверяю удаление…", "Checking purge…"),
					ok: true
				});
				callSteward("session-history-purge", { sessionIds: ids, dryRun: true }).then((res) => {
					if (res.ok === true && Array.isArray(res.blockers) && res.blockers.length === 0) {
						setBatch({
							busy: false,
							message: uiText(`Можно удалить: ${res.eligible ?? ids.length}. Только архивные, не открытые, без активной работы.`, `Can purge: ${res.eligible ?? ids.length}. Archived, closed, idle only.`),
							ok: true
						});
						onReady();
					} else {
						const reason = res.blockers?.[0]?.reason ?? res.error ?? "?";
						setBatch({
							busy: false,
							message: uiText(`Удаление заблокировано: ${reason}`, `Purge blocked: ${reason}`),
							ok: false
						});
					}
				}).catch((err) => setBatch({
					busy: false,
					message: uiText("Ошибка проверки: ", "Check failed: ") + String(err),
					ok: false
				}));
			};
			/** 批量动作;删除两步确认。 */
			const runBatch = (kind) => {
				const ids = [...selected];
				if (ids.length === 0 || batch.busy) return;
				if (ids.length > MAX_BATCH_SELECTION) {
					setBatch({
						busy: false,
						message: uiText(`Лимит выбранных — ${MAX_BATCH_SELECTION}; снимите лишние.`, `Selection limit is ${MAX_BATCH_SELECTION}.`),
						ok: false
					});
					return;
				}
				if (kind === "move") {
					openMovePickerBatch();
					return;
				}
				if (kind === "purge" && !confirmPurge) {
					previewPurge(ids, () => setConfirmPurge(true));
					return;
				}
				setConfirmPurge(false);
				setBatch({
					busy: true,
					message: "",
					ok: true
				});
				const apiBody = kind === "purge" ? { sessionIds: ids, confirm: true } : { sessionIds: ids };
				callSteward(kind === "archive" ? "session-history-archive" : kind === "unarchive" ? "session-history-prune" : "session-history-purge", apiBody).then((res) => {
					const failures = [...res.failures ?? [], ...res.archiveFailures ?? []];
					const pending = res.pendingCleanup ?? [];
					const base = !res.ok ? translate$1(t, "manage.done.error", { error: res.error ?? "?" }) : kind === "archive" ? translate$1(t, "manage.done.archive", { n: res.added ?? ids.length }) : kind === "unarchive" ? translate$1(t, "manage.done.unarchive", { n: res.removed ?? ids.length }) : translate$1(t, "manage.done.purge", { n: res.purged ?? ids.length });
					const withFailures = res.ok === true && (failures.length > 0 || pending.length > 0) ? `${base}${failures.length > 0 ? translate$1(t, "manage.done.failed", {
						n: failures.length,
						reason: failures[0]?.reason ?? "?"
					}) : ""}${pending.length > 0 ? translate$1(t, "manage.done.pending", { n: pending.length }) : ""}` : base;
					const message = res.ok === true && res.requiresRestart === true ? `${withFailures} ${translate$1(t, "manage.done.restart")}` : withFailures;
					setBatch({
						busy: false,
						message,
						ok: res.ok === true
					});
					if (res.ok) {
						setSelected(/* @__PURE__ */ new Set());
						titleStream.current?.abort();
						titleStream.current = null;
						setSessions(null);
					}
				});
			};
			const toggleOne = (sessionId) => {
				if (!selected.has(sessionId) && selected.size >= MAX_BATCH_SELECTION) {
					setBatch({
						busy: false,
						message: uiText(`Лимит выбранных — ${MAX_BATCH_SELECTION}; снимите лишние.`, `Selection limit is ${MAX_BATCH_SELECTION}.`),
						ok: false
					});
					return;
				}
				setSelected((prev) => {
					const next = new Set(prev);
					if (next.has(sessionId)) next.delete(sessionId);
					else next.add(sessionId);
					return next;
				});
			};
			/**
			* 打开会话的唯一入口（双击 / 键盘 Enter）。
			*
			* 单击**不**调这里：用户定标「双击才允许跳转」，单击只做选中——
			* 鼠标滑一下就把人抛出管理台正是上一轮的痛点。
			*/
			const navigate = (item) => {
				const label = item.title !== "" ? item.title : item.sessionId;
				const fail = (reason) => {
					const text = reason === "" ? translate$1(t, "manage.open.failed", { id: label }) : `${translate$1(t, "manage.open.failed", { id: label })}：${reason}`;
					lastOpenError = text;
					setOpenError(text);
				};
				try {
					const outcome = open(item.sessionId, {
						defer: deferOpen,
						onError: (reason) => {
							fail(reason);
						}
					});
					if (outcome.ok === true) {
						lastOpenError = null;
						setOpenError(null);
						return;
					}
					fail(outcome.error ?? "");
				} catch (err) {
					fail(String(err instanceof Error ? err.message : err));
				}
			};
			const toggleGroup = (items) => {
				setSelected((prev) => {
					const next = new Set(prev);
					const allIn = items.every((item) => next.has(item.sessionId));
					if (!allIn) {
						const missing = items.filter((item) => !next.has(item.sessionId)).length;
						if (next.size + missing > MAX_BATCH_SELECTION) {
							setBatch({
								busy: false,
								message: uiText(`Лимит выбранных — ${MAX_BATCH_SELECTION}; выберите часть группы.`, `Selection limit is ${MAX_BATCH_SELECTION}.`),
								ok: false
							});
							return prev;
						}
					}
					for (const item of items) if (allIn) next.delete(item.sessionId);
					else next.add(item.sessionId);
					return next;
				});
			};
			const handlePin = (item) => {
				const isPinned = pinnedIds.has(item.sessionId);
				togglePin(get, item.sessionId, !isPinned).then((res) => {
					if (res.ok) showToast(translate$1(t, isPinned ? "row.unpin" : "row.pin"), true);
					else showToast(res.error ?? translate$1(t, "row.pinFailed"), false);
				});
			};
			const handleRename = (item, draft) => {
				renameSession(get, item.sessionId, draft).then((res) => {
					if (res.ok) {
						setEditing(null);
						setSessions(null);
						showToast(translate$1(t, "row.rename"), true);
					} else showToast(res.error ?? translate$1(t, "row.renameFailed"), false);
				});
			};
			/**
			* 打开移动目标选择浮层：拉一次工区表（`session-workspaces-list`）。
			* 会话已在别的工区 → 该工区标灰（移过去等于原地不动；批量时不标灰，见渲染处）。
			* @param sessionIds - 要移动的会话集合（单条行内传 `[id]`，批量传勾选集合）。
			* @param title - 浮层副标题（单条传会话标题，批量传「已选 N 个」）。
			*/
			const openMovePicker = (sessionIds, title) => {
				if (sessionIds.length === 0) return;
				callStewardItems("session-workspaces-list", {}).then((res) => {
					if (!res.ok) {
						showToast(translate$1(t, "move.loadFailed", { error: res.error ?? "?" }), false);
						return;
					}
					setMovePicker({
						sessionIds: [...sessionIds],
						title,
						rows: res.items
					});
				});
			};
			/** 行内单条入口：集合只有一个元素。 */
			const openMovePickerOne = (item) => {
				openMovePicker([item.sessionId], rowTitle(item));
			};
			/** 批量入口：勾选集合 + 「已选 N 个」副标题。 */
			const openMovePickerBatch = () => {
				const ids = [...selected];
				openMovePicker(ids, translate$1(t, "move.pickerSubBatch", { n: ids.length }));
			};
			/**
			* 真执行移动（单条与批量共用）：成功后重取列表 + toast（含履历已记）。
			*
			* 走 `session-move-batch`（host 侧串行逐条搬盘，一次往返拿回逐条结果）——
			* 单条只是集合长度为 1 的特例，不需要第二条链路。
			* **不做乐观更新**：部分失败时面板必须显示真位置（R1）。
			*/
			const handleMove = (targetWorkspaceId) => {
				const picker = movePicker;
				if (picker === null) return;
				setMovePicker(null);
				const requested = picker.sessionIds.length;
				const targetTitle = picker.rows.find((row) => row.id === targetWorkspaceId)?.title ?? targetWorkspaceId;
				callRevisionMutation("session-move-batch", {
					sessionIds: picker.sessionIds,
					targetWorkspaceId
				}).then((res) => {
					if (res.ok !== true) {
						showToast(translate$1(t, "move.failed", { error: res.error ?? "?" }), false);
						return;
					}
					const moved = res.moved ?? 0;
					const toast = composeMoveToast({
						requested,
						moved,
						failures: res.failures ?? [],
						targetTitle,
						t: (key, params) => translate$1(t, key, params)
					});
					showToast(toast.text, toast.ok);
					titleStream.current?.abort();
					titleStream.current = null;
					setSessions(null);
					setSelected(/* @__PURE__ */ new Set());
				});
			};
			/**
			* 行内删除（两步确认）。
			*
			* 复用批量清理同一条链路（归档 → 删 → 墓碑 → 备份）；活跃会话由 host 侧
			* `stopActivity` 处理。**不受 `directDelete` 开关限制** —— 那个开关只管侧栏
			* 菜单入口，面板即管理端（与既有「管理端批量删除不受限」同口径）。
			*/
			const handleDeleteRow = (item) => {
				if (item.archived !== true && !archivedIds.has(item.sessionId)) {
					setBatch({
						busy: false,
						message: uiText("Сначала архивируйте сессию: удаление разрешено только для архивных.", "Archive the session first: purge is allowed only for archived sessions."),
						ok: false
					});
					return;
				}
				if (deleteConfirm !== item.sessionId) {
					previewPurge([item.sessionId], () => setDeleteConfirm(item.sessionId));
					return;
				}
				setDeleteConfirm(null);
				setBatch({
					busy: true,
					message: "",
					ok: true
				});
				callSteward("session-history-purge", { sessionIds: [item.sessionId], confirm: true }).then((res) => {
					setBatch({
						busy: false,
						message: res.ok ? translate$1(t, "manage.done.purge", { n: res.purged ?? 1 }) : translate$1(t, "manage.done.error", { error: res.error ?? "?" }),
						ok: res.ok
					});
					if (res.ok) {
						titleStream.current?.abort();
						titleStream.current = null;
						setSessions(null);
					}
				});
			};
			const handleFork = (item) => {
				forkSession(get, item.sessionId).then((res) => {
					if (res.ok) {
						titleStream.current?.abort();
						titleStream.current = null;
						setSessions(null);
						showToast(translate$1(t, "row.clone", { id: res.childId ?? "" }), true);
					} else showToast(res.error ?? translate$1(t, "row.cloneFailed"), false);
				});
			};
			const handleCopyUUID = (sessionId) => {
				const doCopy = () => {
					showToast(translate$1(t, "row.idCopied"), true);
				};
				if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") navigator.clipboard.writeText(sessionId).then(doCopy).catch(() => {
					fallbackCopy(sessionId, doCopy);
				});
				else fallbackCopy(sessionId, doCopy);
			};
			const handleOpenInApp = (app, cwd) => {
				if (!app) return;
				launchOpenInApp(app, cwd).then((res) => {
					if (!res.ok) showToast(res.error ?? translate$1(t, "row.openFailed"), false);
				});
			};
			(0, react.useEffect)(() => {
				injectManageStyles();
			}, []);
			if (sessionsError !== null) return (0, react.createElement)("div", { className: "dmss_error" }, sessionsError);
			if (sessions === null) return (0, react.createElement)("div", { className: "dmss_status" }, translate$1(t, "panel.loadingSessions"));
			if (sessions !== null && manageGroups.length === 0 && (workspaceFilter !== "" || textFilter.trim() !== "" || domain !== "all" || favoritesOnly)) return (0, react.createElement)("div", { className: "dmss_empty" }, translate$1(t, "panel.noMatch"));
			if (manageGroups.length === 0) return (0, react.createElement)("div", { className: "dmss_empty" }, translate$1(t, "panel.noSessions"));
			const children = [
				(0, react.createElement)("input", {
					key: "search",
					className: "dmss_search",
					style: {
						margin: "8px 10px 0",
						flex: "none"
					},
					type: "text",
					placeholder: translate$1(t, "manage.search"),
					value: textFilter,
					onChange: (e) => {
						setTextFilter(e.target.value);
					}
				}),
				(0, react.createElement)("div", {
					key: "wsChips",
					className: "dmss_chips",
					role: "group",
					"aria-label": translate$1(t, "workspace.label")
				}, [
					(0, react.createElement)("span", {
						key: "label",
						style: {
							flex: "none",
							fontSize: "12px",
							color: "var(--dsw-alias-label-caption)"
						}
					}, translate$1(t, "workspace.label")),
					(0, react.createElement)("button", {
						key: "all",
						type: "button",
						className: `dmss_chip${workspaceFilter === "" ? " dmss_chipActive" : ""}`,
						"aria-pressed": workspaceFilter === "",
						onClick: () => {
							setWorkspaceFilter("");
						}
					}, `${translate$1(t, "domain.all")} (${sessions?.length ?? 0})`),
					...visibleChips.chips.map((chip) => (0, react.createElement)("button", {
						key: chip.cwd === "" ? "(nocwd)" : chip.cwd,
						type: "button",
						className: `dmss_chip${workspaceFilter === chip.cwd ? " dmss_chipActive" : ""}`,
						"aria-pressed": workspaceFilter === chip.cwd,
						onClick: () => {
							setWorkspaceFilter((current) => current === chip.cwd ? "" : chip.cwd);
						}
					}, `${chip.label} (${chip.count})`)),
					visibleChips.hidden > 0 && (0, react.createElement)("button", {
						key: "more",
						type: "button",
						className: "dmss_chip",
						onClick: () => {
							setShowAllWorkspaces(true);
						}
					}, translate$1(t, "workspace.more", { n: visibleChips.hidden })),
					showAllWorkspaces && workspaceChips.length > 8 && (0, react.createElement)("button", {
						key: "less",
						type: "button",
						className: "dmss_chip",
						onClick: () => {
							setShowAllWorkspaces(false);
						}
					}, translate$1(t, "workspace.less")),
					(0, react.createElement)("span", {
						key: "gap",
						style: { flex: 1 }
					}),
					manageGroups.length > 1 && (0, react.createElement)("button", {
						key: "collapseAll",
						type: "button",
						className: "dmss_chip",
						onClick: () => {
							setAllCollapsed(true);
						}
					}, translate$1(t, "group.collapseAll")),
					manageGroups.length > 1 && (0, react.createElement)("button", {
						key: "expandAll",
						type: "button",
						className: "dmss_chip",
						onClick: () => {
							setAllCollapsed(false);
						}
					}, translate$1(t, "group.expandAll"))
				]),
				(0, react.createElement)("div", {
					key: "chips",
					className: "dmss_chips",
					role: "group",
					"aria-label": translate$1(t, "domain.all")
				}, [...[
					"all",
					"active",
					"archived"
				].map((id) => (0, react.createElement)("button", {
					key: id,
					type: "button",
					className: `dmss_chip${domain === id ? " dmss_chipActive" : ""}`,
					"aria-pressed": domain === id,
					onClick: () => {
						setDomain(id);
					}
				}, translate$1(t, `domain.${id}`))), (0, react.createElement)("button", {
					key: "favorites",
					type: "button",
					className: `dmss_chip${favoritesOnly ? " dmss_chipActive" : ""}`,
					"aria-pressed": favoritesOnly,
					onClick: () => {
						setFavoritesOnly((v) => !v);
					}
				}, `★ ${translate$1(t, "filter.favorites")}`)]),
				(0, react.createElement)("div", {
					key: "hint",
					className: "dmss_manageHint"
				}, [
					translate$1(t, "manage.hint"),
					(0, react.createElement)("span", {
						key: "sep",
						style: {
							display: "block",
							marginTop: "2px"
						}
					}, translate$1(t, "manage.restartHint")),
					(0, react.createElement)("span", {
						key: "openHint",
						style: {
							display: "block",
							marginTop: "2px"
						}
					}, translate$1(t, "manage.hint.open"))
				]),
				...openError === null ? [] : [(0, react.createElement)("div", {
					key: "openError",
					className: "dmss_openError",
					role: "alert"
				}, [(0, react.createElement)("span", {
					key: "text",
					className: "dmss_openErrorText",
					title: openError
				}, openError), (0, react.createElement)("button", {
					key: "close",
					type: "button",
					className: "dmss_openErrorClose",
					title: translate$1(t, "manage.open.dismiss"),
					onClick: () => {
						lastOpenError = null;
						setOpenError(null);
					}
				}, "×")])],
				...toast === null ? [] : [(0, react.createElement)("div", {
					key: "toast",
					className: `dmss_toast${toast.ok ? " dmss_toastOk" : " dmss_toastErr"}`,
					role: "status"
				}, toast.text)],
				(0, react.createElement)("div", {
					key: "groups",
					className: "dmss_manageList"
				}, ...visibleGroups.map(({ group, items: shownItems, matchedCount }) => (0, react.createElement)("div", {
					key: group.cwd === "" ? "(nocwd)" : group.cwd,
					className: "dmss_group"
				}, [(0, react.createElement)("div", {
					key: "head",
					className: "dmss_groupHead",
					title: translate$1(t, "group.collapse"),
					onClick: () => {
						toggleCollapsed(group.cwd);
					}
				}, [
					(0, react.createElement)("span", {
						key: "chev",
						style: {
							flex: "none",
							fontSize: "10px",
							color: "var(--dsw-alias-label-caption)",
							transition: "transform .15s",
							transform: collapsedGroups.has(group.cwd) ? "rotate(0deg)" : "rotate(90deg)"
						}
					}, "▶"),
					(0, react.createElement)("span", {
						key: "check",
						className: "dmss_check"
					}, (0, react.createElement)("input", {
						type: "checkbox",
						checked: group.items.length > 0 && group.items.every((item) => selected.has(item.sessionId)),
						onChange: () => {
							toggleGroup(group.items);
						},
						onClick: (e) => {
							e.stopPropagation();
						},
						title: translate$1(t, "manage.selectGroup")
					})),
					(0, react.createElement)("span", {
						key: "title",
						className: "dmss_groupTitle"
					}, group.cwd === "" ? translate$1(t, "manage.group.nocwd") : group.cwd),
					(0, react.createElement)("span", {
						key: "count",
						className: "dmss_groupCount"
					}, `${matchedCount}/${group.items.length}`),
					group.cwd !== "" && (explorerApp !== void 0 || gitApp !== void 0) ? (0, react.createElement)("div", {
						key: "groupActs",
						className: "dmss_groupActions"
					}, [explorerApp !== void 0 ? iconBtn("explorer", translate$1(t, "row.explorer"), iconFolder(), false, "", () => {
						handleOpenInApp(explorerApp, group.cwd);
					}) : null, gitApp !== void 0 ? iconBtn("git", translate$1(t, "row.git"), iconGit(), false, "", () => {
						handleOpenInApp(gitApp, group.cwd);
					}) : null]) : null
				]), ...collapsedGroups.has(group.cwd) ? [] : [(0, react.createElement)("div", {
					key: "grid",
					className: `dmss_grid${cols === 1 ? " dmss_gridOne" : ""}`
				}, shownItems.map((item) => (0, react.createElement)("div", {
					key: item.sessionId,
					role: "button",
					tabIndex: 0,
					className: `dmss_row${activeId === item.sessionId ? " dmss_rowActive" : ""}`,
					title: translate$1(t, "manage.row.openHint", { title: rowTitle(item) }),
					onClick: () => {
						setActiveId(item.sessionId);
					},
					onDoubleClick: () => {
						navigate(item);
					},
					onKeyDown: (e) => {
						if (e.key === "Enter" || e.key === " ") navigate(item);
					}
				}, [
					(0, react.createElement)("span", {
						key: "line",
						className: "dmss_rowTitle"
					}, [
						pinnedIds.has(item.sessionId) ? (0, react.createElement)("span", {
							key: "pin",
							className: "dmss_pinnedIcon",
							"aria-hidden": true,
							title: translate$1(t, "row.pin")
						}, iconPin(true)) : null,
						(0, react.createElement)("span", {
							key: "check",
							className: "dmss_check"
						}, (0, react.createElement)("input", {
							type: "checkbox",
							checked: selected.has(item.sessionId),
							onChange: () => {
								toggleOne(item.sessionId);
							},
							onClick: (e) => {
								e.stopPropagation();
							},
							onDoubleClick: (e) => {
								e.stopPropagation();
							}
						})),
						(0, react.createElement)("button", {
							key: "star",
							type: "button",
							className: "dmss_check",
							title: translate$1(t, favorites.has(item.sessionId) ? "star.on" : "star.off"),
							style: {
								border: "none",
								background: "transparent",
								cursor: "pointer",
								fontSize: "13px",
								lineHeight: 1,
								padding: "0 2px",
								color: favorites.has(item.sessionId) ? "var(--dsw-alias-state-warn-label, #d97706)" : "var(--dsw-alias-label-caption)"
							},
							onClick: (e) => {
								e.stopPropagation();
								toggleFavorite(item.sessionId);
							},
							onDoubleClick: (e) => {
								e.stopPropagation();
							}
						}, favorites.has(item.sessionId) ? "★" : "☆"),
						editing?.id === item.sessionId ? (0, react.createElement)("input", {
							key: "edit",
							autoFocus: true,
							className: "dmss_search",
							style: {
								flex: "1 1 auto",
								minWidth: 0,
								height: "20px",
								fontSize: "12px"
							},
							value: editing.draft,
							onClick: (e) => {
								e.stopPropagation();
							},
							onDoubleClick: (e) => {
								e.stopPropagation();
							},
							onChange: (e) => {
								setEditing((prev) => prev === null ? prev : {
									...prev,
									draft: e.target.value
								});
							},
							onKeyDown: (e) => {
								e.stopPropagation();
								if (e.key === "Enter") handleRename(item, editing.draft);
								else if (e.key === "Escape") setEditing(null);
							}
						}) : (0, react.createElement)("span", {
							key: "x",
							className: "dmss_titleText"
						}, rowTitle(item)),
						item.archived === true && (0, react.createElement)("span", {
							key: "arch",
							className: "dmss_tagArch"
						}, translate$1(t, "tag.archived")),
						(0, react.createElement)("span", {
							key: "tag",
							className: "dmss_tag"
						}, fmtTime(item.updatedAt))
					]),
					(0, react.createElement)("span", {
						key: "meta",
						className: "dmss_meta"
					}, [(0, react.createElement)("span", {
						key: "uuid",
						className: "dmss_uuid",
						title: item.sessionId
					}, item.sessionId.slice(0, 13)), iconBtn("copyId", translate$1(t, "row.copyId"), iconCopy(), false, "", () => {
						handleCopyUUID(item.sessionId);
					})]),
					(0, react.createElement)("div", {
						key: "acts",
						className: "dmss_rowActions",
						onClick: (e) => {
							e.stopPropagation();
						},
						onDoubleClick: (e) => {
							e.stopPropagation();
						}
					}, [
						iconBtn("pinBtn", translate$1(t, pinnedIds.has(item.sessionId) ? "row.unpinAction" : "row.pinAction"), iconPin(pinnedIds.has(item.sessionId)), !capabilitiesOf({
							archived: item.archived === true || archivedIds.has(item.sessionId),
							live: liveIds === void 0 ? void 0 : liveIds.has(item.sessionId)
						}).pin, translate$1(t, "row.archivedHint"), () => {
							handlePin(item);
						}),
						iconBtn("renameBtn", translate$1(t, "row.renameAction"), iconRename(), !capabilitiesOf({
							archived: item.archived === true || archivedIds.has(item.sessionId),
							live: liveIds === void 0 ? void 0 : liveIds.has(item.sessionId)
						}).rename, translate$1(t, "row.archivedHint"), () => {
							setEditing({
								id: item.sessionId,
								draft: item.title
							});
						}),
						iconBtn("cloneBtn", translate$1(t, "row.cloneAction"), iconClone(), !capabilitiesOf({
							archived: item.archived === true || archivedIds.has(item.sessionId),
							live: liveIds === void 0 ? void 0 : liveIds.has(item.sessionId)
						}).fork, translate$1(t, "row.archivedHint"), () => {
							handleFork(item);
						}),
						iconBtn("moveBtn", translate$1(t, "move.action"), iconMove(), liveIds !== void 0 && liveIds.has(item.sessionId), translate$1(t, "move.liveHint"), () => {
							openMovePickerOne(item);
						}),
						iconBtn("delBtn", translate$1(t, deleteConfirm === item.sessionId ? "row.deleteConfirm" : "row.deleteAction"), iconTrash(), item.archived !== true && !archivedIds.has(item.sessionId), uiText("Сначала архивируйте", "Archive first"), () => {
							handleDeleteRow(item);
						})
					])
				])))]]))),
				...(matchedTotal > shownTotal || (catalogTotal !== null && (sessions?.length ?? 0) < catalogTotal) ? [(0, react.createElement)("div", {
					key: "more",
					className: "dmss_batchBar"
				}, [
					(0, react.createElement)("span", {
						key: "info",
						className: "dmss_batchInfo"
					}, uiText(`Показано ${shownTotal} из ${catalogTotal !== null && (sessions?.length ?? 0) < catalogTotal ? catalogTotal : matchedTotal}`, `Showing ${shownTotal} of ${catalogTotal !== null && (sessions?.length ?? 0) < catalogTotal ? catalogTotal : matchedTotal}`)),
					(0, react.createElement)("button", {
						key: "moreBtn",
						type: "button",
						className: "dmss_actBtn",
						disabled: loadingMore,
						onClick: loadMoreCatalog
					}, uiText("Показать ещё", "Show more"))
				])] : [])
			];
			if (movePicker !== null) {
				const pickerCwd = movePicker.sessionIds.length === 1 ? (sessions ?? []).find((s2) => s2.sessionId === movePicker.sessionIds[0])?.cwd : void 0;
				children.push((0, react.createElement)(MovePickerOverlay, {
					key: "movePicker",
					title: translate$1(t, "move.action"),
					subtitle: movePicker.title,
					rows: movePicker.rows,
					isDisabled: (row) => pickerCwd !== void 0 && row.path === pickerCwd,
					onPick: (row) => {
						handleMove(row.id);
					},
					onCancel: () => {
						setMovePicker(null);
					},
					cancelLabel: translate$1(t, "row.moveCancel"),
					emptyLabel: translate$1(t, "move.submenuEmpty")
				}));
			}
			if (selected.size > 0) children.push((0, react.createElement)("div", {
				key: "batch",
				className: "dmss_batchBar"
			}, [
				(0, react.createElement)("span", {
					key: "info",
					className: "dmss_batchInfo"
				}, batch.message !== "" ? batch.message : translate$1(t, "manage.selected", { n: selected.size })),
				(0, react.createElement)("button", {
					key: "archive",
					type: "button",
					className: "dmss_actBtn",
					disabled: batch.busy,
					onClick: () => {
						runBatch("archive");
					}
				}, translate$1(t, "manage.batch.archive")),
				(0, react.createElement)("button", {
					key: "unarchive",
					type: "button",
					className: "dmss_actBtn",
					disabled: batch.busy,
					onClick: () => {
						runBatch("unarchive");
					}
				}, translate$1(t, "manage.batch.unarchive")),
				(0, react.createElement)("button", {
					key: "move",
					type: "button",
					className: "dmss_actBtn",
					disabled: batch.busy,
					onClick: () => {
						runBatch("move");
					}
				}, translate$1(t, "move.batch")),
				(0, react.createElement)("button", {
					key: "purge",
					type: "button",
					className: `dmss_actBtn${confirmPurge ? " dmss_btnDangerSolid" : " dmss_btnDanger"}`,
					disabled: batch.busy,
					onClick: () => {
						runBatch("purge");
					}
				}, confirmPurge ? translate$1(t, "manage.batch.confirm") : translate$1(t, "manage.batch.delete")),
				batch.busy && (0, react.createElement)("span", {
					key: "busy",
					className: "dmss_batchInfo"
				}, translate$1(t, "manage.batch.working"))
			]));
			return (0, react.createElement)("div", {
				className: "dmss_manageRoot",
				ref: gridHostRef,
				style: {
					display: "flex",
					flexDirection: "column",
					flex: "1 1 auto",
					minHeight: 0,
					"--dmss-cols": String(cols)
				}
			}, children);
		}
		/** Format an epoch-ms timestamp: today → HH:mm, else YYYY-MM-DD HH:mm. */
		function fmtTime(ms) {
			if (!ms || typeof ms !== "number") return "";
			try {
				const d = new Date(ms);
				const now = /* @__PURE__ */ new Date();
				const pad = (n) => String(n).padStart(2, "0");
				const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
				const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
				if (sameDay) return time;
				return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}`;
			} catch {
				return "";
			}
		}
		// src/client/panel.tsx
		/**
		* 会话管理面板壳：一个侧边栏入口，两个页签（管理=主页面 / 体检=备用）。
		*
		* 2026-10-20 页面调整（用户定标）：「养老院」页签取消——管理台已覆盖其全部
		* 动作面（archive/unarchive/purge + 归档域筛选），独立页签属重复入口；
		* 历史文件组件（history-panel.tsx）随摘除，宿主侧 history 路由与配置字段
		* （historyFiles）保留不动，字典键留用以备回迁。
		*
		* 页签可见性由开关决定：`search=false` 时「管理」消失（退到体检），
		* `healthCheck=false` 时「体检」消失；两者都关时进入面板直接显示空壳提示
		* （客户端也会隐藏入口）。
		*/
		/** 页签 id（导出供测试断言）。 */
		const TAB_HEALTH = "dms-tab-health";
		const TAB_DEBTS = "dms-tab-debts";
		const TAB_MANAGE = "dms-tab-manage";
		const TAB_CLEANUP = "dms-tab-cleanup";
		/**
		* Bundle 设置页捷径：宿主没有对插件公开的 openSection 面，但 sidebar.settings
		* 注册时的 options 里带着设置壳 store（settings-general 注册时传入，非文档面）。
		* 拿得到就跳 plugins 分区（本插件的 plugins.bundle.config 卡就在那）；拿不到
		* 返回 false，由调用方落「路径提示」降级——不做 DOM 查找这种易碎手段。
		*/
		function openBundleSettings(services) {
			try {
				const entry = (services?.("slots"))?.entries?.("sidebar.settings")?.[0];
				const store = entry?.options?.store ?? entry?.store;
				if (store === void 0) return false;
				const handle = typeof store.create === "function" ? store.create() : store;
				if (typeof handle?.actions?.openSection !== "function") return false;
				handle?.actions?.openSection?.("plugins");
				return true;
			} catch {
				return false;
			}
		}

		/* Stratum: вкладка «Очередь» читает единый read-only срез /dispatcher. */
		const DISPATCHER_QUEUE_API = "/api/stratum-spiral-home/dispatcher";
		function sdqTime(iso) {
			if (!iso) return "—";
			try {
				return new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
			} catch {
				return String(iso);
			}
		}
		function sdqInjectCss() {
			if (typeof document === "undefined" || !document.head) return;
			if (document.querySelector('style[data-spiral-dispatcher-queue="1"]')) return;
			const tag = document.createElement("style");
			tag.dataset.spiralDispatcherQueue = "1";
			tag.textContent = `.sdq_root{display:grid;gap:10px;padding:10px 12px;overflow:auto;min-height:0;flex:1 1 auto;align-content:start}.sdq_head{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.sdq_title{margin:0;font-size:14px;font-weight:600;flex:1 1 auto}.sdq_btn{height:26px;box-sizing:border-box;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:24px;white-space:nowrap;cursor:pointer}.sdq_btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}.sdq_btn:disabled{opacity:.5;cursor:not-allowed}.sdq_btnActive{border-color:var(--dsw-alias-state-business-primary);font-weight:600}.sdq_muted{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}.sdq_error{color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}.sdq_card{border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:8px 10px;display:grid;gap:4px;min-width:0}.sdq_alert{border-left:3px solid var(--dsw-alias-state-error-primary)}.sdq_row{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;min-width:0}.sdq_list{list-style:none;margin:0;padding:0;display:grid;gap:6px}.sdq_link{color:var(--dsw-alias-state-business-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere}.sdq_meta{overflow-wrap:anywhere;min-width:0}`;
			document.head.appendChild(tag);
		}
		function DispatcherQueue({ openSession, deferOpen = false }) {
			const e = (0, react.createElement);
			const [data, setData] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)("");
			const [loading, setLoading] = (0, react.useState)(false);
			const [filter, setFilter] = (0, react.useState)("all");
			const [message, setMessage] = (0, react.useState)("");
			const [updatedAt, setUpdatedAt] = (0, react.useState)("");
			const load = async (refresh) => {
				setLoading(true);
				try {
					const res = await fetch(DISPATCHER_QUEUE_API + (refresh === true ? "?refresh=1" : ""), {
						credentials: "same-origin",
						headers: { accept: "application/json" }
					});
					const payload = await res.json().catch(() => null);
					if (!res.ok || !payload || (payload.ok === false && !payload.quotas)) {
						throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : "хост ответил " + res.status);
					}
					setData(payload);
					setUpdatedAt((/* @__PURE__ */ new Date()).toISOString());
					setError("");
				} catch (err) {
					setError(String(err && err.message ? err.message : err));
				} finally {
					setLoading(false);
				}
			};
			(0, react.useEffect)(() => {
				sdqInjectCss();
				void load(false);
				const timer = setInterval(() => {
					void load(false);
				}, 6e4);
				return () => clearInterval(timer);
			}, []);
			const open = (id, title) => {
				if (!id) {
					setMessage("В карточке нет id сессии — откройте её вручную во вкладке «Сессии».");
					return;
				}
				if (typeof openSession !== "function") {
					setMessage("Навигация к сессии недоступна в этом хосте.");
					return;
				}
				try {
					const outcome = openSession(id, { defer: deferOpen === true });
					if (outcome && outcome.ok === false) setMessage("Не удалось открыть «" + (title || id) + "»: " + (outcome.error || "ошибка"));
					else if (outcome && outcome.deferred === true) setMessage("Открываю сессию…");
					else setMessage("");
				} catch (err) {
					setMessage("Не удалось открыть сессию: " + String(err && err.message ? err.message : err));
				}
			};
			if (!data) {
				return e("div", { className: "sdq_root", "data-spiral-dispatcher-queue": true }, [
					e("div", { key: "head", className: "sdq_head" }, [
						e("h3", { key: "title", className: "sdq_title" }, "Диспетчерская: очередь и квоты"),
						e("button", { key: "refresh", type: "button", className: "sdq_btn", onClick: () => { void load(true); }, disabled: loading }, loading ? "Считаю…" : "Обновить")
					]),
					error ? e("p", { key: "error", className: "sdq_error", role: "alert" }, "Диспетчерская: " + error) : e("p", { key: "load", className: "sdq_muted" }, "Считаю очередь и квоты…")
				]);
			}
			const q = data.quotas || {};
			const limits = data.limits || {};
			const works = Array.isArray(data.works) ? data.works : [];
			const prs = Array.isArray(data.prs) ? data.prs : [];
			const claims = Array.isArray(data.claims) ? data.claims : [];
			const questions = Array.isArray(data.questions) ? data.questions : [];
			const states = q.byState || {};
			const openQuestions = questions.filter((item) => (item.status || "open") === "open").length;
			const expiredQuestions = questions.filter((item) => item.status === "expired").length;
			const watchdog = data.watchdog || { present: false };
			const openBtn = (id, title, key) => e("button", {
				key: key || "open",
				type: "button",
				className: "sdq_btn",
				disabled: !id,
				title: id ? "Открыть чат этой сессии" : "id сессии не записан в карточке",
				onClick: () => open(id, title)
			}, id ? "Открыть сессию" : "Нет id сессии");
			const filterBtn = (id, label, value, limit) => {
				const bad = Number.isFinite(limit) && value > limit;
				return e("button", {
					key: id,
					type: "button",
					"data-dispatcher-filter": id,
					"aria-pressed": filter === id,
					className: "sdq_btn" + (filter === id || bad ? " sdq_btnActive" : ""),
					title: bad ? "Превышен лимит WIP" : "Фильтр: " + label,
					onClick: () => setFilter(filter === id ? "all" : id)
				}, label + " " + value + (Number.isFinite(limit) ? "/" + limit : "") + (bad ? " — превышено" : ""));
			};
			const watchdogView = watchdog.present
				? Array.isArray(watchdog.alerts) && watchdog.alerts.length
					? e("div", { className: "sdq_card sdq_alert", "data-spiral-dispatcher-watchdog": "alerts" }, [
						e("div", { key: "t", className: "sdq_row" }, [
							e("b", { key: "b" }, "Страж сессий: " + watchdog.alerts.length + " подозрительных (running > " + watchdog.thresholdMin + " мин)"),
							e("span", { key: "m", className: "sdq_muted" }, "снимок " + sdqTime(watchdog.checkedAt) + (watchdog.stale ? " · устарел" : ""))
						]),
						e("ul", { key: "l", className: "sdq_list" }, watchdog.alerts.map((a) => e("li", { key: a.id, className: "sdq_card" }, [
							e("b", { key: "b" }, a.title || a.id),
							e("span", { key: "m", className: "sdq_muted" }, String(a.id || "").slice(0, 18) + "… · " + a.ageMin + " мин")
						])))
					])
					: e("p", { className: "sdq_muted", "data-spiral-dispatcher-watchdog": "clean" }, "Страж сессий: чисто (" + watchdog.total + " сессий, снимок " + sdqTime(watchdog.checkedAt) + (watchdog.stale ? ", данные устарели" : "") + ")")
				: e("p", { className: "sdq_muted", "data-spiral-dispatcher-watchdog": "absent" }, "Страж сессий не запускался: node scripts/session-watchdog.mjs");
			const worksView = works.length
				? e("ol", { className: "sdq_list" }, works.map((work) => {
					const key = work.file || ("pr-" + (work.prNumber || work.order));
					return e("li", { key, className: "sdq_card", "data-spiral-dispatcher-work": key }, [
						e("div", { key: "t", className: "sdq_row" }, [
							e("b", { key: "b" }, (work.order || work.rank) + ". " + work.title),
							e("span", { key: "m", className: "sdq_muted" }, ["шаг " + (work.order || work.rank), "приоритет " + work.rank, work.kind, work.state, work.lastTouched].filter(Boolean).join(" · "))
						]),
						work.reason ? e("div", { key: "r", className: "sdq_muted sdq_meta" }, work.reason) : null,
						e("div", { key: "meta", className: "sdq_muted sdq_meta" }, [
							work.debts && work.debts.present ? "долги " + (work.debts.open ? "открыты: " + work.debts.open : "0") : "долги: нет раздела «Долги»",
							"PR: " + (work.pr || "нет") + (work.prState ? " (" + work.prState + ")" : ""),
							"карточка: " + (work.cardMissing ? "нет" : (work.state === "archived" ? "архив" : (work.state || "не архив"))),
							"заявка: " + (Array.isArray(work.claim) && work.claim.length ? work.claim.join(", ") : "нет"),
							"ветка/дерево: " + (work.branch ? (work.worktreeExists ? "дерево есть" : "дерева нет") : "нет данных")
						].join(" · ")),
						e("div", { key: "a", className: "sdq_row" }, [
							openBtn(work.session, work.title, "work-open"),
							work.session ? null : e("span", { key: "n", className: "sdq_muted" }, "id сессии не записан")
						])
					]);
				}))
				: e("p", { className: "sdq_muted" }, "Очередь работ пуста.");
			const prsView = prs.length
				? e("ul", { className: "sdq_list" }, prs.map((pr) => e("li", { key: "pr-" + pr.number, className: "sdq_card", "data-spiral-dispatcher-pr": pr.number }, [
					e("div", { key: "t", className: "sdq_row" }, [
						e("b", { key: "b" }, "#" + pr.number + " · " + (pr.title || "без названия")),
						e("span", { key: "m", className: "sdq_muted" }, [pr.draft ? "черновик" : "", pr.checks ? "проверки: " + pr.checks : "", pr.review ? "ревью: " + pr.review : ""].filter(Boolean).join(" · "))
					]),
					e("div", { key: "meta", className: "sdq_muted sdq_meta" }, [pr.branch, pr.card].filter(Boolean).join(" · ")),
					e("div", { key: "a", className: "sdq_row" }, [
						pr.url ? e("a", { key: "url", className: "sdq_link", href: pr.url, target: "_blank", rel: "noreferrer" }, "PR на GitHub") : null,
						openBtn(pr.session, "PR #" + pr.number, "pr-open")
					])
				])))
				: e("p", { className: "sdq_muted" }, "Открытых PR в снимке нет.");
			const claimsView = claims.length
				? e("ul", { className: "sdq_list" }, claims.map((claim) => e("li", { key: "claim-" + claim.id, className: "sdq_card", "data-spiral-dispatcher-claim": claim.id }, [
					e("div", { key: "t", className: "sdq_row" }, [
						e("b", { key: "b" }, claim.topic || "без темы"),
						e("span", { key: "m", className: "sdq_muted" }, (claim.ageMin ?? "—") + " мин · осталось " + (claim.remainingMin ?? "—") + " мин")
					]),
					e("div", { key: "meta", className: "sdq_muted sdq_meta" }, [claim.session, (claim.paths || []).join(", ")].filter(Boolean).join(" · ")),
					e("div", { key: "a", className: "sdq_row" }, [openBtn(claim.session, claim.topic || "заявка", "claim-open")])
				])))
				: e("p", { className: "sdq_muted" }, "Живых заявок нет.");
			const questionsView = questions.length
				? e("ul", { className: "sdq_list" }, questions.map((item, index) => e("li", { key: "q-" + (item.id || index), className: "sdq_card", "data-spiral-dispatcher-question": item.id || String(index) }, [
					e("div", { key: "t", className: "sdq_row" }, [
						e("b", { key: "b" }, item.text || "вопрос"),
						e("span", { key: "m", className: "sdq_muted" }, (item.status || "open") + " · TTL " + (item.ttlDays ?? "—") + " дн.")
					]),
					item.card ? e("div", { key: "card", className: "sdq_muted" }, item.card) : null,
					Array.isArray(item.options) && item.options.length ? e("div", { key: "opts", className: "sdq_muted" }, "варианты: " + item.options.join(" | ")) : null,
					item.recommend ? e("div", { key: "rec", className: "sdq_muted" }, "рекомендация: " + item.recommend) : null,
					e("div", { key: "a", className: "sdq_row" }, [openBtn(item.session, item.text || "вопрос", "q-open")])
				])))
				: e("p", { className: "sdq_muted" }, "Открытых вопросов нет.");
			const listView = filter === "pr" ? prsView : filter === "claims" ? claimsView : filter === "questions" ? questionsView : worksView;
			const generatedMs = data.generatedAt ? Date.parse(data.generatedAt) : NaN;
			const stale = Number.isFinite(generatedMs) && Date.now() - generatedMs > 3e5;
			const title = filter === "pr" ? "Открытые PR: " + prs.length : filter === "claims" ? "Живые заявки: " + claims.length : filter === "questions" ? "Вопросы владельцу: " + openQuestions + " открытых" + (expiredQuestions ? ", просрочено " + expiredQuestions : "") : "Реестр работ: " + works.length + " из " + (data.worksTotal || works.length);
			return e("div", { className: "sdq_root", "data-spiral-dispatcher-queue": true }, [
				e("div", { key: "head", className: "sdq_head" }, [
					e("h3", { key: "title", className: "sdq_title" }, "Диспетчерская: очередь и квоты"),
					e("button", { key: "refresh", type: "button", className: "sdq_btn", onClick: () => { void load(true); }, disabled: loading }, loading ? "Считаю…" : "Обновить")
				]),
				error ? e("p", { key: "error", className: "sdq_error", role: "alert" }, "Диспетчерская: " + error) : null,
				e("div", { key: "watchdog" }, [watchdogView]),
				e("div", { key: "filters", className: "sdq_row", role: "group", "aria-label": "Фильтры диспетчерской" }, [
					filterBtn("all", "Все", works.length, null),
					filterBtn("pr", "PR", prs.length, limits.openPrs),
					filterBtn("claims", "Заявки", claims.length, limits.activeClaims),
					filterBtn("questions", "Вопросы", openQuestions, limits.openQuestions)
				]),
				message ? e("p", { key: "msg", className: "sdq_muted", role: "status", "aria-live": "polite" }, message) : null,
				e("h4", { key: "listtitle", className: "sdq_title" }, title),
				e("div", { key: "list" }, [listView]),
				filter === "all" ? e("p", { key: "totals", className: "sdq_muted" }, "Карточки: активных " + (states.active || 0) + ", ready " + (states.ready || 0) + ", parked " + (states.parked || 0) + ", архив " + (states.archived || 0) + " · без «Долги» " + (q.withoutDebts || 0) + " · долгов ledger " + (q.ledgerOpen || 0) + " · просрочено вопросов " + (q.expiredQuestions || 0) + " · карточек с деревом " + (q.worktreeCards || 0)) : null,
				e("p", { key: "snap", className: "sdq_muted", "data-spiral-dispatcher-freshness": true, "data-spiral-dispatcher-stale": stale ? "1" : "0", "data-spiral-dispatcher-updated": updatedAt }, "Снимок " + sdqTime(data.generatedAt) + (stale ? " · устарел (обновите)" : "") + " · обновлено " + sdqTime(updatedAt) + " · " + (data.source || "session-dispatcher") + " · 0 токенов ИИ" + (data.report && data.report.present ? " · отчёт: " + data.report.path + " от " + sdqTime(data.report.updatedAt) : " · отчёт не найден")),
				Array.isArray(data.errors) && data.errors.length ? e("p", { key: "errs", className: "sdq_error" }, data.errors.join("; ")) : null
			]);
		}
		function DispatcherDebts() {
			const e = (0, react.createElement);
			const [data, setData] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)("");
			const [loading, setLoading] = (0, react.useState)(false);
			const [updatedAt, setUpdatedAt] = (0, react.useState)("");
			const load = async (refresh) => {
				setLoading(true);
				try {
					const res = await fetch(DISPATCHER_QUEUE_API + (refresh === true ? "?refresh=1" : ""), {
						credentials: "same-origin",
						headers: { accept: "application/json" }
					});
					const payload = await res.json().catch(() => null);
					if (!res.ok || !payload || payload.ok === false && !payload.quotas) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : "хост ответил " + res.status);
					setData(payload);
					setUpdatedAt((/* @__PURE__ */ new Date()).toISOString());
					setError("");
				} catch (err) {
					setError(String(err && err.message ? err.message : err));
				} finally {
					setLoading(false);
				}
			};
			(0, react.useEffect)(() => {
				sdqInjectCss();
				void load(false);
				const timer = setInterval(() => { void load(false); }, 6e4);
				return () => clearInterval(timer);
			}, []);
			if (!data) return e("div", { className: "sdq_root", "data-spiral-dispatcher-debts": true }, [
				e("div", { key: "head", className: "sdq_head" }, [
					e("h3", { key: "title", className: "sdq_title" }, "Диспетчерская: долги простыми словами"),
					e("button", { key: "refresh", type: "button", className: "sdq_btn", onClick: () => { void load(true); }, disabled: loading }, loading ? "Считаю…" : "Обновить")
				]),
				error ? e("p", { key: "error", className: "sdq_error", role: "alert" }, "Долги: " + error) : e("p", { key: "load", className: "sdq_muted" }, "Читаю очередь долгов…")
			]);
			const ledger = data.ledger || { present: false, open: 0, items: [], source: "inbox/duty/ledger.md" };
			const items = Array.isArray(ledger.items) ? ledger.items : [];
			const list = items.length ? e("ul", { className: "sdq_list" }, items.map((item) => e("li", { key: "debt-" + item.line, className: "sdq_card", "data-spiral-dispatcher-debt": item.line }, [
				e("div", { key: "t", className: "sdq_row" }, [
					e("b", { key: "b" }, (item.priority || "без приоритета") + " · " + (item.date || "без даты") + " · строка " + item.line),
					e("span", { key: "m", className: "sdq_muted" }, item.importance || "")
				]),
				e("div", { key: "what", className: "sdq_meta" }, "Что это: " + (item.what || item.text || "")),
				e("div", { key: "details", className: "sdq_muted sdq_meta" }, "Подробности и что сделать: " + (item.details || "—")),
				e("div", { key: "purpose", className: "sdq_muted sdq_meta" }, item.purpose || ("Источник: строка " + item.line + " в " + (ledger.source || "inbox/duty/ledger.md")))
			]))) : e("p", { className: "sdq_muted" }, "Открытых долгов нет.");
			return e("div", { className: "sdq_root", "data-spiral-dispatcher-debts": true }, [
				e("div", { key: "head", className: "sdq_head" }, [
					e("h3", { key: "title", className: "sdq_title" }, "Диспетчерская: долги простыми словами"),
					e("button", { key: "refresh", type: "button", className: "sdq_btn", onClick: () => { void load(true); }, disabled: loading }, loading ? "Считаю…" : "Обновить")
				]),
				error ? e("p", { key: "error", className: "sdq_error", role: "alert" }, "Долги: " + error) : null,
				e("p", { key: "meta", className: "sdq_muted" }, "Открытых долгов: " + (ledger.open ?? items.length) + (ledger.present ? "" : " (файл ledger не найден)") + " · источник: " + (ledger.source || "inbox/duty/ledger.md") + " · 0 токенов ИИ"),
				e("div", { key: "list" }, [list]),
				e("p", { key: "snap", className: "sdq_muted" }, "Снимок " + sdqTime(data.generatedAt) + " · обновлено " + sdqTime(updatedAt))
			]);
		}
		/** 会话管理对话框 / 整页。 */
		function StewardPanel({ t, healthCheck, historyFiles = true, openSession, onClose, variant = "dialog", services, columns }) {
			const [tab, setTab] = (0, react.useState)("manage");
			const [mode, setMode] = (0, react.useState)("dispatch");
			const [settingsHint, setSettingsHint] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				if (!settingsHint) return void 0;
				const timer = setTimeout(() => {
					setSettingsHint(false);
				}, 3e3);
				return () => {
					clearTimeout(timer);
				};
			}, [settingsHint]);
			(0, react.useEffect)(() => {
				if (tab === "health" && !healthCheck) setTab("manage");
				if (tab === "cleanup" && !historyFiles) setTab("manage");
			}, [
				tab,
				healthCheck,
				historyFiles
			]);
			(0, react.useEffect)(() => {
				const onKey = (event) => {
					if (event.key === "Escape") onClose();
				};
				document.addEventListener("keydown", onKey);
				return () => {
					document.removeEventListener("keydown", onKey);
				};
			}, [onClose]);
			const tabs = [];
			tabs.push((0, react.createElement)("button", {
				key: TAB_DEBTS,
				id: TAB_DEBTS,
				type: "button",
				className: `dms_tab${tab === "debts" ? " dms_tabActive" : ""}`,
				"aria-selected": tab === "debts",
				onClick: () => {
					setTab("debts");
				}
			}, "Долги"));
			tabs.push((0, react.createElement)("button", {
				key: TAB_MANAGE,
				id: TAB_MANAGE,
				type: "button",
				className: `dms_tab${tab === "manage" ? " dms_tabActive" : ""}`,
				"aria-selected": tab === "manage",
				onClick: () => {
					setTab("manage");
				}
			}, translate(t, "panel.tab.manage")));
			if (healthCheck) tabs.push((0, react.createElement)("button", {
				key: TAB_HEALTH,
				id: TAB_HEALTH,
				type: "button",
				className: `dms_tab${tab === "health" ? " dms_tabActive" : ""}`,
				"aria-selected": tab === "health",
				onClick: () => {
					setTab("health");
				}
			}, translate(t, "panel.tab.health")));
			if (historyFiles) tabs.push((0, react.createElement)("button", {
				key: TAB_CLEANUP,
				id: TAB_CLEANUP,
				type: "button",
				className: `dms_tab${tab === "cleanup" ? " dms_tabActive" : ""}`,
				"aria-selected": tab === "cleanup",
				onClick: () => {
					setTab("cleanup");
				}
			}, translate(t, "panel.tab.cleanup")));
			const body = tab === "debts" ? (0, react.createElement)(DispatcherDebts, {}) : tab === "manage" ? (0, react.createElement)("div", { style: {
				display: "flex",
				flexDirection: "column",
				flex: "1 1 auto",
				minHeight: 0
			} }, [
				(0, react.createElement)("div", { key: "sub", className: "dms_tabRow", role: "tablist", "aria-label": translate(t, "panel.tab.manage"), style: { padding: "8px 12px 0" } }, [
					(0, react.createElement)("button", { key: "sub-queue", type: "button", role: "tab", className: `dms_tab${mode === "dispatch" ? " dms_tabActive" : ""}`, "aria-selected": mode === "dispatch", "data-dispatcher-subtab": "queue", onClick: () => { setMode("dispatch"); } }, translate(t, "panel.tab.dispatch")),
					(0, react.createElement)("button", { key: "sub-sessions", type: "button", role: "tab", className: `dms_tab${mode === "manage" ? " dms_tabActive" : ""}`, "aria-selected": mode === "manage", "data-dispatcher-subtab": "sessions", onClick: () => { setMode("manage"); } }, translate(t, "panel.tab.sessions"))
				]),
				mode === "dispatch" ? (0, react.createElement)(DispatcherQueue, { key: "queue", openSession, deferOpen: variant === "page" }) : (0, react.createElement)("div", { key: "view", style: {
					display: "flex",
					flexDirection: "column",
					flex: "1 1 auto",
					minHeight: 0
				} }, (0, react.createElement)(ManageConsole, {
					open: openSession ?? (() => ({
						ok: false,
						error: ""
					})),
					deferOpen: variant === "page",
					services,
					columns
				}))
			]) : tab === "health" ? (0, react.createElement)(HealthPanel, {
				t,
				onClose
			}) : (0, react.createElement)(CleanupPanel, {});
			const panelEl = (0, react.createElement)("div", {
				key: "panel",
				className: variant === "page" ? "dms_panel dms_panelPage" : "dms_panel",
				role: variant === "page" ? "region" : "dialog",
				"aria-label": translate(t, "panel.title"),
				style: {
					display: "flex",
					flexDirection: "column"
				}
			}, [(0, react.createElement)("div", {
				key: "head",
				className: "dms_dialogHead"
			}, [
				(0, react.createElement)("span", {
					key: "title",
					className: "dms_dialogTitle"
				}, translate(t, "panel.title")),
				(0, react.createElement)("span", {
					key: "tabs",
					className: "dms_tabRow"
				}, tabs),
				settingsHint && (0, react.createElement)("span", {
					key: "sh",
					className: "dms_setDesc"
				}, translate(t, "panel.settings.hint")),
				(0, react.createElement)("button", {
					key: "settings",
					type: "button",
					className: "dms_actBtn",
					title: translate(t, "panel.settings.hint"),
					onClick: () => {
						if (!openBundleSettings(services)) setSettingsHint(true);
					}
				}, translate(t, "panel.settings")),
				(0, react.createElement)("button", {
					key: "close",
					type: "button",
					className: "dms_actBtn",
					onClick: onClose
				}, translate(t, "panel.close"))
			]), body]);
			if (variant === "page") return panelEl;
			return (0, react_dom.createPortal)((0, react.createElement)("div", { key: "steward-root" }, [(0, react.createElement)("div", {
				key: "backdrop",
				className: "dms_backdrop",
				onClick: onClose
			}), panelEl]), document.body);
		}
		/** 侧边栏脚部入口：宽栏带文案成行控件，收起轨道退化为 36x36 图标钮。 */
		function StewardFooter(props) {
			const wide = props.wide === true;
			return (0, react.createElement)("button", {
				type: "button",
				className: wide ? "dms_footerEntry" : "dms_footerEntry dms_footerEntryRail",
				title: props.title,
				"aria-label": props.title,
				onClick: props.onClick
			}, [(0, react.createElement)("span", {
				key: "icon",
				className: "dms_footerIcon",
				"aria-hidden": true
			}, "🧭"), wide && props.label !== void 0 ? (0, react.createElement)("span", {
				key: "label",
				className: "dms_footerLabel"
			}, props.label) : null]);
		}
		// src/client/delete-visibility.ts
		/**
		* 删除入口是否应当出现（新老两臂统一判据）。
		* @param sw - directDelete / historyFiles 两开关。
		* @returns `directDelete === true && historyFiles !== false`。
		*/
		function deleteEntryVisible(sw) {
			return sw.directDelete === true && sw.historyFiles !== false;
		}
		// src/client/session-menu-legacy.ts
		/**
		* 老线（≤0.1.5）会话「…」菜单删除注入臂（2026-10-20 用户定标）。
		*
		* 为什么需要：≤0.1.5 宿主的 ui-workspace 会话菜单是 React **写死**的
		* `sessionMenuItems`（rename/fork/archive），portal 出 `div[role=menu]`，
		* **无插件席位**——席位臂（session-menu.tsx）在老线 inject 静默等待、永不落行。
		* purge 后端两格都通（file 兜底路），缺的只是菜单入口。本臂用 DOM 注入补上：
		* 监听 portal 菜单出现 → 从被点「…」锚点的行 React fiber 取 sessionId →
		* 追一行两步确认删除（与管理端/席位臂同款 purge 链路）。
		*
		* 现代线（0.1.7+）席位行已渲染并带 `data-steward-menu-delete` 标记，本臂据此
		* dedup 跳过；故两线共用一个注入器不会出两条删除。
		*
		* 纪律：全程 best-effort、任何异常吞掉绝不影响宿主；仅在 directDelete=true 时
		* 注入（缺省关，破坏性入口不默认铺开）。fiber 取 id 失败即放弃该行（不伪造）。
		*/
		/** dedup 标记（与 session-menu.tsx 席位行同串）。 */
		const STEWARD_MENU_DELETE_ATTR = "data-steward-menu-delete";
		/**
		* 删除图标（逐字内联宿主 ui-primitives IconTrashOutline16——工作区「删除」
		* 同款）：单 path + fill=currentColor，16×16，随行文字色变化（上弦变红
		* 时图标一起红）。插件不能 value-import 宿主图标包（老线 ModuleLoader
		* 解析不了、未声明 peer），故内联 SVG 串；席位臂与注入臂共用此常量。
		*/
		const TRASH_ICON_SVG = "<svg width=\"16\" height=\"16\" viewBox=\"0 0 16 16\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 13.9714 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z\" fill=\"currentColor\"/></svg>";
		/** 图标槽内联样式（对齐宿主 .itemIcon：16×16 inline-flex flex:none）。 */
		const ICON_SLOT_STYLE = "display:inline-flex;flex:none;width:16px;height:16px;align-items:center";
		/**
		* 锚点点击 → 菜单出现的有效窗口（超时视为陈旧、不注入）。
		* 0.2.x 的 Menu 有过渡动画（首次打开 + 服务慢时渲染可晚于 1500ms，findings F5），
		* 故放宽到 3000ms 覆盖菜单慢开场景。
		*/
		const PENDING_TTL_MS = 3e3;
		/** 注入后复查延迟：给同刻并行的 legacy 席位行一点渲染时间再判双行。 */
		const DUP_PRUNE_MS = 500;
		/**
		* 双行自我移除（task_9）：注入后复查 `[data-steward-menu-delete]`，若发现菜单里
		* 已有 ≥2 条删除行（legacy 席位臂随后渲染出来了）则移除**本注入行**，让席位臂胜出。
		* 抽成纯函数便于单测（不依赖真实 setTimeout/DOM）。返回是否移除了本行。
		*/
		function pruneDuplicateDeleteRow(menuEl, self) {
			if (menuEl === null || menuEl === void 0 || typeof menuEl.querySelectorAll !== "function") return false;
			if (typeof self.remove !== "function" || self.isConnected === false) return false;
			const rows = menuEl.querySelectorAll(`[${STEWARD_MENU_DELETE_ATTR}]`);
			if (rows != null && rows.length > 1) {
				self.remove();
				return true;
			}
			return false;
		}
		/** 按语言前缀挑字典（`zh-CN`→`zh`；未知回退 zh；键缺失回退 zh 同键）。 */
		function resolveLabels(lang) {
			const dicts = dictionaries$1;
			const base = dicts["zh"] ?? {};
			const pick = (key) => {
				const norm = (lang ?? "").toLowerCase();
				const prefix = norm.split("-")[0] ?? "";
				return dicts[prefix]?.[key] ?? dicts[norm]?.[key] ?? base[key] ?? key;
			};
			return {
				delete: pick("menu.deleteSession"),
				confirm: pick("menu.deleteSession.confirm")
			};
		}
		/**
		* 从被点元素向上找 `[role=treeitem]` 会话行，再沿 React fiber `.return` 链
		* 找 `memoizedProps.node.id`（会话 id）。fiber 键前缀兼容 React 17/18/19
		* (`__reactFiber$`) 与 16 (`__reactInternalInstance$`)。找不到返回 undefined。
		* 接受任意带这些字段的对象以便单测（不强依赖真实 DOM 类型）。
		*/
		function extractSessionIdFromFiber(startEl) {
			let el = startEl;
			let row = null;
			if (el !== null && el !== void 0 && typeof el.closest === "function") row = el.closest("[role=\"treeitem\"]");
			if (row === null || row === void 0) return void 0;
			const fiberKey = Object.keys(row).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
			if (fiberKey === void 0) return void 0;
			let fiber = row[fiberKey];
			for (let i = 0; i < 40 && fiber !== void 0 && fiber !== null; i++) {
				const props = fiber.memoizedProps;
				const cand = props?.node?.id ?? props?.row?.id;
				if (typeof cand === "string" && cand !== "") return cand;
				fiber = fiber.return;
			}
		}
		/** 该菜单容器是否已含删除行（席位行或本臂先前注入）。 */
		function hasStewardDelete(menuEl) {
			if (menuEl === null || menuEl === void 0) return false;
			return typeof menuEl.querySelector === "function" && menuEl.querySelector(`[data-steward-menu-delete]`) !== null;
		}
		/**
		* 隐藏侧栏中属于该 sessionId 的会话行（老线文件路 purge 后补位）。
		* 背景：≤0.1.5 无 registry.deleteSession，purgeHistory 只动磁盘（归档+删目录）
		* 与 steward 索引，不通知宿主内存 workspaceRegistry → 侧栏行滞留到重启。
		* 本函数扫 `[role=treeitem]` 行、用 fiber 取 node.id 匹配、置 display:none（不
		* removeChild，避开与 React 协调冲突；行无 style.display prop，重渲染不覆盖）。
		* 返回隐藏行数（现代线行已被 deleteSession 真删，此处通常 0，无害）。
		*/
		function hideSidebarRowsFor(doc, sessionId) {
			if (sessionId === "") return 0;
			let n = 0;
			for (const row of Array.from(doc.querySelectorAll("[role=\"treeitem\"]"))) if (extractSessionIdFromFiber(row) === sessionId) {
				row.style.display = "none";
				n += 1;
			}
			return n;
		}
		/**
		* 装配老线菜单注入器。返回 dispose（摘除监听）。任何内部异常都被吞——
		* 本臂是增强，绝不允许拖垮宿主侧栏。DOM 构造器（MutationObserver/MouseEvent/
		* KeyboardEvent/Element）走全局（DOM lib 顶层声明；Window 类型不暴露它们）。
		*/
		function installLegacySessionMenuDelete(deps) {
			const { doc } = deps;
			let pending;
			const anchored = /* @__PURE__ */ new WeakSet();
			const onRowAnchorClick = (ev) => {
				try {
					const target = ev.target;
					if (!(target instanceof Element)) return;
					const btn = target.closest("button");
					if (btn === null) return;
					const sid = extractSessionIdFromFiber(btn);
					if (sid !== void 0) pending = {
						sessionId: sid,
						at: Date.now()
					};
					else deps.log?.("fiber id extract failed");
				} catch (err) {
					deps.log?.(`anchor click extract failed: ${String(err)}`);
				}
			};
			const closeMenu = () => {
				try {
					doc.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
					doc.dispatchEvent(new KeyboardEvent("keydown", {
						key: "Escape",
						bubbles: true
					}));
				} catch {}
			};
			const injectInto = (menuEl, sessionId) => {
				if (anchored.has(menuEl) || hasStewardDelete(menuEl)) return;
				const labels = resolveLabels(deps.lang());
				const row = doc.createElement("div");
				row.setAttribute("role", "menuitem");
				row.setAttribute(STEWARD_MENU_DELETE_ATTR, "1");
				row.style.cssText = "display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 10px;margin:0;color:inherit;font:inherit;font-size:13px;line-height:18px;text-align:start;cursor:pointer;border-radius:6px";
				const icon = doc.createElement("span");
				icon.style.cssText = ICON_SLOT_STYLE;
				icon.innerHTML = TRASH_ICON_SVG;
				const label = doc.createElement("span");
				let armed = false;
				const paint = () => {
					label.textContent = armed ? labels.confirm : labels.delete;
					row.style.background = armed ? "rgba(255,99,99,0.12)" : "transparent";
					row.style.color = armed ? "var(--dsw-alias-state-error-primary,#e5484d)" : "inherit";
				};
				row.append(icon, label);
				paint();
				row.addEventListener("mouseenter", () => {
					row.style.background = armed ? "rgba(255,99,99,0.12)" : "var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,0.12))";
				});
				row.addEventListener("mouseleave", () => {
					armed = false;
					paint();
				});
				row.addEventListener("click", (e) => {
					e.stopPropagation();
					if (!armed) {
						armed = true;
						paint();
						return;
					}
					deps.purge(sessionId).then(() => {
						hideSidebarRowsFor(doc, sessionId);
						closeMenu();
					}, () => {
						closeMenu();
					});
				});
				menuEl.appendChild(row);
				anchored.add(menuEl);
				if (typeof setTimeout === "function") setTimeout(() => {
					try {
						pruneDuplicateDeleteRow(menuEl, row);
					} catch {}
				}, DUP_PRUNE_MS);
			};
			const tryInject = () => {
				try {
					if (pending === void 0 || Date.now() - pending.at > PENDING_TTL_MS) return;
					const sid = pending.sessionId;
					const menus = Array.from(doc.querySelectorAll("[role=\"menu\"]"));
					for (const menu of menus) {
						if (menu.querySelector("[role=\"menuitem\"]") === null) continue;
						deps.isEnabled().then((on) => {
							if (!on) return;
							if (!menu.isConnected) return;
							injectInto(menu, sid);
						}, () => {});
					}
					pending = void 0;
				} catch (err) {
					deps.log?.(`menu inject failed: ${String(err)}`);
				}
			};
			let observer;
			const start = () => {
				if (typeof MutationObserver !== "function") return;
				const obs = new MutationObserver(() => {
					tryInject();
				});
				obs.observe(doc.body, {
					childList: true,
					subtree: true
				});
				observer = obs;
			};
			try {
				doc.addEventListener("click", onRowAnchorClick, true);
				if (doc.body !== null && doc.body !== void 0) start();
				else doc.addEventListener("DOMContentLoaded", start, { once: true });
			} catch (err) {
				deps.log?.(`legacy menu arm init failed: ${String(err)}`);
			}
			return () => {
				try {
					doc.removeEventListener("click", onRowAnchorClick, true);
					observer?.disconnect();
				} catch {}
			};
		}
		/**
		* 删除入口可见探针（缓存 30s）——注入器与外部共用一份。
		* F3 修：不再只看 directDelete，而是 `deleteEntryVisible` 同时校
		* `directDelete === true` 且 `historyFiles !== false`，与新老两臂统一口径。
		*/
		function makeDirectDeleteProbe() {
			let cached = false;
			let at = 0;
			return async () => {
				if (Date.now() - at < 3e4) return cached;
				at = Date.now();
				try {
					cached = deleteEntryVisible(await probeDeleteSwitches());
				} catch {
					cached = false;
				}
				return cached;
			};
		}
		/** 默认删除执行：走 session-history-purge（与管理端/席位臂同链路）。 */
		async function purgeSessionById(sessionId) {
			const res = await callSteward("session-history-purge", { sessionIds: [sessionId], confirm: true });
			if (res.ok !== true) throw new Error(res.error ?? "purge failed");
		}
		// src/client/session-menu-ctx.ts
		/**
		* 新面臂：会话「…」菜单删除行，走宿主 `contextMenus` 服务（0.2.2-alpha.3 起）。
		*
		* 与 legacy 臂的关系（spec §A / findings F1/F2）：
		*  - 本臂把删除行注册进 footer 段（`order:700` + `afterContent:true`），紧随宿主
		*    内置 archive(600) —— 这是「下移到归档之后」唯一能跨段边界的落法（调 order
		*    在 children 段里挪不过去）。
		*  - 装配期由 `ctx.get('contextMenus')` 探测决定；本臂存在时**不再装配 legacy 席位**
		*    （互斥，从根上消灭 F2 双行竞态）。
		*  - 破坏性样式交宿主原生 `danger:true`，本臂不自绘；两步确认在 legacy 自绘臂保留。
		*
		* 可见性闸门 = `deleteEntryVisible({directDelete, historyFiles})`（F3 修，双开关都放行
		* 才出）。探针异步，故本模块维护一份缓存可见性 + 定时刷新；翻转只更新缓存，
		* **不通知宿主**——`resolve()` 每次开菜单都现调，缓存翻新后下一次解析自然生效
		* （宿主 `contextMenus.notify` 是 toast API，误当刷新钩子会弹空 toast，见 issue #5）。
		*/
		/** 本臂注册 id（与 legacy 席位命名空间一致，同刻只有一条臂装配）。 */
		const CTX_MENU_DELETE_ID = "dsh-manage-session.delete";
		/** 挂载目标：宿主内置会话动作都挂 `session`。 */
		const CTX_MENU_TARGET$1 = "session";
		/** 图标 key：宿主 `contextMenu.icon` 槽已注册 `workspace.delete` = IconTrashOutlineRegular（垃圾桶）。 */
		const CTX_MENU_DELETE_ICON_KEY = "workspace.delete";
		/** 可见性缓存刷新周期（菜单非高频，30s 足够跟手且省往返）。 */
		const VISIBILITY_REFRESH_MS = 3e4;
		/** 从宿主 target 提取会话 id（宿主 0.2.2 实测传 target.sessionId；防御式兼容其它形态）。 */
		function sessionIdFromTarget(target) {
			if (typeof target === "string") return target === "" ? void 0 : target;
			if (target === null || typeof target !== "object") return void 0;
			const o = target;
			for (const cand of [
				o.sessionId,
				o.id,
				o.node?.id,
				o.row?.id
			]) if (typeof cand === "string" && cand !== "") return cand;
		}
		/**
		* 构造本臂的 `contextMenus` 贡献项（纯：不可见 / 取不到 id → resolve 返空数组）。
		* @param deps - 可见性 + 文案 + 删除执行 + 日志。
		* @returns 一个 footer 段动作贡献。
		*/
		function makeDeleteContribution(deps) {
			const { isVisible, runDelete, log } = deps;
			return {
				id: CTX_MENU_DELETE_ID,
				target: CTX_MENU_TARGET$1,
				order: 700,
				observe: () => [],
				resolve: (target) => {
					if (!isVisible()) return [];
					const sid = sessionIdFromTarget(target);
					if (sid === void 0) return [];
					return [{
						id: "delete",
						label: translate$1(deps.t, "menu.deleteSession"),
						icon: { key: CTX_MENU_DELETE_ICON_KEY },
						danger: true,
						separatorBefore: true,
						afterContent: true,
						run: () => {
							runDelete(sid).catch((err) => log?.(`ctx delete run failed: ${String(err)}`));
						}
					}];
				}
			};
		}
		/**
		* 装配新面臂：注册贡献 + 维护缓存可见性（首刷 + 定时刷）。
		* 返回 dispose（反注册 + 清定时器）。任何内部异常吞掉——本臂绝不允许拖垮宿主。
		* @param contextMenus - `ctx.get('contextMenus')` 拿到的服务面（调用方已判存在）。
		* @param deps - 文案 / 删除执行 / 日志。
		*/
		function installCtxMenuDelete(contextMenus, deps) {
			let visible = false;
			let disposed = false;
			const runDelete = deps.runDelete;
			const refresh = () => {
				probeDeleteSwitches().then((sw) => {
					if (disposed) return;
					visible = deleteEntryVisible(sw);
				}).catch((err) => deps.log?.(`ctx delete probe failed: ${String(err)}`));
			};
			const off = contextMenus.register(makeDeleteContribution({
				isVisible: () => visible,
				t: (key, params) => translate$1(deps.t, key, params),
				runDelete,
				log: deps.log
			}), "dsh-manage-session: ctx-menu delete row");
			refresh();
			const timer = typeof setInterval === "function" ? setInterval(refresh, VISIBILITY_REFRESH_MS) : void 0;
			return () => {
				disposed = true;
				if (timer !== void 0) clearInterval(timer);
				try {
					off();
				} catch {}
			};
		}
		// src/client/session-menu-move.ts
		/** 本臂注册 id（与删除臂同命名空间，便于排查）。 */
		const CTX_MENU_MOVE_ID = "dsh-manage-session.move";
		/** 挂载目标：宿主内置会话动作都挂 `session`。 */
		const CTX_MENU_TARGET = "session";
		/** 图标 key：本插件自注册（宿主无「移动」语义图标）。 */
		const CTX_MENU_MOVE_ICON_KEY = "dsh-manage-session.move";
		/** 工作区缓存刷新周期（工作区变动远低于会话，30s 足够；R4）。 */
		const WORKSPACES_REFRESH_MS = 3e4;
		/**
		* 内联「文件夹 + 右箭头」图标（与 `manage.tsx` 行内 `iconMove` 同形，16×16，
		* stroke:currentColor 随主题/行色）。
		*
		* 宿主只认已注册的 key，缺注册则该行无图标、与相邻行视觉不齐（findings F4）；
		* 本仓纪律不允许 value-import 宿主图标包，所以自带一份。
		*/
		const MOVE_ICON_SVG = "<svg width=\"16\" height=\"16\" viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 4.5h4l1.2 1.4H14V12H2z\"/><path d=\"M6.5 8.4h3.4M8.6 7l1.4 1.4-1.4 1.4\"/></svg>";
		/**
		* 构造本臂的 `contextMenus` 贡献项（纯：缓存空 / 取不到 id → resolve 返空数组）。
		* @param deps - 工作区缓存 + cwd 缓存 + 文案 + 移动执行 + 日志。
		* @returns 一个 items 段、带原生子菜单的动作贡献。
		*/
		function makeMoveContribution(deps) {
			const { workspaces, cwdOf, runMove, log } = deps;
			return {
				id: CTX_MENU_MOVE_ID,
				target: CTX_MENU_TARGET,
				order: 650,
				observe: () => [],
				resolve: (target) => {
					const sid = sessionIdFromTarget(target);
					if (sid === void 0) return [];
					const rows = workspaces();
					if (rows.length === 0) return [];
					const cwd = cwdOf(sid);
					const children = rows.map((row) => ({
						id: row.id,
						label: row.title,
						disabled: cwd !== void 0 && row.path === cwd,
						run: () => {
							runMove(sid, row.id).catch((err) => log?.(`ctx move run failed: ${String(err)}`));
						}
					}));
					return [{
						id: "move",
						label: translate$1(deps.t, "move.menuLabel"),
						icon: { key: CTX_MENU_MOVE_ICON_KEY },
						children,
						run: () => {}
					}];
				}
			};
		}
		/**
		* 装配新面臂：注册贡献 + 预取并维护工作区表与 cwd 映射（首刷 + 定时刷）。
		*
		* 返回 dispose（反注册 + 清定时器）。任何内部异常吞掉——本臂绝不允许拖垮宿主。
		* @param contextMenus - `ctx.get('contextMenus')` 拿到的服务面（调用方已判存在）。
		* @param deps - 文案 / 移动执行 / 日志。
		*/
		function installCtxMenuMove(contextMenus, deps) {
			let workspaces = [];
			const cwdBySession = /* @__PURE__ */ new Map();
			let disposed = false;
			const loadSessions = deps.loadSessions ?? (async () => {
				const res = await loadCatalogPaged({});
				return res.ok ? res.items : [];
			});
			const refresh = () => {
				callStewardItems("session-workspaces-list", {}).then((res) => {
					if (disposed) return;
					workspaces = res.ok ? res.items : [];
				}).catch((err) => deps.log?.(`ctx move workspaces failed: ${String(err)}`));
				loadSessions().then((items) => {
					if (disposed) return;
					cwdBySession.clear();
					for (const item of items) if (typeof item.sessionId === "string" && typeof item.cwd === "string") cwdBySession.set(item.sessionId, item.cwd);
				}).catch((err) => deps.log?.(`ctx move sessions failed: ${String(err)}`));
			};
			const off = contextMenus.register(makeMoveContribution({
				workspaces: () => workspaces,
				cwdOf: (sid) => cwdBySession.get(sid),
				t: (key, params) => translate$1(deps.t, key, params),
				runMove: deps.runMove,
				log: deps.log
			}), "dsh-manage-session: ctx-menu move row");
			refresh();
			const timer = typeof setInterval === "function" ? setInterval(refresh, WORKSPACES_REFRESH_MS) : void 0;
			return () => {
				disposed = true;
				if (timer !== void 0) clearInterval(timer);
				try {
					off();
				} catch {}
			};
		}
		// src/client/session-menu.tsx
		/**
		* 侧栏会话「…」菜单删除臂（2026-10-20 用户定标，按左侧边栏实现换代识别）。
		*
		* 宿主换代事实（主仓 tag 谱系实证）：
		* - ≤0.1.5：ui-workspace 会话菜单**写死** rename/fork/archive，无席位无删除；
		* - ≥0.1.7：菜单行席位化 `sidebar.workspaces.session.menu.item`，宿主自带
		*   pin(100)/rename(200)/fork(300)/archive(400)/session-id(450)——插件行按
		*   order 落位，owner 只给行身份（sessionId + useMenuOpenState + t）。
		* 本臂 order=500（末位，破坏性动作不抢位）。老线（≤0.1.5）inject 静默等待
		* 无害；删除入口在老线仍由搜索面板行内按钮承担（同一 purge 链路）。
		*
		* 可见性：行挂载时探针 `session-health-status.switches.directDelete`（管理开关，缺省关）——
		* 非 true（含探针失败/旧宿主半无字段）整行不渲染；两步确认与管理端/面板
		* 同款（第一击上弦变红「确认删除」，第二击执行；点其它处菜单收起即解弦）。
		*/
		/** 宿主菜单席位名（0.1.7+ 存在）。 */
		const SESSION_MENU_SEAT = "sidebar.workspaces.session.menu.item";
		/** 本行注册 id（包名空间，避免遮蔽宿主行）。 */
		const SESSION_MENU_DELETE_ID = "dsh-manage-session.delete";
		/** 移动行注册 id（与删除行同命名空间）。 */
		const SESSION_MENU_MOVE_ID = "dsh-manage-session.move";
		/**
		* 菜单行组件：普通 `role="menuitem"` button（不 import ui-primitives——
		* 未声明 peer 在老线 ModuleLoader 下解析有风险，宿主键盘走查只依赖 DOM）。
		* @param props - owner 行身份与菜单开合面。
		* @returns 菜单行或 null（开关关/探针未就绪）。
		*/
		function StewardDeleteMenuItem(props) {
			const { sessionId, useMenuOpenState, t } = props;
			const [visible, setVisible] = (0, react.useState)(false);
			const [armed, setArmed] = (0, react.useState)(false);
			const openState = typeof useMenuOpenState === "function" ? useMenuOpenState() : void 0;
			(0, react.useEffect)(() => {
				let disposed = false;
				probeDeleteSwitches().then((sw) => {
					if (!disposed) setVisible(deleteEntryVisible(sw));
				}).catch(() => {
					if (!disposed) setVisible(false);
				});
				return () => {
					disposed = true;
				};
			}, []);
			if (sessionId === void 0 || sessionId === "" || !visible) return null;
			const fire = () => {
				openState?.[1](false);
				callSteward("session-history-purge", { sessionIds: [sessionId], confirm: true }).then((res) => {
					if (res.ok !== true) console.warn("steward menu delete failed:", res.error ?? "unknown");
				}).catch((err) => {
					console.warn("steward menu delete failed:", err);
				});
			};
			return (0, react.createElement)("button", {
				type: "button",
				role: "menuitem",
				"data-steward-menu-delete": "1",
				style: {
					display: "flex",
					alignItems: "center",
					gap: "8px",
					width: "100%",
					boxSizing: "border-box",
					padding: "6px 10px",
					margin: 0,
					border: "none",
					background: armed ? "rgba(255, 99, 99, 0.12)" : "transparent",
					color: armed ? "var(--dsw-alias-state-error-primary, #e5484d)" : "inherit",
					font: "inherit",
					fontSize: "13px",
					lineHeight: "18px",
					textAlign: "start",
					cursor: "pointer",
					borderRadius: "6px"
				},
				onClick: () => {
					if (armed) {
						fire();
						return;
					}
					setArmed(true);
				},
				onMouseLeave: () => {
					setArmed(false);
				}
			}, [(0, react.createElement)("span", {
				key: "icon",
				style: {
					display: "inline-flex",
					flex: "none",
					width: 16,
					height: 16,
					alignItems: "center"
				},
				dangerouslySetInnerHTML: { __html: TRASH_ICON_SVG }
			}), (0, react.createElement)("span", { key: "label" }, armed ? translate$1(t, "menu.deleteSession.confirm") : translate$1(t, "menu.deleteSession"))]);
		}
		/**
		* 移动行（legacy 线 0.1.7–0.2.1 专用）。
		*
		* 那条线的席位槽**只渲染一个组件**，拿不到宿主原生子菜单能力（findings F5），
		* 所以这里点一下打开与管理台同款的工作区选择浮层（`MovePickerOverlay`）。
		* ≥0.2.2-alpha.3 由 `session-menu-move.ts` 的新面臂出原生子菜单，本组件不装配。
		* @param props - owner 行身份与菜单开合面。
		* @returns 菜单行 + 浮层（未选中目标时浮层为 null）。
		*/
		function StewardMoveMenuItem(props) {
			const { sessionId, useMenuOpenState, t } = props;
			const [rows, setRows] = (0, react.useState)(null);
			const openState = typeof useMenuOpenState === "function" ? useMenuOpenState() : void 0;
			if (sessionId === void 0 || sessionId === "") return null;
			const openPicker = () => {
				openState?.[1](false);
				callStewardItems("session-workspaces-list", {}).then((res) => {
					if (!res.ok) {
						console.warn("steward menu move: workspaces failed:", res.error ?? "unknown");
						return;
					}
					setRows(res.items);
				}).catch((err) => {
					console.warn("steward menu move: workspaces failed:", err);
				});
			};
			const pick = (row) => {
				setRows(null);
				callRevisionMutation("session-move-batch", {
					sessionIds: [sessionId],
					targetWorkspaceId: row.id
				}).then((res) => {
					if (res.ok !== true) console.warn("steward menu move failed:", res.error ?? "unknown");
				}).catch((err) => {
					console.warn("steward menu move failed:", err);
				});
			};
			return (0, react.createElement)("span", { key: "move" }, [(0, react.createElement)("button", {
				key: "row",
				type: "button",
				role: "menuitem",
				"data-steward-menu-move": "1",
				style: {
					display: "flex",
					alignItems: "center",
					gap: "8px",
					width: "100%",
					boxSizing: "border-box",
					padding: "6px 10px",
					margin: 0,
					border: "none",
					background: "transparent",
					color: "inherit",
					font: "inherit",
					fontSize: "13px",
					lineHeight: "18px",
					textAlign: "start",
					cursor: "pointer",
					borderRadius: "6px"
				},
				onClick: openPicker
			}, [(0, react.createElement)("span", {
				key: "icon",
				style: {
					display: "inline-flex",
					flex: "none",
					width: 16,
					height: 16,
					alignItems: "center"
				},
				dangerouslySetInnerHTML: { __html: MOVE_ICON_SVG }
			}), (0, react.createElement)("span", { key: "label" }, translate$1(t, "move.menuLabel"))]), rows === null ? null : (0, react.createElement)(MovePickerOverlay, {
				key: "picker",
				title: translate$1(t, "move.menuLabel"),
				subtitle: sessionId,
				rows,
				onPick: pick,
				onCancel: () => {
					setRows(null);
				},
				cancelLabel: translate$1(t, "move.close"),
				emptyLabel: translate$1(t, "move.submenuEmpty"),
				position: "fixed"
			})]);
		}
		// src/client/index.ts
		/** 字典命名空间（locale.register 用）。 */
		const NS = "spiral-dispatcher";
		/** 客户端插件声明的注入面。 */
		const inject = ["slots", "locale"];
		/** 注入样式（幂等）。 */
		function injectStyles() {
			const id = "dsh-manage-session-styles";
			if (typeof document === "undefined") return () => {};
			if (document.getElementById(id) !== null) return () => {};
			const style = document.createElement("style");
			style.id = id;
			style.textContent = `
/* 侧栏 footer 槽位公约（2026-09-26；2026-10-01 收紧行距并强制居中）：一行多
   入口（第三方 dsh-context 等）会互相挤占 —— 宿主 .footerActions 是 nowrap
   flex 行。这里允许容器换行，并把本插件入口钉成独占一整行（flex-basis:100%）；
   其余入口（含第三方）自然落到后续行，各行内部自行布局，谁也不挤谁。
   justify-content:center 让行内所有入口（含不占满行的）统一居中；row-gap:0
   配合入口自身 32px 高度压缩纵向占位。类名用 [class*=] 中段匹配：宿主是 CSS
   Module 哈希类名（实测形如 hHd-Xa_footerActions —— <hash>_<name>，哈希在前），
   中段跨版本稳定。 */
[class*="footerActions"]{flex-wrap:wrap;justify-content:center;row-gap:0;height:auto;min-height:0}
/* —— 第三方矫正：dsh-context「上下文洞察」入口（2026-10-01）——
   .lc-ov-entry 按"独占整行"设计（width:calc(100% + 4px)、无 justify-content、
   42px 高、不对称 padding），与本槽位公约（每个入口独占一行、行内居中、32px）
   冲突，表现为文字靠左、纵向松散。这里按公约强制矫正；:not() 排除收起轨道的
   36px 圆钮形态。lc-ov-* 是 dsh-context 源码硬编码类名（非构建哈希），跨版本
   稳定（实测 0.56.1 / 0.60.0 规则一致）。两个自有插件各自携带同一矫正块：
   任一被禁用时矫正仍生效。 */
.lc-ov-entry:not(.lc-ov-entry-rail){width:auto!important;flex:0 0 100%!important;min-width:0!important;justify-content:center!important;height:32px!important;margin:0!important;padding:0 10px!important}
.lc-ov-entry-label{flex:0 1 auto!important}
/* 宽栏：独占一整行、放弃主动收缩（flex-shrink:0），行内居中；收起轨道回落自然宽度。 */
.dms_entryWrap{flex:0 1 auto;display:inline-flex;align-items:center;min-width:0}
.dms_entryWrapWide{flex:0 0 100%;width:100%;justify-content:center;margin-left:0}
/* 高度 32px（内容 22px 行高 + 上下各 5px）：宿主默认 42px 的上下裕度在多行
   堆叠后过于松散；左右内边距对称（10px/10px），否则整行居中时按钮内容会因
   不对称 padding 向左偏 1px。 */
.dms_footerEntry{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:32px;padding:0 10px;border:none;border-radius:12px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:22px;white-space:nowrap;overflow:hidden;transition:background-color 160ms ease-out,color 160ms ease-out}
.dms_footerEntry:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dms_footerEntryRail{width:28px;height:28px;padding:0;gap:0;border-radius:50%}
.dms_footerIcon{flex:none;font-size:15px;line-height:1}
.dms_footerLabel{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dms_backdrop{position:fixed;inset:0;background:rgba(15,20,30,.42);z-index:1000}
.dms_panel{position:fixed;z-index:1001;left:50%;top:6vh;transform:translateX(-50%);width:min(860px,94vw);max-height:86vh;overflow:auto;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.18);padding:10px 14px 14px}
/* 整页形态（顶栏工具行入口）：取消浮动定位与遮罩观感，填满主栏。 */
.dms_panel.dms_panelPage{position:relative;left:auto;top:auto;transform:none;z-index:auto;width:100%;max-width:none;height:100%;max-height:none;box-sizing:border-box;border:none;border-radius:0;box-shadow:none;background:transparent;padding:14px 18px 16px}
.dms_dialogHead{display:flex;align-items:center;gap:10px;min-height:34px}
.dms_dialogTitle{font-weight:600;color:var(--dsw-alias-label-primary,#111827);flex:1 1 auto;min-width:0}
.dms_tabRow{display:inline-flex;gap:4px}
.dms_tab{border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:transparent;border-radius:8px;padding:3px 10px;cursor:pointer;font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280)}
.dms_tabActive{background:var(--dsw-alias-interactive-bg-active,rgba(63,99,216,.12));color:var(--dsw-alias-label-primary,#111827)}
.dms_tabBody{display:flex;flex-direction:column;gap:8px;padding-top:8px}
.dms_actBtn{border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:transparent;border-radius:8px;padding:4px 10px;cursor:pointer;font-size:12px;color:var(--dsw-alias-label-primary,#111827)}
.dms_actBtn:disabled{opacity:.5;cursor:default}
.dms_btnRow{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dms_list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.dms_row{display:flex;gap:8px;align-items:center;padding:5px 8px;border-radius:8px;border:1px solid transparent}
.dms_row:hover{border-color:var(--dsw-alias-border-l2,#e5e7eb)}
.dms_meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#9ca3af)}
.dms_uuid{font-family:var(--ds-font-family-code,monospace)}
/* 按行的磁盘占用：右对齐、不参与标题压缩，方便纵向比对「哪条最占地方」。 */
.dms_status{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280)}
.dms_error{font-size:12px;color:var(--dsw-alias-state-error-primary,#dc2626)}
.dms_empty{font-size:12px;color:var(--dsw-alias-label-tertiary,#9ca3af);padding:10px 2px}
.dms_gateList{display:flex;flex-direction:column;gap:6px}
.dms_gate{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;padding:6px 10px}
.dms_gateName{font-weight:600;font-size:12px}
.dms_gateEvidence{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280);flex:1 1 100%}
.dms_levelPill{font-size:11px;border-radius:999px;padding:1px 8px;border:1px solid transparent}
.dms_level_ok{background:rgba(22,163,74,.12);color:#15803d}
.dms_level_warn{background:rgba(217,119,6,.14);color:#b45309}
.dms_level_fail{background:rgba(220,38,38,.14);color:#b91c1c}
.dms_level_skipped{background:rgba(107,114,128,.14);color:#4b5563}
.dms_progressRow{display:flex;align-items:center;gap:8px;margin-top:2px}
.dms_progressTrack{flex:1;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-1,#eef0f3);overflow:hidden}
.dms_progressFill{height:100%;border-radius:999px;background:var(--dsw-alias-state-business-primary,#3d5be0);transition:width .2s ease}
.dms_progressIndeterminate{width:35%;animation:dssSlide 1.1s ease-in-out infinite}
.dms_why{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280);flex:1;min-width:0}
.dms_cacheRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}
.dms_spinner{width:11px;height:11px;margin-right:6px;border-radius:50%;display:inline-block;vertical-align:-1px;border:2px solid currentColor;border-top-color:transparent;animation:dssSpin .7s linear infinite}
@keyframes dssSpin{to{transform:rotate(360deg)}}
@keyframes dssSlide{0%{margin-left:-35%}100%{margin-left:100%}}
@media (prefers-reduced-motion:reduce){.dms_spinner{animation:none}.dms_progressIndeterminate{animation:none;width:100%;opacity:.5}.dms_setChev{transition:none}.dms_setCard{transition:none}}
.dms_verdict{font-size:12px;line-height:18px;border-radius:8px;padding:6px 10px;margin-top:6px;border:1px solid transparent}
.dms_verdict_repaired{background:rgba(22,163,74,.10);color:#15803d;border-color:rgba(22,163,74,.28)}
.dms_verdict_repaired-with-residual{background:rgba(217,119,6,.10);color:#b45309;border-color:rgba(217,119,6,.28)}
.dms_verdict_nothing-to-do{background:rgba(107,114,128,.10);color:#4b5563;border-color:rgba(107,114,128,.28)}
.dms_verdict_not-applicable{background:rgba(107,114,128,.10);color:#4b5563;border-color:rgba(107,114,128,.28)}
.dms_verdict_failed{background:rgba(220,38,38,.10);color:#b91c1c;border-color:rgba(220,38,38,.28)}
.dms_phaseRow{display:flex;gap:8px;align-items:center}
.dms_phase{font-weight:600;font-size:12px}
.dms_cmdBlock{display:flex;flex-direction:column;gap:4px;border:1px dashed var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;padding:6px 8px}
.dms_cmdLine{display:flex;gap:6px;align-items:center}
.dms_cmd{flex:1 1 auto;font-family:var(--ds-font-family-code,monospace);font-size:11px;white-space:pre-wrap;word-break:break-all}
.dms_setCard{border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.05));border-radius:12px;transition:border-color .16s,background .16s}
.dms_setHead{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:none;border:0;border-radius:12px;display:flex;align-items:center;gap:12px;padding:14px 16px}
.dms_setHeadText{display:flex;flex-direction:column;gap:2px;flex:1 1 0%;min-width:0}
.dms_setCardTitle{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,#111827)}
.dms_setCardDesc{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#9ca3af)}
.dms_setChev{color:var(--dsw-alias-label-tertiary,#9ca3af);flex:0 0 auto;transition:transform .16s}
.dms_setCardOpen .dms_setChev{transform:rotate(180deg)}
.dms_setBody{display:flex;flex-direction:column;gap:2px;padding:0 16px 12px}
.dms_setRow{display:flex;align-items:center;gap:10px;padding:6px 0}
.dms_setText{display:flex;flex-direction:column;flex:1 1 auto;min-width:0}
.dms_setTitle{font-size:13px;color:var(--dsw-alias-label-primary,#111827)}
.dms_setDesc{font-size:12px;color:var(--dsw-alias-label-tertiary,#9ca3af)}
.dms_toggle{display:inline-flex;align-items:center;cursor:pointer;position:relative}
.dms_toggle input{position:absolute;opacity:0;width:0;height:0}
.dms_toggleTrack{width:34px;height:18px;border-radius:999px;background:var(--dsw-alias-border-l2,#d1d5db);position:relative;transition:background .15s ease}
.dms_toggleKnob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s ease}
.dms_toggleOn .dms_toggleTrack{background:var(--dsw-alias-button-primary-fill,#3f63d8)}
.dms_toggleOn .dms_toggleKnob{left:18px}
/* 列数滑块（2026-11-26 用户定标：1–6 六档按钮改滑块） */
.dms_sliderBox{display:inline-flex;align-items:center;gap:8px;flex:none}
.dms_slider{width:124px;height:18px;accent-color:var(--dsw-alias-button-primary-fill,#3f63d8);cursor:pointer;background:transparent}
.dms_slider:disabled{cursor:default;opacity:.45}
.dms_sliderVal{min-width:12px;text-align:right;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#6b7280)}
.dms_setFail{font-size:12px;line-height:18px;margin-top:6px;padding:5px 9px;border-radius:8px;color:#b91c1c;background:rgba(220,38,38,.10);border:1px solid rgba(220,38,38,.28)}
`;
			document.head.appendChild(style);
			return () => {
				style.remove();
			};
		}
		/**
		* 客户端插件主体。
		* @param ctx - 客户端上下文（slots、可选 locale / configForms）。
		*/
		function apply(ctx) {
			ctx.effect(() => injectStyles(), "dsh-manage-session: stylesheet");
			const locale = ctx.get("locale");
			if (locale !== void 0 && typeof locale.register === "function") ctx.effect(() => locale.register(NS, registeredDictionaries), "dsh-manage-session: dictionaries");
			const bound = withBridgeFallback(ctx.get("configForms")?.get(STEWARD_ENTRY_ID), stewardBridgeScope());
			const slots = ctx.get("slots");
			if (slots === void 0) return;
			const exitPanelPage = () => {
				try {
					ctx.get("layout")?.selectPanel?.(null);
				} catch {}
			};
			const closeToolPanel = exitPanelPage;
			/** 重新选中面板页（跳转失败时的容错：面板不消失）。 */
			const enterPanelPage = () => {
				try {
					ctx.get("layout")?.selectPanel?.(MANAGER_PANEL_ID);
				} catch {}
			};
			const services = (name) => ctx.get(name);
			const openSession = (sessionId, options) => openSessionSafely((name) => ctx.get(name), sessionId, {
				exitPanel: exitPanelPage,
				restorePanel: enterPanelPage,
				...options?.defer === void 0 ? {} : { defer: options.defer },
				...options?.onError === void 0 ? {} : { onDeferredError: options.onError }
			});
			ctx.effect(() => {
				let rowSeat = false;
				let mainSeat = false;
				let footerOff;
				let topOff;
				const sync = () => {
					const topReady = rowSeat && mainSeat;
					if (topReady && topOff === void 0) {
						if (footerOff !== void 0) {
							const off = footerOff;
							footerOff = void 0;
							off();
						}
						topOff = mountTopToolEntries(slots, bound, openSession, closeToolPanel, services);
						return;
					}
					if (!topReady && footerOff === void 0 && topOff === void 0) footerOff = mountFooterEntries(slots, bound, openSession, services);
				};
				let wired = false;
				const onSeat = () => {
					if (wired) sync();
				};
				const offRowProbe = slots.inject(TOP_TOOL_SEAT, () => {
					rowSeat = true;
					onSeat();
					return () => {
						rowSeat = false;
					};
				}, "dsh-manage-session: probe top tool seat");
				const offMainProbe = slots.inject(MAIN_SEAT, () => {
					mainSeat = true;
					onSeat();
					return () => {
						mainSeat = false;
					};
				}, "dsh-manage-session: probe main page seat");
				wired = true;
				sync();
				return () => {
					offRowProbe();
					offMainProbe();
					if (footerOff !== void 0) {
						const off = footerOff;
						footerOff = void 0;
						off();
					}
					if (topOff !== void 0) {
						const off = topOff;
						topOff = void 0;
						off();
					}
				};
			}, "dsh-manage-session: sidebar entry");
			slots.inject("dsh-family.tab", () => slots.register({
				name: "dsh-family.tab",
				id: STEWARD_ENTRY_ID,
				order: 40,
				label: () => translate(locale?.bind?.(NS), "card.title"),
				locale: NS
			}, (props) => (0, react.createElement)(StewardSettingsCard, {
				scope: bound,
				t: props.t
			})), "dsh-manage-session: family settings tab");
			slots.inject("plugins.bundle.config", () => slots.register({
				name: "plugins.bundle.config",
				key: STEWARD_ENTRY_ID
			}, (props) => (0, react.createElement)(StewardSettingsCard, {
				scope: bound,
				t: props.t
			})), "dsh-manage-session: plugins page config card");
			ctx.effect(() => {
				const readCtxMenus = () => {
					try {
						return ctx.get("contextMenus");
					} catch {
						return;
					}
				};
				const bindT = () => (key) => translate(locale?.bind?.(NS), key);
				const log = (msg) => {
					console.warn(`[dsh-manage-session] ${msg}`);
				};
				const runMove = (sessionId, workspaceId) => callRevisionMutation("session-move-batch", {
					sessionIds: [sessionId],
					targetWorkspaceId: workspaceId
				}).then((res) => {
					if (res.ok !== true) log(`ctx move failed: ${res.error ?? "unknown"}`);
				});
				const mountNew = (cm) => {
					const offDelete = installCtxMenuDelete(cm, {
						t: bindT(),
						runDelete: purgeSessionById,
						log
					});
					const offMove = installCtxMenuMove(cm, {
						t: bindT(),
						runMove,
						log
					});
					return () => {
						offDelete();
						offMove();
					};
				};
				const mountLegacy = () => {
					const offSeat = slots.inject(SESSION_MENU_SEAT, () => slots.register({
						name: SESSION_MENU_SEAT,
						id: SESSION_MENU_DELETE_ID,
						order: 500,
						locale: NS
					}, StewardDeleteMenuItem), "dsh-manage-session: session menu delete row");
					const offMoveSeat = slots.inject(SESSION_MENU_SEAT, () => slots.register({
						name: SESSION_MENU_SEAT,
						id: SESSION_MENU_MOVE_ID,
						order: 490,
						locale: NS
					}, StewardMoveMenuItem), "dsh-manage-session: session menu move row");
					let offInject;
					if (typeof document !== "undefined") offInject = installLegacySessionMenuDelete({
						doc: document,
						purge: purgeSessionById,
						isEnabled: makeDirectDeleteProbe(),
						lang: () => typeof navigator !== "undefined" ? navigator.language : void 0
					});
					return () => {
						offSeat();
						offMoveSeat();
						offInject?.();
					};
				};
				const cm0 = readCtxMenus();
				if (cm0 !== void 0 && typeof cm0.register === "function") return mountNew(cm0);
				let offLegacy = mountLegacy();
				let offNew;
				let disposed = false;
				let tries = 0;
				const timer = typeof setInterval === "function" ? setInterval(() => {
					if (disposed) return;
					const cm = readCtxMenus();
					if (cm !== void 0 && typeof cm.register === "function") {
						disposed = true;
						clearInterval(timer);
						offLegacy();
						offLegacy = () => {};
						offNew = mountNew(cm);
					} else if (++tries > 40) {
						disposed = true;
						clearInterval(timer);
					}
				}, 300) : void 0;
				return () => {
					disposed = true;
					if (timer !== void 0) clearInterval(timer);
					offLegacy();
					offNew?.();
				};
			}, "dsh-manage-session: session menu arms");
			slots.inject("contextMenu.icon", () => slots.register({
				name: "contextMenu.icon",
				key: CTX_MENU_MOVE_ICON_KEY
			}, () => (0, react.createElement)("span", {
				style: {
					display: "inline-flex",
					flex: "none",
					width: 16,
					height: 16,
					alignItems: "center"
				},
				dangerouslySetInnerHTML: { __html: MOVE_ICON_SVG }
			})), "dsh-manage-session: context menu move icon");
			const familyTabsHooks = makeFamilyTabsHooks(slots);
			ctx.effect(() => {
				let claimed;
				let timer;
				const offGate = slots.inject("settings.section", () => {
					timer = setTimeout(() => {
						if (slots.entries("settings.section").some((e) => e.options.id === FAMILY_SECTION_ID)) return;
						try {
							claimed = slots.register({
								name: "settings.section",
								id: FAMILY_SECTION_ID,
								order: 40,
								priority: 50,
								label: () => translate(locale?.bind?.(NS), "family.title"),
								locale: NS,
								inject: () => ({
									hooks: { tabs: familyTabsHooks },
									ownId: STEWARD_ENTRY_ID,
									renderOwn: () => (0, react.createElement)(StewardSettingsCard, { scope: bound })
								}),
								children: { [FAMILY_CHILD_KEY]: {
									kind: "list",
									scope: "root"
								} }
							}, StewardFamilySection);
						} catch {}
					}, FAMILY_HOST_GRACE_MS);
					return () => {
						clearTimeout(timer);
					};
				}, "dsh-manage-session: family fallback host");
				return () => {
					offGate();
					if (timer !== void 0) clearTimeout(timer);
					if (typeof claimed === "function") claimed();
				};
			}, "dsh-manage-session: family fallback host");
		}
		/** 家族节固定 id（与 thinking-levels / guard 的注册严格一致）。 */
		const FAMILY_SECTION_ID = "dsh-family";
		/** 家族子席位 key（与 thinking-levels 的声明严格一致）。 */
		const FAMILY_CHILD_KEY = "dsh-family.tab";
		/** 接管宽限期（由分级派生）。 */
		const FAMILY_HOST_GRACE_MS = 2900;
		/** 接管节的账本投影 hooks（与 thinking-levels 的 FamilySectionInjected 同形）。 */
		function makeFamilyTabsHooks(slots) {
			let version = -1;
			let tabs = [];
			return {
				getSnapshot: () => {
					const next = slots.getVersion(FAMILY_CHILD_KEY);
					if (next !== version) {
						version = next;
						tabs = slots.entries(FAMILY_CHILD_KEY).map((entry) => ({
							id: entry.options.id ?? "",
							order: entry.options.order ?? 0,
							label: typeof entry.options.label === "function" ? (() => {
								try {
									return String(entry.options.label() ?? entry.options.id ?? "");
								} catch {
									return String(entry.options.id ?? "");
								}
							})() : String(entry.options.label ?? entry.options.id ?? "")
						})).sort((a, b) => a.order - b.order);
					}
					return tabs;
				},
				subscribe: (listener) => slots.subscribe(FAMILY_CHILD_KEY, listener)
			};
		}
		/** 稳定空引用：宿主约定 getSnapshot 在两次变化之间返回同一引用，`?? []` 每次新数组会触发无谓重渲。 */
		const NO_FAMILY_TABS = [];
		/** 家族节接管组件：把 `dsh-family.tab` 账本里的每张贡献卡按 order 渲染；接管态本插件 own 卡内联直挂。 */
		function StewardFamilySection(props) {
			const raw = props.hooks?.tabs;
			const [polled, setPolled] = (0, react.useState)(() => raw?.getSnapshot() ?? NO_FAMILY_TABS);
			(0, react.useEffect)(() => {
				if (props.useTabs !== void 0 || raw === void 0) return;
				return raw.subscribe(() => setPolled(raw.getSnapshot()));
			}, [props.useTabs, raw]);
			const tabs = props.useTabs !== void 0 ? props.useTabs((value) => value) : polled;
			const ownId = props.ownId ?? "__own__";
			const rows = props.renderOwn ? [{
				id: ownId,
				order: Number.NEGATIVE_INFINITY,
				label: ownId
			}, ...tabs.filter((tab) => tab.id !== ownId)] : tabs;
			return (0, react.createElement)("div", { style: {
				display: "grid",
				gap: "12px"
			} }, ...rows.map((row) => (0, react.createElement)("div", { key: row.id }, props.renderOwn && row.id === ownId ? props.renderOwn() : props.renderSlot !== void 0 ? props.renderSlot(FAMILY_CHILD_KEY, {}, {
				only: row.id,
				fallback: null
			}) : null)));
		}
		/** 入口按钮：持有面板开关；两个页签的可见性来自配置快照。 */
		function StewardEntry(props) {
			const [open, setOpen] = (0, react.useState)(false);
			const snapshot = (0, react.useSyncExternalStore)((listener) => props.scope !== void 0 ? props.scope.subscribe(listener) : () => {}, () => props.scope !== void 0 ? props.scope.getSnapshot() : { value: DEFAULT_CONFIG });
			const config = {
				...DEFAULT_CONFIG,
				...snapshot.value ?? {}
			};
			const healthCheck = config.healthCheck !== false;
			const visible = config.enabled !== false && healthCheck;
			const wide = props.wide === true;
			const label = translate(void 0, "panel.title");
			if (!visible) return (0, react.createElement)("span", { className: "dms_entryWrap" });
			return (0, react.createElement)("span", { className: wide ? "dms_entryWrap dms_entryWrapWide" : "dms_entryWrap" }, [(0, react.createElement)(StewardFooter, {
				key: "btn",
				title: label,
				label,
				wide,
				onClick: () => {
					setOpen(!open);
				}
			}), open ? (0, react.createElement)(StewardPanel, {
				key: "panel",
				healthCheck,
				historyFiles: config.historyFiles !== false,
				openSession: props.openSession,
				services: props.services,
				columns: config.columns,
				onClose: () => {
					setOpen(false);
				}
			}) : null]);
		}
		/**
		* 顶栏工具槽位：面板行列表。宿主在「插件」（order 0）与「更多」启动器之间渲染
		* 这些行，行内 icon + label 默认左对齐；点击切换主栏面板。
		*/
		const TOP_TOOL_SEAT = "sidebar.panellist";
		/** 主栏整页槽位（keyed）：面板行点击后在此渲染整页内容。 */
		const MAIN_SEAT = "main";
		/** 管理台页 id（同时作为 `sidebar.panellist` 行的 id 与 `main` 的 key）。 */
		const MANAGER_PANEL_ID = "spiral-dispatcher";
		/**
		* 宿主是否提供顶栏工具槽位（诊断用）：面板行席位 + 主栏整页席位同时被声明才算。
		* 实际位次判定走 apply 内的 inject 探测（服务面不保证暴露 specDynamic）。
		* @param slots - 槽位服务面。
		* @returns 两席都已声明时 `true`。
		*/
		function hasPanelToolSeat(slots) {
			if (typeof slots.specDynamic !== "function") return false;
			try {
				return slots.specDynamic(TOP_TOOL_SEAT) !== void 0 && slots.specDynamic(MAIN_SEAT) !== void 0;
			} catch {
				return false;
			}
		}
		/** 组合注销函数（逆序执行，幂等）。 */
		function composeDisposers(offs) {
			let done = false;
			return () => {
				if (done) return;
				done = true;
				for (const off of offs.reverse()) try {
					off();
				} catch {}
			};
		}
		/**
		* 按开关状态维持一对注册（主栏页 + 面板行）。快照缺字段一律按「可见」处理。
		* @param scope - 设置 scope（缺失时视为缺省值）。
		* @param visible - 可见性判定。
		* @param mount - 可见时注册并返回注销函数。
		* @returns 解装函数。
		*/
		function gatedMount(scope, visible, mount) {
			let dispose;
			const apply = () => {
				const want = visible(scope?.getSnapshot?.().value ?? {});
				if (want && dispose === void 0) dispose = mount();
				else if (!want && dispose !== void 0) {
					const off = dispose;
					dispose = void 0;
					off();
				}
			};
			apply();
			const unsubscribe = scope?.subscribe(apply);
			return () => {
				unsubscribe?.();
				if (dispose !== void 0) {
					const off = dispose;
					dispose = void 0;
					off();
				}
			};
		}
		/** 底栏回落形态（老宿主 / 无顶栏工具行）：一枚入口开对话框。 */
		function mountFooterEntries(slots, bound, openSession, services) {
			return composeDisposers([slots.inject("sidebar.footer.action", () => slots.register({
				name: "sidebar.footer.action",
				id: STEWARD_ENTRY_ID,
				order: 6
			}, (props) => (0, react.createElement)(StewardEntry, {
				...props,
				scope: bound,
				openSession,
				services
			})), "dsh-manage-session: sidebar footer entry")]);
		}
		/**
		* 顶栏工具行形态：面板行（order 6，落在「插件」行之后、「更多」之前）加主栏整页。
		* 点击行 → 宿主 `selectPanel(id)` 在主栏渲染整页；页内关闭动作回退到会话。
		* @param closePanel - 关闭页回退动作（`layout.selectPanel(null)`）。
		*/
		function mountTopToolEntries(slots, bound, openSession, closePanel, services) {
			/** 管理页：管理台 / 体检 双页签，页签可见性与底栏入口同源。 */
			const ManagerPage = () => {
				const snapshot = (0, react.useSyncExternalStore)((listener) => bound.subscribe(listener), () => bound.getSnapshot());
				const config = {
					...DEFAULT_CONFIG,
					...snapshot.value ?? {}
				};
				return (0, react.createElement)(StewardPanel, {
					variant: "page",
					healthCheck: config.healthCheck !== false,
					historyFiles: config.historyFiles !== false,
					openSession,
					services,
					columns: config.columns,
					onClose: closePanel
				});
			};
			return gatedMount(bound, (value) => value.enabled !== false && value.healthCheck !== false, () => composeDisposers([slots.inject(MAIN_SEAT, () => slots.register({
				name: MAIN_SEAT,
				key: MANAGER_PANEL_ID,
				locale: NS
			}, ManagerPage), `dsh-manage-session: main page ${MANAGER_PANEL_ID}`), slots.inject(TOP_TOOL_SEAT, () => slots.register({
				name: TOP_TOOL_SEAT,
				id: MANAGER_PANEL_ID,
				order: 6,
				label: "Диспетчерская",
				locale: NS
			}, ManagerToolIcon), `dsh-manage-session: top tool row ${MANAGER_PANEL_ID}`)]));
		}
		/** 顶栏行图标：会话管理（列表行 + 勾选，随行字色）。 */
		function ManagerToolIcon({ size }) {
			const edge = size ?? 16;
			return (0, react.createElement)("svg", {
				width: edge,
				height: edge,
				viewBox: "0 0 16 16",
				fill: "none",
				"aria-hidden": true
			}, (0, react.createElement)("path", {
				d: "M2 4h12M2 8h12M2 12h7",
				stroke: "currentColor",
				strokeWidth: 1.75,
				strokeLinecap: "round"
			}), (0, react.createElement)("path", {
				d: "M11.2 11.2l1.5 1.5 2.6-3",
				stroke: "currentColor",
				strokeWidth: 1.6,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}));
		}
		exports.NS = NS;
		exports.STEWARD_ENTRY_ID = STEWARD_ENTRY_ID;
		exports.STEWARD_SETTINGS_NAMESPACE = STEWARD_SETTINGS_NAMESPACE;
		exports.StewardEntry = StewardEntry;
		exports.TAB_DEBTS = TAB_DEBTS;
		exports.TAB_HEALTH = TAB_HEALTH;
		exports.apply = apply;
		exports.hasPanelToolSeat = hasPanelToolSeat;
		exports.inject = inject;
		exports.translate = translate;
		return module.exports;
	}
});

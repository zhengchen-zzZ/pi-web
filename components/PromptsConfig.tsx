"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import type {
  PromptContentResponse,
  PromptTemplateInfo,
  PromptsResponse,
  ProjectTrustStatus,
} from "@/lib/api-types";
import { displayPathBelow, displayPathWithin, pathSeparator, shortenPath } from "@/lib/display-path";
import { getLastSettingsSelection, setLastSettingsSelection } from "@/lib/settings-navigation";
import { readJsonOrThrow } from "@/lib/fetch-json";
import { errorMessage } from "@/lib/errors";
import {
  ConfigButton,
  ConfigDetail,
  ConfigDetailActions,
  ConfigDetailHeader,
  ConfigDetailHeaderInfo,
  ConfigEmptyState,
  ConfigField,
  ConfigFooter,
  ConfigListAction,
  ConfigNotice,
  ConfigPanelShell,
  ConfigSaveTarget,
  ConfigScopeTag,
  ConfigSidebar,
  ConfigSidebarGroupLabel,
  ConfigSidebarItem,
  ConfigSidebarList,
  ConfigSidebarText,
  ConfigSplitView,
} from "./SettingsUi";
import type { Translate } from "@/lib/i18n/types";

/** The folders the panel writes to; a template's `scope` names one. */
export type PromptScope = "user" | "project";

/** The search box appears once a list is long enough to need it. */
export const PROMPT_FILTER_THRESHOLD = 10;

/**
 * The rows a group shows for `query`, matched on the command name and the
 * description — the two things a row displays.
 */
export function filterPrompts<T extends Pick<PromptTemplateInfo, "name" | "description">>(prompts: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return prompts;
  return prompts.filter((prompt) =>
    prompt.name.toLowerCase().includes(needle) || prompt.description.toLowerCase().includes(needle),
  );
}

/** A group's rows in command-name order, as the `/` completion lists them. */
export function orderPromptsByName<T extends Pick<PromptTemplateInfo, "name">>(prompts: T[]): T[] {
  return [...prompts].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The command a name will become, for the field that asks for one: `/name`.
 * Empty while the field holds nothing, which is not a command yet.
 */
export function commandsPreview(name: string, t: Translate): string {
  const trimmed = name.trim();
  return trimmed ? t("prompts.commandPreview", { name: trimmed }) : "";
}

/**
 * Whether the "apply" button can reload a session: one has to be open, and it
 * must not be mid-run, since pi refuses a reload then (its running turn would
 * die at the next extension hook).
 */
export function canApplyToSession(
  sessionId: string | null,
  busy: boolean,
): { enabled: boolean; reason: "no-session" | "busy" | null } {
  if (!sessionId) return { enabled: false, reason: "no-session" };
  if (busy) return { enabled: false, reason: "busy" };
  return { enabled: true, reason: null };
}

/** Characters for the editor's counter, counted as a reader would. */
export function characterCount(content: string): number {
  return [...content].length;
}

/** A rename's new name must differ from the current one to be worth a request. */
export function renameIsChange(current: string, next: string): boolean {
  return next.trim() !== "" && next.trim() !== current;
}

const SESSIONS_POLL_MS = 4000;

/** The open session's id and whether it is running, polled while the editor shows. */
function useShownSession(sessionId: string | null): { sessionId: string | null; busy: boolean } {
  const [running, setRunning] = useState<string[]>([]);
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    const read = async () => {
      try {
        const response = await fetch("/api/agent/running");
        if (!response.ok) return;
        const data = (await response.json()) as { runningSessionIds?: string[] };
        if (!cancelled) setRunning(data.runningSessionIds ?? []);
      } catch {
        // A failed poll leaves the last answer standing; the next tick reads again.
      }
    };
    void read();
    const timer = setInterval(() => void read(), SESSIONS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sessionId]);
  return { sessionId, busy: sessionId ? running.includes(sessionId) : false };
}

function PromptEditor({
  prompt,
  cwd,
  sessionId,
  onBack,
  onSaved,
  onDeleted,
  t,
}: {
  prompt: PromptTemplateInfo;
  cwd: string | null;
  sessionId: string | null;
  onBack: () => void;
  onSaved: () => void;
  onDeleted: () => void;
  t: Translate;
}) {
  const [content, setContent] = useState<string | null>(null);
  const [savedContent, setSavedContent] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mtimeMs, setMtimeMs] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { sessionId: shownSession, busy } = useShownSession(sessionId);

  useEffect(() => {
    const controller = new AbortController();
    setContent(null);
    setSavedContent(null);
    setLoadError(null);
    setMtimeMs(null);
    setConflict(null);
    const load = async () => {
      try {
        const params = new URLSearchParams({ filePath: prompt.filePath });
        if (cwd) params.set("cwd", cwd);
        const response = await fetch(`/api/prompts/content?${params}`, { signal: controller.signal });
        const data = await readJsonOrThrow<PromptContentResponse>(response);
        if (typeof data.content !== "string" || typeof data.mtimeMs !== "number") {
          throw new Error(`HTTP ${response.status}`);
        }
        setContent(data.content);
        // What the file holds is what "unchanged" means; the counter compares to it.
        setSavedContent(data.content);
        setMtimeMs(data.mtimeMs);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(errorMessage(error));
      }
    };
    void load();
    return () => controller.abort();
  }, [cwd, prompt.filePath, reloadKey]);

  const isDirty = content !== null && savedContent !== null && content !== savedContent;

  const save = useCallback(async () => {
    if (content === null || mtimeMs === null) return;
    setSaving(true);
    setSaveError(null);
    setConflict(null);
    try {
      const response = await fetch("/api/prompts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, filePath: prompt.filePath, content, mtimeMs }),
      });
      const data = (await response.json()) as { success?: boolean; error?: string; mtimeMs?: number };
      if (response.status === 409) {
        // The file moved on elsewhere. The typed text stays put so nothing is
        // lost, and the two ways out are named.
        setConflict(data.error ?? t("prompts.conflict"));
        return;
      }
      if (!response.ok || data.error) {
        setSaveError(data.error ?? `HTTP ${response.status}`);
        return;
      }
      setSavedContent(content);
      if (typeof data.mtimeMs === "number") setMtimeMs(data.mtimeMs);
      onSaved();
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }, [content, cwd, mtimeMs, onSaved, prompt.filePath, t]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (isDirty && !saving && !conflict) void save();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [conflict, isDirty, save, saving]);

  // Leaving with unsaved text (the Back button, a section switch that unmounts
  // this pane, closing the tab) asks first: a 13 KB template is not something to
  // drop on a stray click.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);
  const back = useCallback(() => {
    if (isDirty && !window.confirm(t("prompts.discardConfirm"))) return;
    onBack();
  }, [isDirty, onBack, t]);

  const applyToSession = useCallback(async () => {
    if (!shownSession) return;
    setApplying(true);
    setApplyError(null);
    try {
      const response = await fetch(`/api/agent/${encodeURIComponent(shownSession)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "reload" }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
    } catch (error) {
      setApplyError(errorMessage(error));
    } finally {
      setApplying(false);
    }
  }, [shownSession]);

  const remove = useCallback(async () => {
    setSaveError(null);
    try {
      const response = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, action: "delete", filePath: prompt.filePath }),
      });
      const data = (await response.json()) as { success?: boolean; error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      onDeleted();
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }, [cwd, onDeleted, prompt.filePath]);

  const apply = canApplyToSession(shownSession, busy);
  const shownPath =
    prompt.scope === "project" && cwd ? displayPathWithin(prompt.filePath, cwd) : shortenPath(prompt.filePath);

  return (
    <ConfigDetail>
      <div className="config-detail-stack is-fill">
        <ConfigDetailHeader>
          <ConfigDetailHeaderInfo>
            <ConfigScopeTag scope={prompt.scope}>
              {t(prompt.scope === "project" ? "prompts.scope.project" : "prompts.scope.user")}
            </ConfigScopeTag>
            <code className="config-detail-path" title={prompt.filePath}>{shownPath}</code>
          </ConfigDetailHeaderInfo>
          <ConfigDetailActions>
            {isDirty && <span role="status" className="prompt-editor-dirty">{t("prompts.unsaved")}</span>}
            <ConfigButton size="small" onClick={back}>{t("prompts.back")}</ConfigButton>
          </ConfigDetailActions>
        </ConfigDetailHeader>

        {prompt.broken && <ConfigNotice>{t("prompts.brokenNotice", { message: prompt.broken })}</ConfigNotice>}
        {prompt.shadowedBy && (
          <ConfigNotice>{t("prompts.shadowedNotice", { path: shortenPath(prompt.shadowedBy) })}</ConfigNotice>
        )}

        {loadError ? (
          <div role="alert" className="prompt-editor-status is-error">{loadError}</div>
        ) : content === null ? (
          <div role="status" className="prompt-editor-status">{t("prompts.loading")}</div>
        ) : (
          <>
            <textarea
              className="prompt-editor-textarea"
              aria-label={t("prompts.content")}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                setSaveError(null);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Tab" || event.metaKey || event.ctrlKey || event.altKey) return;
                // Two spaces, the Markdown nesting step: Tab must not jump focus
                // out of a template being written.
                event.preventDefault();
                const target = event.currentTarget;
                const start = target.selectionStart;
                const end = target.selectionEnd;
                setContent(`${content.slice(0, start)}  ${content.slice(end)}`);
                const caret = start + 2;
                requestAnimationFrame(() => {
                  target.selectionStart = caret;
                  target.selectionEnd = caret;
                });
              }}
            />
            <div className="prompt-editor-status-row">
              <span className="prompt-editor-count">
                {t("prompts.characterCount", { count: characterCount(content) })}
              </span>
              {saveError && <span role="alert" className="prompt-editor-status is-error">{saveError}</span>}
            </div>
            {conflict && (
              <div role="alert" className="prompt-editor-conflict">
                <span className="prompt-editor-conflict-text">{conflict}</span>
                <ConfigButton size="small" onClick={() => setReloadKey((key) => key + 1)}>
                  {t("prompts.discardAndReload")}
                </ConfigButton>
                <ConfigButton size="small" onClick={() => setConflict(null)}>
                  {t("prompts.keepEditing")}
                </ConfigButton>
              </div>
            )}
          </>
        )}

        <ConfigFooter
          status={
            <span className="prompt-editor-apply">
              <ConfigButton
                size="small"
                onClick={() => void applyToSession()}
                disabled={!apply.enabled || applying}
              >
                {applying ? t("prompts.applying") : t("prompts.applyToSession")}
              </ConfigButton>
              {apply.reason && (
                <span className="prompt-editor-apply-reason">
                  {t(apply.reason === "no-session" ? "prompts.applyNoSession" : "prompts.applyBusy")}
                </span>
              )}
              {applyError && <span role="alert" className="prompt-editor-status is-error">{applyError}</span>}
            </span>
          }
        >
          {confirmingDelete ? (
            <>
              <span className="prompt-editor-delete-question">
                {t("prompts.deleteConfirm", { command: prompt.name, path: shortenPath(prompt.filePath) })}
              </span>
              <ConfigButton variant="danger" size="small" onClick={() => void remove()}>
                {t("prompts.delete")}
              </ConfigButton>
              <ConfigButton size="small" onClick={() => setConfirmingDelete(false)}>
                {t("prompts.cancel")}
              </ConfigButton>
            </>
          ) : (
            <>
              <ConfigButton variant="danger" size="small" onClick={() => setConfirmingDelete(true)}>
                {t("prompts.delete")}
              </ConfigButton>
              <ConfigButton
                variant="primary"
                size="small"
                onClick={() => void save()}
                disabled={!isDirty || saving || conflict !== null}
              >
                {saving ? t("prompts.saving") : t("prompts.save")}
              </ConfigButton>
            </>
          )}
        </ConfigFooter>
      </div>
    </ConfigDetail>
  );
}

function CreatePromptPane({
  cwd,
  scope,
  onScope,
  onCreated,
  onCancel,
  t,
}: {
  cwd: string | null;
  scope: PromptScope;
  onScope: (scope: PromptScope) => void;
  onCreated: (prompt: PromptTemplateInfo) => void;
  onCancel: () => void;
  t: Translate;
}) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useCallback(async () => {
    setCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, action: "create", scope, name }),
      });
      const data = (await response.json()) as {
        name?: string;
        filePath?: string;
        scope?: PromptScope;
        error?: string;
      };
      if (!response.ok || data.error || !data.filePath) {
        setError(data.error ?? `HTTP ${response.status}`);
        return;
      }
      onCreated({
        name: data.name ?? name.trim(),
        description: "",
        filePath: data.filePath,
        scope: data.scope ?? scope,
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setCreating(false);
    }
  }, [cwd, name, onCreated, scope]);

  return (
    <ConfigDetail>
      <div className="config-detail-stack is-fill">
        <ConfigSaveTarget
          value={scope}
          label={t("prompts.saveTo")}
          options={[
            { value: "user" as const, label: t("prompts.scope.user") },
            { value: "project" as const, label: t("prompts.scope.project"), disabled: !cwd },
          ]}
          path={
            scope === "project" && cwd
              ? `${displayPathBelow(shortenPath(cwd), ".pi/prompts")}${pathSeparator(cwd)}`
              : "~/.pi/agent/prompts/"
          }
          disabledReason={t("prompts.openProjectFirst")}
          onChange={onScope}
        />
        <ConfigField label={t("prompts.command")}>
          <div className="prompt-create-name-row">
            <input
              className="config-add-source-input prompt-create-name"
              value={name}
              aria-label={t("prompts.command")}
              placeholder={t("prompts.commandPlaceholder")}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoFocus
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter" && name.trim() && !creating) void create();
              }}
            />
            <span className="prompt-create-preview">{commandsPreview(name, t)}</span>
          </div>
        </ConfigField>
        {error && <div role="alert" className="prompt-editor-status is-error">{error}</div>}
        <ConfigFooter>
          <ConfigButton size="small" onClick={onCancel}>{t("prompts.cancel")}</ConfigButton>
          <ConfigButton
            variant="primary"
            size="small"
            onClick={() => void create()}
            disabled={!name.trim() || creating}
          >
            {creating ? t("prompts.creating") : t("prompts.create")}
          </ConfigButton>
        </ConfigFooter>
      </div>
    </ConfigDetail>
  );
}

/**
 * A row that renames its own file: the command name *is* the file name, so
 * renaming rather than "create the new one and delete the old" is what keeps a
 * template's content while changing its command. The field replaces the row, so
 * the list never shows two names for one file.
 */
function PromptRow({
  prompt,
  active,
  cwd,
  onSelect,
  onRenamed,
  t,
}: {
  prompt: PromptTemplateInfo;
  active: boolean;
  cwd: string | null;
  onSelect: () => void;
  onRenamed: (name: string, filePath: string) => void;
  t: Translate;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(prompt.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(async () => {
    if (!renameIsChange(prompt.name, name)) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd, action: "rename", filePath: prompt.filePath, name: name.trim() }),
      });
      const data = (await response.json()) as { name?: string; filePath?: string; error?: string };
      if (!response.ok || data.error || !data.filePath) {
        setError(data.error ?? `HTTP ${response.status}`);
        return;
      }
      setRenaming(false);
      onRenamed(data.name ?? name.trim(), data.filePath);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [cwd, name, onRenamed, prompt.filePath, prompt.name]);

  if (renaming) {
    return (
      <div className="prompt-row is-renaming">
        <input
          className="config-add-source-input prompt-rename-input"
          value={name}
          aria-label={t("prompts.rename")}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !busy) void submit();
            if (event.key === "Escape") setRenaming(false);
          }}
        />
        <ConfigButton size="small" onClick={() => void submit()} disabled={busy}>
          {busy ? t("prompts.saving") : t("prompts.rename")}
        </ConfigButton>
        <ConfigButton size="small" onClick={() => setRenaming(false)} disabled={busy}>
          {t("prompts.cancel")}
        </ConfigButton>
        {error && <span role="alert" className="prompt-editor-status is-error">{error}</span>}
      </div>
    );
  }

  return (
    <div className="prompt-row">
      <ConfigSidebarItem active={active} onClick={onSelect}>
        <ConfigSidebarText className={`is-grow${prompt.shadowedBy || prompt.broken ? " is-muted" : ""}`}>
          {`/${prompt.name}`}
        </ConfigSidebarText>
        {prompt.argumentHint && <span className="prompt-row-hint">{prompt.argumentHint}</span>}
        {prompt.shadowedBy && (
          <span className="prompt-row-badge" title={t("prompts.shadowedBadge", { path: shortenPath(prompt.shadowedBy) })}>
            {t("prompts.shadowed")}
          </span>
        )}
        {prompt.broken && (
          <span className="prompt-row-badge is-error" title={prompt.broken}>
            {t("prompts.broken")}
          </span>
        )}
      </ConfigSidebarItem>
      {/* A button cannot hold a button, so the rename control is the row's sibling. */}
      <button
        type="button"
        className="prompt-row-rename"
        aria-label={t("prompts.renameName", { name: prompt.name })}
        title={t("prompts.rename")}
        onClick={() => {
          setName(prompt.name);
          setError(null);
          setRenaming(true);
        }}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      {prompt.description && <span className="prompt-row-description">{prompt.description}</span>}
    </div>
  );
}

export function PromptsConfig({
  cwd,
  sessionId,
  onClose,
  embedded = false,
  trust,
}: {
  cwd: string | null;
  sessionId: string | null;
  onClose: () => void;
  embedded?: boolean;
  /** The page's trust status for `cwd`; a new decision lists the project folder again. */
  trust?: ProjectTrustStatus | null;
}) {
  const { t } = useI18n();
  const [prompts, setPrompts] = useState<PromptTemplateInfo[]>([]);
  const [projectResourcesLoaded, setProjectResourcesLoaded] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() => getLastSettingsSelection("prompts", cwd));
  const [addMode, setAddMode] = useState(false);
  const [addScope, setAddScope] = useState<PromptScope>("user");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (cwd) params.set("cwd", cwd);
      const response = await fetch(`/api/prompts${params.size > 0 ? `?${params}` : ""}`);
      const data = await readJsonOrThrow<Partial<PromptsResponse>>(response);
      setPrompts(data.prompts ?? []);
      setProjectResourcesLoaded(data.projectResourcesLoaded ?? false);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [cwd]);

  useEffect(() => {
    void load();
  }, [load]);

  // A new trust decision changes what the project folder holds, as in the Skills panel.
  const trustKey = trust ? `${trust.requiresTrust}:${trust.trusted}` : "";
  const loadedTrustKey = useRef<string | null>(null);
  useEffect(() => {
    if (loadedTrustKey.current === null) {
      loadedTrustKey.current = trustKey;
      return;
    }
    if (loadedTrustKey.current === trustKey) return;
    loadedTrustKey.current = trustKey;
    void load();
  }, [trustKey, load]);

  useEffect(() => {
    if (selected) setLastSettingsSelection("prompts", selected, cwd);
  }, [cwd, selected]);

  const groups = useMemo(() => {
    const sorted = orderPromptsByName(prompts);
    return {
      user: sorted.filter((prompt) => prompt.scope === "user"),
      project: sorted.filter((prompt) => prompt.scope === "project"),
    };
  }, [prompts]);

  const selectedPrompt = prompts.find((prompt) => prompt.filePath === selected) ?? null;
  const showFilter = prompts.length > PROMPT_FILTER_THRESHOLD;
  const nothingLeft = prompts.length === 0;

  return (
    <ConfigPanelShell
      embedded={embedded}
      title={t("common.prompts")}
      subtitle={cwd ? shortenPath(cwd) : undefined}
      closeLabel={t("prompts.close")}
      onClose={onClose}
    >
      <ConfigSplitView>
        <ConfigSidebar>
          {showFilter && (
            <div className="config-sidebar-filter">
              <input
                className="config-sidebar-filter-input"
                value={query}
                aria-label={t("prompts.filter")}
                placeholder={t("prompts.filter")}
                spellCheck={false}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          )}
          <ConfigSidebarList>
            {loading ? (
              <div className="config-sidebar-message">{t("prompts.loading")}</div>
            ) : error ? (
              <div className="config-sidebar-message is-error">{error}</div>
            ) : nothingLeft ? (
              <div className="config-sidebar-message is-empty">{t("prompts.empty")}</div>
            ) : (
              // The project group is absent without a project rather than shown
              // empty: the panel is complete on its own (and only personal
              // templates can be managed then).
              ([["user", groups.user], ["project", groups.project]] as const).map(([scope, list]) => {
                if (scope === "project" && (!cwd || list.length === 0)) return null;
                const visible = filterPrompts(list, query);
                return (
                  <div key={scope} className="config-sidebar-group">
                    <ConfigSidebarGroupLabel>
                      {t(scope === "project" ? "prompts.scope.project" : "prompts.scope.user")}
                    </ConfigSidebarGroupLabel>
                    {visible.length === 0 ? (
                      <div className="config-sidebar-message is-empty">{t("prompts.noMatches")}</div>
                    ) : (
                      visible.map((prompt) => (
                        <PromptRow
                          key={prompt.filePath}
                          prompt={prompt}
                          cwd={cwd}
                          active={!addMode && selected === prompt.filePath}
                          onSelect={() => {
                            setSelected(prompt.filePath);
                            setAddMode(false);
                          }}
                          onRenamed={(_, filePath) => {
                            setSelected(filePath);
                            void load();
                          }}
                          t={t}
                        />
                      ))
                    )}
                  </div>
                );
              })
            )}
          </ConfigSidebarList>
          <ConfigListAction
            onClick={() => {
              setAddMode(true);
              setAddScope("user");
            }}
            active={addMode}
          >
            {t("prompts.add")}
          </ConfigListAction>
        </ConfigSidebar>

        {addMode ? (
          <CreatePromptPane
            cwd={cwd}
            scope={addScope}
            onScope={setAddScope}
            onCancel={() => setAddMode(false)}
            onCreated={(prompt) => {
              setAddMode(false);
              setSelected(prompt.filePath);
              void load();
            }}
            t={t}
          />
        ) : selectedPrompt ? (
          <PromptEditor
            key={selectedPrompt.filePath}
            prompt={selectedPrompt}
            cwd={cwd}
            sessionId={sessionId}
            t={t}
            onBack={() => setSelected(null)}
            onSaved={() => void load()}
            onDeleted={() => {
              setSelected(null);
              void load();
            }}
          />
        ) : (
          <ConfigDetail>
            <ConfigEmptyState>{t("prompts.select")}</ConfigEmptyState>
          </ConfigDetail>
        )}
      </ConfigSplitView>

      {cwd && !projectResourcesLoaded && <ConfigNotice>{t("prompts.projectUntrusted")}</ConfigNotice>}
      <ConfigFooter>
        {!embedded && <ConfigButton onClick={onClose}>{t("prompts.close")}</ConfigButton>}
      </ConfigFooter>
    </ConfigPanelShell>
  );
}

import type {AgentMessage} from '@earendil-works/pi-agent-core';
import type {ImageContent, TextContent, ThinkingContent, ToolCall} from '@earendil-works/pi-ai';
import type {SessionEntry} from '@earendil-works/pi-coding-agent';
import {TURN_START_CUSTOM_TYPE} from '~/util/turn-marker';

const COLLAPSE_CHARS = 800;

/** 旧版运行时写入的条目字段（新会话不再产生，但历史文件里仍存在） */
interface LegacyEntryBase {
    id: string;
    parentId: string | null;
    timestamp: string;
}

interface LegacyActiveToolsEntry extends LegacyEntryBase {
    type: 'active_tools_change';
    activeToolNames?: string[];
}

interface LegacyLeafEntry extends LegacyEntryBase {
    type: 'leaf';
    targetId?: string | null;
}

type RenderableEntry = SessionEntry | LegacyActiveToolsEntry | LegacyLeafEntry;

type ContentBlock = TextContent | ThinkingContent | ToolCall | ImageContent;

export function formatTimestamp (iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
        `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function textLength (value: unknown): number {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'string') return value.length;
    try {
        return JSON.stringify(value).length;
    } catch {
        return String(value).length;
    }
}

function makeCollapsible (contentEl: Node, charCount: number): Node {
    if (charCount <= COLLAPSE_CHARS) return contentEl;

    const wrap = document.createElement('div');
    wrap.className = 'collapsible collapsed';

    const inner = document.createElement('div');
    inner.className = 'collapsible-body';
    inner.appendChild(contentEl);
    wrap.appendChild(inner);

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'collapse-toggle';
    toggle.textContent = `展开全部（约 ${charCount.toLocaleString()} 字符）`;
    toggle.addEventListener('click', () => {
        const collapsed = wrap.classList.toggle('collapsed');
        toggle.textContent = collapsed ?
            `展开全部（约 ${charCount.toLocaleString()} 字符）` :
            '收起';
    });
    wrap.appendChild(toggle);
    return wrap;
}

function appendText (parent: HTMLElement, text: unknown): void {
    if (text === null || text === undefined || text === '') return;
    const span = document.createElement('div');
    span.className = 'block-text';
    span.textContent = String(text);
    parent.appendChild(makeCollapsible(span, String(text).length));
}

function appendCodeBlock (
    parent: HTMLElement,
    label: string,
    value: unknown,
    opts: {variant?: string} = {}
): void {
    const wrap = document.createElement('div');
    wrap.className = 'code-block';
    if (opts.variant) wrap.classList.add(`code-block--${opts.variant}`);

    if (label) {
        const lbl = document.createElement('div');
        lbl.className = 'code-block-label';
        lbl.textContent = label;
        wrap.appendChild(lbl);
    }

    const pre = document.createElement('pre');
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    pre.textContent = text;
    wrap.appendChild(pre);
    parent.appendChild(makeCollapsible(wrap, textLength(text)));
}

function escapeHtml (s: unknown): string {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderContentBlock (parent: HTMLElement, block: ContentBlock): void {
    switch (block.type) {
        case 'text':
            appendText(parent, block.text);
            break;
        case 'toolCall': {
            const callWrap = document.createElement('div');
            callWrap.className = 'tool-call';
            const header = document.createElement('div');
            header.className = 'tool-call-header';
            header.innerHTML = `<span class="tool-call-icon">⚙</span><span>tool-call</span><code>${escapeHtml(block.name || 'unknown')}</code>`;
            callWrap.appendChild(header);
            appendCodeBlock(callWrap, 'arguments', block.arguments || {}, {variant: 'nested'});
            parent.appendChild(callWrap);
            break;
        }
        case 'image': {
            const img = document.createElement('div');
            img.className = 'block-meta';
            img.textContent = `[image: ${block.mimeType || 'unknown'}]`;
            parent.appendChild(img);
            break;
        }
        case 'thinking':
            appendCodeBlock(parent, 'thinking', block.thinking || '', {variant: 'thinking'});
            break;
        default:
            appendCodeBlock(parent, (block as {type: string}).type, block);
            break;
    }
}

function renderMessageBody (parent: HTMLElement, message: AgentMessage): void {
    const content: unknown = (message as {content?: unknown}).content;
    if (typeof content === 'string') {
        appendText(parent, content);
    } else if (Array.isArray(content)) {
        for (const block of content) {
            renderContentBlock(parent, block as ContentBlock);
        }
    } else if (content !== null && content !== undefined) {
        appendCodeBlock(parent, 'content', content);
    }
}

function createBadge (text: string, variant: string): HTMLElement {
    const badge = document.createElement('span');
    badge.className = `badge badge-${variant}`;
    badge.textContent = text;
    return badge;
}

function roleVariant (role: string): string {
    if (role === 'user') return 'user';
    if (role === 'assistant') return 'assistant';
    if (role === 'toolResult') return 'tool';
    if (role === 'system') return 'system';
    return 'default';
}

export interface TurnGroup {
    entries: SessionEntry[];
    trigger: SessionEntry | null;
    hasAgentOutput: boolean;
}

function isUserEntry (entry: SessionEntry): boolean {
    return entry.type === 'message' && entry.message.role === 'user';
}

function isAgentEntry (entry: SessionEntry): boolean {
    return entry.type === 'message' &&
        (entry.message.role === 'assistant' || entry.message.role === 'toolResult');
}

function isTurnStartEntry (entry: SessionEntry): boolean {
    return entry.type === 'custom' && entry.customType === TURN_START_CUSTOM_TYPE;
}

/**
 * 按 Agent 消息轮的 turn_start 标记分组；没有标记的旧会话按 user 消息结构回退。
 * trigger 是组内第一个 agent 输出之前的最后一条 user 消息。
 */
export function groupEntries (entries: SessionEntry[]): TurnGroup[] {
    const groups: TurnGroup[] = [];
    let current: TurnGroup | null = null;
    let markerMode = false;

    for (const entry of entries) {
        if (isTurnStartEntry(entry)) {
            markerMode = true;
            current = {entries: [], trigger: null, hasAgentOutput: false};
            groups.push(current);
            continue;
        }
        if (!markerMode && isUserEntry(entry) && current?.hasAgentOutput) {
            current = {entries: [], trigger: null, hasAgentOutput: false};
            groups.push(current);
        }
        if (!current) {
            current = {entries: [], trigger: null, hasAgentOutput: false};
            groups.push(current);
        }
        current.entries.push(entry);
        if (!current.hasAgentOutput) {
            if (isAgentEntry(entry)) {
                current.hasAgentOutput = true;
            } else if (isUserEntry(entry)) {
                current.trigger = entry;
            }
        }
    }
    return groups.filter(group => group.entries.length > 0);
}

function formatTokenCount (value: number | undefined): string {
    return typeof value === 'number' ? value.toLocaleString() : '-';
}

function appendAssistantUsage (header: HTMLElement, message: AgentMessage): void {
    if (message.role !== 'assistant' || !message.model) return;

    const usage = message.usage;
    const requestedModel = `${message.provider}/${message.model}`;
    const actualModel = `${message.provider}/${message.responseModel ?? message.model}`;
    const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
    const cacheRate = promptTokens > 0 ?
        `${(usage.cacheRead / promptTokens * 100).toFixed(1)}%` :
        '-';

    const stats = document.createElement('span');
    stats.className = 'entry-usage';
    stats.textContent =
        `${actualModel} · in ${formatTokenCount(usage.input)}` +
        ` · out ${formatTokenCount(usage.output)}` +
        ` · reasoning ${formatTokenCount(usage.reasoning)}` +
        ` · cache ${cacheRate}`;
    stats.title =
        `实际模型: ${actualModel}\n` +
        `请求模型: ${requestedModel}\n` +
        `prompt: ${promptTokens.toLocaleString()}（input ${usage.input.toLocaleString()} / ` +
        `cacheRead ${usage.cacheRead.toLocaleString()} / cacheWrite ${usage.cacheWrite.toLocaleString()}）\n` +
        `output: ${usage.output.toLocaleString()}\n` +
        `reasoning: ${formatTokenCount(usage.reasoning)}\n` +
        `totalTokens: ${usage.totalTokens.toLocaleString()}`;
    header.appendChild(stats);
}

export function createEntryElement (sessionEntry: SessionEntry, index: number): HTMLElement {
    const entry = sessionEntry as RenderableEntry;
    const el = document.createElement('article');
    el.className = 'entry';
    el.dataset.type = entry.type;

    const header = document.createElement('div');
    header.className = 'entry-header';

    const meta = document.createElement('div');
    meta.className = 'entry-meta';

    const indexEl = document.createElement('span');
    indexEl.className = 'entry-index';
    indexEl.textContent = String(index + 1);
    meta.appendChild(indexEl);

    const body = document.createElement('div');
    body.className = 'entry-body';

    const ts = document.createElement('span');
    ts.className = 'timestamp';
    ts.textContent = formatTimestamp(entry.timestamp);

    if (entry.type === 'message') {
        const role = entry.message.role || 'unknown';
        el.dataset.role = role;
        el.classList.add(`entry--${roleVariant(role)}`);
        meta.appendChild(createBadge(`message · ${role}`, roleVariant(role)));
        renderMessageBody(body, entry.message);
        const msg = entry.message;
        if (msg.role === 'assistant' && (msg.stopReason === 'error' || msg.stopReason === 'aborted')) {
            el.classList.add('entry--error');
            const errWrap = document.createElement('div');
            errWrap.className = 'code-block code-block--error';
            const errLabel = document.createElement('div');
            errLabel.className = 'code-block-label';
            errLabel.textContent = msg.stopReason === 'aborted' ? '已中止' : '调用错误';
            errWrap.appendChild(errLabel);
            const errPre = document.createElement('pre');
            errPre.textContent = msg.errorMessage || '(无错误详情)';
            errWrap.appendChild(errPre);
            body.appendChild(errWrap);
            if (msg.diagnostics && msg.diagnostics.length > 0) {
                appendCodeBlock(body, 'diagnostics', msg.diagnostics, {variant: 'error'});
            }
        }
    } else if (entry.type === 'compaction') {
        el.dataset.role = 'compaction';
        el.classList.add('entry--compaction');
        meta.appendChild(createBadge('compaction', 'compaction'));
        appendText(body, entry.summary || '');
    } else if (entry.type === 'model_change') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('model-change', 'default'));
        appendText(body, `${entry.provider || 'unknown'} / ${entry.modelId || 'unknown'}`);
    } else if (entry.type === 'active_tools_change') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('active-tools-change', 'default'));
        appendText(body, (entry.activeToolNames ?? []).join(', '));
    } else if (entry.type === 'usage') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge(`usage · ${entry.kind || 'unknown'}`, 'default'));
        appendText(body, `${entry.provider || 'unknown'} / ${entry.model || 'unknown'}`);
        appendCodeBlock(body, 'usage', entry.usage);
        if (entry.note) appendText(body, entry.note);
    } else if (entry.type === 'context_edit') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('context-edit', 'default'));
        appendText(body, `target: ${entry.targetId || 'null'}`);
        appendCodeBlock(body, 'replacement', entry.replacement ?? null);
    } else if (entry.type === 'thinking_level_change') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('thinking-level-change', 'default'));
        appendText(body, entry.thinkingLevel || '');
    } else if (entry.type === 'branch_summary') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('branch-summary', 'default'));
        appendText(body, entry.summary || '');
    } else if (entry.type === 'custom') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge(`custom · ${entry.customType || 'unknown'}`, 'default'));
        appendCodeBlock(body, 'data', entry.data);
    } else if (entry.type === 'custom_message') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge(`custom-message · ${entry.customType || 'unknown'}`, 'default'));
        appendText(body, typeof entry.content === 'string' ? entry.content : JSON.stringify(entry.content, null, 2));
    } else if (entry.type === 'label') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('label', 'default'));
        appendText(body, `${entry.targetId || 'null'} → ${entry.label || '(none)'}`);
    } else if (entry.type === 'session_info') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('session-info', 'default'));
        appendText(body, entry.name || '');
    } else if (entry.type === 'leaf') {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge('leaf', 'default'));
        appendText(body, `target: ${entry.targetId || 'null'}`);
    } else {
        el.classList.add('entry--meta');
        meta.appendChild(createBadge((entry as {type: string}).type || 'unknown', 'default'));
        appendCodeBlock(body, 'entry', entry);
    }
    const idSpan = document.createElement('span');
    idSpan.className = 'entry-id';
    idSpan.title = entry.id || '';
    idSpan.textContent = entry.id ? entry.id.slice(0, 8) : '';

    const jsonBtn = document.createElement('button');
    jsonBtn.type = 'button';
    jsonBtn.className = 'json-toggle';
    jsonBtn.textContent = 'JSON';

    const jsonView = document.createElement('pre');
    jsonView.className = 'entry-json';
    jsonView.style.display = 'none';
    try {
        jsonView.textContent = JSON.stringify(entry, null, 2);
    } catch {
        jsonView.textContent = String(entry);
    }
    jsonBtn.addEventListener('click', () => {
        const hidden = jsonView.style.display === 'none' || !jsonView.style.display;
        jsonView.style.display = hidden ? 'block' : 'none';
        jsonBtn.classList.toggle('active', hidden);
        jsonBtn.textContent = hidden ? '收起' : 'JSON';
    });

    header.appendChild(meta);
    header.appendChild(ts);
    if (entry.type === 'message') {
        appendAssistantUsage(header, entry.message);
    }
    header.appendChild(jsonBtn);
    header.appendChild(idSpan);
    el.appendChild(header);
    body.appendChild(jsonView);
    el.appendChild(body);
    return el;
}

function findFinalAssistants (entries: SessionEntry[]): Set<SessionEntry> {
    const finals = new Set<SessionEntry>();
    for (let i = entries.length - 1; i >= 0; i--) {
        const entry = entries[i];
        if (entry.type !== 'message') continue;
        if (entry.message.role === 'assistant') {
            finals.add(entry);
            continue;
        }
        break;
    }
    return finals;
}

function attachTurnToggle (entryEl: HTMLElement, toggle: HTMLButtonElement): void {
    const header = entryEl.querySelector<HTMLElement>(':scope > .entry-header');
    if (!header) return;
    header.insertBefore(toggle, header.querySelector('.json-toggle'));
}

/** 创建一个回合：user message 始终可见，收起时保留全部最终 assistant 消息 */
export function createTurnElement (group: TurnGroup, entryIndexes: Map<SessionEntry, number>): HTMLElement {
    const turn = document.createElement('section');
    turn.className = 'turn';

    const finalAssistants = findFinalAssistants(group.entries);
    const entriesEl = document.createElement('div');
    entriesEl.className = 'turn-entries';

    let toggleHost: HTMLElement | null = null;
    let fallbackHost: HTMLElement | null = null;

    group.entries.forEach(entry => {
        const el = createEntryElement(entry, entryIndexes.get(entry) ?? 0);
        el.classList.add('turn-entry');
        if (isUserEntry(entry)) el.classList.add('turn-entry--user');
        if (finalAssistants.has(entry)) el.classList.add('turn-entry--final');
        if (entry === group.trigger) toggleHost = el;
        if (!fallbackHost && (isUserEntry(entry) || finalAssistants.has(entry))) fallbackHost = el;
        entriesEl.appendChild(el);
    });

    const hiddenCount = group.entries
        .filter(entry => !isUserEntry(entry) && !finalAssistants.has(entry)).length;
    const visibleCount = group.entries.length - hiddenCount;
    if (group.hasAgentOutput && hiddenCount > 0 && visibleCount > 0) {
        turn.classList.add('turn--collapsed');
        const expandText = `展开 ${hiddenCount} 条`;
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'turn-toggle';
        toggle.textContent = expandText;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', () => {
            const collapsed = turn.classList.toggle('turn--collapsed');
            toggle.textContent = collapsed ? expandText : '收起';
            toggle.setAttribute('aria-expanded', String(!collapsed));
        });
        const host = toggleHost ?? fallbackHost ?? entriesEl.firstElementChild;
        if (host instanceof HTMLElement) attachTurnToggle(host, toggle);
    }

    turn.appendChild(entriesEl);
    return turn;
}

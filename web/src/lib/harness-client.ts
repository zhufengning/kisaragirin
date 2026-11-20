import {createTurnElement, groupEntries} from './harness-entry';
import type {SessionEntry} from '@earendil-works/pi-coding-agent';

const PAGE_SIZE = 20;

function requireElement<T extends HTMLElement> (id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`element #${id} not found`);
    return el as T;
}

function readGroupId (): number {
    const root = document.querySelector<HTMLElement>('.harness-page');
    const groupId = Number(root?.dataset.groupId ?? '0');
    if (!groupId) throw new Error('group id not found');
    return groupId;
}

function totalPagesFor (groups: number): number {
    return Math.max(1, Math.ceil(groups / PAGE_SIZE));
}

/** 页码窗口：当前页附近若干页，首尾页固定可见 */
function pageNumbers (current: number, total: number): Array<number | null> {
    const pages: Array<number | null> = [];
    const windowStart = Math.max(0, current - 2);
    const windowEnd = Math.min(total - 1, current + 2);

    if (windowStart > 0) {
        pages.push(0);
        if (windowStart > 1) pages.push(null);
    }
    for (let p = windowStart; p <= windowEnd; p++) pages.push(p);
    if (windowEnd < total - 1) {
        if (windowEnd < total - 2) pages.push(null);
        pages.push(total - 1);
    }
    return pages;
}

/** Harness 日志页客户端入口：轮次渲染与分页 */
export function initHarnessPage (): void {
    const groupId = readGroupId();

    const container = requireElement('entries-container');
    const loading = requireElement('loading');
    const errorEl = requireElement('error');
    const refreshBtn = requireElement<HTMLButtonElement>('refresh-btn');
    const entryCountEl = requireElement('entry-count');
    const paginationEl = requireElement('pagination');

    let currentEntries: SessionEntry[] = [];
    let currentPage = 0;

    function renderPagination (totalPages: number): void {
        paginationEl.innerHTML = '';
        if (totalPages <= 1) {
            paginationEl.style.display = 'none';
            return;
        }
        paginationEl.style.display = 'flex';

        const goTo = (page: number): void => {
            if (page === currentPage) return;
            currentPage = page;
            renderEntries(currentEntries);
        };

        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'page-btn page-btn--nav';
        prevBtn.textContent = '上一页';
        prevBtn.disabled = currentPage === 0;
        prevBtn.addEventListener('click', () => goTo(currentPage - 1));
        paginationEl.appendChild(prevBtn);

        for (const page of pageNumbers(currentPage, totalPages)) {
            if (page === null) {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'page-ellipsis';
                ellipsis.textContent = '…';
                paginationEl.appendChild(ellipsis);
                continue;
            }
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'page-btn';
            btn.textContent = String(page + 1);
            if (page === currentPage) {
                btn.classList.add('active');
                btn.setAttribute('aria-current', 'page');
            }
            btn.addEventListener('click', () => goTo(page));
            paginationEl.appendChild(btn);
        }

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'page-btn page-btn--nav';
        nextBtn.textContent = '下一页';
        nextBtn.disabled = currentPage >= totalPages - 1;
        nextBtn.addEventListener('click', () => goTo(currentPage + 1));
        paginationEl.appendChild(nextBtn);
    }

    function renderEntries (entries: SessionEntry[]): void {
        currentEntries = entries;
        container.innerHTML = '';

        const groups = groupEntries(entries);
        const displayCount = groups.reduce((sum, group) => sum + group.entries.length, 0);
        const turnCount = groups.filter(group => group.hasAgentOutput).length;
        entryCountEl.textContent = `${turnCount} 轮 / ${displayCount} 条`;

        if (groups.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'empty';
            empty.textContent = '暂无会话条目';
            container.appendChild(empty);
            container.style.display = 'block';
            paginationEl.style.display = 'none';
            return;
        }

        const totalPages = totalPagesFor(groups.length);
        if (currentPage > totalPages - 1) currentPage = totalPages - 1;
        if (currentPage < 0) currentPage = 0;

        const start = currentPage * PAGE_SIZE;
        const pageGroups = groups.slice(start, start + PAGE_SIZE);

        const entryIndexes = new Map<SessionEntry, number>();
        let displayIndex = 0;
        for (const group of groups) {
            for (const entry of group.entries) entryIndexes.set(entry, displayIndex++);
        }

        for (const group of pageGroups) {
            container.appendChild(createTurnElement(group, entryIndexes));
        }
        container.style.display = 'block';
        renderPagination(totalPages);
    }

    async function loadEntries (): Promise<void> {
        loading.style.display = 'block';
        errorEl.style.display = 'none';
        container.style.display = 'none';
        paginationEl.style.display = 'none';
        entryCountEl.textContent = '';

        try {
            const res = await fetch(`/api/harness?groupId=${groupId}`);
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || `HTTP ${res.status}`);
            }
            if (!Array.isArray(data.entries)) {
                throw new Error('返回数据格式不正确');
            }
            const entries = data.entries as SessionEntry[];
            currentPage = totalPagesFor(groupEntries(entries).length) - 1;
            renderEntries(entries);
        } catch (err) {
            errorEl.textContent = `加载失败：${(err as Error).message}`;
            errorEl.style.display = 'block';
        } finally {
            loading.style.display = 'none';
        }
    }

    refreshBtn.addEventListener('click', () => void loadEntries());

    void loadEntries();
}

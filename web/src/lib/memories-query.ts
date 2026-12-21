import {config} from '@/config';
import type {GraphitiEdge, GraphitiNode} from '~/util/graphiti-client';
import {formatGroupOptionLabel} from './group-display';

export const MEMORIES_PAGE_SIZE = 20;
export const GRAPH_EDGE_LIMIT_DEFAULT = 200;
export const GRAPH_EDGE_LIMIT_MIN = 1;
export const GRAPH_EDGE_LIMIT_PRESETS = [100, 200, 500] as const;

export function parseGraphEdgeLimit (raw: string | null): number {
    if (!raw) return GRAPH_EDGE_LIMIT_DEFAULT;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < GRAPH_EDGE_LIMIT_MIN) {
        return GRAPH_EDGE_LIMIT_DEFAULT;
    }
    return parsed;
}

export interface MemoriesGroupOption {
    value: string;
    label: string;
}

export interface MemoriesPageParams {
    allGroups: MemoriesGroupOption[];
    defaultGroupId: string;
    groupId: string;
    searchQuery: string;
    mode: 'idle' | 'search' | 'list';
    searchType: 'fact' | 'entity';
    view: 'list' | 'graph';
    graphEdgeLimit: number;
    currentPage: number;
}

export interface MemoriesEdgesResult {
    edges: GraphitiEdge[];
    totalCount: number;
    totalPages: number;
    error: string;
}

export interface MemoriesEntitiesResult {
    nodes: GraphitiNode[];
    error: string;
}

export function parseMemoriesParams (url: URL): MemoriesPageParams {
    const allGroups = config.input.group_whitelist.map(id => ({
        value: `group-${id}`,
        label: formatGroupOptionLabel(id)
    }));
    const defaultGroupId = allGroups[0]?.value || '';

    const searchQuery = url.searchParams.get('search')?.trim() || '';
    const groupId = url.searchParams.get('group_id')?.trim() || defaultGroupId;
    const listParam = url.searchParams.get('list');
    const actionParam = url.searchParams.get('action');
    const view = url.searchParams.get('view') === 'graph' ? 'graph' : 'list';
    const searchType = url.searchParams.get('type') === 'entity' ? 'entity' : 'fact';
    const graphEdgeLimit = parseGraphEdgeLimit(url.searchParams.get('limit'));
    const currentPage = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));

    let mode: 'idle' | 'search' | 'list' = 'idle';
    if (searchQuery) {
        mode = 'search';
    } else if (listParam === '1' || actionParam === 'list') {
        mode = 'list';
    }

    return {allGroups, defaultGroupId, groupId, searchQuery, mode, searchType, view, graphEdgeLimit, currentPage};
}

export async function loadMemoriesEntities (
    searchQuery: string,
    groupId: string
): Promise<MemoriesEntitiesResult> {
    const result: MemoriesEntitiesResult = {nodes: [], error: ''};
    try {
        const graphiti = globalThis.__graphiti__;
        if (!graphiti || !graphiti.isReady) {
            result.error = 'Graphiti not initialized';
        } else {
            result.nodes = (await graphiti.searchNodes(searchQuery, groupId, MEMORIES_PAGE_SIZE)).nodes;
        }
    } catch (e: unknown) {
        console.error('[Graphiti Page] Entity search error:', e);
        result.error = e instanceof Error ? e.message : String(e);
    }
    return result;
}

export async function loadMemoriesEdges (
    mode: 'idle' | 'search' | 'list',
    searchQuery: string,
    groupId: string,
    currentPage: number
): Promise<MemoriesEdgesResult> {
    const result: MemoriesEdgesResult = {edges: [], totalCount: 0, totalPages: 1, error: ''};
    if (mode === 'idle') return result;

    try {
        const graphiti = globalThis.__graphiti__;
        if (!graphiti || !graphiti.isReady) {
            result.error = 'Graphiti not initialized';
        } else if (mode === 'search') {
            const searchResult = await graphiti.search(searchQuery, groupId, MEMORIES_PAGE_SIZE);
            result.edges = searchResult.results;
            result.totalCount = searchResult.count;
        } else {
            const offset = (currentPage - 1) * MEMORIES_PAGE_SIZE;
            const listResult = await graphiti.getEdges(groupId, MEMORIES_PAGE_SIZE, offset);
            result.edges = listResult.edges;
            result.totalCount = listResult.total;
            result.totalPages = Math.max(1, Math.ceil(listResult.total / MEMORIES_PAGE_SIZE));
        }
    } catch (e: unknown) {
        console.error('[Graphiti Page] Error:', e);
        result.error = e instanceof Error ? e.message : String(e);
    }

    return result;
}

export function buildMemoriesPageUrl (url: URL, page: number): string {
    const target = new URL(url);
    target.searchParams.set('page', String(page));
    target.searchParams.set('list', '1');
    return target.pathname + target.search;
}

export function buildMemoriesViewSwitchUrl (url: URL, targetView: 'list' | 'graph'): string {
    const target = new URL(url);
    if (targetView === 'graph') {
        target.searchParams.set('view', 'graph');
        target.searchParams.delete('page');
        target.searchParams.delete('list');
        target.searchParams.delete('search');
        target.searchParams.delete('type');
    } else {
        target.searchParams.delete('view');
        target.searchParams.delete('limit');
    }
    return target.pathname + target.search;
}

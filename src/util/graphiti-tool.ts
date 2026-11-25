import {Type} from 'typebox';
import {defineTool, type ToolDefinition} from '@earendil-works/pi-coding-agent';
import type {GraphitiClient} from './graphiti-client';
import {Logger} from '@lib/util/logger';
import {prompts} from '~/prompts';

export function createGraphitiTools (client: GraphitiClient, _logLevel: string, groupId: number): ToolDefinition[] {
    const logger = new Logger();
    const groupName = `group-${groupId}`;
    const factParameterDescriptions = prompts.searchFactToolParameterDescriptions();
    const entityParameterDescriptions = prompts.searchEntityToolParameterDescriptions();

    const searchFactSchema = Type.Object({
        query: Type.String({description: factParameterDescriptions.query})
    });

    const searchFactTool = defineTool({
        name: 'search_fact',
        label: '搜索事实',
        description: prompts.searchFactToolDescription(),
        parameters: searchFactSchema,
        async execute (_toolCallId, params) {
            try {
                logger.debug(`[Graphiti] search_fact query="${params.query}" group=${groupName}`);
                const results = await client.search(params.query, groupName, 10);
                const factLines = results.results.map(result => {
                    const timeInfo = result.valid_at ? ` (${result.valid_at.split('T')[0]})` : '';
                    return `- ${result.fact}${timeInfo}`;
                });
                logger.debug(`[Graphiti] search_fact found ${results.count} facts`);
                return {
                    content: [{
                        type: 'text',
                        text: factLines.length > 0 ?
                            factLines.join('\n') :
                            prompts.searchFactEmpty()
                    }],
                    details: {count: results.count}
                };
            } catch (e) {
                logger.error('[Graphiti] search_fact error:', e);
                return {
                    content: [{
                        type: 'text',
                        text: prompts.searchFactFailed(e instanceof Error ? e.message : String(e))
                    }],
                    details: {count: 0},
                    isError: true
                };
            }
        }
    });

    const searchEntitySchema = Type.Object({
        query: Type.String({description: entityParameterDescriptions.query})
    });

    const searchEntityTool = defineTool({
        name: 'search_entity',
        label: '搜索实体',
        description: prompts.searchEntityToolDescription(),
        parameters: searchEntitySchema,
        async execute (_toolCallId, params) {
            try {
                logger.debug(`[Graphiti] search_entity query="${params.query}" group=${groupName}`);
                const results = await client.searchNodes(params.query, groupName, 10);
                const entityLines = results.nodes.map(node => (node.summary ?
                    `- ${node.name}：${node.summary}` :
                    `- ${node.name}`));
                logger.debug(`[Graphiti] search_entity found ${results.count} entities`);
                return {
                    content: [{
                        type: 'text',
                        text: entityLines.length > 0 ?
                            entityLines.join('\n') :
                            prompts.searchEntityEmpty()
                    }],
                    details: {count: results.count}
                };
            } catch (e) {
                logger.error('[Graphiti] search_entity error:', e);
                return {
                    content: [{
                        type: 'text',
                        text: prompts.searchEntityFailed(e instanceof Error ? e.message : String(e))
                    }],
                    details: {count: 0},
                    isError: true
                };
            }
        }
    });

    return [searchFactTool, searchEntityTool];
}

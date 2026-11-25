import test from 'node:test';
import assert from 'node:assert/strict';
import {runScenario} from '../runner/scenario-runner';
import {atSegment, nowSeconds, textSegment} from '../runner/messages';
import type {ModelResponseRule, ReplyToolParams} from '../fakes/openai-completions-server';

interface ReplyToolDeclaration {
    type: string;
    function?: {
        name: string;
        strict?: boolean;
        parameters?: {
            required?: string[];
            properties?: Record<string, unknown>;
        };
    };
}

function replyRule (params: ReplyToolParams): ModelResponseRule {
    return {action: {type: 'replyTool', params}};
}

function toolRule (name: string, args: unknown): ModelResponseRule {
    return {action: {type: 'toolCall', name, arguments: args}};
}

function nullTextReply (): ReplyToolParams {
    return {
        messages: [{ref: null, text: '收到', image_id: null, not_sticker: null}],
        requires_deep_research: false,
        deep_research_topic: null
    };
}

test('reply工具使用nullable strict schema，null表示未设置', {timeout: 120000}, async () => {
    await runScenario({
        name: 'reply-schema-null',
        groups: [1001],
        channels: {
            primary: [replyRule(nullTextReply())]
        }
    }, async env => {
        env.oneBot.emitGroupMessage({
            groupId: 1001,
            messageId: 9000,
            segments: [atSegment(10000), textSegment('测试')],
            time: nowSeconds()
        });

        await env.oneBot.waitForGroupSendCount(1001, 1);

        const tools = env.openAI.requests[0].body.tools as ReplyToolDeclaration[];
        const reply = tools.find(tool => tool.function?.name === 'reply');
        assert.ok(reply?.function, '请求应包含reply工具');
        assert.equal(reply.function.strict, true);

        const parameters = reply.function.parameters;
        assert.ok(parameters?.required?.includes('deep_research_topic'));
        const parametersJson = JSON.stringify(parameters);
        assert.match(parametersJson, /"type":"null"/);
        assert.match(parametersJson, /"required":\["ref","text","image_id","not_sticker"\]/);
        assert.match(parametersJson, /"additionalProperties":false/);

        const system = env.openAI.requests[0].body.messages
            .find(message => message.role === 'system');
        const systemContent = typeof system?.content === 'string' ? system.content : '';
        assert.match(systemContent, /"type": "null"/);

        const sent = env.oneBot.sentMessagesFor(1001);
        assert.equal(sent.length, 1);
        assert.deepEqual(sent[0].message, [
            {type: 'reply', data: {id: 9000}},
            {type: 'text', data: {text: '收到'}}
        ]);
    });
});

test('reply的零值与空字符串被schema拒绝，模型用null修正后发送', {timeout: 120000}, async () => {
    await runScenario({
        name: 'reply-schema-invalid-values',
        groups: [1001],
        channels: {
            primary: [
                replyRule({
                    messages: [{ref: 0, text: '收到', image_id: 0, not_sticker: false}],
                    requires_deep_research: false,
                    deep_research_topic: ''
                }),
                replyRule(nullTextReply())
            ]
        }
    }, async env => {
        env.oneBot.emitGroupMessage({
            groupId: 1001,
            messageId: 9000,
            segments: [atSegment(10000), textSegment('测试')],
            time: nowSeconds()
        });

        await env.openAI.waitForRequestCount(2);
        await env.oneBot.waitForGroupSendCount(1001, 1);

        assert.match(env.openAI.requests[1].serialized, /image_id 必须是大于 0 的整数/);
        assert.match(env.openAI.requests[1].serialized, /ref 必须是大于 0 的整数/);
        assert.match(env.openAI.requests[1].serialized, /deep_research_topic 是空字符串/);

        const sent = env.oneBot.sentMessagesFor(1001);
        assert.equal(sent.length, 1);
        assert.deepEqual(sent[0].message, [
            {type: 'reply', data: {id: 9000}},
            {type: 'text', data: {text: '收到'}}
        ]);
    });
});

test('set_group_ban的user_id零值被拒绝，null与user_name可完成禁言', {timeout: 120000}, async () => {
    await runScenario({
        name: 'admin-tools-nullable-id',
        groups: [1001],
        botRole: 'admin',
        channels: {
            primary: [
                toolRule('set_group_ban', {user_id: 0, user_name: '群友乙', duration: 60}),
                toolRule('set_group_ban', {user_id: null, user_name: '群友乙', duration: 60}),
                replyRule({
                    messages: [{text: '已处理'}],
                    requires_deep_research: false
                })
            ]
        }
    }, async env => {
        env.oneBot.emitGroupMessage({
            groupId: 1001,
            segments: [atSegment(10000), textSegment('禁言他')],
            time: nowSeconds()
        });

        await env.openAI.waitForRequestCount(3);
        await env.oneBot.waitForGroupSendCount(1001, 1);

        assert.match(env.openAI.requests[1].serialized, /user_id 必须是大于 0 的整数/);

        const bans = env.oneBot.apiCallsFor('set_group_ban');
        assert.equal(bans.length, 1);
        assert.deepEqual(bans[0].params, {group_id: 1001, user_id: 1002, duration: 60});
    });
});

test('端点为不支持strict时reply使用普通nullable schema并正常发送', {timeout: 120000}, async () => {
    await runScenario({
        name: 'reply-schema-no-strict',
        groups: [1001],
        supportsStrictMode: false,
        channels: {
            primary: [replyRule(nullTextReply())]
        }
    }, async env => {
        env.oneBot.emitGroupMessage({
            groupId: 1001,
            messageId: 9000,
            segments: [atSegment(10000), textSegment('测试')],
            time: nowSeconds()
        });

        await env.oneBot.waitForGroupSendCount(1001, 1);

        const tools = env.openAI.requests[0].body.tools as ReplyToolDeclaration[];
        const reply = tools.find(tool => tool.function?.name === 'reply');
        assert.ok(reply?.function, '请求应包含reply工具');
        assert.notEqual(reply.function.strict, true);
        assert.ok(!reply.function.parameters?.required?.includes('deep_research_topic'));

        const sent = env.oneBot.sentMessagesFor(1001);
        assert.equal(sent.length, 1);
        assert.deepEqual(sent[0].message, [
            {type: 'reply', data: {id: 9000}},
            {type: 'text', data: {text: '收到'}}
        ]);
    });
});

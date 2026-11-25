import {join} from 'node:path';
import {InputConfig, type AppConfig} from './src/config';
import type {Model, Api} from '@earendil-works/pi-ai';

const anthropicCompatBase = {
    api: 'anthropic-messages' as const,
    reasoning: false,
    input: ['text', 'image'] as ('text' | 'image')[],
    cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
    contextWindow: 128000,
    maxTokens: 8192
};

const MINIMAX_KEY = '';

const minimaxM3Model = {
    model: {
        id: 'MiniMax-M3',
        name: 'MiniMax M3',
        provider: 'minimax',
        baseUrl: 'https://api.minimaxi.com/anthropic',
        ...anthropicCompatBase
    } satisfies Model<Api>,
    apiKey: MINIMAX_KEY
};

export const config: AppConfig = {
    onebot: {
        host: '127.0.0.1',
        port: 6102,
        access_token: '',
        mode: 'ws'
    },
    log: {
        level: 'debug',
        file: 'data/app.log'
    },
    input: {
        ...new InputConfig(),
        group_whitelist: [],
        bot_name: '',
        bot_persona: '',
        /** 覆盖 src/prompts.ts 中 `Prompts` 类的默认 prompt（rules、deepResearchSystem 等）。未覆盖的成员使用 prompts.ts 中的通用默认值 */
        prompts: {
            // rules: `1. 认清自己的身份：你是群聊机器人，不是人类。\n2. 回复应简洁、自然，直接讨论话题本身。`,
            // deepResearchSystem: `你是一个研究助手。请对用户给出的主题进行研究，提供准确、有条理的分析报告。`,
        },
        /** 按群号配置的群名称备注，webui 在群名旁以小字号显示群号；未配置的群只显示群号 */
        group_names: {
            // 123456789: '技术交流群',
        },
        /** 按群号配置的专属提示词，注入在 system prompt 人设之后 */
        group_custom_prompts: {
            // 123456789: '本群是技术讨论群，请以技术讨论为主，减少闲聊。\n当群友讨论CTF题目时，可以使用深度研究帮助搜索writeup。',
        },
        /** 按群号配置 crontab-like 定时任务，cron 支持 5/6/7 字段和 timezone */
        scheduled_tasks: {
            // 123456789: [
            //     {
            //         name: 'daily-news',
            //         cron: '0 9 * * *',
            //         timezone: 'Asia/Shanghai',
            //         prompt: '请结合最近群聊，发起一个今日安全新闻简评。',
            //         deep_research_topic: '今日网络安全重要新闻',
            //     },
            // ],
        },
        /** 是否将每次回复的 prompt 与模型输出保存到 data/debug/，默认 false */
        debug_dump_prompt: false
        /**
         * 发送给 vision 模型的图片处理参数：
         * vision_max_size_bytes：压缩后的字节上限（默认6MB）
         * vision_max_frames：动图最多抽取的帧数（默认5）
         * vision_initial_quality：动图抽帧与长边缩放时使用的 jpeg 质量（默认80）
         * vision_max_long_edge：长边像素上限（默认0，表示不限制）
         * vision_max_total_pixels：总像素上限（默认0，表示不限制）
         */
        // vision_max_size_bytes: 6 * 1024 * 1024,
        // vision_max_frames: 5,
        // vision_initial_quality: 80,
        // vision_max_long_edge: 2048,
        // vision_max_total_pixels: 4 * 1024 * 1024,
        /** 图片描述 Agent 的思考级别（off / minimal / low / medium / high / xhigh / max），默认 off；端点不接受关闭思考时设为 minimal 等级别 */
        // vision_thinking_level: 'minimal',
        /** 每日04:00压缩群总体记忆；上下文占用达到该比例时也会压缩并更换会话，0表示禁用比例触发，默认0.8 */
        // compact_context_ratio: 0.8,
        /** 群总体记忆的最大字符数，超出后要求模型缩减，默认3000 */
        // compact_max_chars: 3000,
        /** 表情包收藏数量上限，默认50 */
        // sticker_max_count: 50,
        /** 每个任务内允许的最大深度研究次数（研究轮可链式再次请求研究），默认 3 */
        // max_deep_research_rounds: 3,
        /**
         * 闲时触发前检查最近 silence_recent_window 条消息：
         * 其中 bot 消息数达到 silence_recent_bot_threshold 时，闲时等待时间按 silence_recent_bot_multiplier 倍延长。
         * 每次有新消息都会重新计算等待时间。
         * window 或 threshold 为 0（默认）表示禁用该检查
         */
        // silence_recent_window: 10,
        // silence_recent_bot_threshold: 3,
        // silence_recent_bot_multiplier: 2,
    },
    web: {
        host: '0.0.0.0',
        port: 8080,
        username: 'admin',
        password: ''
    },
    ai: {
        models: {
            'minimax-m3': minimaxM3Model,
            'agent_harness': minimaxM3Model,
            'hermes': {
                model: {
                    id: 'sec-bot',
                    name: 'Hermes Sec-Bot',
                    provider: 'openai',
                    baseUrl: 'http://127.0.0.1:8642/v1',
                    api: 'openai-completions' as const,
                    reasoning: false,
                    input: ['text', 'image'] as ('text' | 'image')[],
                    cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
                    contextWindow: 128000,
                    maxTokens: 8192
                } satisfies Model<Api>,
                apiKey: ''
            }
        },
        assignments: {
            vision: 'minimax-m3',
            // 简单字符串用法（直接指定模型）
            agent_harness: 'minimax-m3',
            // 元组用法：API 错误时按数组顺序回退到下一个模型
            // agent_harness: ['minimax-m3', 'hermes'],
            // 时段调度用法示例（按时段选择不同模型，支持跨日）
            // agent_harness: {
            //     slots: [
            //         {start: '12:00', end: '14:00', model: ['minimax-m3', 'hermes']},  // slot 也支持元组回退
            //         {start: '18:00', end: '09:00', model: 'minimax-m3'},  // 跨日：18:00 ~ 次日 09:00
            //     ],
            //     default: ['hermes', 'minimax-m3']  // default 也支持元组回退
            // },
            // 深度研究有两种执行方式：
            // 1) 字符串：ai.models 中的模型 key，通过 LLM 兼容接口直接发起单次研究
            // deep_research: 'hermes',
            // 2) 对象：pi rpc 子进程，pi 使用自己的模型配置与工具（网络检索等）
            deep_research: {
                // pi CLI 命令，默认 pi
                // command: 'pi',
                // 追加在 `--mode rpc` 之后的参数，默认 ['--no-session']
                // args: ['--no-session'],
                // 子进程环境变量，覆盖 process.env 中的同名变量
                env: {
                    // pi 的配置目录（models.json / auth.json / settings.json）
                    PI_CODING_AGENT_DIR: join(process.cwd(), '.pi_dir/agent')
                },
                // 子进程工作目录，默认当前工作目录
                cwd: join(process.cwd(), '.pi_dir/workspace'),
                // 单次研究从提交到完成的超时时间（毫秒），默认 1800000
                // timeout_ms: 1800000
            },
            memory_keyword: 'minimax-m3'
        },
        /** 记忆关键词生成模型配置 */
        memoryKeyword: {
            // 仅对 openai-completions 协议生效：模型/端点默认开启深度思考时设为 true，调用时注入 thinking=disabled
            disable_thinking: false,
            // 仅对 openai-responses 协议生效：设置后注入 reasoning.effort，可选 none / minimal / low / medium / high / xhigh / max；不设置则不注入
            // reasoning_effort: 'minimal',
            // 调用时是否请求 JSON 输出格式；端点不支持时设为 false，返回内容改用 jsonrepair 修复
            response_format: true,
            // 是否启用自动检索中的实体搜索（search_nodes）；启用后「--- 记忆自动检索 ---」按「事实」与「相关实体」两节注入。该开关只影响自动检索，search_entity 工具始终可用
            enable_entity_search: false
        },
        graphiti: {
            debug_dump_rpc: false,
            neo4j_uri: 'bolt://127.0.0.1:7687',
            neo4j_user: 'neo4j',
            neo4j_password: 'password',
            llm: {
                api_key: MINIMAX_KEY,
                model: 'MiniMax-M3',
                base_url: 'https://api.minimaxi.com/anthropic/v1',
                // 所用模型/端点默认开启深度思考时设为 true，注入 thinking=disabled
                disable_thinking: false,
                // 附加到 LLM 请求的头部；值为 null 表示删除 SDK 默认头部（如 X-Stainless-*）
                headers: {},
                // 结构化输出方式，默认 json_schema；端点按严格模式校验 schema 时用 json_object，完全不支持 response_format 时用 none
                structured_output_mode: 'json_schema'
            },
            embedder: {
                api_key: '',
                model: 'Qwen/Qwen3-Embedding-8B',
                dimension: 2560,
                base_url: 'https://api.siliconflow.cn/v1'
            },
            reranker: {
                api_key: '',
                model: 'Qwen/Qwen3-Reranker-8B',
                base_url: 'https://api.siliconflow.cn/v1'
            }
        }
    }
};

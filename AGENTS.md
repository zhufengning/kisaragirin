# Kisaragirin OneBot

基于OneBot V11(Philia)的QQ机器人

已实现的功能：
- 群消息采集（按群串行入库：每群一条 promise 链，保证数据库自增 id 与消息真实到达顺序一致，避免图片下载等入库前 await 造成乱序）
- 消息与图片浏览
- 图片唯一标识与追问（消息文本以 `[image#ID: 描述]` 展示图片，模型可用 `ask_image` 工具按图片 id 向 vision 模型追问细节）
- 图片发送（`reply` 工具的每条消息可用图片 id 发送已有图片）与工具调用校验（文字与图片不能同时出现在一条消息、未请求深度研究时不得包含非空主题；可选字段不使用传 null，`ref`/`image_id` 为 0 或 `text`/`deep_research_topic` 为空字符串会被拒绝；校验失败返回提示且不发送）
- 表情包收藏（`add_sticker` / `remove_sticker`，所有群共享同一个库，数量上限可配置；收藏列表含每张图片的描述，在每次压缩后注入会话头部）
- 群管理（`set_group_ban` / `delete_msg`，用 `get_group_member_info` 查询 bot 自己的平台角色，为 `admin` 或 `owner` 时才注册；禁言目标可用 OneBot 用户ID 或群名片/昵称指定，另一个字段传 null）
- @触发回复（支持merge_window合并）
- 闲时触发回复（沉默定时器 + 概率抽卡）
- 按群定时任务触发（crontab-like，支持触发前预研究）
- 多轮回复（回合链：消息轮 + 可链式的深度研究轮，轮数上限可配置；模型可返回空消息数组主动选择不回复）
- AgentSession tool loop（`reply` 工具结束对话，支持消息数组与可选引用，`search_fact` / `search_entity` 可在 loop 中多次调用）
- 群总体记忆压缩（每日04:00、上下文比例或手动触发；更新数据库后更换 session 并在顶部插入总体记忆）
- 特殊消息类型（前情提要、系统消息）
- KV Store（持久化群元数据）
- 按群专属提示词（在 system prompt 人设之后注入群专属指令）
- Web面板：AgentSession 会话日志查看（只读，按群过滤，新在前排序 + 前端分页，错误/中止消息高亮，支持条目 JSON 原文切换）

## 包管理

pnpm

## 工具链

- ESLint 10 使用 flat 配置（根目录 `eslint.config.mjs`），格式规则在 `@stylistic/eslint-plugin`，`lint` 与 `web:lint` 不再使用 `--ext`
- TypeScript 双安装：`tsc` 为 TypeScript 7（`@typescript/native` 别名），`typescript` 依赖经别名指向 `@typescript/typescript6`，供 typescript-eslint 使用；`web/` 单独安装 TypeScript 7.1 RC 与 `@astrojs/ts-content-mapper`，`web:check` 为 `astro sync` + `tsc --noEmit --runExternalCode`（`web/tsconfig.json` 的 `contentMappers` 负责 `.astro`），不再使用 `astro check`
- Astro 7 的 `compressHTML` 显式设为 `true`，保持 Astro 6 的 HTML 空白处理行为
- 工具参数 schema 使用 `typebox`（与 `@earendil-works/pi-coding-agent` 内置版本一致），`pi-ai` 根入口不再导出 TypeBox

## 约束

- 遵循指令，而不是越俎代庖。对非{代码、文档}的文件的修改必须提前请示。git等会对文件产生影响的程序、命令必须提前请示。
- 优先使用成熟的库，避免造轮子。允许重构来保证代码始终为最优结构。
- `src/prompts.ts` 统一管理所有 LLM prompt（`Prompts` 类，带默认值，可被 `input.prompts` 覆盖），禁止在业务代码中硬编码 prompt
- 打日志必须用`lib/utl/logger.ts`
- `lib/` 是上游 SDK，不写业务逻辑
- 添加或修改功能、调整架构后需要更新README.md和AGENTS.md。
- 修复bug时，如果没有影响行为和架构，则不需要更新README.md和AGENTS.md。
- 新增功能时添加对应测试，修改功能时同时修改受影响的测试，修复bug时添加对应回归测试。
- 完成修改后，bot部分的修改运行以下pnpm任务：type:check, lint，webui部分非修改运行web:check, web:lint, web:build，集成测试改动运行test:integration。所有warning、hint视同error处理。
- pi ai和pi agent的文档和源码保存在~/repos/their/pi
- 其余库可通过context7查询文档
- 对于任何库，先阅读相关文档，再写代码
- 优先阅读文档，无法找到答案的，再阅读源代码
- 不到万不得已，禁止从node_modules中读取这些经过编译、压缩的代码。在此之前求助于文档，而不是你的记忆和想象
- 未经允许严禁私自运行服务和测试，禁止运行任何package.json中未定义的编译、打包、测试、类型检查指令.运行时必须通过pnpm运行，禁止手动编写命令。
- 用户要求编辑配置文件，而没有要求编辑实例时，严禁对example做出任何修改。

## 架构设计

### 模块划分

```
src/
      index.ts              -- 入口：读取生产配置并调用 `createApplication(...).start()`，安装信号处理
      app.ts                -- 应用组合入口：`createApplication(options)` 创建 bot、db、desc queue、reply manager、定时任务、Graphiti 与 web panel，提供 `start()` / `ready()` / `stop()`
      config.ts             -- 根目录 TS 配置，使用 `@earendil-works/pi-coding-agent` 的 `ModelRuntime` 与 `@earendil-works/pi-ai` 的 `Model<Api>` 类型定义模型
      message-format.ts     -- OneBot 消息 ↔ 存储格式转换 + 渲染
      db/
        schema.ts           -- Drizzle SQLite 表定义（messages / images / kv_store）
        index.ts            -- Database 连接工厂 + KV Store 工具 + 迁移逻辑 + 消息批量删除 helper
  util/
    desc-queue.ts       -- 图片描述与追问后台队列（多 Worker 并发，默认可配置 5 个；配置与超时参数由构造函数注入）
    image-store.ts      -- 图片下载 + 本地存储
    image-preprocess.ts -- 图片按大小上限压缩、长边与总像素按上限缩小、动图切帧，帧的mimeType按实际字节格式给出
    agent-retry.ts      -- Agent 调用通用指数退避重试封装
    credential-store.ts -- SDK `InMemoryCredentialStore` 实例与凭据初始化
    models-factory.ts   -- 模型注册与 assignment 解析（不读取生产配置）
    harness-factory.ts  -- `SessionManager` 缓存、活动会话元数据与独立会话文件创建（`data/harness/`）
    reply-tool.ts       -- 回复工具（`reply`），由 AgentSession 调用；校验消息中的文字/图片组合与深度研究主题
    image-tool.ts       -- 图片追问工具（`ask_image`），按图片 id 向 vision 模型提问
    sticker-store.ts    -- 全局表情包收藏列表的 kv_store 读写与图片描述查询
    sticker-tool.ts     -- 表情包收藏与取消收藏工具（`add_sticker` / `remove_sticker`）
    group-admin-tool.ts -- 群管理工具（`set_group_ban` / `delete_msg`），bot 是本群管理员或群主时才注册
    reply-task.ts       -- `ReplyTask` / `ScheduledReplyTask` 任务类型
    turn-marker.ts      -- 消息轮 `turn_start` custom entry 类型与数据
    reply-prompt.ts     -- 回复 system prompt 与 user message 构建
    reply-debug.ts      -- 回复流程的 `data/debug/` 调试导出
    memory-context.ts   -- 记忆关键词生成与 Graphiti 检索（含已注入记忆去重提取）
    deep-research.ts    -- 深度研究执行（模型路径 / pi rpc 路径）+ 开始/结果/结束系统消息写入
    reply-manager.ts    -- 群回复触发管理（@触发、闲时触发、单群FIFO队列、回合链编排）
    reply-sender.ts     -- 回复发送、落库、引用解析与 Graphiti episode 写入
    reply-agent.ts      -- 回复Agent（基于 `AgentSession` 的自动 tool loop）
    pi-rpc-client.ts    -- pi CLI rpc 模式子进程客户端（深度研究）
    scheduled-tasks.ts  -- Croner 定时任务调度，按群触发 ReplyManager
    graphiti-tool.ts    -- Graphiti 记忆工具（search_fact / search_entity），注册为 ToolDefinition 供 reply-agent 调用
    graphiti-client.ts  -- Graphiti Node.js 客户端（通过 stdio JSON-RPC 与 Python 服务通信）
    graphiti-episode.ts -- Graphiti episode 创建辅助（群消息 / bot 回复 / 深度研究结果共用）
  prompts.ts            -- `Prompts` 类：所有 LLM prompt 的统一入口（默认值，可被 `input.prompts` 覆盖）
  web/
    server.ts           -- Node.js HTTP server，加载 Astro handler

web/                  -- Astro 6.4 独立项目（SSR，Node middleware 模式）
  src/
    middleware.ts     -- Basic Auth
    lib/
      db.ts           -- 复用 globalThis.__db__（fallback 自建连接）
      queue.ts        -- 复用 globalThis.__queue__
      format-date.ts       -- 统一的时间展示格式
      messages-query.ts    -- 群消息页服务端数据加载与 URL 构建
      messages-render.ts   -- 群消息页渲染辅助（预览文本、发送者单元格、类型徽标）
      messages-actions.ts  -- 群消息页操作（导入、总体记忆压缩、清空、单条/批量删除）
      messages-detail-modal.ts -- 群消息详情弹窗
      messages-client.ts   -- 群消息页客户端入口
      memories-query.ts    -- 记忆管理页服务端数据加载（事实列表/搜索、实体搜索）与 URL 构建
      memories-graph.ts    -- 记忆实体图谱视图（cytoscape 布局、选中、悬浮提示）
      memories-panel.ts    -- 记忆图谱详情面板渲染
      memories-client.ts   -- 记忆管理页客户端入口
      harness-entry.ts     -- Harness 日志条目渲染、turn_start 轮次分组与模型用量展示
      harness-client.ts    -- Harness 日志页客户端入口（轮次分页）
      group-display.ts     -- 群名称备注读取、浏览器标题与下拉选项格式化（选群下拉框显示「群名称（群号）」，未配置名称时显示「群 群号」）
    components/
      GroupLabel.astro     -- 群名称与小字号群号展示
    styles/
      messages.css     -- 群消息页样式
      memories.css     -- 记忆管理页样式
      harness.css      -- Harness 日志页样式
    layouts/
      Layout.astro    -- 暗色主题全局布局
    pages/
      index.astro     -- 群列表（群名称备注 + 小字号群号）
      group/[id].astro       -- 群消息 CRUD 浏览（分页表格 + 搜索 + 单条/批量删除 + 详情弹窗[带图片的消息同时展示图片描述，含 reply/forward 嵌套图片] + 按日期范围导入历史消息）
      group/[id]/preview.astro -- Prompt 预览（调用 ReplyAgent.buildPreviewPrompt）
      group/[id]/memory.astro  -- 群总体记忆查看、添加、编辑与删除
      group/[id]/harness.astro -- AgentSession 会话日志查看（调用 agent.getBranch，从旧到新排列并按轮次折叠：user message 始终显示，收起时保留全部最终 assistant 回复，默认收起；每条 assistant 消息显示实际模型与 token 用量；分页按轮次进行，默认停在最大页码；错误/中止消息高亮，条目 JSON 原文切换）
      images.astro           -- 图片管理（分页 + 描述搜索 + 描述编辑，固定卡片高度，卡片显示图片 id）
      stickers.astro         -- 表情包收藏管理（添加 / 编辑分类备注 / 删除）
      memories.astro         -- Graphiti 记忆管理（浏览 + 事实语义搜索 + 实体搜索[?type=entity，search_nodes，与 search_entity 工具一致，展示实体名与摘要] + 删除 + 实体图谱可视化：?view=graph 用 cytoscape.js 渲染实体事实网络，支持预设或自定义展示最近事实数量，节点点击查看详情并可展开 1-hop 邻居，边点击查看事实并删除）
      api/
        images/...           -- 图片文件服务 + 描述管理 API
        stickers/...         -- 表情包收藏管理 API（add / update / remove，读写 kv_store 的 stickers 键）
        memories/...         -- Graphiti REST API 封装（search / get_edges / get_edge / delete_edge / graph 子图 / graph 邻居）
        messages/delete.ts   -- 单条/批量删除消息 API
        preview-prompt.ts    -- Prompt 预览 API（调用 ReplyAgent.buildPreviewPrompt）
        compact.ts           -- 手动触发群总体记忆压缩 API（通过 GroupReplyManager 进入群队列）
        group/[id]/memory.ts -- 群总体记忆添加与编辑（无记忆时新建会话，有记忆时替换当前会话头部的总体记忆消息）与删除（更换会话）API
        harness.ts           -- AgentSession 会话条目 API（调用 agent.getBranch）
        group/[id]/import.ts -- 按日期范围导入历史消息 API（调用 agent.importMessagesByDateRange）

test/integration/       -- 消息回复调度集成测试（不使用外部账号或网络服务）
  app/
    child.ts            -- 应用子进程：等待 IPC 消息后动态导入 `src/app.ts` 并按场景配置启动
    create-test-config.ts -- 指向假服务的测试配置（模型、群白名单、时段参数）
  fakes/
    onebot-server.ts    -- 假 OneBot WebSocket server：事件注入、bot 角色配置、API 响应、发送闸门与记录
    openai-completions-server.ts -- 假 OpenAI Chat Completions server：channel 响应序列、流式工具调用、闸门与请求记录
    asset-server.ts     -- 假图片资源 server：真实图片字节与按资源延迟
    graphiti_server.py  -- 假 Graphiti server（Python 标准库）：JSON-RPC 服务、文件闸门与调用记录
    fixtures/           -- 真实的 png 与动图 fixture
  runner/
    scenario.ts         -- 场景环境：假服务、应用子进程（AppProcess）、只读数据库检查器与产物目录
    scenario-runner.ts  -- 统一运行场景并处理产物保留
    artifacts.ts        -- data/test-runs/<scenario>-<uuid>/ 产物目录
    wait-for.ts         -- 条件等待与静默观察窗口
    database-inspector.ts -- better-sqlite3 只读数据库检查器
    messages.ts         -- OneBot 消息段构造与请求文本提取
  scenarios/            -- 调度场景（ingress-order / at-merge / silence / queue-fifo / watermark /
                           scheduled / scheduled-tasks / tools-research / reply-schema / image-ask / sticker /
                           admin-tools / failures / graphiti / desc-queue / restart / memory-edit）
```

### 关键组件关系

- **Bot 主进程** 持有唯一的 `better-sqlite3` 连接和 `DescQueue` 实例
- `src/app.ts` 的 `createApplication(options)` 是唯一组合入口：接收 `AppConfig` 与 `ModelRuntime`，不读取生产配置；`src/index.ts` 只负责导入生产配置、启动并安装信号处理
- `ready()` 在登录信息处理、白名单群 `ReplyManager` 预初始化与定时任务启动完成后返回；`stop()` 依次停止定时任务、中止所有进行中的回复与后台深度研究并等待回复管理器收尾、释放 OneBot 连接、停止 Web 面板与描述队列、关闭 session、关闭 Graphiti，最后关闭 SQLite 并清理 `globalThis` 上的应用引用
- `DescQueue` 通过构造函数接收 `AppConfig`；使用 `Agent` 并显式传入 `streamFn`（`models.streamSimple`）；`describeTimeoutMs` / `abortSettleGraceMs` 可覆盖默认超时；`stop()` 会中止进行中的模型请求、等待 worker 退出并通知剩余等待者，`waitForIdle()` 等待队列全部处理完毕；`resolve()` 返回图片 id 与描述，`ask()` 向队头插入追问任务并返回 vision 模型的回答
- `GroupReplyManager.shutdown()` 清理合并窗口与沉默定时器、拒绝新任务、丢弃排队任务并 reject 排队中的记忆操作、中止所有并发后台深度研究与正在进行的回复/压缩/记忆检索，并等待它们与 Agent 收尾
- 启动时通过 `globalThis.__db__` / `globalThis.__queue__` / `globalThis.__config__` 暴露给 Astro
- `replyManagers`（`Map<number, GroupReplyManager>`）通过 `globalThis.__replyManagers__` 暴露给 Astro，使 webui 能按群号获取 `ReplyAgent`
- `GroupReplyManager` 通过 `GroupReplyManager.create(...)` 异步初始化，内部调用 `ReplyAgent.create(...)` 获取按群复用的 `AgentSession`；`ReplyAgent.create` 用 `get_group_member_info`（`user_id` 为 bot 自己的 `self_id`）查询 bot 在本群的平台角色，为 `admin` / `owner` 时注册 `set_group_ban` / `delete_msg`，查询失败按无管理员权限处理
- `ReplyAgent.create(...)` 使用 `harness-factory.ts` 的 `getOrCreateGroupSession` 按数据库元数据获取/创建持久化 `SessionManager`；活动文件位于 `data/harness/`，每次压缩使用独立文件并在切换成功后删除被替换的会话文件，旧版固定路径 `group-{id}.jsonl` 可直接打开。全新 session 不从数据库导入历史消息，创建时会把 `lastTriggerId` 推进到该群最新消息 id（后续回复只处理新消息）；若数据库已有总体记忆，则先将会话顶部插入总体记忆，随后插入表情包收藏列表（每项含图片ID、备注与图片描述，列表为空时保留结构并标注内容为空），再推进边界。其他历史上下文由 webui 按日期范围手动导入（`importMessagesByDateRange`，忽略 compact 消息）
- `models-factory.ts` 负责自定义 provider 注册（`ModelRuntime.registerNativeProvider`）与 assignment 解析；`config.ts` 创建唯一的 `ModelRuntime` 单例（`modelsPath: null`、`refreshOnCreate: false`，启动时等待凭据写入完成）并注入 `createApplication`
- `ScheduledTaskManager` 在 bot 登录信息就绪、群 `ReplyManager` 预初始化后启动；使用 Croner 注册 `input.scheduled_tasks` 中白名单群的任务
- Astro `middleware.ts` 提供 Basic Auth；页面直接查 DB 渲染 HTML
- webui 所有写操作统一使用 JSON fetch（`Content-Type: application/json`）：Astro `security.checkOrigin`（默认开启，只校验无 Content-Type 或表单编码的 POST）继续为面板提供 CSRF 保护，且面板经域名/IP/反代访问时写操作行为一致；禁止新增传统 form POST 的写接口
- `src/web/server.ts` 仅做 Node HTTP server 适配，把请求交给 Astro `handler`

### Prompt 构建封装

- `ReplyAgent.runMessageTurn(task)` 触发回复时，以 `task.lastTriggerId` 为界从数据库读取该群所有新消息（排除 bot 普通聊天消息——它们已通过 `appendBotMessage` 注入会话；`system`/`compact` 消息保留），通过 `reply-prompt.ts` 的 `buildUserPromptArray` 打包为单条 user message 发送给 `AgentSession`；深度研究本身在队列外由 `ReplyAgent.runDeepResearch(topic, signal)` 并发执行并写入系统消息，完成后作为独立任务入队，由 `ReplyAgent.runResearchReplyTurn(task, boundary)` 读入期间新消息并以 `prompts.deepResearchTurnGuidance` 引导语 prompt，两个回合共用 `promptAndCollect`（`sessionManager.appendMessage` + `session.prompt` + reminder + 结果解析）
- `ReplyAgent.buildPreviewPrompt(task)` 复用同一逻辑，从 `task.lastTriggerId` 读取消息并构造 user message 预览，不修改会话状态
- `ReplyAgent.triggerCompact()` 整理并保存群总体记忆，随后创建新会话；`GroupReplyManager.triggerCompact()` 将定时与手动操作纳入单群队列
- **bot 和 webui 共用同一入口**，避免两边逻辑偏差
- 所有 prompt 默认值集中在 `src/prompts.ts` 的 `Prompts` 类中，`input.prompts` 可在启动时覆盖任意成员（`applyPromptsOverrides`）；`prompts` 单例由回复流程各模块共用（`reply-prompt.ts` / `reply-agent.ts` / `reply-sender.ts` / `memory-context.ts` / `deep-research.ts` / `reply-tool.ts` / `image-tool.ts` / `sticker-tool.ts` / `desc-queue.ts`）
- `GroupReplyManager` 维护每群 `lastTriggerId`，回复完成后更新为本轮实际读入 prompt 的最大消息 id（`processedUpToId`），而非 bot 回复行 id——否则回复执行期间到达的新消息（id 小于 bot 回复行）会被永久跳过；新 session 创建时 `lastTriggerId` 由 `ReplyAgent.create` 推进到该群最新消息 id，历史上下文由 webui 按日期范围手动导入
- **乱序时序提示**：回复生成期间送达的消息 id 小于 bot 回复行 id，但在会话中排在回复之后。`ReplyAgent` 跟踪 `lastBotReplyId`（`appendBotMessage` 时更新，创建时从数据库恢复），prompt 构建时若读入 `id <= lastBotReplyId` 的消息，则将 `prompts.outOfOrderHint` 提示拼在 user 消息最后（在 graphiti 合并 episode 快照之后追加，不进记忆），提醒模型按消息 id 推断真实时序
- `GroupReplyManager.create(...)` 异步初始化 `ReplyAgent`，并通过 `getAgent()` 暴露给外部
- webui 的 Prompt 预览页面（`/group/{id}/preview`）通过 API 调用 `agent.buildPreviewPrompt()`，结果与 bot 实际发送给模型的 user messages 一致
- webui 的 compact API（`/api/compact`）调用 `manager.triggerCompact()`；总体记忆 API（`/api/group/{id}/memory`）支持删除并立即更换为不含总体记忆的新会话
- webui 的导入 API（`/api/group/{id}/import`）调用 `agent.importMessagesByDateRange(startTime, endTime)`，按本地时区当天起止时间戳查询消息写入会话，忽略所有 compact 消息

### Agent Loop 与记忆机制

- **回复 Agent** (`reply-agent.ts`) 使用 `@earendil-works/pi-coding-agent` 的 `AgentSession`（`createAgentSession()` 创建），会话历史由 `SessionManager` 管理
- `AgentSession` 自动处理 tool loop：LLM 调用工具 → 执行 → 结果回传 → 继续对话，支持多轮工具调用
- **会话运行策略**：`SettingsManager.inMemory()` 关闭自动 retry 与 SDK 自动 compact（`retry.enabled: false`、`compaction.enabled: false`）、缓存预热为 `cacheWarming: 'off'`；模型回退与 reminder 次数仍由 `promptWithReminders()` 控制，总体记忆压缩由 `ReplyAgent` 自行执行
- **system prompt 与工具**：通过内联 extension 的 `before_agent_start` 返回 `buildSystemPrompt()` 生成的文本（`DefaultResourceLoader` 不加载项目 extensions/skills/prompt templates/themes/上下文文件）；`createAgentSession()` 使用 `noTools: 'builtin'` 仅保留自定义工具，`reply`、`search_fact`、`search_entity`、`ask_image`、表情包工具与群管理工具以 `ToolDefinition` 传入 `customTools`；`session.prompt()` 使用 `expandPromptTemplates: false`。`reply` 与 `set_group_ban` 配置 `constrainedSampling: {type: 'json_schema', strict: 'prefer'}`；模型启用 `compat.supportsStrictMode` 时，pi 把可选字段转换为 required + nullable 并在请求中发送 `strict: true`，未启用时使用普通 schema；系统提示中的工具 schema 由 `makeStrictJsonSchema` 渲染为 required + nullable 形态，端点不支持 strict 时实际请求使用普通 schema，业务校验仍拒绝 0 与空字符串
- **assistant 结果采集**：`AgentSession.prompt()` 返回 `Promise<void>`，本轮最后一条 assistant 消息由 `message_end` 事件记录，`promptWithReminders()` 据此判断 `stopReason`、`errorMessage` 与 `usage`
- **消息轮标记**：`promptAndCollect()` 在 `startsTurn` 时先向会话写入 `turn-marker.ts` 定义的 `turn_start` custom entry，再追加本轮 user message。该 entry 不进入模型上下文，harness 页以它作为真实触发轮次的边界；消息轮与独立入队的深度研究回复轮都会写入该标记，reminder 与导入的历史消息不会产生该标记
- **Graphiti 工具** (`graphiti-tool.ts`) 注册两个 `ToolDefinition`：`search_fact`（自然语言查询，调用 `search`，返回事实列表）与 `search_entity`（实体名称或关键词，调用 `search_nodes`，返回实体名称与摘要）；agent 不主动添加记忆；episode 由 `graphiti-episode.ts` 的 `addMessageEpisode` 和 `addMergedMessagesEpisode` 自动创建：触发回复时（合并消息，内容与模型看到的 user message 一致）、bot 回复发送后、深度研究结果产生时
- **图片追问工具** (`image-tool.ts`) 注册为 `ToolDefinition`，仅包含 `ask_image`（参数为图片 id 与问题）；工具按 id 查出 `images.sha256` 后调用 `DescQueue.ask()`，回答只作为工具结果返回，不改写已保存的描述；追问使用 `prompts.visionQuestionSystem` / `visionQuestionUser` / `visionQuestionAnimated`，与图片描述的 prompt 分开；消息文本中的图片以 `[image#ID: 描述]` 渲染，`ID` 为 `images` 表自增 id
- **记忆语言**：graphiti 服务端（`graphiti/server.py`）覆写 graphiti-core 官方语言扩展点 `get_extraction_language_instruction`（docstring 声明可 override；库默认文案 "Otherwise, output English." 是英文记忆的根因），统一注入简体中文指令，经 `generate_response` 覆盖全部生成型调用（事实/摘要/去重）；专有名词/昵称/引用原文保留不翻译
- **JSON 输出修复**：graphiti 服务端在传输层补丁 `AsyncOpenAI.chat.completions.create`，用 jsonrepair（`graphiti/json_repair.js`，经 pythonmonkey 加载并用 `require` 解析 bot 的 `node_modules/jsonrepair`）修复模型返回的非法 JSON：markdown 围栏、被 max_tokens 截断、缺失括号等；jsonrepair 不接受根值之后的额外内容，此时按其 `JSONRepairError.position` 截断后重试。修复结果与原内容相同或修复失败时保持原样，交给 graphiti-core 自身的重试与报错路径
- **不发送 response_format**：`ai.graphiti.llm.structured_output_mode` 为 `none` 时，graphiti 服务端在传输层从请求体中移除 `response_format`，同时把客户端按 json_object 模式构造，使 graphiti-core 把 pydantic schema 拼入 prompt 末尾
- 记忆工具在 tool loop 中可被多次调用（先搜索 → 看到结果 → 决定再搜索别的）
- **自动记忆搜索**：配置 `ai.assignments.memory_keyword` 后，`memory-context.ts` 每次触发回复时自动调用指定模型从全部最新消息生成搜索关键词（自然语言查询 + 实体名称），查询走 `search`；`ai.memoryKeyword.enable_entity_search` 为 true 时实体走 `search_nodes`，结果按「事实」与「相关实体」两节各取前 10 条注入，默认关闭（仅注入事实列表），注入位置为最后一条 user message 末尾；该开关只控制自动检索，与 `search_fact` / `search_entity` 工具无关
- **回复工具** (`reply`) 设置 `terminate: true`，参数 `messages` 为消息数组（每条含 `text` 或 `image_id`，可选 `ref` 指向被引用消息的数据库 id；图片默认按表情发送，设置 `not_sticker: true` 时按普通图片发送），被调用后 Agent loop 立即退出；`messages` 传空数组表示模型主动选择不回复（合法结果，不视为失败）。`ref`、`text`、`image_id`、`not_sticker`、`deep_research_topic` 为 nullable 字段，模型不使用某字段时传 null；工具配置 strict 约束采样，模型端点不支持严格 JSON Schema 时使用普通 nullable schema。工具调用前校验：一条消息不能同时包含文字和图片、必须有文字或图片、图片 id 必须存在、`ref` 与 `image_id` 必须为正整数、`text` 与 `deep_research_topic` 不得为空字符串、未请求深度研究时不得包含非空 `deep_research_topic`；未通过时返回失败提示（逐条列出违反的规则）且不发送，模型可在同一 loop 中修正后重新调用
- **表情包收藏工具** (`sticker-tool.ts`) 注册 `add_sticker`（图片 id、分类、备注）与 `remove_sticker`（图片 id）两个 `ToolDefinition`；收藏全局保存在 `kv_store` 的 `stickers`（JSON 数组，按收藏顺序），所有群共享，数量上限由 `input.sticker_max_count` 控制（默认 50），重复收藏同一图片时更新分类与备注；首次读取时合并旧版按群收藏并删除旧键。每次压缩更换会话时读取最新列表与图片描述写入会话头部；压缩时头部消息不计入聊天内容，表情包列表不进入总体记忆摘要
- **群管理工具** (`group-admin-tool.ts`) 注册 `set_group_ban`（目标成员用 `user_id`（消息中发送者括号内的数字）或 `user_name`（群名片/昵称）指定，二者只能提供一个，另一个传 null；`user_id` 为 0 或 `user_name` 为空字符串时返回失败提示；禁言秒数 `duration` 为 0 解除禁言；先从消息库的历史群名片/昵称解析目标（qbob 等实现的成员列表可能滞后），未命中时再查 `get_group_member_list`，名称不唯一时返回候选列表，避免使用记忆中的真实QQ号）与 `delete_msg`（数据库消息 id；按该 id 查本群消息行，用其 OneBot `message_id` 调用撤回）；`set_group_ban` 同样配置 strict 约束采样；`ReplyAgent.create` 用 `bot.getGroupMemberInfo(groupId, selfId, true)` 查询 bot 自己的平台角色，`admin` / `owner` 时注册这两个工具，`member` 或查询失败时不注册；角色只在创建该群 `ReplyAgent` 时查询，会话期间角色变化不改变工具集合，具体操作能否执行由平台判定
- 消息轮与深度研究轮共用回合链与工具调用轮数配额，`add_sticker` / `remove_sticker` / `set_group_ban` / `delete_msg` 等非 `reply` 工具都计入 `input.max_tool_call_rounds`
- **后台深度研究与链式回合**：`GroupReplyManager.executeTask` 每次只执行单个回合（消息轮或深度研究回复轮）；若回合的 reply 工具结果中 `requires_deep_research=true` 且未达 `input.max_deep_research_rounds`（默认 3），则在队列外启动后台深度研究（允许同群并发）并立即释放单群队列，以便新的 `@`、闲时触发、定时任务与记忆操作正常进入；后台研究完成后再向队列入队 `type='research'` 的独立回复任务（携带 `researchRound`、`researchSuccess` 与 `prevTurn`），由 `runResearchReplyTurn` 读入研究结果与期间新消息并回复（可继续链式发起下一轮后台研究）；每回合有独立的工具调用轮数配额
- **工具调用轮数限制**：通过 `input.max_tool_call_rounds`（默认 5）限制每轮 prompt 的非 `reply` 工具调用轮数。超过上限后由内联 extension 的 `tool_call` 处理器返回 `{block: true}` 阻止后续工具执行，并发送 reminder 提示词引导模型回复
- 如果 Agent loop 结束时未调用回复工具，自动发送 reminder 提示词重新引导（最多 2 次）；API 错误（`stopReason='error'/'aborted'`）同样进入 reminder 重试，且使用专用的错误 reminder 提示词（`prompts.replyErrorReminder`）
- **API 错误处理**：当模型返回 `stopReason='error'` 时，不会把错误内容当作正常回复；所有尝试（初始 prompt + 最多 2 次 reminder）均失败后进入失败回退。失败尝试的 assistant 消息写入会话文件后由 `context_edit` 排除出模型上下文（Web 日志仍可见）；回退重试按现有上下文续跑（`session.agent.continue()`），本轮的 user 文本只出现一次
- **失败回退**：消息轮失败时 @触发返回 `@响应失败`（`prompts.atFailureFallback`），闲时/定时触发则静默失败；深度研究轮失败时，引用上一轮回复消息并回复兜底文案（所有触发类型），文案按失败原因区分：深度研究本身失败回复 `深度研究失败`（`prompts.deepResearchFailedFallback`），研究成功但回复生成失败回复 `回复生成失败`（`prompts.deepResearchFinalFailedFallback`）
- **空任务跳过**：排队任务执行时若 `lastTriggerId` 之后无新消息（触发消息已被前序任务读入其 prompt），`runMessageTurn` 返回 `noop: true`，静默跳过不发送失败回退
- 深度研究按 `ai.assignments.deep_research` 的类型执行：字符串为 `ai.models` 中的模型 key，用 `completeSimple()` 通过 LLM 兼容接口直接发起单次研究；对象为 pi CLI rpc 模式子进程（`src/util/pi-rpc-client.ts`），以严格 JSONL 协议写入 prompt，等待 `agent_settled` 后通过 `get_last_assistant_text` 取回最后一条 assistant 消息文本，研究报告由 pi agent 自己的模型与工具（网络检索等）产出，子进程的模型、凭据与扩展由 `PI_CODING_AGENT_DIR` 指向的配置目录决定；两种方式都把深度研究指令（`prompts.deepResearchSystem`）拼入 prompt 文本；失败（API 错误、子进程退出、超时、assistant 报错、空结果）时记录错误并用 fallback 文本继续研究轮
- 深度研究会向群内写入系统消息（`开始深度研究：{keyword}` / `深度研究结束：{keyword}`）到数据库，这些系统消息会随 `lastTriggerId` 之后的新消息一起被打包进 user message，供模型在后续回复中参考
- 深度研究轮（及其链式后续回合）的回复消息会添加 `reply` segment 指向上一轮的最后一条回复消息

### 定时任务触发机制

- `input.scheduled_tasks` 按群号配置任务数组，群号必须同时存在于 `group_whitelist`
- 每个任务使用 Croner 注册 crontab-like 表达式，支持 5/6/7 字段、nickname、timezone，并启用 `protect` 防止同一任务重入
- 任务触发时，若未配置 `deep_research_topic`，`GroupReplyManager.triggerScheduledReply` 插入一条 `special_type='system'` 的系统消息（内容为任务自定义 `prompt`），再以 `type='scheduled'` 入单群 FIFO 队列
- 若任务配置 `deep_research_topic`，与回复触发的深度研究采用相同机制：先在队列外后台并发执行预研究（不阻塞群队列），预研究完成后再写入定时任务提示词系统消息并入队执行消息轮回复；若关机中止则取消预研究且不再入队
- 定时任务不会自动添加 reply segment，失败回退行为与闲时触发一致，静默失败

### 总体记忆压缩机制

- 每日04:00由 `ScheduledTaskManager` 为每个白名单群注册压缩任务；`GroupReplyManager` 在每个回复任务前后调用 `compactIfContextNeeded()`，`session.getContextUsage().percent` 达到 `input.compact_context_ratio`（默认0.8，0表示禁用）时触发。手动与定时压缩、删除总体记忆均进入单群 FIFO 队列
- `ReplyAgent.triggerCompact()` 将当前完整会话序列化后交给 `agent_harness` 模型；提示词要求输出群总体印象、群内重要事件、每个需要持续了解的群友的印象、仍未结束的话题。原始聊天记录由长期记忆供查询，除未结束话题确有需要外不摘录原文；旧重要事件与不活跃群友印象可酌情删除
- `input.compact_max_chars` 设置字符上限（默认3000）。超出时将上一版结果与缩减提示追加到压缩对话，持续请求模型缩减至满足上限；API 错误按模型回退链处理
- 总体记忆保存在 `kv_store` 的 `group:{groupId}:overallMemory` 项。生成成功后通过 `replaceSession()` 创建独立会话文件，以 `prompts.groupMemoryContext()` 包装总体记忆并作为第一条 user 消息，切换成功后删除被替换的会话文件。活动会话路径与 id 写入元数据，文件被删除后重启会根据数据库总体记忆创建并初始化新会话
- 手动压缩可通过 webui 的 `/api/compact` 触发；`/group/{id}/memory` 查看总体记忆，删除操作清理数据库并立即更换为空会话
- `/group/{id}/memory` 的编辑操作走 `GroupReplyManager.updateOverallMemory()` 进入单群队列，写入数据库后由 `ReplyAgent.updateOverallMemory()` 更新会话：会话中存在总体记忆消息时用 `SessionManager.appendContextEdit()` 记录一条指向该消息的 `context_edit` 并调用 `session.refreshContext()`，使模型上下文中的头部消息立即变为编辑后的内容；会话中没有总体记忆消息时用 `replaceSession()` 创建以该记忆开头的新会话，并把当前会话投影中的聊天消息（跳过旧头部消息）逐条搬运到新会话
- 会话文件为 version 3 JSONL（`SessionManager` 读写），`kv_store` 表还持久化 `lastTriggerId`（数据库自增消息 `id`）和会话元数据，重启后不丢失上下文边界；旧版运行时写入的 `active_tools_change` 等条目仍可读取并在 Web 日志中展示，不进入模型上下文

### AI 配置架构

配置统一放在根目录`config.ts`，`src/config.ts`为类型声明。每次添加新配置项，都需要更新config.example.ts。

- `input.vision_concurrency`：图片描述与追问并发 Worker 数，默认 5
- `input.vision_thinking_level`：图片描述 Agent 的思考级别（`off` / `minimal` / `low` / `medium` / `high` / `xhigh` / `max`），默认 `off`；端点不接受关闭思考（如 `openai-responses` 只接受 `minimal` 及以上）时设为 `minimal` 等级别
- `input.vision_max_size_bytes` / `input.vision_max_frames` / `input.vision_initial_quality` / `input.vision_max_long_edge` / `input.vision_max_total_pixels`：发送给 vision 模型的图片预处理参数，分别为压缩后的字节上限（默认 6MB）、动图最多抽取的帧数（默认 5）、动图抽帧与尺寸缩放时使用的 jpeg 质量（默认 80）、长边像素上限与总像素上限（超过则按比例缩小，0（默认）表示不限制）
- `input.silence_recent_window` / `input.silence_recent_bot_threshold` / `input.silence_recent_bot_multiplier`：闲时触发前检查最近 `silence_recent_window` 条消息，其中 bot 消息数达到 `silence_recent_bot_threshold` 时闲时等待时间按 `silence_recent_bot_multiplier` 倍延长（默认 1，不放大）；每次有新消息都会重新计算等待时间；window 或 threshold 为 0（默认）表示禁用该检查
- `input.max_tool_call_rounds`：每个回合中允许的非 `reply` 工具调用轮数上限，默认 5
- `input.compact_context_ratio`：上下文占用比例触发总体记忆压缩，默认 0.8，0 表示禁用比例触发；每日04:00压缩不受其影响
- `input.compact_max_chars`：群总体记忆最大字符数，默认 3000，超出时持续要求模型缩减
- `input.sticker_max_count`：表情包收藏数量上限，默认 50
- `input.max_deep_research_rounds`：每个任务内允许的最大深度研究次数（研究轮可链式再次请求研究，达到上限后忽略后续的 `requires_deep_research`），默认 3
- `input.group_names`：按群号配置的群名称备注（`Record<number, string>`），webui 群列表与群页面显示名称，并在名称旁以小字号显示群号；未配置的群只显示群号
- `input.group_custom_prompts`：按群号配置的专属提示词（`Record<number, string>`），注入在 system prompt 人设之后，有 `----- 本群专属提示 -----` 分割线
- `input.prompts`：按成员覆盖 `src/prompts.ts` 中 `Prompts` 类的默认 prompt（`Partial<Prompts>`），如 `rules`（群聊回复规则）、`deepResearchSystem`（深度研究提示词）；未覆盖的成员使用 `prompts.ts` 中的通用默认值。启动时由 `src/app.ts` 调用 `applyPromptsOverrides` 应用。表情包使用与收藏规则写在 `rules` 中
- `input.scheduled_tasks`：按群号配置的定时任务（`Record<number, ScheduledGroupTask[]>`），字段包含 `name`、`cron`、`timezone`、`prompt`、`deep_research_topic`、`enabled`
- `ai.assignments.agent_harness`：驱动 `AgentSession` 的模型 assignment（`string | ScheduledModelAssignment`）
- `ai.models.*.model.compat.supportsStrictMode`：模型端点支持严格 JSON Schema 工具调用时设为 `true`；`reply` 与 `set_group_ban` 的 `strict: 'prefer'` 在启用时发送 strict schema，未启用时使用普通 nullable schema，业务校验仍然拒绝 0 与空字符串
- `ai.assignments.deep_research`：深度研究执行方式（`string | PiRpcConfig`）。字符串为 `ai.models` 中的模型 key，通过 LLM 兼容接口直接发起单次研究；对象为 pi rpc 配置，字段：`command`（pi CLI 命令，默认 `pi`）、`args`（追加在 `--mode rpc` 之后的参数，默认 `['--no-session']`）、`env`（子进程环境变量，覆盖 `process.env` 同名变量）、`cwd`（子进程工作目录，默认当前工作目录）、`timeout_ms`（单次研究超时时间，默认 1800000）
- `ai.assignments.memory_keyword`：记忆关键词生成模型 assignment，启用后每次回复前自动搜索相关记忆注入上下文（`string | ScheduledModelAssignment`）
- `ai.memoryKeyword`：记忆关键词生成模型的额外配置
  - `disable_thinking`：仅对 `openai-completions` 协议生效，所用模型/端点默认开启深度思考时设为 `true`，调用时注入 `thinking=disabled`，默认 `false`
  - `reasoning_effort`：仅对 `openai-responses` 协议生效，设值后注入 `reasoning.effort`，取值 `none` / `minimal` / `low` / `medium` / `high` / `xhigh` / `max`；不设置则不注入，沿用端点默认
  - `response_format`：调用时是否请求 JSON 输出格式，默认 `true`；`openai-responses` 协议用 `text: {format: {type: 'json_object'}}`，其余协议用 `response_format: {type: 'json_object'}`。端点不支持时设为 `false`，返回内容由 jsonrepair 修复后再解析
  - `enable_entity_search`：是否启用自动检索中的实体搜索（`search_nodes`），默认 `false`；启用后「--- 记忆自动检索 ---」按「事实」与「相关实体」两节注入。该开关只影响自动检索，`search_entity` 工具始终可用
- `ai.assignments` 所有字段均支持 `ScheduledModelAssignment` 时段调度：配置 `slots`（含 `start`/`end`/`model`，支持跨日如 `18:00→09:00`）和 `default`，运行时按当前时间匹配第一个命中的 slot 模型，未命中则用 default；也可直接用字符串指定单一模型
- `ai.assignments` 中模型字段（含 `slot.model` 和 `default`）均支持配置为**元组回退链**（`string[]`，即 `ModelAssignmentKey`）：API 错误时按数组顺序依次回退到下一个模型。会话回复中回退不消耗 reminder 额度，回退链耗尽后才进入 reminder 重试；记忆关键词、图片描述同理按链回退（`resolveAssignmentModels()` 返回按回退顺序排列的 `ModelEntry[]`）；深度研究为 `string | PiRpcConfig`，字符串形式是单个 `ai.models` key（不参与回退链），对象形式改由 pi rpc 执行
- `ai.graphiti`：可选 Graphiti 配置，启用后通过 stdio JSON-RPC 连接 Python Graphiti 服务，`search_fact` 与 `search_entity` 工具会加入会话；记忆自动创建（触发回复时合并消息、bot 回复发送后、深度研究结果产生时）
- `ai.graphiti.debug_dump_rpc`：是否 dump Graphiti JSON-RPC 报文到 `data/debug/`，默认 `false`
- `ai.graphiti.llm.disable_thinking`：所用模型/端点默认开启深度思考时设为 `true`，server 侧给 AsyncOpenAI 客户端打补丁注入 `extra_body={"thinking": {"type": "disabled"}}`，默认 `false`
- `ai.graphiti.llm.headers`：附加到 Graphiti LLM 请求的头部（`Record<string, string | null>`），值为 `null` 表示删除 SDK 默认头部（如 `X-Stainless-*`）；server 侧在构造 AsyncOpenAI 客户端时把 `null` 转换为 Python SDK 的 `omit` 哨兵后作为 `default_headers` 传入。该配置只作用于生成型 LLM，嵌入与重排由 graphiti-core 内部各自创建客户端，不受其影响
- `ai.graphiti.llm.structured_output_mode`：Graphiti 结构化输出（抽取、去重、摘要）的请求方式，`json_schema`（默认）把 pydantic `model_json_schema()` 作为 `response_format.json_schema.schema` 发送；`json_object` 把 `response_format` 设为 `json_object`，schema 拼入 prompt 末尾；`none` 不发送 `response_format`，schema 只拼入 prompt 末尾（客户端仍按 json_object 模式向 prompt 注入 schema，并在传输层移除该字段）。三种方式返回内容都经 jsonrepair 清洗后由 pydantic 校验；端点按严格模式校验 schema（要求每个 object 显式给出 `additionalProperties: false`）时用 `json_object`

- `debug_dump_prompt`：由 `reply-debug.ts` 将每次回复的 system prompt、user prompt、模型输出，以及深度研究模型路径的 prompt/payload/对话、pi rpc 路径的 prompt/启动配置/研究结果保存到 `data/debug/`，默认 `false`

通过`satisfies Model<Api>`让 TypeScript 在编译期校验模型字段，近似模型可复用基础对象后展开。

## 代码规范

### 命名约定
- 函数/变量：camelCase
- 类型/接口：PascalCase
- 常量：UPPER_SNAKE_CASE（局部）或 camelCase（模块级）

### 目录结构
- `lib/` — 上游 OneBot SDK，**禁止写业务逻辑**
- `src/` — 核心业务代码
- `web/` — Astro 前端项目，**与 `src/` 共享 DB schema 类型**
- `test/integration/` — 消息回复调度集成测试（假外部服务 + 真实内部组件）

## 核心文件

- `src/index.ts` — 入口（读取生产配置并启动应用）
- `src/app.ts` — 应用组合入口（`createApplication` / `start` / `ready` / `stop`）
- `src/message-format.ts` — 消息数据结构 + simple-id 序列化，`StoredMessage` 含内部自增 `id` 用于触发边界
- `src/db/schema.ts` — Drizzle 表定义（messages / images / kv_store）
- `src/util/desc-queue.ts` — 图片描述与追问队列（使用 `@earendil-works/pi-agent-core` 的 `Agent` 调用 vision 模型）
- `src/util/image-store.ts` — 图片下载存储
- `src/util/image-preprocess.ts` — 发送给 LLM 前按上限压缩与缩小、动图切帧，帧的mimeType按实际字节格式给出
- `src/util/reply-task.ts` — `ReplyTask` / `ScheduledReplyTask` 任务类型
- `src/util/reply-manager.ts` — 群回复触发管理、队列与回合链编排
- `src/util/reply-sender.ts` — 回复发送、落库、引用解析与 Graphiti episode 写入
- `src/util/reply-prompt.ts` — 回复 system prompt 与 user message 构建，工具参数使用 strict schema 渲染
- `src/util/reply-debug.ts` — 回复流程的 `data/debug/` 调试导出
- `src/util/reply-agent.ts` — 回复Agent（基于 `AgentSession` 的自动 tool loop，支持 Graphiti 记忆工具多轮调用）
- `src/util/turn-marker.ts` — 消息轮 `turn_start` custom entry 类型与数据（供 harness 页识别真实触发轮次）
- `src/util/memory-context.ts` — 记忆关键词生成、Graphiti 检索与已注入记忆去重
- `src/util/deep-research.ts` — 深度研究执行（模型路径 / pi rpc 路径）与开始/结果/结束系统消息写入
- `src/util/pi-rpc-client.ts` — pi CLI rpc 模式子进程客户端（严格 JSONL 帧、prompt 提交、`agent_settled` 等待、最后一条 assistant 文本获取）
- `src/util/harness-factory.ts` — `SessionManager` 缓存、活动会话打开、独立会话创建/切换与统一释放
- `src/util/models-factory.ts` — 自定义 provider 注册（`ModelRuntime.registerNativeProvider`）与 assignment 解析
- `src/util/credential-store.ts` — SDK `InMemoryCredentialStore` 实例与启动时凭据写入
- `src/util/reply-tool.ts` — 回复工具（`reply`，`ToolDefinition`），可选字段 nullable 并启用 strict 约束采样
- `src/util/image-tool.ts` — 图片追问工具（`ask_image`，`ToolDefinition`）
- `src/util/sticker-store.ts` — 全局表情包收藏列表的 kv_store 读写与图片描述查询
- `src/util/sticker-tool.ts` — 表情包收藏与取消收藏工具（`add_sticker` / `remove_sticker`）
- `src/util/group-admin-tool.ts` — 群管理工具（`set_group_ban` / `delete_msg`），按 bot 在本群的平台角色注册；`set_group_ban` 的可选目标字段 nullable 并启用 strict 约束采样
- `src/util/scheduled-tasks.ts` — Croner 定时任务调度
- `src/util/graphiti-tool.ts` — Graphiti 记忆工具（`search_fact` / `search_entity`），注册为 `ToolDefinition`
- `src/util/graphiti-client.ts` — Graphiti Node.js 客户端（stdio JSON-RPC 通信）
- `src/util/graphiti-episode.ts` — Graphiti episode 创建辅助（`addMessageEpisode`，群消息 / bot 回复 / 深度研究结果共用）
- `src/prompts.ts` — `Prompts` 类：所有 LLM prompt 的统一入口（默认值，可通过 `input.prompts` 覆盖）
- `src/web/server.ts` — Web 面板 Node adapter
- `web/src/lib/messages-*.ts` / `memories-*.ts` / `harness-*.ts` — Web 页面的服务端数据加载、渲染辅助与客户端脚本
- `web/src/styles/*.css` — Web 页面样式
- `lib/types/messages.ts` — OneBot 消息段类型
- `test/integration/runner/scenario.ts` — 集成测试场景环境（假服务、应用子进程与数据库检查器）
- `test/integration/scenarios/*.test.ts` — 调度回归场景

## pi SDK

回复会话使用 `@earendil-works/pi-coding-agent` 的 `AgentSession` / `SessionManager` / `ModelRuntime` / `SettingsManager` / `ResourceLoader`；图片描述使用 `@earendil-works/pi-agent-core` 的 `Agent`（显式传入 `streamFn`）；消息、工具与内容类型来自 `@earendil-works/pi-ai`。三个包版本保持一致，凭据使用 pi-ai 的 `InMemoryCredentialStore`。

会话文件为 version 3 JSONL，旧版运行时写入的文件可直接打开；打开的会话会为缺少 `usage` 的历史 assistant 消息补零值（上游估算上下文时读取该字段），新写入的 bot 回复与导入的 assistant 消息同样带 `usage`。`active_tools_change`、`leaf` 等旧条目在模型上下文投影中不产生消息，Web 日志仍会分别渲染。

## 相关

- [docs/消息格式.md](docs/消息格式.md)
- [docs/消息回复调度测试系统设计.md](docs/消息回复调度测试系统设计.md)
- [config.ts](config.ts)
- [package.json](package.json)
- [web/astro.config.mjs](web/astro.config.mjs)
- [web/tsconfig.json](web/tsconfig.json)


## 其他

- 只考虑数组格式消息，不考虑CQ码。项目已由napcat迁移到使用官方bot api的qbob，部分代码使用了napcat扩展，可能兼容也可能不兼容，出现问题时需要修复。禁止在任何时候提及go-cqhttp
- api key绝不会出现在环境变量里

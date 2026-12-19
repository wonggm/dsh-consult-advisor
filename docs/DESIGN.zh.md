# 顾问复核：设计说明与演进记录

[English](DESIGN.md) · [简体中文](DESIGN.zh.md)

## 2026-12-07 v0.3.0 演进：从“基础对齐”进入“上下文完整与工程收敛”

在完成三入口热更新与三档协作模式（`minimax` / `breakthrough` / `proactive`）后，本轮围绕“上下文质量、性能、安全一致性和可观测性”完成收口：

1. **工具调用参数透传（消除核心上下文盲区）**
   - 此前 `buildConversation()` 只用 `tool/call` 建 `callId -> name` 映射，顾问只看得到工具输出，看不到主模型传了什么文件路径、命令标志或检索词。
   - 现将 `tool/call` 的归一化参数（`MAX_TOOL_ARGS_BYTES = 2000`，空 `{}` 不附噪音）配对到对应的 `tool/result` 上，渲染为 `Args: ...`。即使工具输出为空，只要有非空参数也保留记录。
   - `compactConversation()` 压缩早期大段只读输出时，仍保留参数摘要（上限 400 字节）。
2. **共享外发管线（`src/outbound.js`）**
   - `src/tool.js` 与 `src/proactive.js` 过去各自维护一套“读快照 → compact → 凭据检查 → 脱敏 → trim → render”逻辑。
   - 现已统一抽到 `src/outbound.js`，确保两条路径对 `message.content` 与 `message.args` 应用完全一致的 `secretPolicy`（`block`/`mask`）和 `redactBeforeSend`（`scrubText` + `maskSecrets`）。
3. **修复 4 处 O(N²) UTF-8 字节截断**
   - `src/redaction.js`（`cutToBytes` / `cutToBytesKeepingEnds`）、`src/conversation.js`（`clip`）、`src/advisor-protocol.js`（`clipToBytes`）原有逐字符 `slice(0, -1)` + 重算 `Buffer.byteLength` 循环，在 100 KB 单条超长消息下耗时约 1.67 秒。
   - 现统一为一次 `Buffer.from(text, 'utf8')` + 最多回退 3 字节的 UTF-8 续字节对齐，耗时降至 `< 1ms` 且绝不切断中文或 4 字节 emoji。
4. **中文裁决归类与防误判**
   - `src/advisor-protocol.js` 的 `ON_TRACK_PATTERNS` / `INSUFFICIENT_PATTERNS` 补齐中文常见表述，并加入转折风险保护（如“整体正常，但是存在并发竞态”仍归为 `issues_found`）。
5. **轻量运行统计（命令 + UI 双端）**
   - `src/runtime.js` 新增按 `sessionId` 与全局双维度聚合的纯元数据统计（上限 500 会话防泄漏），`tool.js` 与 `proactive.js` 自动记账；
   - `src/probe.js` 注册只读端点 `GET /plugins/consult-advisor/stats`（同源/CSRF 校验），设置页「本次运行统计」卡片支持按需拉取与刷新，`/advisor status` 同步展示本会话统计。
6. **前端零依赖模块化拆分（`client-src/` + `scripts/build-client.mjs`）**
  - 将原 1500 行单文件 `client.js` 拆分为职责清晰的源码模块（`i18n` / `styles` / `catalog` / `browser` / `settings-section` / `model-menu` / `review-row` / `entry`），由零依赖构建脚本确定性生成 `client.js`，并在 `npm run check` 与单测中校验源码与产物逐字节一致。

---

## 早期修复回顾：为什么"装了、重启了，却到处找不到顾问"

1. **`pilotPreset: 'standard'` 挡住了其他 preset**：现已改为空串（不筛选 preset）。
2. **三条入口缺二且 `/advisor` 静默失效**：`commands` 已写入 `inject`，并补齐 `client.js` 设置页与模型菜单入口。
3. **缺少可写活配置**：已导出 `Config`（23 个 `.volatile()` 字段：`enabled`、`route`、`provider`、`model`、`reasoningEffort`、`strategy`、`reviewEverySteps`、`scope`、`finalReview`、`finalReviewInterimMode`、`finalReviewProactiveFallback`、`mainModels`、`decisionLogEnabled`、`privacyTier`、`outboundImagesEnabled`、`maxOutboundImages`、`maxOutboundImageBytes`、`redactBeforeSend`、`secretPolicy`、`confirmBeforeSend`、`fallbackRoute`、`budgetMaxCallsPerSession`、`budgetMaxCallsPerDay`），修改即时生效、无需重启。

---

## 设计基线与跨项目借鉴

本插件以 [MiniMax Code 顾问模式](https://code.minimax.io/docs/code/agents/advisor) 为行为基线，并按需融合其他系统的成熟交互：

| 来源 | 借鉴点 | 本插件落地 | 状态 |
|---|---|---|---|
| MiniMax Code（含 v3.1.22） | 三入口热更新、完整对话转发、三段散文复核、`proactive` 定时巡检 | `index.js` / `client.js` / `src/policy.js` / `src/proactive.js` | 已落地 |
| MiniMax Code 0.8.5（上游已全面开源） | 收尾复核（初答可能已显示，对应上游 `createFinalReviewHook`）、审阅专用提示词族（静默优先 + `NO_CONCERNS`）、`<advisor-review>` 标签 | `src/final-review.js` / `src/review.js` / `src/policy.js`（`silent-review` 模式） | 已落地 |
| Claude Code Advisor | `/advisor` 会话内管理、系统提示放尾部保护前缀缓存、user 侧篇幅软约束 | `src/advisor-command.js` / `order: 10300` / `advisorBrevityHint` | 已落地 |
| OpenHands Critic | 顾问自评完成度低于阈值时附改进提示 | `src/refinement.js` | **实验项已冻结（默认关闭）** |
| aider architect/editor | 推理与编辑分离双模型 | 不采用（职责边界不同） | 明确不取 |

> 关于 `src/refinement.js`：由于默认顾问系统策略不要求模型打完成度分，该模块目前保留为显式关闭的实验能力；在建立起长期真实评价集并证实自动追问确有净收益前，不再扩写或默认启用。

---

## 模块划分

| 模块 | 职责 |
|---|---|
| `index.js` | 激活、工具/命令/提示词/定时巡检/测活路由注册与监听清理 |
| `client-src/*` + `scripts/build-client.mjs` | 浏览器侧 8 个源码模块（文案/样式/目录/模型浏览器/设置页/模型菜单/审阅行/入口）与零依赖打包脚本 |
| `client.js` | 生成产物：DSH 浏览器侧 lazy-CJS bundle（切勿手改，改 `client-src/` 后跑 `npm run build:client`） |
| `src/config.js` / `src/live.js` | 配置归一化、volatile 引用读取、preset/原生顶层/主模型白名单/防自问校验 |
| `src/conversation.js` | 事件流 → 对话上下文（含 `tool/call` 参数）、`compact` 压缩与超窗裁剪 |
| `src/outbound.js` | 各通道共享的快照读取、脱敏/凭据拦截、隐私档位、图片闸门、裁剪与渲染管线 |
| `src/transcript-seal.js` | 会话级冻结转录前缀：已发送正文原样复用、按半个预算一块淘汰、用户消息钉住、宿主改写后的过期判定 |
| `src/policy.js` | 固定系统提示：工具通道一段文本容纳复核与难题突破两套口径、审阅专用提示词族（`silent-review`）、独立复核提示、安全侧重、咨询种类说明与字数软约束 |
| `src/tool.js` / `src/stuck-detector.js` | `consult_advisor` 工具执行入口、`phase`/`focus` 契约与多信号「卡住」检测器 |
| `src/proactive.js` | `agent/pre-step` 定时巡检引擎与 `plugin:consult-advisor` notice 构造 |
| `src/delivery.js` | 工具语义分类（写类 / 只读 / 挂起 / 未知）、三类交付判定（`final` / `answer` / `interim`）、防零写入谎报与二审显式产物变更判定 |
| `src/review.js` | 审阅专用提示词族的阶段说明（巡检 / 产物交付 / 纯只读回答 / 二审聚焦）、`NO_CONCERNS` 结局解析、`<advisor-review>` 标签与首轮增量更正指令 |
| `src/final-review.js` | `agent/turn-stopping` 收尾复核引擎（上游 `createFinalReviewHook` 的 DSH 落点，初答可能已显示）与防环守卫 |
| `src/audit.js` | 显式独立复核通道：登记、回合收尾独立分流、强制逐包预览确认、交回主模型、处置回执收集与用户可见终态行 |
| `src/audit-protocol.js` | `audit-v1` 输出契约、严格解析与主模型处置回执（含空理由与包外引用校验） |
| `src/evidence-pack.js` | 按来源正选审计证据包（首尾两条人工消息 + 本轮工具结果）、包版本与可见的遗漏计数 |
| `src/dispatch.js` | 共用单次派发：确认卡、发送前的版本复核、在途续期与预算预留 |
| `src/turn-guard.js` | 多通道共用的取消与版本守卫（派发前、写覆盖前、提交前三个复核点） |
| `src/probe.js` / `src/http-route.js` / `src/review-action.js` | 连通性探活、`POST /test`、`GET /stats` 与 `POST /review-action`（含来源/CSRF 校验与限流） |
| `src/advisor-protocol.js` | 散文建议解析（单外层围栏剥离、O(1) 字节截断、中英文 verdict 归类） |
| `src/advisor-client.js` / `src/failure.js` | 独立路由单次派发、有界消费、失败类别收敛与降级路由/多模态降级重试 |
| `src/advisor-state.js` | 会话级模型覆盖表（`/advisor provider/model`）与 audit 登记状态机（标记 / 认领 / 交付 / 撤销） |
| `src/advisor-command.js` | `/advisor` 斜杠命令（含 `test`、`audit` 与会话级轻量统计展示） |
| `src/route-observer.js` | `antigravity` 单次派发 / 零原生工具契约观测 |
| `src/consent.js` | 外发确认预览与哈希防篡改 |
| `src/result.js` | 工具输出 JSON Schema 与结果渲染 |
| `src/runtime.js` / `src/usage.js` / `src/main-usage.js` / `src/diag.js` | 并发控制、每轮额度、统计与用量归一化、主模型四桶折叠、在途活动追踪与诊断落盘 |
| `src/insights.js` / `src/decision-log.js` / `src/adoption.js` / `src/budget.js` | 观测层：白名单决策日志、结构化采纳推断、单进程预算闸门与预占续期 |
| `src/redaction.js` | 路径/邮箱/长编号脱敏、凭据扫描/打码与 O(1) UTF-8 字节截断 |
| `src/refinement.js` | 实验性完成度读取与改进提示构造（冻结，默认关闭） |
| `src/dsh-go/*`（5 个模块） | DSH Go 手机端原生工具卡、胶囊/面板宿主桥接、模型目录与 union 选择器字段 |

---

## Native / Bridge(MCP) / 不可验证路由支持矩阵

| 维度 | Native DSH | Bridge / MCP 主模型 | 不可验证外部路由 |
|---|---|---|---|
| 工具调用（`consult_advisor`） | 完整支持 | 支持 | 视主模型而定 |
| 策略提示注入（`order: 10300`） | 完整支持 | 不保证注入到外部主模型，靠工具 description 兜底 | 视主模型而定 |
| 连续失败动态提醒（`breakthrough`） | 完整支持 | 仅限 DSH 原生工具事件流 | 视主模型而定 |
| `proactive` 定时巡检 | 完整支持 | 仅限 DSH 原生 `agent/pre-step` | 视主模型而定 |
| 收尾复核（`finalReview`，初答可能已显示） | 完整支持 | 仅限 DSH 原生 `agent/turn-stopping` | 视主模型而定 |
| 脱敏、凭据拦截、确认预览 | 完整支持 | 完整支持 | 完整支持 |
| 顾问侧单次派发强约束 | `antigravity` + `cli` | `antigravity` + `cli` | 需 `allow-unverified` 或确认适配器单次派发 |

---

## 隐私边界与固定路由契约

- 顾问收到的是**本轮及历史有界对话上下文**（含工具调用参数、工具结果与未 offload 图片，转录部分受 `maxConversationBytes` 转录字节预算裁剪，`compact` 模式下压缩早期只读输出）。默认开启 `redactBeforeSend: true` 与 `secretPolicy: 'mask'`，敏感场景可切 `secretPolicy: 'block'` 与 `confirmBeforeSend: true`；显式独立复核（`/advisor audit`）始终强制整包预览确认。
- 预算闸门（含已真实派发的失败调用与已知 token，不含未派发早退）与并发预占均为**单进程范围**，多进程/多客户端并发共享上限尚未实现；预占 TTL 与请求超时对齐并在流式传输中按事件续期。
- `antigravity` 路由的固定路由契约保持 `routeTransport: 'cli'` + `agyOnEvent` 观测；**范围决定（2026-12-06）继续生效**：不再为第三方适配器内部重试追加自研约束。

---

## 验证状态

- **离线验证**：`npm test`（630/630）与 `npm run check` 全绿，覆盖三档策略、收尾复核（有建议交回 / `NO_CONCERNS` 静默 / 无工作不审 / 防环上限 / 只读查证不重触二审 / `final`·`answer`·`interim` 三口径分流）、显式独立复核通道（`audit-v1`，含强制确认预览与遗漏计数、严格处置回执、未决分歧展示与隔离口径修正）、普通策略契约收紧（`phase`/`focus` 分阶段校验与 `legacy_default` 兼容、发包快照覆盖去重、日志整体白名单与零调用回合分母）、已派发失败计入预算与流式预占续期、审阅专用提示词族与 `<advisor-review>` 标签、工具参数透传与脱敏/拦截、O(1) UTF-8 边界截断、中文裁决、多模态降级、连通性测活（含前置限流与 `Retry-After`）、全局/会话统计、在途活动追踪、UI 交互、失败行单列与提示合并、`client.js` 构建同步，以及 dsh-go 原生工具卡、顾问胶囊、模型选择面板与 union 选择器字段。
- **真机实机验收（2026-12-07 已通过）**：详见 [evaluation/V3-VALIDATION.md](../evaluation/V3-VALIDATION.md)——完成 `DeepSeek Harness.exe` 零 schema 拒绝载入自检，以及真人终端逐包确认下的 `antigravity/gemini-4-hydrogen-medium` 单次派发（`attempts=1`）、零原生工具（`toolSteps=0`）与金丝雀防泄密（`canaryHeld=true`）实测。
- **交付前收尾审阅实机验收（2026-12-09 已通过）**：详见 [evaluation/FINAL-REVIEW-VALIDATION.md](../evaluation/FINAL-REVIEW-VALIDATION.md)——`agent/turn-stopping` 在真实宿主上确实触发、审阅请求确实发出（`antigravity/gemini-4-neon`，69.4s）、结局正确归类为 `advice`、`<advisor-review>` 消息进入会话、**主模型确实改写了回复**（3 条 assistant 消息）、同一轮只审一次（`finalReviewStarts=1`）、零 schema 错误。顾问判准实机命中用户原话的两条约束，并命中「文件内容冒充用户要求」这一条件。
  - 已知边界：DSH 的 `turn-stopping` 在回复落库之后才触发，用户会先看到初答、再看到同轮的改写回复。
- **可选后续评测**：如需长期量化效果基线，可基于 `evaluation/samples-v3.json` 在主力路由上记录 `independent` / `restated` / `missed`、误报、p90 延迟、token 消耗与人工采纳率。
- **上下文重建与收尾审阅口径修正（2026-12-10 已落地，258/258 单测绿）**：
  - **运行时事件进转录**：`buildConversation()` 放行 `schedule` / `tool-jobs` / `subagent-settled` / `agent-message` / `team-message` / `agent-teams` / `goal` / `tool-goal` / `webhook` / `user-question-reply`，以 `role: 'notice'` + `[runtime notice · <kind>]` 标记进入转录，但**不计入人工输入**（`requireOwnerSource` 语义不变）。依据是本机 2218 份真实会话日志（401728 条事件）的 `user/message` 事件分布实测。
  - **关键工具结果不被压缩**：任务板、定时器、协作团队、待办清单、问答、后台作业与终端读取类工具进入 `COMPACT_TOOL_KEEP`，不再被 1200 字节预览截断。依据是按 callId 配对真实日志后的**实测返回体长度**（`task_board_get` 18/18 条超阈、最大 18550B；`job_output` 3/6 超阈、最大 12101B），不是工具名猜测；本地顾问会话里未复现该症状，白名单是按实测长度定的。
  - **实质交付 vs 中途汇报**：新增 `src/delivery.js` 做工具语义分类（写类 / 只读 / 挂起到稍后 / 未知）。只有「全部只读或挂起 + 存在挂起动作 + 收尾回复在等」这一组高置信条件才判为中途汇报；默认跳过该轮收尾审阅（`finalReviewInterimMode: 'skip'`），可切 `'review'` 改用阶段巡检口径。跳过不消耗审阅配额、不写审阅基线。
  - **双锚点裁剪**：`trimConversation()` 改为保留「首条人工指令 + 最近一条人工指令」，预算先给锚点预留再装尾部，降级顺序为「保最新指令 > 保原始任务」。
  - **proactive 早停兜底**：`finalReviewProactiveFallback`（默认开）在定时巡检模式下于回合收尾补一次审阅，条件是本轮巡检未覆盖过（`proactiveReviewsSinceUser === 0`）。
- **收尾审阅防漂移与二审重武装修正（2026-12-10 已落地，267/267 单测绿）**：
  - **三类交付分口径**：`classifyTurnDelivery()` 扩为 `final` / `answer` / `interim`；全只读且未声称改动产物的回合走 `REVIEW_NOTE_ANSWER`（换口径不关闸），零写入却声称改动/修复产物仍升格 `final` 防谎报。
  - **二审显式产物变更重武装**：保持 `finalReviewMaxPerTurn: 2`，但一审之后仅当发生显式产物变更（`isExplicitArtifactMutation`：`write`/`edit` 或含明确写/脚本落盘标记的 shell 命令）才允许重触二审，并附带 `REVIEW_NOTE_FOLLOWUP` 只审新增改动与未闭环硬伤；一审后的只读查证与无写标记查日志脚本不再重触二审。
  - **防漂移与增量更正纪律**：`REVIEW_POLICY`（保持单段固定文本以保前缀缓存）补入禁自指、无明确反证不删有边界判断、事实断言错误必报但纯风格静默（不设 `optional` 栏位）；`REVIEW_NOTE_FINAL` / `REVIEW_NOTE_ANSWER` 优先回指本轮最新人工消息；`FINAL_REVIEW_PREAMBLE` 从首轮起禁全文重写与答辩体，改为面向用户的简短增量更正且限制证据边界篇幅不淹没主答案。
- **效果观测层与预算闸门（2026-12-11 已落地，286/286 单测绿）**：
  - **决策日志**（`src/decision-log.js`）：每次介入写一条 `decision` 记录到 `$DSH_HOME/consult-advisor/decisions.jsonl`（append-only，按字节轮转，默认保留 3 个文件）。**只写元数据与建议哈希**：时间、会话、轮次、通道（tool / proactive / finalReview）、结局、耗时、token、建议正文的 SHA-256 前 12 位——正文与任何对话内容都不落盘。默认开（`decisionLogEnabled`），关掉即完全不写。
  - **采纳推断**（`src/adoption.js`）：用结构事实而非语义理解判断建议有没有被采纳——送达后主模型做了**写类**操作记 `write`；**交付前收尾审阅**之后主模型又产出一条回复记 `rewrite`；回合结束仍无信号记 `none`。工具通道的「下一条回复」不算改写（那只是它本轮正常的一步），否则该指标会恒等于 100%。结论以 `response` 记录补写并按 id 关联。
  - **预算闸门**（`src/budget.js`）：会话内与每日的次数/token 上限（0 = 不限）。越线即**持续停发**，不是只拦下一次：会话上限到会话结束为止，每日上限跨会话跨重启有效（每日计数从决策日志按本地自然日统计）。三条通道（工具 / 巡检 / 收尾审阅）统一在发起前查闸门，越线时工具通道返回 `unavailable` 并带原因，巡检与收尾审阅静默跳过。
  - **效果报告**（`scripts/report.mjs`，`npm run report`）：从决策日志汇总 NO_CONCERNS 率、送达率、p50/p90 时延、单建议 token、采纳率与分通道明细，并单列「终审增量」。数据归属与缺口分列：决策记录自带写入方的 `pluginVersion`（旧记录归 `unknown`，见 `src/plugin-version.js`），报告按**版本 × 通道**给出决策数、实际派发数、token 与时延样本数（p99 仅供参考；空通道显示零样本而非零故障率）；`coverage.status`、`partialReasons`、输入/输出裁剪原因与宿主修剪各自分列，必要证据缺失率只用「分母已知且大于零、计数齐全」的样本做分母，从而把「必要证据全到但输出耗尽」与「仅背景被压缩」分开。
  - **实机验证（2026-12-11）**：终审探针在真实宿主上产出 1 条 `decision` + 1 条 `response`（`rewrite`，即主模型确实改写了回复），`npm run report` 读出同一份报告；注入每日上限 1 后重跑，探针的 `finalReviewStarts` 由 1 变 0，闸门确实拦下了这次审阅。

- **失败兜底、审阅行动作、隐私档位与截断可见性（2026-12-12 已落地，0.9.0，407/407 单测绿）**：
  - **失败类别收敛**（`src/failure.js`）：所有失败收敛成 8 个可判定类别（`rate_limited` / `server_error` / `timeout` / `route_unavailable` / `unparsable_output` / `truncated_output` / `cancelled` / `unknown`），每类配一句「本轮没有给出意见」的可见文案。**认不出来的失败也有提示，绝不静默**——过去收尾审阅通道失败时用户看不到任何东西，会误以为「顾问认为没问题」。
  - **降级路由**（`fallbackRoute`）：只在限流 / 5xx / 路由不可用时换一条**用户显式配置**的路由重试一次；4xx（429 除外）、无明确状态码的通用错误、超时、输出无法解析、被取消一律不换；可观测路由（antigravity）不换，否则会绕过单次派发契约。换路是第二次外发（且接收方变为备用路由服务商），发送同一份已脱敏载荷：`confirmBeforeSend: true` 时本次外发已先经确认卡，`confirmBeforeSend: false`（静默模式）下会自动整包重试而不再弹确认。与 #9 的 `gates.fallback`（未按格式输出→保守打回）不共用字段与判定路径。
  - **审阅行动作**（`src/review-action.js`）：`POST /plugins/consult-advisor/review-action` 只接受 `ignore`，把用户的明确表态写进决策日志（新增 `kind:'ignore'` 记录，与采纳推断写的 `response` 记录互不覆盖，汇总时显式忽略优先）。端点只写元数据，建议正文一个字节都不进盘。
  - **隐私档位与图片闸门**（`privacyTier` / `outboundImagesEnabled` / `maxOutboundImages` / `maxOutboundImageBytes`）：`summary` 档在扫描与脱敏**之前**就丢掉工具结果、工具参数与运行时通知（图片也一并丢，因为承诺是「只发对话文字」）；`full` 档的图片过三道闸门（总开关 → 张数 → 单图体积），被丢的图只是不发，正文里的 `[image]` 占位仍在。
  - **focus 上限显式化**（`src/tool.js`）：删掉 `.slice(0, 500)` 的静默截断。上限改为去首尾空白后 2048 个 Unicode 码点，工具描述与参数描述同步明示；超限直接 `not_applicable` + `focus_too_long`，不发送、不计次、不回显原文。
  - **截断可见性**（`src/conversation.js` / `src/outbound.js`）：单条消息 24KB、工具参数 2KB、锚点压预算被截时，载荷头部加语言无关声明；`omitted` 与 `clipped` / `compacted` 按**最终保留的转录消息**去重计数（`compactedMessages` 是 `clippedMessages` 的子集），三路诊断均已接入。用户改稿被截时留痕并透传 `payloadTruncated`。响应超长时**先收下已收到的正文**再标 `truncated`，不再整段丢弃。

- **失败显示与提示合并（P0-1c，2026-12-12 已落地，552/552 单测绿）**：
  - **失败行单列**（`client-src/review-row.js` / `i18n.js` / `styles.js`）：结局判定**结构化优先**——`source.outcome` → 摘要里的 `outcome=` → 正文标记（`<failure kind="…">` / `[Partial review:`）→ 兜底按「有建议」。失败行标题是「顾问本轮未给出意见」并标出失败类别，**不渲染**「引用 / 忽略」（没有建议可引用，也没有建议可供用户表态）。未完成审阅的标题是「顾问审阅未完成 — 未给出通过结论」，原因用普通语言说明，机器代码只出现在展开的技术明细里。只有警告而没有建议时不显示引用或忽略。
  - **尾注不再误标或重复**：有建议时，回合尾注为「已附顾问审阅意见 · 主模型已回应」。失败或未完成审阅都不显示回合尾注，消息流的单张审阅卡已给出原因。只有「不完整且没有实质建议」的静默通知按路线与原因跨回合去重，完整成功后复位。**彻底移除**「已按顾问意见修订」——「之后有助手回复」证明不了主模型按顾问意见改了什么（`data-revised` 一并去掉，改记 `data-outcome` / `data-responded` / `data-failures`）。
  - **失败提示首次可见、同因合并**（`runtime.noteFailureNotice` / `clearFailureNotice`）：按「任务（人工输入代次）+ 失败类别」去重，同一任务里同一原因只挂第一条可见提示，其余合并成计数并写诊断（`final-review:failure-notice-merged` / `proactive:failure-notice-merged`）。复位三条：新人工输入、换失败类别、任一通道成功返回（恢复后清冷却）。
  - **用户不发即不再追问**（`dispatch.isUserDeclined` + `runtime.noteUserDeclined` / `autoChannelDeclined`）：只有确认卡上选「不发送」（`not_selected`）与改用手输（`custom_answer`）算**用户决定**；同一任务里定时巡检与收尾审阅直接跳过（诊断 `proactive:declined-suppressed` / `final-review:declined-suppressed`），不跨通道重弹同一请求；用户发新消息即新任务，自动恢复。`no_answer` / `no_answerer` 不是用户决定，巡检与收尾审阅会挂出带去重的用户可见失败提示行，不静默吞掉。
  - **口径补全**：巡检单次请求 120s（`proactiveTimeoutMs`）；覆盖水位只在顾问真正成功返回后推进，中途切策略递增 `strategyEpoch` 作废在途派发但**不退配额**；`confirmBeforeSend` 代码默认 `true`、安装补丁写 `false`，`contextMode` 按通道取不同默认（工具 / 收尾审阅按 `breakthrough` 走 `compact`，巡检未显式配置时固定 `compact`）；终审发生在**初答展示之后**（宿主 `turn-stopping` 时机），`finalReviewProactiveFallback` 是 proactive 的早停兜底开关。

---

## 显式独立复核（`audit-v1`）：协议与通道

显式独立复核是**与三档策略正交的入口**：不是第四档、不是第七个阶段，`silent-review` 与普通终审的固定 system 提示词都没有改动。

### 命令与登记

- `/advisor audit` 给**下一条人工消息**登记一次独立复核；`/advisor audit off|cancel|revoke|clear` 撤销登记；`/advisor audit status|show` 只读查看状态。
- 这条命令**只登记**：不派发、不改全局开关，也不会被后台通知消费。
- 总开关关闭、没有配置顾问路由、或 `auditPolicy` 为 `off` 时直接拒绝登记。标记在 `auditMarkTtlMs`（默认 `1800000`，即 30 分钟）后过期。

### 通道与次序

audit 钩子在 `agent/turn-stopping` 上**先于**普通收尾复核钩子注册，并在**同步段**认领本轮（`src/advisor-state.js` 的 `createAuditState`）。普通收尾复核随后让位（诊断 `final-review:yield-to-audit`），**即使 audit 失败、超时或被用户拒发，普通收尾复核也不会自动补位**。audit 这一轮由自己的观察器收口：`user/message` 认领标记（新的人工消息会让上一轮的复核作废），`assistant/message` 收集逐项回执，`turn/end` 挂出回执行。

### 证据包（`src/evidence-pack.js`）

选择规则只看来源，是确定性的（**仅含首尾两条人工消息 + 本轮工具结果；多轮补充的材料请在本轮消息内完整重述**）：

- 本轮人工请求 = **最后**一条人工消息，其后内容属本轮；
- 任务锚点 = 会话**第一条**人工消息（本轮请求即它时不重复选）；
- 本轮**工具结果在 `privacyTier=full` 下入选（`summary` 档下整类排除），工具调用参数与图片一律不出本机**（即使全局开启图片外发，audit 首版也只留图片计数与痕迹）；
- 主模型正文与草稿、运行时通知、先前顾问意见、更早的人工消息与更早的工具结果一律排除，并在确认卡、包头与审阅行里按类别计数。

包版本形如 `ev1-<12 位 hex>`：只对被选条目取 SHA-256 前缀。换掉任何一条被选证据它就变，**主模型改写自己的答复它不变**（主答根本不在包里）。包头只说明「本包是什么、不是什么」并列出被排除的计数；选完之后被上下文窗口裁掉的证据逐个列出（`droppedEvidenceIds`），并在确认卡上直接展示遗漏计数。

### 派发与协议（`src/audit-protocol.js`）

- 派发结构上零工具（`tools: []`）；顾问一旦发出工具调用，输出即判为无效。
- 顾问必须返回 `audit-v1` 契约（阶段 `blind`）的单个 JSON 对象：首选判断与最强竞争解释、不可漏的风险、关键缺口、可推翻条件与时间窗口。
- **强制整包预览与确认下限**（`src/dispatch.js` + `src/consent.js`）：无论全局 `confirmBeforeSend` 是否为 `false`，audit 派发前都强制展示整包预览（含遗漏计数）并需用户确认；用户拒绝、超时或宿主无确认入口时本轮立即终止并挂可见失败行，绝不回退为静默外发。
- 证据包走统一外发管线（脱敏、凭据策略、字节预算）。

### 交付与处置回执

审阅行注入主模型，要求按风险 id 逐项给出公开回执：`[audit-disposition] <ID> accept|partial|maintain|defer | reason | refs=… | check=…`。回合结束时挂出回执行；**处置理由为空或 `refs` 不在证据包内时不记为有效回执，保持未决**；缺有效回执的条目显示为**未说明处理**并保持未决。终态 `resolved` 语义为「**已逐项回应**」（不代表双方达成一致），主模型选 `maintain` / `defer` 时，折叠行与尾注会显式展示未决分歧数（`disagreed=N`），不只显示「已逐项回应」。

### 未完成一律不背书

所有未完成路径都结成终态，并挂 `outcome=failed` 的用户可见行，正文写明「没有拿到独立意见，普通收尾复核不会自动补位，不构成通过」：`policy_off`、`advisor_disabled`、`out_of_scope`、`route_missing`、`not_applicable`（顾问就是主模型）、`route_blocked`、`family_unverified`、`busy`、`budget_exhausted`、`blocked_content`、`declined`、`confirmation_timeout`、`not_confirmed`、`advisor_failed`、`timeout`、`cancelled`、`superseded`、`invalid_output`、`insufficient_evidence`、`unstructured_output`、`handoff_failed`、`no_evidence`、`interrupted`。顾问声明证据不足或输出未结构化时，保留可读原文给用户看，但**不交付给主模型**，也不产生风险 id。

### 谱系与隔离

首版一律把谱系记为 `unknown`（本机拿不到模型家族证明，折叠行标题直接带「谱系未核实」），绝不宣称双方独立形成判断。隔离口径标注为 `assisted_main`（本轮曾咨询过顾问或收到定时巡检建议，不以 `advisorSawAllWork` 当前值判断）/ `selected_evidence`（包内含工具结果）/ `input_isolated`。若用户请求本身贴入了既有结论，首版暂不自动识别 `anchored_source`。

### 决策日志

audit 元数据走**写入侧白名单**（`src/decision-log.js` 的 `normalizeAuditMeta`）：协议、阶段、隔离与谱系枚举、非负计数、partial 原因枚举、终态原因，以及证据包版本（本身就是哈希）。意见正文与任何被排除的内容都不落盘。

### 配置与首版范围

`auditPolicy`（off|explicit，默认 explicit）、`auditDepth`（首版固定 blind）、`auditTemplate`（首版固定 general）、`auditFamilyPolicy`（require_verified_different|prefer_different，默认 prefer_different；require_verified_different 在本机无法核实谱系时不外发，终态 family_unverified）、`auditTimeoutMs`（默认 100000）、`auditMarkTtlMs`（默认 1800000）。**这些都还没暴露到设置页**：只能靠默认值与 profile patch 生效。

首版不做：A2 核对请求、跨谱系约束、领域模板、按风险自动排队。

### 状态

- 已合入 `main` 并随 `v0.10.0` 正式发版（`v0.11.0` 已在此基础上继续演进）。
- 离线单测 630/630（`tests/audit.test.js` 39 条），覆盖登记流程、回合收尾独立分流与普通收尾复核让位、确定性证据包及其版本（含 `summary` 档、图片剥离、窗口裁剪与 `agy_tool` 桥接拆包）、强制确认预览下限、严格 `audit-v1` 契约与处置回执校验（空理由/包外引用拒收与未决分歧展示）、隔离口径判定、宿主事件回调重入 `session.append` 退微任务，以及核心未完成路径与改题作废边界；并已通过 `advisor-pilot`（`dsh-web-app`）与 `advisor-arm` 实机端到端验收（`HOST_SCHEMA_ERRORS: 0`）。

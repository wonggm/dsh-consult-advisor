# dsh-consult-advisor · DSH 顾问模式

[English](README.md) · [简体中文](README.zh.md)

[![npm](https://img.shields.io/npm/v/dsh-consult-advisor?registry=https%3A%2F%2Fregistry.npmjs.org)](https://www.npmjs.com/package/dsh-consult-advisor)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1%20%3C0.3.0--0-blue)](package.json)

> **给你的主模型配一位只读、零权限、关键时刻才开口的独立顾问。**
> 主模型干活时，可以在关键时刻请第二模型复核对话上下文与工具参数（受字节预算裁剪，`compact` 模式下压缩早期只读输出）。节点把关默认不追加回合收尾的自动复核，与 MiniMax Code 普通模式的按需咨询一致。可选的收尾复核默认关闭；开启后，真有硬伤才打回补充或改写，判断无必改硬伤（`NO_CONCERNS`）时保持静默。对齐 [MiniMax Code 顾问模式](https://code.minimax.cn/docs/code/agents/advisor)，并扩展至多场景疑难会诊与主动巡检。

![dsh-consult-advisor 概览](assets/preview.zh.png)

| 担心什么 | 本插件怎么做 |
|---|---|
| 乱改文件 / 越权操作 | **零执行权**：顾问没有工具、没有读写权，只返回书面建议，最终由主模型核验交付 |
| 频繁插嘴打断节奏 | **默认安静**：节点把关只在主模型请求时咨询；可选的收尾复核在无必改硬伤时静默放行，仅发现硬伤或证据冲突时介入 |
| 对话与密钥外泄风险 | **外发默认脱敏**：路径、邮箱、长编号与高置信凭据自动打码或拦截（见 [`src/outbound.js`](src/outbound.js)） |
| 开关与设备支持 | **免重启切换**：模型菜单 / 设置页 / `/advisor` 同步生效；支持 DSH 桌面端与 [DSH Go 手机端](#dsh-go-手机端) |

**30 秒上手：**

```bash
dsh plugin --profile desktop add dsh-consult-advisor
```

> 装完在 **插件** 页启用，然后打开输入框的模型菜单，进入 **顾问** 选好第二模型即可开用。
> 直达：[Discover 插件市场](#方式三discover-插件市场) · [三档协作模式](#三档协作模式) · [三条同步入口](#三条入口同一份活配置) · [显式独立复核](#显式独立复核advisor-audit) · [核心特性](#核心特性) · [DSH Go 手机端](#dsh-go-手机端) · [数据与隐私](#数据与隐私) · [配置参考](#配置参考) · [设计文档](docs/DESIGN.zh.md) · [路线图](docs/ROADMAP.zh.md)

## 适用场景与快速定位

| 你想解决什么问题 | 推荐入口 / 模式 | 直达位置 |
|---|---|---|
| **代码审查 / Debug 卡壳** | `minimax`（节点把关）或 `breakthrough`（疑难会诊） | [三档协作模式](#三档协作模式) |
| **论文核验 / PPT 结构审校 / 方案取舍** | `breakthrough` + 可选的收尾复核 `finalReview` 额外把关 | [三档协作模式](#三档协作模式) |
| **长任务无人值守定时巡检** | `proactive`（隐藏工具，每 N 步自动审阅） | [三档协作模式](#三档协作模式) |
| **只给指定主力模型配顾问** | `scope: selected` + `mainModels` 白名单 | [配置参考](#配置参考) |
| **命令行快速开关、测活、查宿主模型** | `/advisor`、`on\|off\|status\|test\|models\|reset` | [三条入口，同一份活配置](#三条入口同一份活配置) |
| **要一次针对下一轮的显式独立复核** | `/advisor audit`（登记 / 撤销 / 查看） | [显式独立复核](#显式独立复核advisor-audit) |
| **DSH 桌面端与手机端共用** | 桌面模型菜单/设置页 + DSH Go 原生卡片与选模面板 | [DSH Go 手机端](#dsh-go-手机端) |
| **外发脱敏、凭据拦截与预览确认** | `redactBeforeSend` / `secretPolicy` / `confirmBeforeSend` | [数据与隐私](#数据与隐私) |

> **与 DSH 0.3 内置能力的定位边界**：本插件专注**独立第二模型书面核对**（只读上下文、零工具、不审批或拦截工具动作），与宿主侧的动作审批实验插件（如 `dsh-experimental-auto-review`）和全局执行时间线（`dsh-timeline`）职责正交、互不替代。

## 安装

### 方式一：npm（推荐）

在 Profile 的 `cordis.patch.yml` 中启用并配置（或装完后直接在设置页里填写）：

```yaml
- id: consult-advisor
  name: 'dsh-consult-advisor'
  config:
    enabled: true
    provider: your-provider
    model: your-model
    strategy: minimax
```

### 方式二：GitHub 源码

```bash
dsh plugin --profile desktop add github:raj601822-debug/dsh-consult-advisor
```

本包不需要构建步骤（`client.js` 已随仓库提供），因此不需要为构建脚本额外放行。

### 方式三：Discover 插件市场

本仓库自带一份 format 1 索引，托管在 GitHub Pages：

```
https://raj601822-debug.github.io/dsh-consult-advisor/index.json
```

在 DSH 里：**插件 → 实验性插件 → 自定义插件市场** 打开开关，再到 **发现 → 添加索引源** 粘贴上面的地址。

社区索引同样在收录中：[开放插件市场](https://dshopen.org/zh/)（收录申请已提交）、
[DSH Marketplace](https://dshmarketplace.dev/zh/)（按 `dsh-plugin` topic 自动收录，npm 包发布后出现在列表里）、
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)（收录 PR 已提交）。

## 三条入口，同一份活配置

设置页、输入框模型菜单、`/advisor` 写的是同一份配置，永远同步，改完立即生效，无需重启宿主。

| MiniMax Code | 本插件 | 落地位置 |
|---|---|---|
| 设置 → **顾问 (Beta)** 全局开关 | 设置页「顾问」小节（开关、模型、推理强度、三档策略、生效范围、测试应答） | `client.js` 注册 `settings.section` |
| 输入框模型菜单 → 顾问 → 选模型 | 宿主模型菜单里的「顾问」行打开对齐 MiniMax Code 的选择面板。菜单与已启用的输入框模型按钮都使用 MiniMax 的顾问图标；选「无」即关闭顾问；选中模型后可从底部进入独立的推理强度视图。设置页保留顾问开关、加入方式与间隔，DSH 特有选项收在高级设置中。 | `client.js` 注册 `conversation.input.model.options` 与 `conversation.input.model.pane` |
| `/advisor` 斜杠命令 | `/advisor`、`/advisor on\|off\|status\|test\|models\|reset\|provider/model`、`/advisor audit [off\|status]` | `src/advisor-command.js` |

### 显式独立复核（`/advisor audit`）

`/advisor audit` 给**下一条人工消息**登记一次独立复核；`/advisor audit off|cancel|revoke|clear` 撤销登记，`/advisor audit status|show` 只读查看状态。这条命令**只登记**：不派发、不改全局开关，也不会被后台通知消费。总开关关闭、没有配置顾问路由、或 `auditPolicy` 为 `off` 时直接拒绝登记；标记默认 30 分钟过期（`auditMarkTtlMs=1800000`）。

- **通道与次序**：回合收尾时 audit 通道独立分流——它**先于**普通收尾复核注册，并在同步段 claim 本轮，普通收尾复核因此让位；**即使 audit 失败、超时或被用户拒发，普通收尾复核也不会自动补位**。audit 是**与三档策略正交的显式入口**：不是第四档、不是第七个阶段，silent-review 与普通收尾复核的固定 system 提示词都没有改动。
- **证据包（确定性，按来源正选；仅看首尾两条人工消息 + 本轮工具结果）**：本轮人工请求 = 最后一条人工消息，其后内容属本轮；任务锚点 = 会话第一条人工消息（本轮请求即它时不重复选）；**多轮补充的材料请在本轮消息内完整重述**；本轮工具结果在 `privacyTier=full` 下入选（`summary` 档下整类排除），**工具调用参数与图片一律不出本机**（即使全局开启图片外发，audit 首版也只留图片计数与痕迹）；主模型正文与草稿、运行时通知、先前顾问意见、更早的人工消息与更早的工具结果一律排除，并在确认卡、包头与审阅行里按类别计数可见。包版本形如 `ev1-<12 位 hex>`，只随被选材料变化——**改写主答不改变包版本**。
- **派发与强制确认下限**：结构上零工具（`tools: []`）；顾问返回 `audit-v1` 的单个 JSON 对象（阶段 blind）；**无论全局 `confirmBeforeSend` 是否为 `false`，audit 派发前都必须通过既有确认卡展示整包预览（含遗漏计数）并由用户确认**；用户拒绝、超时或宿主无确认入口时本轮 audit 终止且挂可见失败行，绝不回退为静默外发。
- **交付与已逐项回应口径**：审阅行注入主模型，要求按风险 id 逐项给出公开回执 `[audit-disposition] <ID> accept|partial|maintain|defer | reason | refs=… | check=…`；回合结束时出回执行。**处置理由为空或 `refs` 不在证据包内时不记已逐项回应（`resolved`），保持未决**；无有效回执的条目显示为未说明处理并保持未决。`resolved` 语义为「**已逐项回应**」（不代表双方已达成一致）；主模型选 `maintain` / `defer` 时，折叠行会显式标注未决分歧数，不只显示「已逐项回应」。
- **未完成一律不背书**：策略关、总开关、范围外、路由缺失、同模型、路由契约、谱系未核实、并发、预算、内容阻断、用户拒发、顾问调用失败、超时、取消、契约不符、证据不足、输出未结构化、交回失败、回合中断/已结束——全部结成终态并挂 `outcome=failed` 的用户可见行，正文写明「没有拿到独立意见，普通收尾复核不会自动补位，不构成通过」。顾问声明证据不足或输出未结构化时保留可读原文，但**不交付给主模型**。
- **谱系与隔离如实标注**：首版谱系一律 `unknown`（本机无法核实模型家族，折叠行标题直接带「谱系未核实」）；隔离口径为 `assisted_main`（本轮曾咨询过顾问或收到巡检建议，不以 `advisorSawAllWork` 当前值判断）/ `selected_evidence`（包内含工具结果）/ `input_isolated`，**不宣称双方独立形成**。若用户请求本身贴入了既有结论，首版暂不自动识别 `anchored_source`。
- **配置**（**尚未暴露到设置页**，只能靠默认值与 profile patch 生效）：`auditPolicy`（off|explicit，默认 explicit）、`auditDepth`（首版固定 blind）、`auditTemplate`（首版固定 general）、`auditFamilyPolicy`（require_verified_different|prefer_different，默认 prefer_different；require_verified_different 在本机无法核实谱系时不外发，终态 family_unverified）、`auditTimeoutMs`（默认 100000）、`auditMarkTtlMs`（默认 1800000）。
- **首版不做**：A2 核对请求、跨谱系约束、领域模板、按风险自动排队。

状态：0.12.0-rc.5 预发（面向 DSH 0.3.0-rc.1，含 0.11.4 全量 CT-06 输出完整性与独立审查 7 项 P1 + 高价值 P2 修复：残缺盲审零风险显式告警、结构化盲审字节裁剪记账、宿主修剪替换去重与尾锚点防伪造、antigravity 零观测丢弃守卫、输入预算硬顶钳制及 0.3 生命周期异常安全）。

## 三档协作模式

| 模式 | 配置值 | 适用场景与行为 |
|---|---|---|
| **节点把关** | `minimax`（默认） | 主模型在动手前、卡住、换方向、认为任务完成时请求顾问；输出约 300 词精炼三段复核，默认 `full` 上下文，单轮上限 4 次。运行时默认不追加收尾的自动复核 |
| **疑难会诊** | `breakthrough` | 编程、论文、PPT、学习、方案取舍等常见多步任务：常规直出任务尽量少打扰，遇难题（`solve`/`decide`）、证据冲突或连续工具失败 ≥2 次时介入；新装默认 `compact` 压缩早期只读输出，单轮上限 2 次 |
| **定时巡检** | `proactive` | 隐藏 `consult_advisor` 工具，由运行时在 `agent/pre-step` 每隔 `reviewEverySteps`（默认 10 步）自动请顾问审阅进展；新装默认 `compact`，异常时 fail-open 不阻塞主循环 |

三档模式之外还提供一个可选的额外兜底：**收尾复核（初答可能已显示）**（`finalReview`，默认关闭）。
开启后，回合收尾时（`agent/turn-stopping`）由运行时确定性地请顾问复核一次——对应上游
MiniMax Code 0.8.5 的 `createFinalReviewHook`。它适合希望「即使模型从不主动请求，顾问也看过交付物」的用户；
有建议就把建议交回主模型，让它补充或改写回复；顾问判断无必改硬伤（`NO_CONCERNS`）时保持静默。
节点把关默认关闭这条额外路径，保持与 MiniMax Code 普通模式一致的按需节奏。

> **边界与兼容性说明（开启收尾复核时）**：由于 DSH 宿主的 `agent/turn-stopping` 在初答落库后才触发，
> 初答仍会保留在会话记录中（**收尾复核发生在初答展示之后**，不是交付前拦截）；插件在客户端把
> `<advisor-review>` 渲染为折叠的「顾问审阅建议」行，并在后续回复下方标注
> 「已附顾问审阅意见 · 主模型已回应」（不删除初答、也不改动宿主全局折叠设置）。
> 尾注**不再断言**「已按顾问意见修订」——「之后有回复」证明不了主模型按顾问意见改了什么。
> 顾问本轮没给出意见时（失败 / 超时 / 未确认），这一行**单列**为「顾问本轮未给出意见」并标出失败类别：
> 没有建议可引用，也没有建议可忽略，所以不显示「引用 / 忽略」。失败或未完成的审阅只显示这一张卡，
> 不再显示回合尾注。未完成审阅用普通语言说明对话被裁剪、图片遗漏等原因；机器代码只放在展开的技术明细里。
> 只有警告而没有建议时，绝不把它显示成已附建议。
> 此外，DSH 仍在持续迭代，后续 `agent/turn-stopping` 时机或客户端对话契约是否调整尚未可知，
> 宿主升级后建议重跑 `node evaluation/probe-final-review.mjs` 复核。

### 受控多批工具复核

多批证据复核只作用于主动 `tool` 通道。将 `multiBatchEnabled=true` 后，当单包预算装不下必要证据时，规划器才会拆分发送；`maxBatchesPerReview` 限制证据分块数为 1–16（默认 `6`），`maxChunkRetries` 限制每个失败证据分块的补发次数为 0–3（默认 `1`）。证据分块之后还会有一次综合调用，因此确认预览同时列出逻辑调用数与包含备用路由在内的最坏物理派发数。

只要形成可行的多批计划，即使 `confirmBeforeSend=false` 也必须先对整份计划确认一次。确认绑定精确的分块正文与边界、`planVersion`、计划调用与重试/最坏派发上限、图片与截断标志，并由守卫校验路由与设置指纹；内容、分块边界、批次数、路由或相关设置变化都会使原批准失效。明确拒绝、未回答、超时或宿主没有确认入口时，结果会以可见终态结束且零派发。普通单包工具调用仍遵循原确认开关。自动收尾复核与 proactive 不继承此开关，始终单包并沿用既有裁剪/覆盖率报告；任一分块失败或综合输出被截断时，覆盖率保持 partial，完整覆盖基线不推进。

## 核心特性

- **有界对话上下文 + 工具调用参数（可裁剪与压缩）**：重建用户消息、助手正文、工具调用参数与结果、未 offload 图片块及 10 类运行时通知（`schedule` / `webhook` / `tool-jobs` / `team-message` / `agent-teams` / `subagent-settled` / `agent-message` / `goal` / `tool-goal` / `user-question-reply`；排除宿主时间/记忆/目录等系统快照与 `outcome=failed` 失败提示），转录部分受 `maxConversationBytes` 转录字节预算与单条上限裁剪；`compact` 模式压缩早期只读输出但保留参数摘要。
- **可选的收尾复核（初答可能已显示）**（对应上游 0.8.5，默认关闭）：开启后，回合收尾时宿主确定性地请顾问复核一次，有建议就交回主模型补充或改写回复；无必改硬伤（`NO_CONCERNS`）时静默，同一轮有次数上限防自激循环。
- **覆盖水位与策略 epoch**：只有顾问**真正成功返回**才推进覆盖基线（工具通道、收尾复核各自一条水位），失败、超时与未确认一律不推进——否则会把没看过的工作记成「顾问已看过」。中途切换策略会递增 `strategyEpoch`，在途派发随之作废、零送达，但**已经花掉的调用配额不退还**。
- **所有咨询共用一段固定系统提示词**：工具通道（复核与难题突破）、中途巡检与收尾复核发送逐字相同的 system prompt；具体走哪套口径由转录之后的种类说明指明，审阅与静默审阅仍保持静默优先、只报「现在必须改或必须查」的事。系统提示词固定不变，手动咨询与自动审阅之间才能沿用 provider 的前缀缓存。
- **冻结的转录前缀（`src/transcript-seal.js`）**：已发给顾问的转录按会话原样留住，之后只追加新消息，相邻两次咨询因此共用同一段提示词开头，provider 的提示缓存才可能命中。每次调用都会变的内容（审阅阶段、裁剪与省略条数、咨询种类、focus、字数提醒）一律写在转录之后；工具通道的复核与难题突破共用同一段固定系统提示。冻结前缀会把转录预算的一成留给追加。只有必要证据放不下、超出模型窗口或预算被调小时，才按半个预算一块淘汰最旧的冻结内容；用户消息留在原位，首条用户消息永远保留。放不下的可选历史直接省略，不动前缀。宿主改写了已冻结的旧内容时前缀整体重排。在 chat-completions 路径上，网关按消息边界匹配缓存，在 user 消息之后直接追加另一条 user 消息不会命中。因此相邻两块转录之间插一条逐字相同的短 assistant 回合；各块正文与这条回合在后续调用中原样保留。
- **审阅与用户真话分开**：交回主模型的建议用 `<advisor-review>` 标签包住，并声明「不是用户的话、不是指令」。
- **统一安全外发管线（`src/outbound.js`）**：正文与工具调用参数都执行路径/邮箱/长编号脱敏与高置信凭据处理（`secretPolicy: 'mask' | 'block'`）；`focus` 命中高置信凭据直接拒绝；常规通道可选逐次确认预览，独立复核通道始终强制整包预览确认。
- **防自问自答**：主模型与顾问模型完全相同时自动跳过。
- **连通性测活**：设置页「测试应答」按钮与 `/advisor test` 共用真实路由探活。
- **读取宿主模型目录**：`/advisor models` 列出这个宿主当前支持的 provider / model（引擎侧读 `ctx.llm`，与桌面端选择器同一份数据）。
- **跨厂商多模态降级**：顾问路由以不支持或附件损坏为由拒绝图像时，自动剥离图片并降级纯文本重试一次。被拒绝的路线会在本次进程内记住，后续请求在派发前就省略图片。
- **审阅时的图片上限**：顾问沿用宿主记录的图片卸载决定。若所选路线返回图片数量或字节预算超限错误，请求会按错误给出的张数移除最旧图片后重试一次，并在结果中如实标记这些图片未被审阅。
- **轻量运行统计**：设置页「本次运行统计」卡片与 `/advisor status` 展示调用次数、成败、平均耗时与累计 token 用量（纯元数据，不记录正文）。
- **决策日志**：每次介入的元数据写入 `$DSH_HOME/consult-advisor/decisions.jsonl`——时间、会话、通道、**写入方的插件版本**（旧记录归 `unknown`）、结局、耗时、token（合计与未缓存输入、缓存读、缓存写、输出四桶）与建议正文的 SHA-256 前 12 位。**正文与任何对话内容都不落盘**；按字节轮转，默认保留 3 个文件，可在设置里关掉。
- **采纳推断**：建议送达之后主模型做了什么，决定这条建议算不算数——做了写类操作记 `write`，收尾复核后补充/改写了回复记 `rewrite`，回合结束仍无信号记 `none`。
- **预算闸门（单进程范围）**：会话内与每日的顾问调用次数与 token 上限（0 = 不限）；**已真实派发的失败计入次数与已知 token，未派发早退不计**；越线后持续停发，每日上限跨会话、跨重启有效，状态面板会提示已停发；并发预占按请求超时对齐并在途续期。注意：预算与并发保证为**单进程范围**，多进程/多客户端并发共享上限尚未实现。
- **效果报告**：`npm run report` 从决策日志汇总 NO_CONCERNS 率、送达率（以发起次数为分母并扣除 `delivery=failed`）、p50/p90 时延、单建议 token（分子分母同口径）、采纳率与分通道明细，并单列「终审增量」；另按**版本 × 通道**给出决策数、实际派发数、token 与时延样本数（p99 仅供参考，空通道显示零样本而非零故障率），并把 `coverage.status`、`partialReasons`、输入/输出裁剪原因与宿主修剪分列。必要证据缺失率只用分母已知且大于零、计数齐全的样本做分母；「必要证据全到但输出耗尽」与「仅背景被压缩」分开计。
- **失败可见**：所有失败收敛成可判定类别（限流 / 5xx / 超时 / 路由不可用 / 输出无法解析 / 输出被截断 / 取消 / 未知），每类都明说「本轮没有给出意见」——认不出来的失败也绝不静默。失败行在客户端**单列**，禁用「引用 / 忽略」与「已附意见 / 已按顾问意见修订」口径。
- **失败提示首次可见、同因合并**：同一任务里同一个失败原因只挂第一条可见提示，其余合并成计数（诊断日志里留 `*-failure-notice-merged`）；换任务、换原因或任一通道成功后冷却清零。
- **用户不发即不再追问**：用户在确认卡上明确选「不发送」或改用手输后，**同一任务**里的自动通道（定时巡检、收尾复核）不再追问，也不跨通道重弹同一请求；用户发新消息即新任务，自动恢复。卡片没被回答（`no_answer`）或宿主没有确认入口（`no_answerer`）不算用户决定。
- **巡检请求时限**：定时巡检单次请求 120s（`proactiveTimeoutMs`，可 patch）；超时按 `timeout` 归类并 fail-open，不阻塞主循环。
- **降级路由**：配置 `fallbackRoute` 后，主路由限流 / 5xx / 不可用时换那条路由重试一次（4xx 除 429、无状态码通用错误、超时、输出无法解析、取消不换路；可观测路由不换，避免绕过单次派发契约；静默模式下会直接向备用路由整包重试，不再弹确认）。
- **审阅行动作**：审阅行可「引用到输入框」或「忽略」；「忽略」把用户的明确表态写进决策日志（只记元数据），汇总时显式忽略优先于推断。
- **隐私档位与图片闸门**：`privacyTier=summary` 只外发用户与助手的文字轮次；`full` 档的图片过总开关 / 张数 / 单图体积三道闸门。
- **截断可见**：单条消息、工具参数、锚点压预算、整条省略、用户改稿被截，都会在载荷或结果里明说，不再静默切掉尾部。
- **零依赖模块化前端**：`client-src/` 下的源码模块由零依赖脚本生成单文件 `client.js`。

## DSH Go 手机端

本插件兼容 [DSH Go](https://github.com/ccch1mneyyy/dsh-Go)（DSH 的第三方手机 App）。适配分两层：

| 位置 | 需要什么 | 覆盖范围 |
|---|---|---|
| **原生工具卡** | 工具的 `output.presentationMeta` 里放 `{"dsh-go/view": …}`（见 `src/dsh-go/card.js`） | **所有主机**：顾问建议在 dsh-go App 里画成卡片，其他主机照旧显示通用工具行 |
| **胶囊 → 顾问模型切换** | `package.json` 的 `dshGo` 清单 + `ctx.dshGo` 宿主半侧（见 `src/dsh-go/host.js`） | **装了 dsh-go 桥接的主机**：输入框胶囊行里的「顾问」胶囊点开为单屏视图：**顾问开关、收尾复核、分段式思考深度**与**下级单列服务/模型目录**；更多设置与运行统计可在「切换官方网页版 → 设置 → 顾问」查看 |
| **原生配置与模型目录** | 同上 + `ctx.llm` 的模型目录（见 `src/dsh-go/model-catalog.js`） | 同上：「选择顾问模型」面板列出**这个宿主当前支持**的 provider / model，点选即写入全局配置并启用 |

要点：

- `ctx.dshGo` 只在装了桥接的主机上存在，所以用 `ctx.inject(['dshGo'], …)` 挂载，**不写进插件顶层 `inject`**——否则没桥接的主机上整个插件起不来。
- **手机端的原生配置表单现在有真正的下拉**：`provider` / `model` / `Strategy` / `Scope` / `Reasoning effort` 这些字段在 schema 里是 **union-of-consts**，dsh-go 会把它们画成选择器（`string` 字段只能手填）。下拉里的选项来自**这个宿主当前支持的模型**——插件在启动时读 `ctx.llm.listProviders()` / `listModels()`，就地重建这几个字段的 schema（宿主每次读配置都会重新序列化 schema，所以立刻生效）。模型下线的旧值仍会被保留为合法选项，不会让插件加载失败。
- 面板里换 provider 会**同时校正 model**（新 provider 目录里没有旧 model 就退回它的第一个模型），不会留下配不上的路由。
- 面板**只推聚合数字，不含会话正文**；顾问建议正文本来就会作为工具结果进对话记录，所以工具卡里可以显示。
- 面板不显示「主模型 credits」：倍率要读 profile 的 `creditMultiplier`，宿主不暴露它，插件侧也还没接线——宁可少一行，也不显示恒为 0 的编造值。
- 想知道这个宿主支持哪些模型，随时可以 `/advisor models`（任何主机都能用，不限 dsh-go）。
- 手机本机引擎装插件：在 App 的「终端」里执行 `dsh plugin --profile web add /绝对路径/你的插件`；远程主机在主机上执行。
- 校验：`node sdk/plugin-kit/bin/check.mjs . --load`（dsh-go 仓库的 SDK，未发布到 npm，需在仓库内引用）。


## 数据与隐私

顾问模型会收到你的对话内容（默认已脱敏）。请按你对该模型服务的信任程度配置：

| 配置 | 默认 | 作用 |
|---|---|---|
| `redactBeforeSend` | `true` | 发送前脱敏路径、邮箱、长编号 |
| `secretPolicy` | `mask` | 命中高置信凭据时打码；`block` 则整次拦截 |
| `confirmBeforeSend` | 安装补丁写入 `false`（代码归一化默认 `true`） | `true` 时每次外发前都要你确认预览。新装按补丁对常规通道走静默外发（含备用路由整包重试，不再逐次确认），设置页显示静默外发状态行与开关；**显式独立复核（`/advisor audit`）不受静默补丁影响，派发前始终强制展示整包预览并需确认**；改配置或升级后请以实际 profile 为准 |
| `maxConversationBytes` | `120000`（`tool`、`audit` 与 `finalReview` 按模型窗口自动计算） | 省略且窗口可验证时（经 `resolveModelInfo` / 目录 / `modelContextWindow`），`tool`、显式 `audit` 与 `finalReview` 使用模型剩余 Token 容量换算出的字节预算；`proactive` 与未知窗口沿用 `120000`；显式配置（含 `120000`）始终作为上限。系统策略、附注、槽位与图片块另计。 |

细节见 [安全策略](docs/SECURITY.zh.md)（[English](.github/SECURITY.md)）。

## 配置参考

| 字段 | UI 可写 | 说明 |
|---|---|---|
| `enabled` | 是 | 全局开关；关闭时记住上次所选顾问模型 |
| `provider` / `model` | 是 | 顾问路由，启用必填，无隐式回退 |
| `reasoningEffort` | 是 | 顾问独立思考强度；空串用适配器默认 |
| `strategy` | 是 | `minimax` / `breakthrough` / `proactive` |
| `reviewEverySteps` | 是 | `proactive` 巡检间隔，默认 `10`（1–100） |
| `finalReview` | 是 | 可选的额外收尾复核（初答可能已显示），默认 `false`。设为 `true` 即主动开启；节点把关默认保持按需咨询（开启后对应上游 0.8.5 final review） |
| `finalReviewInterimMode` | 原生表单（DSH Go）/ patch | 中途汇报回合（只读巡检/异步等待）处理方式：`skip`（默认跳过）或 `review`（改用阶段巡检口径）；Web 设置页暂未暴露 |
| `finalReviewProactiveFallback` | 原生表单（DSH Go）/ patch | proactive 早停兜底，默认 `true`：回合在巡检步数内就收尾、本轮巡检又没覆盖过时补一次收尾复核；Web 设置页暂未暴露 |
| `scope` / `mainModels` | 是 | `all` 或 `selected`（仅指定主模型） |
| `decisionLogEnabled` | 是 | 决策日志开关，默认 `true`（只记元数据，不记正文） |
| `privacyTier` | 是 | `full` 发送有界对话上下文（含工具结果/参数与 10 类任务相关运行时通知，排除宿主系统快照与失败状态行）；`summary` 只转发用户与助手的文字轮次（工具结果、工具参数与运行时通知不出本机）；非法值失败关闭回落 `summary` |
| `outboundImagesEnabled` / `maxOutboundImages` / `maxOutboundImageBytes` | 是 | 图片闸门：总开关、张数上限（`0` = 不限）与单图体积上限（图片块仅保留白名单元数据，原图数据本身不做 OCR 原样转发） |
| `redactBeforeSend` / `secretPolicy` | 是 | 脱敏开关与凭据策略（`mask` 打码继续 / `block` 整包拦截；非法值失败关闭回落 `block`） |
| `fallbackRoute` | 是 | `provider/model`，主路由限流 / 5xx / 不可用时重试一次；留空表示不降级 |
| `budgetMaxCallsPerSession` / `budgetMaxCallsPerDay` | 是 | 会话内 / 每日的顾问调用次数上限，`0` = 不限（单进程范围；已真实派发的失败也计入） |
| `pilotPreset` | 否（patch） | 试点 preset；空串表示不筛选 |
| `maxConversationBytes` / `maxOutputTokens` / `maxEvents` / `maxFocusCodePoints` | 否（patch） | 转录字节预算（默认 `120000`，省略且窗口可验证时 `tool`、显式 `audit` 与 `finalReview` 使用模型剩余 Token 容量，`proactive` 与未知窗口沿用 `120000`，显式配置含 `120000` 始终作为上限） / 输出 Token 上限（默认 `4096`，省略时思考模型自动预留 `8192–16384`、`audit` `8192`，本地正文上限 `maxResponseBytes` 默认 `32768`） / 本地事件窗口上限（默认 `20000`） / `focus` 提问码点上限（默认 `2048`，范围 `256–8192`，超限显式拒发并回报精确码点数与超出量；**隐私提示**：`focus` 在 `privacyTier=summary` 下同样会外发，调大上限会放大自由文本外发面，最小化场景建议保持默认） |
| `contextMode` / `reviewProfile` | 否（patch） | `full` / `compact`；`general` / `security`。**实际来源**：安装补丁不写死 `contextMode`；工具通道与收尾复核按 `args.context` → 显式配置的 `contextMode` → `breakthrough` 策略下 `compact` → 否则 `full`；定时巡检在未显式配置时固定 `compact` |
| `confirmBeforeSend` | 是 | 常规单包通道逐次确认预览（关闭时设置页展示静默外发与备用路由整包重发提示）。**实际来源**：代码归一化默认 `true`，安装补丁（`cordis.patch.yml`）写入 `false`；用户明确选「不发送」后同一任务的自动通道不再追问。**tool 多批计划即使该开关为 `false` 也必须先做一次整计划确认**；预览覆盖每个证据分块、综合调用、重试/备用路由上限与最坏物理派发次数。自动收尾复核 / proactive 不继承 tool 分批，始终单包。**独立复核（`/advisor audit`）不受此开关限制，派发前强制整包预览确认** |
| `routeContract` / `routeTransport` / `routeSandbox` | 否（patch） | 单次派发契约、CLI 传输钉死、沙箱开关 |
| `decisionLogPath` / `decisionLogMaxBytes` / `decisionLogMaxFiles` | 否（patch） | 日志路径与轮转阈值 |
| `budgetMaxTokensPerSession` / `budgetMaxTokensPerDay` | 否（patch） | 会话内 / 每日的顾问 token 上限，`0` = 不限（单进程范围；已真实派发的已知 token 计入） |
| `auditPolicy` / `auditDepth` / `auditTemplate` / `auditFamilyPolicy` / `auditTimeoutMs` / `auditMarkTtlMs` | 否（patch，无设置页入口） | 显式独立复核通道配置（`off`\|`explicit`、首版固定 `blind`/`general`、谱系策略、100s 超时、30 分钟标记有效期）；详见[显式独立复核](#显式独立复核advisor-audit) |

`maxOutputTokens` 未固定时跟随顾问模型与推理档位。模型决定上限，推理档位决定预算。旧版保存的 `2048` 输出上限及其配对的 `6000` 输入上限会在启动时忽略，让自动预算生效。旧版保存的 120,000 字节上下文上限与 2,000 事件窗口同样不再生效。其他显式值仍保持不变。

## 参与维护

这个插件想长期可用，靠一个人维护不住，欢迎一起搭：

- **报告问题 / 提需求**：开 [issue](https://github.com/raj601822-debug/dsh-consult-advisor/issues)。新功能请先开 issue 讨论，避免白做。
- **认领任务**：[CONTRIBUTING.md](.github/CONTRIBUTING.md) 里列了适合新来人的方向（文档翻译、评测样本、Provider 适配、UI 体验、回归防线），留言即可认领。
- **路线图**：[docs/ROADMAP.md](docs/ROADMAP.md) 列了接下来要做的事和明确不做的事，欢迎在其中提 PR。
- **提交 PR**：见 [CONTRIBUTING.md](.github/CONTRIBUTING.md) 的硬约束与自检清单；本地跑 `npm run check && npm test` 即可。
- **安全漏洞**：不要公开 issue，按 [安全策略](docs/SECURITY.zh.md)（[English](.github/SECURITY.md)）私下报告。
- **行为准则**：[CODE_OF_CONDUCT.md](.github/CODE_OF_CONDUCT.md)。

发布流程：推 `vX.Y.Z` tag → CI 校验并发布到 npm → 自动生成 GitHub Release → 重建 Discover 索引。
维护者细节见 [docs/PUBLISHING.md](docs/PUBLISHING.md)。

## 开发

> 运行全量测试前需先执行 `npm install`：`index.js` 依赖 `@deepseek-ai/schemastery`（同时声明在 `dependencies` 与 `peerDependencies`），缺少该依赖时导入 `index.js` 的部分测试文件将无法加载。

```bash
npm install         # 安装依赖（含 @deepseek-ai/schemastery；跑全量测试必需）
npm test            # 离线单测
npm run check       # 前端产物同步校验 + 全文件语法检查
npm run build:client
```

## 许可证

[MIT](LICENSE)

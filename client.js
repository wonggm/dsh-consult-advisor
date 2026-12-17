// GENERATED FILE — DO NOT EDIT DIRECTLY.
// Edit modules in client-src/ and run `npm run build:client`.
//
// consult-advisor 的浏览器半边：设置页「顾问」小节 + 对话框底部「顾问」胶囊与悬浮控制面板。
// 零外部打包依赖，手写 lazy-CJS bundle（window.__ModuleLoader__.load），只 require('react')。
window.__ModuleLoader__.load({
  id: 'dsh-consult-advisor',
  factory(require) {
    var module = { exports: {} }
    var exports = module.exports

    // ---- client-src/i18n.js ----
    // consult-advisor 前端文案字典与语言解析（由 scripts/build-client.mjs 拼入 client.js）。

    var TEXT = {
      zh: {
        nav: '顾问',
        title: '顾问',
        description: '把任意两个模型组成「主力 + 顾问」搭档。支持节点把关、疑难会诊与定时巡检三种模式；顾问只给建议，不改文件、不跑命令。',
        enabled: '启用顾问',
        enabledHint: '关闭后暂停顾问，上次选择的顾问模型与推理强度会自动保留，重新打开即恢复。',
        model: '顾问模型',
        modelHint: '不设默认模型，由你自由选择（可弱+强省额度，也可强+强跨厂商破局），记住上次选择。',
        pickModel: '选择模型',
        changeModel: '更换模型',
        collapsePicker: '收起列表',
        lastRemembered: '已关闭（记住上次：',
        lastRememberedEnd: '）',
        effort: '推理强度',
        effortHint: '仅作用于顾问模型；留空表示用该适配器的默认档位。',
        effortDefault: '默认',
        clearModel: '清除',
        testBtn: '测试应答',
        testingBtn: '测试中…',
        testHint: '发一条极短探活请求，确认该顾问路由当前能正常应答。',
        testOk: '应答正常',
        testFail: '应答失败',
        testNoEndpoint: '当前前端无法直连测试接口，可在对话中运行 /advisor test 测活。',
        strategy: '协作模式',
        strategyMinimax: '节点把关',
        strategyMinimaxShort: '把关',
        strategyMinimaxHint: '对齐 MiniMax Code 经典节奏：动手前、卡住、换方向、交付前四个节点介入，顾问输出约 300 词精炼三段复核。',
        strategyBreakthrough: '疑难会诊',
        strategyBreakthroughShort: '会诊',
        strategyBreakthroughHint: '常规直出任务尽量少打扰，遇到难题、关键决策、证据冲突或连续失败时请顾问会诊；适用编程、论文、PPT、方案取舍等常见多步任务，允许给出推导、结构与关键改法。',
        strategyProactive: '定时巡检',
        strategyProactiveShort: '巡检',
        strategyProactiveHint: '对齐 MiniMax Code v3.1.22 主动巡检模式：不交由主模型自主调用，由运行时每隔固定步数自动请顾问审阅进展并注入建议。',
        reviewEverySteps: '巡检间隔',
        reviewEveryStepsHint: '每隔多少步自动请顾问巡检一次（默认 10 步，可填 1–100）。',
        finalReview: '收尾复核',
        finalReviewHint: '回合收尾时由运行时请顾问复核一次（初答可能已显示）；有建议就让主模型补充或改写回复。顾问判断无必改硬伤时保持沉默。',
        finalReviewOn: '已开启',
        finalReviewOff: '已关闭',
        reviewRowTitle: '顾问审阅建议',
        reviewRowPartialTitle: '顾问审阅未完成 — 未给出通过结论',
        reviewRowFailedTitle: '顾问本轮未给出意见',
        reviewRowPartialNoAdvice: '顾问没有给出建议。本次审阅不完整，不能作为通过结论。',
        reviewRowPartialDetails: '技术明细：',
        reviewRowPartialReasonInputTruncated: '较早的对话被裁剪',
        reviewRowPartialReasonImagesMissing: '图片未纳入审阅',
        reviewRowPartialReasonInsufficientEvidence: '纳入的证据不足',
        reviewRowPartialReasonSynthesisCondensed: '证据摘要被缩短',
        reviewRowPartialReasonMaxTokens: '顾问达到输出长度上限',
        reviewRowPartialReasonCollectionLimit: '顾问回复超过收集上限',
        reviewRowPartialReasonLocalClip: '建议在本机被缩短',
        reviewRowPartialReasonProviderError: '顾问连接失败',
        reviewRowPartialReasonStreamFailed: '顾问连接中断',
        reviewRowPartialReasonNoTerminalState: '顾问回复缺少结束信号',
        reviewRowPartialReasonUnexpectedFinish: '顾问回复意外结束',
        reviewRowPartialReasonCapacityExceeded: '审阅内容超出可用空间',
        reviewRowPartialReasonRefsDropped: '部分引用项被省略',
        reviewRowPartialReasonUnverifiedEditedEvidence: '已编辑的内容未能核实',
        reviewRowPartialReasonPrivacySummary: '隐私设置下只发送了文字',
        reviewRowPartialReasonEmptyInventory: '没有可审阅的证据',
        reviewRowPartialReasonOutputTruncated: '顾问输出被截断',
        reviewRowPartialReasonUnknown: '部分审阅输入不可用',
        reviewRowAuditTitle: '独立复核意见（谱系未核实）',
        reviewRowDispositionTitle: '独立复核处置回执（谱系未核实）',
        reviewRowUnresolved: '未决 {n} 项',
        reviewRowDisagreed: '分歧未决 {n} 项',
        reviewRowAllResolved: '已逐项回应',
        reviewRowFailureKind: '原因',
        reviewRowFailureSep: '：',
        reviewActionIgnore: '忽略',
        reviewActionQuote: '引用到输入框',
        reviewActionIgnored: '已忽略',
        reviewActionIgnoredUnlogged: '已忽略（未写入决策日志）',
        reviewActionQuoted: '已引用到输入框',
        reviewActionPending: '处理中…',
        reviewActionFailed: '操作失败',
        reviewTailReceived: '已附顾问审阅意见',
        reviewTailAudit: '已附独立复核意见（谱系未核实）',
        reviewTailDisposition: '独立复核回执（谱系未核实）',
        reviewTailResponded: '主模型已回应',
        reviewTailFailuresCount: '本轮另有 {n} 次未完成',
        reviewTailShow: '查看建议',
        reviewTailHide: '收起',
        stepsUnit: '步',
        scope: '生效范围',
        scopeAll: '所有主模型',
        scopeAllHint: '当前任意主模型均可触发顾问（主模型与顾问完全相同时自动跳过，避免自问自答）。',
        scopeSelected: '仅指定主模型',
        scopeSelectedHint: '只在你勾选的主模型上自动启用（例如 Flash / 轻量模型或指定主力）；未勾选模型零干扰，需要时仍可用 /advisor 临时接管。',
        mainModelsManage: '勾选适用主模型',
        mainModelsClose: '完成勾选',
        mainModelsEmpty: '尚未勾选任何主模型，请点击上方按钮勾选。',
        mainModelsSearch: '搜索主模型…',
        mainModelsRemove: '移除',
        statsTitle: '本次运行统计',
        statsHint: '仅统计本次宿主运行期间的调用元数据（次数、耗时与 Token），不含任何对话正文。',
        statsLoadBtn: '查看统计',
        statsRefreshBtn: '刷新统计',
        statsLoading: '读取统计中…',
        statsEmpty: '本次宿主运行期间尚未发起顾问调用。',
        statsUnavailable: '当前环境无法读取统计接口，可在对话中运行 /advisor status 查看本会话统计。',
        statsCalls: '调用次数',
        statsAvgLatency: '平均耗时',
        statsTokens: '累计 Token',
        statsMainTokens: '主模型 Token',
        statsLast: '最近状态',
        statsOkLabel: '成功',
        statsFailLabel: '失败',
        statsProactiveLabel: '巡检',
        statsSessionsLabel: '会话',
        statsFinalReview: '收尾复核',
        statsFinalAdviceLabel: '有建议',
        statsFinalSilentLabel: '无需改',
        statsBudgetStopped: '已达预算上限，顾问已暂停外发',
        statsActivityTitle: '在途活动',
        statsActivityActive: '活跃',
        statsActivityQuiet: '安静（仍在途）',
        statsActivityThinking: '推理中',
        statsActivityOutput: '输出中',
        statsActivityConnecting: '连接中',
        statsActivityClosing: '收尾中',
        statsActivityTimeoutActive: '超时前仍有活动',
        statsActivityTimeoutUnobserved: '超时前未观察到活动',
        statsBudgetDay: '每日上限',
        statsBudgetSession: '会话上限',
        statsUnknownUsageLabel: '次用量未知',
        allProviders: '全部',
        searchPlaceholder: '搜索顾问模型…',
        searchEmpty: '没有匹配的模型。',
        notice: '开启后，顾问会看到当前对话（含工具调用参数、工具结果与窗口内图片）并独立计费。对话含敏感信息时，先确认顾问模型的提供方。',
        unavailable: '设置暂不可写。',
        loading: '读取中…',
        menuLabel: '顾问',
        menuPanelTitle: '顾问设置',
        menuBack: '返回',
        menuOff: '未开启',
        menuOn: '已开启',
        menuNone: '未选择模型',
        menuOffItem: '关闭顾问',
        menuOnItem: '开启顾问',
        menuPick: '选择顾问模型',
        menuEmpty: '没有可用的模型目录。',
        menuNotReady: '模型目录服务尚未就绪。',
        menuFailed: '读取模型目录失败。',
        menuNotice: '开启后每次咨询将把对话上下文（含工具参数、工具结果与图片）发给所选顾问模型。',
        searchClear: '清空搜索',
        capsuleLabel: '顾问',
        capsuleAriaOn: '顾问已开启，点击打开设置面板',
        capsuleAriaOff: '顾问未开启，点击打开设置面板',
        capsuleAriaNoModel: '顾问已开启但未选择模型，点击选择模型',
        capsuleModelPlaceholder: '尚未选择顾问模型',
        capsuleChange: '更换',
        capsulePick: '选择模型',
        capsuleTestShort: '测活',
        capsuleTestingShort: '测试中…',
        capsuleAllModels: '全部主模型',
        capsuleSelectedPrefix: '仅指定 ',
        capsuleSelectedSuffix: ' 个',
        capsuleManageMain: '勾选主模型',
        capsuleMainModelsTitle: '适用主模型',
        capsuleStatsPrefix: '本会话 ',
        capsuleStatsGlobalPrefix: '全局 ',
        capsuleStatsCalls: ' 次',
        capsuleStatsEmpty: '本会话尚无顾问调用',
        capsuleBudgetStopped: '已达预算上限',
        capsuleClose: '关闭面板',
        heroReadyPrefix: '顾问已就绪 · ',
        heroPausedPrefix: '已暂停（记住上次：',
        heroPausedSuffix: '）',
        heroNoModel: '已开启 · 请先选择顾问模型',
        heroOff: '未开启 · 可随时点右侧开关启用',
        strategyMinimaxBrief: '关键节点主动复核',
        strategyBreakthroughBrief: '遇难题或卡壳时会诊',
        strategyProactiveBrief: '每隔固定步数自动巡检',
        auxDisabledHint: '目标路由关闭了 allowAuxiliary，请在对应模型插件里放行，或改选其他顾问模型。',
        budget: '预算上限',
        budgetHint: '限制顾问的调用总量：会话内与每日各一个次数上限（0 表示不限）。越线后顾问停发并在状态面板提示。',
        budgetSession: '会话内次数',
        budgetDay: '每日次数',
        budgetUnit: '次',
        budgetUnlimited: '不限',
        decisionLog: '决策日志',
        decisionLogHint: '把每次顾问介入的元数据写到本地文件（只记次数、耗时、Token 与建议哈希，不记正文），便于事后统计效果。',
        privacyTier: '隐私档位',
        privacyTierHint: '完整档把窗口内对话（含工具结果、工具参数与部分运行时通知）发给顾问；摘要档只发用户与助手的文字轮次，中间产物不出本机。',
        privacyTierFull: '完整',
        privacyTierSummary: '摘要',
        privacyTierFullBrief: '窗口内对话与工具输出',
        privacyTierSummaryBrief: '只发对话文字',
        privacyTierSummaryWarn: '摘要档下顾问看不到工具结果、工具参数与图片，收尾复核可能漏判或误打回；只在你确认对话文字已足够说明问题时使用。',
        confirmBeforeSend: '外发前确认',
        confirmBeforeSendHint: '开启时每次外发都会先弹出预览确认卡；关闭后进入静默外发模式。',
        confirmBeforeSendOn: '已开启逐次确认',
        confirmBeforeSendOff: '静默外发中',
        silentSendStatus: '静默外发已开启（不再逐次确认）：工具、巡检与收尾复核会自动把对话发给顾问，含已配置备用路由时的整包重发；仅 /advisor audit 仍保留逐包确认。',
        outboundImagesMutedHint: '摘要档不外发图片，这里的设置暂不生效。',
        redaction: '脱敏与凭据',
        redactionHint: '脱敏会把路径、邮箱等机器标识打码；凭据处理决定正文命中密钥时是打码继续还是整包拦截。',
        redactBeforeSend: '外发前脱敏',
        redactBeforeSendHint: '把路径、邮箱、长数字等机器标识在发送前打码。',
        secretPolicy: '凭据处理',
        secretPolicyMask: '打码继续',
        secretPolicyBlock: '整包拦截',
        outboundImages: '外发图片',
        outboundImagesHint: '关掉就完全不把图片发给顾问；开着也受张数与单图体积上限约束。',
        outboundImagesEnabled: '允许外发图片',
        outboundImagesEnabledHint: '关掉后图片一律不外发（正文里的图片占位仍在）。',
        maxOutboundImages: '图片张数上限',
        maxOutboundImagesHint: '一次外发最多带几张图片，0 表示不限。',
        maxOutboundImageBytes: '单图体积上限',
        maxOutboundImageBytesHint: '超过这个字节数的图片不外发（默认 1 MB）。',
        bytesUnit: '字节',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        failed: '保存失败，请重试。',
      },
      en: {
        nav: 'Advisor',
        title: 'Advisor',
        description: 'Pair any main model with any advisor model — lightweight + strong or cross-vendor dual strong models. The advisor only advises; it never edits files or runs commands.',
        enabled: 'Enable advisor',
        enabledHint: 'Turning this off pauses consultations while remembering your last advisor model and effort.',
        model: 'Advisor model',
        modelHint: 'No built-in default — pick any model you want; your last selection is remembered.',
        pickModel: 'Pick model',
        changeModel: 'Change',
        collapsePicker: 'Close',
        lastRemembered: 'Off (last: ',
        lastRememberedEnd: ')',
        effort: 'Reasoning effort',
        effortHint: 'Applies only to the advisor model. Empty uses the adapter default.',
        effortDefault: 'Default',
        clearModel: 'Clear',
        testBtn: 'Test response',
        testingBtn: 'Testing…',
        testHint: 'Send a tiny connectivity probe to verify this advisor model responds.',
        testOk: 'OK',
        testFail: 'Failed',
        testNoEndpoint: 'Probe endpoint unavailable here; run /advisor test in a chat.',
        strategy: 'Collaboration mode',
        strategyMinimax: 'Checkpoint Review',
        strategyMinimaxShort: 'Review',
        strategyMinimaxHint: 'Classic MiniMax Code rhythm: consults before acting, when stuck, before pivoting, and at wrap-up with concise ~300-word 3-part reviews.',
        strategyBreakthrough: 'Hard-Case Consult',
        strategyBreakthroughShort: 'Consult',
        strategyBreakthroughHint: 'Quiet on routine work; steps in for hard problems, critical trade-offs, conflicting evidence, or repeated failures across coding, writing, slides, and study.',
        strategyProactive: 'Periodic Patrol',
        strategyProactiveShort: 'Patrol',
        strategyProactiveHint: 'Matches MiniMax Code v3.1.22 proactive mode: the runtime automatically triggers an advisor review every N steps and injects advice into the conversation.',
        reviewEverySteps: 'Review interval',
        reviewEveryStepsHint: 'Run an automatic advisor review every N steps (default 10, range 1–100).',
        finalReview: 'Turn-end review',
        finalReviewHint: 'At turn end (initial reply may already be visible) the runtime asks the advisor once; if there is advice the main model follows up or rewrites its reply. The advisor stays silent when there is nothing to fix.',
        finalReviewOn: 'On',
        finalReviewOff: 'Off',
        reviewRowTitle: 'Advisor review',
        reviewRowPartialTitle: 'Advisor review incomplete — no clearance',
        reviewRowFailedTitle: 'Advisor gave no advice this turn',
        reviewRowPartialNoAdvice: 'The advisor gave no advice. This review is incomplete and gives no clearance.',
        reviewRowPartialDetails: 'Technical details: ',
        reviewRowPartialReasonInputTruncated: 'Earlier conversation was trimmed',
        reviewRowPartialReasonImagesMissing: 'Images were not reviewed',
        reviewRowPartialReasonInsufficientEvidence: 'Not enough evidence was included',
        reviewRowPartialReasonSynthesisCondensed: 'The evidence summary was shortened',
        reviewRowPartialReasonMaxTokens: 'The advisor hit its output length limit',
        reviewRowPartialReasonCollectionLimit: 'The advisor response exceeded the size limit',
        reviewRowPartialReasonLocalClip: 'The advice was shortened on this computer',
        reviewRowPartialReasonProviderError: 'The advisor connection failed',
        reviewRowPartialReasonStreamFailed: 'The advisor connection was interrupted',
        reviewRowPartialReasonNoTerminalState: 'The advisor response had no completion signal',
        reviewRowPartialReasonUnexpectedFinish: 'The advisor response ended unexpectedly',
        reviewRowPartialReasonCapacityExceeded: 'The review did not fit the available space',
        reviewRowPartialReasonRefsDropped: 'Some referenced items were omitted',
        reviewRowPartialReasonUnverifiedEditedEvidence: 'Edited content could not be verified',
        reviewRowPartialReasonPrivacySummary: 'Only text was sent under the privacy setting',
        reviewRowPartialReasonEmptyInventory: 'No review evidence was available',
        reviewRowPartialReasonOutputTruncated: 'The advisor output was cut off',
        reviewRowPartialReasonUnknown: 'Part of the review input was unavailable',
        reviewRowAuditTitle: 'Independent audit (lineage unverified)',
        reviewRowDispositionTitle: 'Audit disposition (lineage unverified)',
        reviewRowUnresolved: '{n} unresolved',
        reviewRowDisagreed: '{n} open disagreement(s)',
        reviewRowAllResolved: 'all items responded',
        reviewRowFailureKind: 'Reason',
        reviewRowFailureSep: ': ',
        reviewActionIgnore: 'Ignore',
        reviewActionQuote: 'Quote to input',
        reviewActionIgnored: 'Ignored',
        reviewActionIgnoredUnlogged: 'Ignored (not written to the decision log)',
        reviewActionQuoted: 'Quoted to input',
        reviewActionPending: 'Working…',
        reviewActionFailed: 'Action failed',
        reviewTailReceived: 'Advisor review attached',
        reviewTailAudit: 'Independent audit attached (lineage unverified)',
        reviewTailDisposition: 'Audit disposition (lineage unverified)',
        reviewTailResponded: 'main model responded',
        reviewTailFailuresCount: '{n} more incomplete this turn',
        reviewTailShow: 'View advice',
        reviewTailHide: 'Hide',
        stepsUnit: 'steps',
        scope: 'Active main models',
        scopeAll: 'All main models',
        scopeAllHint: 'Available for any main model (automatically skipped when main and advisor are the exact same model).',
        scopeSelected: 'Selected main models only',
        scopeSelectedHint: 'Auto-enabled only on the main models you check below; other models stay untouched unless you run /advisor in a session.',
        mainModelsManage: 'Choose main models',
        mainModelsClose: 'Done',
        mainModelsEmpty: 'No main models selected yet.',
        mainModelsSearch: 'Search main models…',
        mainModelsRemove: 'Remove',
        statsTitle: 'Runtime stats',
        statsHint: 'Metadata-only counters for this host session (calls, latency, tokens); never stores message text.',
        statsLoadBtn: 'Load stats',
        statsRefreshBtn: 'Refresh',
        statsLoading: 'Loading stats…',
        statsEmpty: 'No advisor consultations recorded in this host run yet.',
        statsUnavailable: 'Stats endpoint unavailable here; run /advisor status in a chat to view session stats.',
        statsCalls: 'Calls',
        statsAvgLatency: 'Avg latency',
        statsTokens: 'Tokens',
        statsMainTokens: 'Main-model tokens',
        statsLast: 'Last call',
        statsOkLabel: 'ok',
        statsFailLabel: 'failed',
        statsProactiveLabel: 'patrol',
        statsSessionsLabel: 'sessions',
        statsFinalReview: 'Turn-end review',
        statsFinalAdviceLabel: 'advice',
        statsFinalSilentLabel: 'silent',
        statsBudgetStopped: 'Budget cap reached — advisor paused',
        statsActivityTitle: 'In-flight activity',
        statsActivityActive: 'Active',
        statsActivityQuiet: 'Quiet (still in flight)',
        statsActivityThinking: 'Thinking',
        statsActivityOutput: 'Output',
        statsActivityConnecting: 'Connecting',
        statsActivityClosing: 'Closing',
        statsActivityTimeoutActive: 'Activity before timeout',
        statsActivityTimeoutUnobserved: 'No observed activity before timeout',
        statsBudgetDay: 'daily cap',
        statsBudgetSession: 'session cap',
        statsUnknownUsageLabel: 'unknown usage',
        allProviders: 'All',
        searchPlaceholder: 'Search advisor models…',
        searchEmpty: 'No matching models.',
        notice: 'While enabled, consultations send conversation context (including tool arguments, tool results, and images) to the chosen advisor model.',
        unavailable: 'Settings are read-only here.',
        loading: 'Loading…',
        menuLabel: 'Advisor',
        menuPanelTitle: 'Advisor settings',
        menuBack: 'Back',
        menuOff: 'Off',
        menuOn: 'On',
        menuNone: 'No model',
        menuOffItem: 'Turn the advisor off',
        menuOnItem: 'Turn the advisor on',
        menuPick: 'Select advisor model',
        menuEmpty: 'No model catalog is available.',
        menuNotReady: 'Model catalog service is not ready yet.',
        menuFailed: 'Could not read the model catalog.',
        menuNotice: 'While on, consultations send conversation context (tool arguments, tool results, and images included) to the chosen model.',
        searchClear: 'Clear search',
        capsuleLabel: 'Advisor',
        capsuleAriaOn: 'Advisor is on, click to open controls',
        capsuleAriaOff: 'Advisor is off, click to open controls',
        capsuleAriaNoModel: 'Advisor is on with no model selected, click to pick a model',
        capsuleModelPlaceholder: 'No advisor model selected',
        capsuleChange: 'Change',
        capsulePick: 'Pick model',
        capsuleTestShort: 'Test',
        capsuleTestingShort: 'Testing…',
        capsuleAllModels: 'All main models',
        capsuleSelectedPrefix: 'Selected (',
        capsuleSelectedSuffix: ')',
        capsuleManageMain: 'Pick main',
        capsuleMainModelsTitle: 'Target main models',
        capsuleStatsPrefix: 'This chat ',
        capsuleStatsGlobalPrefix: 'All chats ',
        capsuleStatsCalls: ' calls',
        capsuleStatsEmpty: 'No calls in this chat yet',
        capsuleBudgetStopped: 'Budget cap reached',
        capsuleClose: 'Close panel',
        heroReadyPrefix: 'Advisor ready · ',
        heroPausedPrefix: 'Paused (last: ',
        heroPausedSuffix: ')',
        heroNoModel: 'Enabled · pick an advisor model',
        heroOff: 'Off · toggle on anytime',
        strategyMinimaxBrief: 'Reviews at key checkpoints',
        strategyBreakthroughBrief: 'Consults on hard problems',
        strategyProactiveBrief: 'Auto-reviews every N steps',
        auxDisabledHint: 'Target route has allowAuxiliary disabled; enable it in that provider or choose another advisor model.',
        budget: 'Budget caps',
        budgetHint: 'Cap how often the advisor may be consulted: one limit per session and one per day (0 means unlimited). Once a cap is hit the advisor stops and the status panel says so.',
        budgetSession: 'Per session',
        budgetDay: 'Per day',
        budgetUnit: 'calls',
        budgetUnlimited: 'unlimited',
        decisionLog: 'Decision log',
        decisionLogHint: 'Write each advisor call metadata to a local file (counts, latency, tokens and an advice hash — never the text) so you can review the effect afterwards.',
        privacyTier: 'Privacy tier',
        privacyTierHint: 'The full tier sends bounded conversation context (including tool results, tool arguments, and selected runtime notices); the summary tier sends only the user and assistant turns, so intermediate artifacts never leave this machine.',
        privacyTierFull: 'Full',
        privacyTierSummary: 'Summary',
        privacyTierFullBrief: 'Bounded conversation & tools',
        privacyTierSummaryBrief: 'Conversation text only',
        privacyTierSummaryWarn: 'In the summary tier the advisor cannot see tool results, tool arguments or images, so the turn-end review may miss real problems or push back on the wrong ones. Use it only when the conversation text already says enough.',
        confirmBeforeSend: 'Confirm before sending',
        confirmBeforeSendHint: 'When on, every outbound request shows a preview confirmation card first; turning this off enables silent sending.',
        confirmBeforeSendOn: 'Confirm each send',
        confirmBeforeSendOff: 'Silent send',
        silentSendStatus: 'Silent send is active (no per-send confirmation): tool, patrol, and turn-end reviews automatically send conversation context to the advisor, including full-payload retries on a configured fallback route; only /advisor audit still prompts per pack.',
        outboundImagesMutedHint: 'The summary tier never sends images, so these settings do not apply.',
        redaction: 'Redaction and secrets',
        redactionHint: 'Redaction masks machine identifiers such as paths and emails; the secret policy decides whether detected credentials are masked or the whole request is blocked.',
        redactBeforeSend: 'Redact before sending',
        redactBeforeSendHint: 'Mask paths, emails and long numbers before sending.',
        secretPolicy: 'Secret handling',
        secretPolicyMask: 'Mask and continue',
        secretPolicyBlock: 'Block everything',
        outboundImages: 'Images',
        outboundImagesHint: 'Turning this off never sends images to the advisor; leaving it on still respects the count and per-image size caps.',
        outboundImagesEnabled: 'Allow sending images',
        outboundImagesEnabledHint: 'When off, images are never sent (their placeholders stay in the text).',
        maxOutboundImages: 'Image count cap',
        maxOutboundImagesHint: 'How many images one request may carry; 0 means no limit.',
        maxOutboundImageBytes: 'Per-image size cap',
        maxOutboundImageBytesHint: 'Images larger than this are not sent (default 1 MB).',
        bytesUnit: 'bytes',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        failed: 'Could not save. Try again.',
      },
    }

    function pickLang(tag) {
      var value = typeof tag === 'string' ? tag.toLowerCase() : ''
      return value.indexOf('zh') === 0 ? 'zh' : 'en'
    }

    // ---- client-src/styles.js ----
    // consult-advisor 前端样式与横向滚动辅助（由 scripts/build-client.mjs 拼入 client.js）。

    var CSS = [
      '@keyframes ca-pop-in{from{opacity:0;transform:translateY(4px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}',
      // ---- 设置页基础排版与控件（对齐 DSH 原生设置设计令牌） ----
      '.ca-card{display:flex;flex-direction:column;gap:16px;padding:4px 0 12px}',
      '.ca-row{display:flex;justify-content:space-between;align-items:center;gap:24px}',
      '.ca-heroCard{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border-radius:var(--dsw-radius-md,12px);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-2,rgba(127,127,127,.04)))}',
      '.ca-heroCard[data-state="on"]{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 28%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-business-tertiary,rgba(76,120,255,.1)) 48%,var(--dsw-alias-settings-card-fill,transparent))}',
      '.ca-heroCard[data-state="warn"]{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 35%,transparent)}',
      '.ca-heroLeft{display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1}',
      '.ca-statusDot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px;background:var(--dsw-alias-state-idle-primary,#888)}',
      '.ca-statusDot[data-state="on"]{background:var(--dsw-alias-state-success-primary,#10b981);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary,#10b981) 20%,transparent)}',
      '.ca-statusDot[data-state="warn"]{background:var(--dsw-alias-state-warn-primary,#f59e0b);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 20%,transparent)}',
      '.ca-section{display:flex;flex-direction:column;gap:10px;padding-top:14px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.2))}',
      '.ca-title{font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-hint{color:var(--dsw-alias-label-secondary,#777);margin-top:3px;font-size:12px;line-height:18px;max-width:600px}',
      '.ca-notice{color:var(--dsw-alias-label-tertiary,#888);font-size:12px;line-height:18px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));padding-top:12px}',
      '.ca-switch{position:relative;display:inline-flex;flex:none;width:36px;height:20px;border-radius:999px;border:0;padding:0;cursor:pointer;background:var(--dsw-alias-border-l3,rgba(127,127,127,.35));transition:background .15s}',
      '.ca-switch[data-on="true"]{background:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-switch:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:2px}',
      '.ca-switch:disabled{opacity:.5;cursor:default}',
      '.ca-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18);transition:transform .15s}',
      '.ca-switch[data-on="true"] .ca-knob{transform:translateX(16px)}',
      '.ca-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;border:.5px solid var(--dsw-alias-border-l3,rgba(127,127,127,.35));background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12px;line-height:16px;font-weight:500;padding:5px 11px;border-radius:var(--dsw-radius-sm,8px);cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s}',
      '.ca-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.ca-btn:disabled{opacity:.45;cursor:default}',
      '.ca-btnPrimary{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 45%,transparent);background:var(--dsw-alias-state-business-tertiary,rgba(76,120,255,.1));color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-btnPrimary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-business-tertiary,rgba(76,120,255,.12)),var(--dsw-alias-state-business-primary,#4c78ff) 8%)}',
      '.ca-btnRow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}',
      '.ca-modelSummary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-radius:var(--dsw-radius-md,10px);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.26));background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.04))}',
      '.ca-modelSummaryMain{min-width:0;flex:1 1 200px;display:flex;flex-direction:column;gap:2px}',
      '.ca-modelSummaryName{font-size:13px;line-height:18px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-modelSummarySub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#777);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-modeGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
      '@media (max-width:640px){.ca-modeGrid{grid-template-columns:1fr}}',
      '.ca-modeCard{display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:9px 11px;border-radius:var(--dsw-radius-md,10px);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;text-align:left;cursor:pointer;transition:background .12s,border-color .12s}',
      '.ca-modeCard:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}',
      '.ca-modeCard[data-active="true"]{background:var(--dsw-alias-state-business-tertiary,rgba(76,120,255,.1));border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 55%,transparent)}',
      '.ca-modeCard:disabled{opacity:.45;cursor:default}',
      '.ca-modeTitle{font-size:13px;line-height:18px;font-weight:600;color:inherit}',
      '.ca-modeCard[data-active="true"] .ca-modeTitle{color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-modeDesc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#777)}',
      '.ca-segGroup{display:inline-flex;flex-wrap:wrap;gap:4px;padding:3px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.08))}',
      '.ca-segBtn{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#777);font:inherit;font-size:12px;line-height:18px;padding:4px 11px;border-radius:var(--dsw-radius-xs,6px);cursor:pointer;white-space:nowrap;transition:background .12s,color .12s}',
      '.ca-segBtn:hover:not(:disabled){color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}',
      '.ca-segBtn[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-state-business-primary,#4c78ff);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}',
      '.ca-segBtn:disabled{opacity:.45;cursor:default}',
      '.ca-stepsRow{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:8px 10px;border-radius:var(--dsw-radius-sm,8px);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.03))}',
      '.ca-stepsInputWrap{display:inline-flex;align-items:center;gap:6px}',
      '.ca-stepsInput{width:56px;font:inherit;font-size:12px;line-height:18px;padding:3px 6px;border-radius:var(--dsw-radius-xs,5px);border:.5px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));background:transparent;color:inherit;text-align:center;font-variant-numeric:tabular-nums}',
      '.ca-probeResult{font-size:12px;line-height:18px;padding:7px 10px;border-radius:var(--dsw-radius-sm,8px);border:.5px solid transparent;word-break:break-word}',
      '.ca-probeOk{color:var(--dsw-alias-state-success-primary,#0a7);background:rgba(16,185,129,.09);border-color:rgba(16,185,129,.25)}',
      '.ca-probeFail{color:var(--dsw-alias-state-error-primary,#c33);background:rgba(239,68,68,.09);border-color:rgba(239,68,68,.25)}',
      '.ca-probePending{color:var(--dsw-alias-label-secondary,#777);background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.07))}',
      '.ca-statsGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}',
      '.ca-statTile{display:flex;flex-direction:column;gap:2px;padding:9px 11px;border-radius:var(--dsw-radius-sm,8px);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.03))}',
      '.ca-statLabel{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#777)}',
      '.ca-statValue{font-size:13px;line-height:18px;font-weight:600;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-statSub{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#888);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}',
      '.ca-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:12px;line-height:16px;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.12));border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24))}',
      '.ca-chipRemove{border:0;background:transparent;color:inherit;cursor:pointer;font-size:13px;line-height:1;padding:0 2px;opacity:.7}',
      '.ca-chipRemove:hover{opacity:1}',
      '.ca-inlinePicker{display:flex;flex-direction:column;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-md,10px);overflow:hidden;max-height:300px;background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.02))}',
      '.ca-error{color:var(--dsw-alias-state-error-primary,#c33);font-size:12px}',

      // ---- 对话框底部工具栏胶囊（对齐 dsh-image-gen：conversation.input.right） ----
      '.ca-capsuleWrap{position:relative;display:inline-flex;align-items:center;height:28px;min-width:0;max-width:100%}',
      '.ca-capsule{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px 0 8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:14px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:13px;line-height:20px;cursor:pointer;transition:border-color .15s,background .15s,color .15s;-webkit-user-select:none;user-select:none}',
      '.ca-capsule:hover:not(:disabled){border-color:var(--dsw-alias-label-dimmed,#9ca3af);color:var(--dsw-alias-label-primary,#111827)}',
      '.ca-capsule:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:1px}',
      '.ca-capsule:disabled{opacity:.5;cursor:not-allowed}',
      '.ca-capsule[aria-expanded="true"]{border-color:var(--dsw-alias-state-business-primary,#4c78ff);color:var(--dsw-alias-label-primary,#111827)}',
      '.ca-capsule[data-state="on"]{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 38%,var(--dsw-alias-border-l2,#e5e7eb));color:var(--dsw-alias-label-primary,#111827)}',
      '.ca-capsule[data-state="on"]:hover:not(:disabled),.ca-capsule[data-state="on"][aria-expanded="true"]{border-color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-capsule[data-state="warn"]{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 55%,var(--dsw-alias-border-l2,#e5e7eb));color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary,#d97706))}',
      '.ca-capsuleIcon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;color:var(--dsw-alias-label-tertiary,#6b7280);transition:color .15s}',
      '.ca-capsule[data-state="on"] .ca-capsuleIcon,.ca-capsule[aria-expanded="true"] .ca-capsuleIcon{color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-capsule[data-state="warn"] .ca-capsuleIcon{color:var(--dsw-alias-state-warn-primary,#f59e0b)}',
      '.ca-capsuleProvider{display:inline-flex;align-items:center;gap:4px;max-width:150px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-capsuleLabel{flex:none;white-space:nowrap}',
      '.ca-capsuleModel{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px}',
      '.ca-capsuleCaret{flex:none;display:inline-flex;align-items:center;justify-content:center;transition:transform .15s}',
      '.ca-capsuleCaretOpen{transform:rotate(180deg)}',
      '@container (max-width:700px){.ca-capsuleCaret{display:none}.ca-capsule{padding:0 7px 0 6px}}',
      '@container (max-width:520px){.ca-capsuleModel{display:none}}',

      // ---- 胶囊弹出菜单（对齐 dsh-image-gen .dsh-ig-pill-menu） ----
      '.ca-popover{position:fixed;z-index:1000;box-sizing:border-box;min-width:min(276px,calc(100vw - 24px));width:min(392px,calc(100vw - 24px));max-height:min(450px,calc(100vh - 48px));display:flex;flex-direction:column;padding:6px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:12px;background:var(--dsw-alias-bg-layer-3,#fff);box-shadow:0 12px 32px rgba(0,0,0,.16),0 2px 8px rgba(0,0,0,.08);color:var(--dsw-alias-label-primary,#111827);overflow:hidden;animation:ca-pop-in .14s ease-out;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2,rgba(127,127,127,.3));--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2,rgba(127,127,127,.5))}',
      '.ca-popHeader{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px 6px;border-bottom:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}',
      '.ca-popHeaderLeft{display:flex;align-items:center;gap:6px;min-width:0;flex:1}',
      '.ca-popBackBtn{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12.5px;font-weight:600;padding:3px 6px 3px 2px;border-radius:8px;cursor:pointer}',
      '.ca-popBackBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}',
      '.ca-popTitle{font-size:11px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-tertiary,#6b7280);white-space:nowrap}',
      '.ca-popBadge{font-size:11px;line-height:16px;padding:1px 7px;border-radius:999px;font-weight:500;white-space:nowrap;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.1));color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.ca-popBadge[data-state="on"]{background:rgba(76,120,255,.1);color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-popBadge[data-state="warn"]{background:var(--dsw-alias-state-warn-tertiary,rgba(245,158,11,.14));color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary,#d97706))}',
      '.ca-popHeaderRight{flex:none;display:inline-flex;align-items:center;gap:6px}',
      '.ca-popBody{flex:1 1 auto;min-height:0;overflow-y:auto;padding:4px 0 2px;display:flex;flex-direction:column;gap:4px}',
      '.ca-pillOptionRow{display:flex;align-items:center;gap:4px;border-radius:8px}',
      '.ca-pillOption{display:flex;flex:1;min-width:0;align-items:center;gap:9px;padding:7px 8px;border:0;border-radius:8px;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:background .12s}',
      '.ca-pillOption:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f3f4f6)}',
      '.ca-pillOption:disabled{opacity:.6;cursor:default}',
      '.ca-pillOption:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:-2px}',
      '.ca-pillOptionActive{background:rgba(76,120,255,.1)}',
      '.ca-pillDot{flex:none;width:7px;height:7px;border-radius:50%}',
      '.ca-pillDotOk{background:#22c55e}',
      '.ca-pillDotMissing{background:#9ca3af}',
      '.ca-pillDotWarn{background:#f59e0b}',
      '.ca-pillDotNeutral{background:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-pillOptionText{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.ca-pillOptionName{font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-primary,#111827);line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-pillOptionSub{font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280);line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-popModelActions{flex:none;display:inline-flex;align-items:center;gap:4px;padding-right:4px}',
      '.ca-popMiniBtn{border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:transparent;color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:11px;line-height:16px;font-weight:500;padding:2px 8px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s,color .12s}',
      '.ca-popMiniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f3f4f6);color:var(--dsw-alias-label-primary,#111827)}',
      '.ca-popMiniBtn:disabled{opacity:.45;cursor:default}',
      '.ca-popMiniBtnPrimary{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 45%,transparent);background:rgba(76,120,255,.1);color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-popSection{display:flex;flex-direction:column;gap:5px;padding:6px 6px 4px;border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}',
      '.ca-popSectionHead{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#6b7280);font-weight:600}',
      '.ca-popSeg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.08))}',
      '.ca-popSegTwo{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.08))}',
      '.ca-popSegBtn{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font:inherit;font-size:12px;line-height:18px;font-weight:500;padding:4px 6px;border-radius:6px;cursor:pointer;white-space:normal;overflow-wrap:anywhere;text-align:center;transition:background .12s,color .12s}',
      '.ca-popSegBtn:hover:not(:disabled){color:var(--dsw-alias-label-primary,inherit);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}',
      '.ca-popSegBtn[data-active="true"]{background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-state-business-primary,#4c78ff);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}',
      '.ca-popSegBtn:disabled{opacity:.45;cursor:default}',
      '.ca-popFooter{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px 2px;border-top:.5px solid var(--dsw-alias-border-l2,#e5e7eb);font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#6b7280);font-variant-numeric:tabular-nums}',
      '.ca-popPickerWrap{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}',

      // ---- 共用模型浏览器列表样式 ----
      '.ca-menuSticky{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;padding:6px 4px;border-bottom:.5px solid var(--dsw-alias-border-l2,#e5e7eb)}',
      '.ca-menuList{flex:1 1 auto;min-height:48px;overflow-y:auto;padding:4px 0 2px}',
      '.ca-menuSearchWrap{position:relative;display:flex;align-items:center}',
      '.ca-menuSearch{width:100%;box-sizing:border-box;font:inherit;font-size:12px;line-height:18px;padding:5px 28px 5px 9px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.05));color:inherit;outline:none}',
      '.ca-menuSearch:focus{border-color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-menuSearchClear{position:absolute;right:5px;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary,#777);cursor:pointer;font-size:13px;line-height:1}',
      '.ca-menuSearchClear:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}',
      '.ca-menuEffortBar{flex:1;min-width:0;display:flex;flex-wrap:nowrap;align-items:center;gap:4px;overflow-x:auto;overflow-y:hidden;padding:2px 0;--dsh-scrollbar-width:4px}',
      '.ca-menuEffortLabel{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#6b7280);margin-right:2px;white-space:nowrap;font-weight:600}',
      '.ca-menuEffortPill{flex:none;white-space:nowrap;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:transparent;color:inherit;font:inherit;font-size:11px;line-height:16px;padding:2px 8px;border-radius:999px;cursor:pointer}',
      '.ca-menuEffortPill:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}',
      '.ca-menuEffortPill[data-selected="true"]{background:rgba(76,120,255,.1);color:var(--dsw-alias-state-business-primary,#4c78ff);font-weight:600;border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c78ff) 45%,transparent)}',
      '.ca-menuEffortPill:disabled{opacity:.45;cursor:default}',
      '.ca-hStrip{display:flex;align-items:center;gap:2px;min-width:0}',
      '.ca-popover .ca-effortStrip{flex-wrap:wrap;row-gap:0}',
      '.ca-popover .ca-effortStrip .ca-menuEffortBar{flex:1 1 100%;flex-wrap:wrap;overflow:visible;row-gap:4px}',
      '.ca-popover .ca-effortStrip .ca-scrollBtn{display:none}',
      '.ca-scrollBtn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:22px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-secondary,#777);cursor:pointer;font-size:13px;line-height:1;padding:0}',
      '.ca-scrollBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:inherit}',
      '.ca-menuTabs{flex:1;min-width:0;display:flex;flex-wrap:nowrap;align-items:center;gap:4px;overflow-x:auto;overflow-y:hidden;padding:2px 0;--dsh-scrollbar-width:4px}',
      '.ca-menuTab{flex:none;white-space:nowrap;border:0;background:var(--dsw-alias-bg-module-platform,rgba(127,127,127,.08));color:var(--dsw-alias-label-secondary,#6b7280);font:inherit;font-size:11px;line-height:16px;padding:3px 9px;border-radius:6px;cursor:pointer}',
      '.ca-menuTab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:inherit}',
      '.ca-menuTab[data-active="true"]{background:var(--dsw-alias-state-business-primary,#4c78ff);color:#fff;font-weight:600}',
      '.ca-menuGroupLabel{font-size:11px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-tertiary,#6b7280);padding:6px 8px 2px}',
      '.ca-menuItem{display:flex;width:100%;align-items:center;gap:9px;border:0;border-radius:8px;background:none;color:inherit;font:inherit;font-size:12.5px;line-height:18px;padding:7px 8px;cursor:pointer;text-align:left}',
      '.ca-menuItem:hover{background:var(--dsw-alias-interactive-bg-hover,#f3f4f6)}',
      '.ca-menuItem[data-selected="true"]{background:rgba(76,120,255,.1);color:var(--dsw-alias-label-primary,inherit);font-weight:500}',
      '.ca-menuItemProvider{flex:none;color:var(--dsw-alias-label-tertiary,#999);font-size:12px}',
      '.ca-menuItemName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ca-menuCheck{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-menuNotice{flex:none;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11px;line-height:15px;padding:4px 6px}',
      '.ca-reviewRow{min-width:0;margin:2px 0}',
      '.ca-reviewRowFailed .ca-reviewTitle{color:var(--dsw-alias-state-danger,#b42318)}',
      '.ca-reviewRowFailed .ca-reviewIcon{color:var(--dsw-alias-state-danger,#b42318)}',
      '.ca-reviewRowPartial .ca-reviewTitle{color:var(--dsw-alias-state-warning,#9a6700)}',
      '.ca-reviewFailureKind{flex:none;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px}',
      '.ca-reviewRowBtn{display:flex;align-items:center;width:100%;min-width:0;gap:6px;padding:0;border:0;background:none;color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:var(--dsh-content-font-size-secondary,13px);line-height:calc(24px + var(--dsh-content-font-delta,0px));text-align:left;cursor:pointer}',
      '.ca-reviewRowBtn:hover{color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-reviewIcon{flex:none;color:var(--dsw-alias-state-business-primary,#4c78ff)}',
      '.ca-reviewTitle{flex:none;font-weight:500}',
      '.ca-reviewSep{flex:none;width:2px;height:2px;margin:0 2px;border-radius:1px;background:var(--dsw-alias-label-caption,#9ca3af)}',
      '.ca-reviewRoute{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px}',
      '.ca-reviewPreview{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12.5px}',
      '.ca-reviewChevron{flex:none;color:var(--dsw-alias-label-secondary,#6b7280);transition:transform .12s ease}',
      '.ca-reviewBody{box-sizing:border-box;width:calc(100% - 20px);max-height:200px;margin:4px 0 6px 20px;padding:10px 12px;overflow:auto;border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-markdown-code-block,rgba(127,127,127,.08));color:var(--dsw-alias-label-secondary,#374151);font-size:12.5px;line-height:18px;white-space:pre-wrap;word-break:break-word}',
      '.ca-reviewPartialDetails{margin-top:6px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11.5px;line-height:16px}',
      '.ca-reviewPartialReasonLine{margin-bottom:4px;color:var(--dsw-alias-label-tertiary,#6b7280);font-size:12px}',
      '.ca-reviewActions{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:0 0 2px 20px}',
      '.ca-reviewActionBtn{padding:1px 8px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.24));border-radius:999px;background:none;color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:11.5px;line-height:18px;cursor:pointer}',
      '.ca-reviewActionBtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-reviewActionNotice{color:var(--dsw-alias-label-tertiary,#6b7280);font-size:11.5px;line-height:18px}',
      '.ca-revisionTail{display:flex;flex-direction:column;gap:6px;padding:7px 10px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.18));border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-secondary,rgba(127,127,127,.04));font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#4b5563)}',
      '.ca-revisionHeader{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}',
      '.ca-revisionLabel{font-weight:500;color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-revisionResponded{color:var(--dsw-alias-label-tertiary,#6b7280)}',
      '.ca-revisionFailures{color:var(--dsw-alias-state-warning,#9a6700);font-variant-numeric:tabular-nums}',
      '.ca-revisionRoute{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#6b7280)}',
      '.ca-revisionCount{color:var(--dsw-alias-label-tertiary,#6b7280);font-variant-numeric:tabular-nums}',
      '.ca-revisionToggle{margin-left:auto;padding:1px 8px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.24));border-radius:999px;background:none;color:var(--dsw-alias-label-secondary,#4b5563);font:inherit;font-size:11.5px;line-height:18px;cursor:pointer}',
      '.ca-revisionToggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-revisionBody{padding:8px 10px;border-radius:8px;background:var(--dsw-alias-markdown-code-block,rgba(127,127,127,.08));color:var(--dsw-alias-label-secondary,#374151);font-size:12.5px;line-height:18px;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto}',
      '.ca-activityPanel,.ca-activitySection{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.18));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-secondary,rgba(127,127,127,.04));font-size:11.5px;line-height:16px}',
      '.ca-activityRow{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0}',
      '.ca-activityPhase,.ca-activityState{display:inline-flex;align-items:center;padding:0 6px;border-radius:999px;font-size:11px;font-weight:500;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,inherit)}',
      '.ca-activityRow[data-activity="quiet"] .ca-activityState{color:var(--dsw-alias-state-warning,#9a6700)}',
      '.ca-activityMeta{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#4b5563);font-variant-numeric:tabular-nums}',
      '.ca-activityTimeout{color:var(--dsw-alias-state-danger,#b42318);font-size:11px}',
    ].join('')

    function ensureCss() {
      if (typeof document === 'undefined') return
      var id = 'dsh-consult-advisor/ui.css'
      if (document.querySelector('style[data-plugin-css=' + JSON.stringify(id) + ']') !== null) return
      var tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-consult-advisor'
      tag.dataset.pluginCss = id
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    function attachHScroll(el) {
      if (el === null || el === undefined || typeof el.addEventListener !== 'function') return
      if (el.__caHScrollAttached) return
      el.__caHScrollAttached = true

      el.addEventListener('wheel', function (event) {
        if (el.scrollWidth <= el.clientWidth) return
        var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
        if (delta === 0) return
        el.scrollLeft += delta
        event.preventDefault()
        event.stopPropagation()
      }, { passive: false })

      var moved = false
      el.addEventListener('mousedown', function (event) {
        if (event.button !== 0 || el.scrollWidth <= el.clientWidth) return
        var startX = event.clientX
        var startLeft = el.scrollLeft
        moved = false
        var onMove = function (moveEvent) {
          var dx = moveEvent.clientX - startX
          if (Math.abs(dx) > 4) moved = true
          if (moved) el.scrollLeft = startLeft - dx
        }
        var onUp = function () {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('mousemove', onMove)
            window.removeEventListener('mouseup', onUp)
          }
          setTimeout(function () { moved = false }, 0)
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('mousemove', onMove)
          window.addEventListener('mouseup', onUp)
        }
      })

      el.addEventListener('click', function (event) {
        if (!moved) return
        moved = false
        event.preventDefault()
        event.stopPropagation()
      }, true)
    }

    function stepScroll(event, delta) {
      var btn = event.currentTarget
      var strip = btn && btn.parentElement ? btn.parentElement.querySelector('.ca-menuEffortBar, .ca-menuTabs') : null
      if (strip) strip.scrollLeft += delta
    }

    // ---- client-src/catalog.js ----
    // consult-advisor 前端常量、模型目录归一化与宿主端点请求（由 scripts/build-client.mjs 拼入 client.js）。

    var NS = 'consult-advisor'
    var PROBE_PATH = '/plugins/consult-advisor/test'
    var STATS_PATH = '/plugins/consult-advisor/stats'
    var REVIEW_ACTION_PATH = '/plugins/consult-advisor/review-action'

    function normalizeKey(provider, model) {
      var p = typeof provider === 'string' ? provider.trim().toLowerCase() : ''
      var m = typeof model === 'string' ? model.trim() : ''
      return p !== '' && m !== '' ? p + '/' + m : ''
    }

    function resolveAdvisorRoute(value) {
      var p = value && typeof value.provider === 'string' ? value.provider.trim() : ''
      var m = value && typeof value.model === 'string' ? value.model.trim() : ''
      if (p !== '' && m !== '') return { provider: p, model: m }
      var rawRoute = value && typeof value.route === 'string' ? value.route.trim() : ''
      var slash = rawRoute.indexOf('/')
      if (slash > 0 && slash < rawRoute.length - 1) {
        return {
          provider: p || rawRoute.slice(0, slash).trim(),
          model: m || rawRoute.slice(slash + 1).trim(),
        }
      }
      return { provider: p, model: m }
    }

    function normalizeStringList(raw) {
      if (!Array.isArray(raw)) return []
      var out = []
      var seen = {}
      for (var i = 0; i < raw.length; i += 1) {
        if (typeof raw[i] !== 'string') continue
        var trimmed = raw[i].trim()
        var slash = trimmed.indexOf('/')
        if (slash <= 0 || slash === trimmed.length - 1) continue
        var key = normalizeKey(trimmed.slice(0, slash), trimmed.slice(slash + 1))
        if (key === '' || seen[key]) continue
        seen[key] = true
        out.push(key)
      }
      return out
    }

    function formatDurationMs(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—'
      return ms >= 1000 ? (ms / 1000).toFixed(1) + 's' : Math.round(ms) + 'ms'
    }

    /**
     * 归一化预算上限：0 表示不限；非法值退回 0（不限）。
     * @param {unknown} raw 原始值。
     * @returns {number} 上限。
     */
    function normalizeBudgetLimit(raw) {
      var n = typeof raw === 'string' ? Number(raw) : raw
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return 0
      return Math.floor(n)
    }

    function resolveFetchFn() {
      if (typeof fetch === 'function') return fetch
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') return window.fetch.bind(window)
      return null
    }

    function resolveHttpOrigin() {
      if (typeof window !== 'undefined' && window.location && typeof window.location.origin === 'string' && window.location.origin !== 'null' && window.location.origin.indexOf('http') === 0) {
        return window.location.origin
      }
      return ''
    }

    function postProbe(payload) {
      var fetchFn = resolveFetchFn()
      if (!fetchFn) {
        return Promise.resolve({ ok: false, status: 'no_endpoint', reason: 'no_fetch' })
      }
      var init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
      return fetchFn(resolveHttpOrigin() + PROBE_PATH, init).then(function (res) {
        if (!res) return { ok: false, status: 'no_endpoint', reason: 'no_response' }
        if (res.status === 404) return { ok: false, status: 'no_endpoint', reason: 'not_found' }
        return res.json().then(function (data) {
          if (data && typeof data === 'object') return data
          return { ok: res.ok, status: res.ok ? 'ok' : 'unavailable', reason: 'invalid_response' }
        }, function () {
          return { ok: res.ok, status: res.ok ? 'ok' : 'unavailable', reason: 'invalid_json' }
        })
      }, function () {
        return { ok: false, status: 'no_endpoint', reason: 'network_error' }
      })
    }

    function fetchStats(sessionId) {
      var fetchFn = resolveFetchFn()
      if (!fetchFn) {
        return Promise.resolve({ ok: false, status: 'no_endpoint', reason: 'no_fetch' })
      }
      var query = typeof sessionId === 'string' && sessionId !== ''
        ? ('?sessionId=' + encodeURIComponent(sessionId))
        : ''
      return fetchFn(resolveHttpOrigin() + STATS_PATH + query, { method: 'GET' }).then(function (res) {
        if (!res) return { ok: false, status: 'no_endpoint', reason: 'no_response' }
        if (res.status === 404) return { ok: false, status: 'no_endpoint', reason: 'not_found' }
        return res.json().then(function (data) {
          if (data && typeof data === 'object') return data
          return { ok: false, status: 'unavailable', reason: 'invalid_response' }
        }, function () {
          return { ok: false, status: 'unavailable', reason: 'invalid_json' }
        })
      }, function () {
        return { ok: false, status: 'no_endpoint', reason: 'network_error' }
      })
    }

    /**
     * 归一化单图体积上限（字节）。
     *
     * 非法值**回落到默认值**（1048576 = 1 MB），不是 0：宿主侧配置归一化用的也是
     * 「非法即回落默认」，两边口径必须一致，否则输入框会显示「没设上限」，
     * 而实际生效的是 1 MB。
     * @param {unknown} raw 原始值。
     * @returns {number} 上限字节数。
     */
    function normalizeImageBytes(raw) {
      var n = typeof raw === 'number' ? raw : Number(raw)
      if (!Number.isFinite(n) || n <= 0) return 1048576
      return Math.floor(n)
    }

    /**
     * 上报一次审阅行动作（目前只有「忽略」）。
     *
     * 请求体只带**关联令牌**（决策 id）与元数据，**不带建议正文**：
     * 建议正文一个字节都不出浏览器，宿主也只写哈希与计数。
     * @param {{action: string, decisionId: string, sessionId?: string, route?: string}} payload 动作与关联信息。
     * @returns {Promise<{ok: boolean, status: string, reason?: string}>} 结果。
     */
    function postReviewAction(payload) {
      var fetchFn = resolveFetchFn()
      if (!fetchFn) {
        return Promise.resolve({ ok: false, status: 'no_endpoint', reason: 'no_fetch' })
      }
      var init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
      return fetchFn(resolveHttpOrigin() + REVIEW_ACTION_PATH, init).then(function (res) {
        if (!res) return { ok: false, status: 'no_endpoint', reason: 'no_response' }
        if (res.status === 404) return { ok: false, status: 'no_endpoint', reason: 'not_found' }
        return res.json().then(function (data) {
          if (data && typeof data === 'object') return data
          return { ok: false, status: 'unavailable', reason: 'invalid_response' }
        }, function () {
          return { ok: false, status: 'unavailable', reason: 'invalid_json' }
        })
      }, function () {
        return { ok: false, status: 'no_endpoint', reason: 'network_error' }
      })
    }

    /**
     * 找出承载模型目录方法的命名空间服务。
     *
     * 两种取法都试：`models` 命名空间既可能作为独立服务键（`ctx['remote.models']`）
     * 注入，也可能挂在 `remote` 聚合服务下（`ctx.remote.models`）。谁先带
     * `catalog` 方法就用谁。
     *
     * @param {object|undefined} remote `remote` 聚合服务。
     * @param {object|undefined} namespace 独立注入的命名空间服务。
     * @returns {object|undefined} 带 `catalog` 方法的命名空间，没有则 undefined。
     */
    function safeReadProp(target, key) {
      if (target === null || target === undefined) return undefined
      try {
        return target[key]
      } catch (_error) {
        // Cordis 4.2 的 ctx/remote Proxy 在未声明对应子服务 inject 时读属性会同步抛错；
        // 这里吞掉越权探测异常，避免把 React 组件树炸成白屏。
        return undefined
      }
    }

    function resolveCatalogNamespace(remote, namespace) {
      var candidates = []
      if (namespace !== null && namespace !== undefined) candidates.push(namespace)
      if (remote !== null && remote !== undefined) {
        var remoteModels = safeReadProp(remote, 'models')
        if (remoteModels !== undefined && remoteModels !== null) candidates.push(remoteModels)
      }
      for (var index = 0; index < candidates.length; index += 1) {
        var candidate = candidates[index]
        if (typeof safeReadProp(candidate, 'catalog') === 'function') return candidate
      }
      return undefined
    }

    /**
     * 读取宿主模型目录。
     *
     * DSH 0.3.0-rc.1 起，模型目录改由 `models` Remote 命名空间提供：
     * `remote.models.catalog()` 取代已从 session 命名空间移除的
     * `remote.session.modelCatalog()`。旧接口不存在时目录读取会**静默降级**
     * 为空目录（插件自带 guard，不崩），所以这里必须把四种状态分开：
     *
     * - **有数据**：`{ groups: 非空, error: undefined }`
     * - **真实空目录**：`{ groups: [], error: undefined }`——目录确实没有可用模型
     * - **服务未就绪**：`{ groups: [], error: 'no_remote' }`——`models` 命名空间
     *   还没挂上（或没有 `catalog` 方法），这是**可重试**的瞬态，不是失败
     * - **调用异常失败**：`{ groups: [], error: 'catalog_failed' }`——宿主返回
     *   `ok: false`、调用抛错、载荷结构非法，或所有 provider 都读取失败
     *
     * 0.3 的目录把「逐 provider 的读取失败」单列在 `failures` 里：
     * 全部 provider 都失败时**不是**空目录，而是读取失败；部分 provider 失败
     * 但仍有可用模型时**仍**按有数据处理（一个坏 provider 不该拖垮选择器）。
     *
     * @param {object} remote 客户端的 `remote` 聚合服务。
     * @param {object} [namespace] 独立注入的 `models` 命名空间服务。
     * @returns {Promise<{groups: object[], error: string|undefined}>} 目录与状态。
     */
    function loadCatalogFromRemote(remote, namespace) {
      var source = resolveCatalogNamespace(remote, namespace)
      if (source === undefined) {
        return Promise.resolve({ groups: [], error: 'no_remote' })
      }
      var pending
      try {
        pending = source.catalog()
      } catch (_error) {
        return Promise.resolve({ groups: [], error: 'catalog_failed' })
      }
      return Promise.resolve(pending).then(function (response) {
        if (response !== undefined && response !== null && response.ok === false) {
          return { groups: [], error: 'catalog_failed' }
        }
        var value = response !== undefined && response !== null && response.ok === true ? response.value : response
        if (value === undefined || value === null || !Array.isArray(value.groups)) {
          return { groups: [], error: 'catalog_failed' }
        }
        var failures = Array.isArray(value.failures) ? value.failures : []
        if (value.groups.length === 0 && failures.length > 0) {
          return { groups: [], error: 'catalog_failed' }
        }
        return { groups: value.groups, error: undefined }
      }, function () {
        return { groups: [], error: 'catalog_failed' }
      })
    }

    function flattenCatalog(groups) {
      var models = []
      for (var index = 0; index < groups.length; index += 1) {
        var group = groups[index]
        if (group === null || typeof group !== 'object' || !Array.isArray(group.models)) continue
        for (var inner = 0; inner < group.models.length; inner += 1) {
          var entry = group.models[inner]
          if (entry === null || typeof entry !== 'object' || typeof entry.id !== 'string') continue
          models.push({
            provider: String(group.id),
            providerName: typeof group.name === 'string' ? group.name : String(group.id),
            id: entry.id,
            name: typeof entry.name === 'string' ? entry.name : entry.id,
            reasoning: entry.reasoning,
          })
        }
      }
      return models
    }

    function findModelLabel(models, provider, modelId) {
      for (var i = 0; i < models.length; i += 1) {
        if (models[i].provider.toLowerCase() === String(provider).toLowerCase() && models[i].id === modelId) {
          return { providerName: models[i].providerName, name: models[i].name }
        }
      }
      return { providerName: provider, name: modelId }
    }

    function effortsFor(models, provider, model, currentEffort, defaultLabel) {
      var selectedItem = null
      for (var i = 0; i < models.length; i += 1) {
        if (models[i].provider === provider && models[i].id === model) {
          selectedItem = models[i]
          break
        }
      }
      var out = [{ id: '', name: defaultLabel }]
      var seen = { '': true }
      var reasoning = selectedItem !== null ? selectedItem.reasoning : undefined
      if (reasoning !== null && typeof reasoning === 'object' && Array.isArray(reasoning.efforts)) {
        for (var j = 0; j < reasoning.efforts.length; j += 1) {
          var level = reasoning.efforts[j]
          if (level === null || typeof level !== 'object' || typeof level.id !== 'string') continue
          if (seen[level.id]) continue
          seen[level.id] = true
          out.push({ id: level.id, name: typeof level.name === 'string' && level.name !== '' ? level.name : level.id })
        }
      } else if (reasoning !== null) {
        var fallback = ['low', 'medium', 'high', 'xhigh']
        for (var k = 0; k < fallback.length; k += 1) {
          if (!seen[fallback[k]]) {
            seen[fallback[k]] = true
            out.push({ id: fallback[k], name: fallback[k] })
          }
        }
      }
      if (typeof currentEffort === 'string' && currentEffort !== '' && !seen[currentEffort]) {
        out.push({ id: currentEffort, name: currentEffort })
      }
      return out
    }

    // ---- client-src/browser.js ----
    // consult-advisor 共享模型浏览器与推理强度条（由 scripts/build-client.mjs 拼入 client.js）。

    function createCatalogBrowserHelpers(h) {
      /**
       * 共用模型浏览器（支持厂商横向 Tab、实时搜索、单选或多选）。
       */
      function renderCatalogBrowser(opts) {
        var t = opts.t
        var models = opts.models
        var catalog = opts.catalog
        var remoteReady = opts.remoteReady
        var query = opts.query
        var setQuery = opts.setQuery
        var selectedTab = opts.selectedTab
        var setSelectedTab = opts.setSelectedTab
        var defaultProvider = opts.defaultProvider || ''
        var searchPlaceholder = opts.searchPlaceholder || t.searchPlaceholder
        var alwaysShowSearch = opts.alwaysShowSearch === true
        var extraSticky = opts.extraSticky || []
        var isSelected = opts.isSelected
        var onSelect = opts.onSelect
        var onEscapeClose = opts.onEscapeClose

        var sticky = []
        if (alwaysShowSearch || models.length > 4) {
          sticky.push(h('div', { key: '__search_wrap__', className: 'ca-menuSearchWrap' },
            h('input', {
              key: '__search__',
              type: 'text',
              className: 'ca-menuSearch',
              placeholder: searchPlaceholder,
              'aria-label': searchPlaceholder,
              value: query,
              onChange: function (event) { setQuery(event.target.value) },
              onKeyDown: function (event) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Tab') {
                  event.stopPropagation()
                } else if (event.key === 'Escape') {
                  event.stopPropagation()
                  if (query !== '') setQuery('')
                  else if (typeof onEscapeClose === 'function') onEscapeClose()
                }
              },
            }),
            query !== ''
              ? h('button', {
                key: '__clear__',
                type: 'button',
                className: 'ca-menuSearchClear',
                'aria-label': t.searchClear,
                onClick: function () { setQuery('') },
              }, '×')
              : null))
        }

        for (var es = 0; es < extraSticky.length; es += 1) sticky.push(extraSticky[es])

        var grouped = {}
        var groupOrder = []
        for (var i = 0; i < models.length; i += 1) {
          var rawItem = models[i]
          if (!Object.prototype.hasOwnProperty.call(grouped, rawItem.provider)) {
            grouped[rawItem.provider] = { name: rawItem.providerName, items: [] }
            groupOrder.push(rawItem.provider)
          }
          grouped[rawItem.provider].items.push(rawItem)
        }

        var activeTab = selectedTab
        if (activeTab === null || (activeTab !== '__all__' && !Object.prototype.hasOwnProperty.call(grouped, activeTab))) {
          activeTab = defaultProvider !== '' && Object.prototype.hasOwnProperty.call(grouped, defaultProvider)
            ? defaultProvider
            : (groupOrder.length > 0 ? groupOrder[0] : '__all__')
        }

        if (groupOrder.length > 1) {
          sticky.push(h('div', { key: '__tabs_wrap__', className: 'ca-hStrip' },
            h('button', {
              key: '__tabs_prev__',
              type: 'button',
              className: 'ca-scrollBtn',
              'aria-label': 'Scroll left',
              onClick: function (event) { stepScroll(event, -120) },
            }, '‹'),
            h('div', {
              key: '__tabs__',
              className: 'ca-menuTabs',
              role: 'tablist',
              'aria-label': t.menuPick,
              ref: attachHScroll,
            },
            groupOrder.map(function (gid) {
              var active = query.trim() === '' && activeTab === gid
              return h('button', {
                key: gid,
                type: 'button',
                role: 'tab',
                'aria-selected': active,
                className: 'ca-menuTab',
                'data-active': active ? 'true' : 'false',
                ref: active ? function (el) {
                  if (el && el.dataset && !el.dataset.caScrolled && typeof el.scrollIntoView === 'function') {
                    el.dataset.caScrolled = '1'
                    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                  }
                } : undefined,
                onClick: function (targetId) {
                  return function () {
                    setQuery('')
                    setSelectedTab(targetId)
                  }
                }(gid),
              }, grouped[gid].name)
            }).concat([
              h('button', {
                key: '__all__',
                type: 'button',
                role: 'tab',
                'aria-selected': query.trim() === '' && activeTab === '__all__',
                className: 'ca-menuTab',
                'data-active': query.trim() === '' && activeTab === '__all__' ? 'true' : 'false',
                onClick: function () {
                  setQuery('')
                  setSelectedTab('__all__')
                },
              }, t.allProviders),
            ])),
            h('button', {
              key: '__tabs_next__',
              type: 'button',
              className: 'ca-scrollBtn',
              'aria-label': 'Scroll right',
              onClick: function (event) { stepScroll(event, 120) },
            }, '›')))
        }

        var listItems = []
        if (catalog.status === 'loading' || (!remoteReady && catalog.status === 'idle')) {
          listItems.push(h('div', { key: '__loading__', className: 'ca-menuItemProvider', style: { padding: '6px 10px' } }, t.loading))
        } else if (catalog.status === 'error' && catalog.error === 'no_remote') {
          listItems.push(h('div', { key: '__not_ready__', className: 'ca-menuItemProvider', style: { padding: '6px 10px' } }, t.menuNotReady || t.menuEmpty))
        } else if (catalog.status === 'error') {
          listItems.push(h('div', { key: '__failed__', className: 'ca-menuItemProvider', style: { padding: '6px 10px' } }, t.menuFailed))
        } else if (catalog.status === 'ready' && models.length === 0) {
          listItems.push(h('div', { key: '__empty__', className: 'ca-menuItemProvider', style: { padding: '6px 10px' } }, t.menuEmpty))
        } else {
          var needle = query.trim().toLowerCase()
          var visibleGroups = needle !== '' || activeTab === '__all__'
            ? groupOrder
            : (Object.prototype.hasOwnProperty.call(grouped, activeTab) ? [activeTab] : groupOrder)
          var showGroupHeader = visibleGroups.length > 1
          var renderedCount = 0
          for (var g = 0; g < visibleGroups.length; g += 1) {
            var gid = visibleGroups[g]
            var bucket = grouped[gid]
            var filtered = []
            for (var idx = 0; idx < bucket.items.length; idx += 1) {
              var candidate = bucket.items[idx]
              if (needle !== '') {
                var haystack = (candidate.name + ' ' + candidate.id + ' ' + candidate.providerName + ' ' + candidate.provider).toLowerCase()
                if (haystack.indexOf(needle) === -1) continue
              }
              filtered.push(candidate)
            }
            if (filtered.length === 0) continue
            if (showGroupHeader) {
              listItems.push(h('div', { key: '__grp_' + gid, className: 'ca-menuGroupLabel' }, bucket.name))
            }
            for (var fi = 0; fi < filtered.length; fi += 1) {
              var entry = filtered[fi]
              var selected = isSelected(entry)
              renderedCount += 1
              listItems.push(h('button', {
                key: entry.provider + '/' + entry.id,
                type: 'button',
                className: 'ca-menuItem',
                'data-selected': selected ? 'true' : 'false',
                onClick: function (target) { return function () { onSelect(target) } }(entry),
              },
              h('span', { className: 'ca-menuItemName' }, entry.name),
              selected
                ? h('span', { className: 'ca-menuCheck', 'aria-hidden': 'true' },
                  h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' },
                    h('path', { d: 'M2.5 8.5l3.5 3.5 7-8' })))
                : null))
            }
          }
          if (renderedCount === 0 && models.length > 0) {
            listItems.push(h('div', { key: '__search_empty__', className: 'ca-menuItemProvider', style: { padding: '6px 10px' } }, t.searchEmpty))
          }
        }

        return { sticky: sticky, listItems: listItems }
      }

      function renderEffortStrip(t, effortChoices, effort, disabled, onPick) {
        return h('div', { key: '__effort_wrap__', className: 'ca-hStrip ca-effortStrip' },
          h('span', { key: '__label__', className: 'ca-menuEffortLabel' }, t.effort + ':'),
          h('button', {
            key: '__effort_prev__',
            type: 'button',
            className: 'ca-scrollBtn',
            'aria-label': 'Scroll left',
            onClick: function (event) { stepScroll(event, -100) },
          }, '‹'),
          h('div', {
            key: '__effort__',
            className: 'ca-menuEffortBar',
            role: 'group',
            'aria-label': t.effort,
            ref: attachHScroll,
          },
          effortChoices.map(function (level) {
            var active = effort === level.id
            return h('button', {
              key: level.id || '__default__',
              type: 'button',
              className: 'ca-menuEffortPill',
              'data-selected': active ? 'true' : 'false',
              disabled: disabled,
              onClick: function () { onPick(level.id) },
            }, level.name)
          })),
          h('button', {
            key: '__effort_next__',
            type: 'button',
            className: 'ca-scrollBtn',
            'aria-label': 'Scroll right',
            onClick: function (event) { stepScroll(event, 100) },
          }, '›'))
      }

      return {
        renderCatalogBrowser: renderCatalogBrowser,
        renderEffortStrip: renderEffortStrip,
      }
    }

    // ---- client-src/settings-section.js ----
    // consult-advisor 设置页「顾问」小节（由 scripts/build-client.mjs 拼入 client.js）。

    function createAdvisorSection(deps) {
      var h = deps.h
      var useState = deps.useState
      var useEffect = deps.useEffect
      var useLang = deps.useLang
      var useForm = deps.useForm
      var useRemoteReady = deps.useRemoteReady
      var getForm = deps.getForm
      var loadCatalog = deps.loadCatalog
      var valueOf = deps.valueOf
      var mutateOps = deps.mutateOps
      var renderCatalogBrowser = deps.renderCatalogBrowser
      var renderEffortStrip = deps.renderEffortStrip
      var fetchStats = deps.fetchStats

      function renderStatsBody(t, statsState) {
        if (statsState.status === 'idle') return null
        if (statsState.status === 'loading') {
          return h('div', { className: 'ca-probeResult ca-probePending', role: 'status', 'data-stats-status': 'loading' }, t.statsLoading)
        }
        if (statsState.status === 'unavailable') {
          return h('div', { className: 'ca-probeResult ca-probePending', role: 'status', 'data-stats-status': 'unavailable' }, t.statsUnavailable)
        }
        var g = statsState.data
        var activities = g && Array.isArray(g.activeRequests) ? g.activeRequests : []
        var activityRows = activities.map(function (item) {
          var activityLabel = item.activity === 'quiet' ? t.statsActivityQuiet : t.statsActivityActive
          var phaseLabel = item.phase === 'thinking' ? t.statsActivityThinking
            : item.phase === 'output' ? t.statsActivityOutput
              : item.phase === 'closing' ? t.statsActivityClosing : t.statsActivityConnecting
          var timeoutLabel = item.timeoutClass === 'timed_out_active' ? t.statsActivityTimeoutActive
            : item.timeoutClass === 'timed_out_unobserved' ? t.statsActivityTimeoutUnobserved : ''
          return h('div', { className: 'ca-activityRow', key: item.requestId, 'data-activity': item.activity || 'active' },
            h('span', { className: 'ca-activityPhase' }, phaseLabel),
            h('span', { className: 'ca-activityState' }, activityLabel),
            h('span', { className: 'ca-activityMeta' }, item.channel + ' · ' + item.route + ' · ' + formatDurationMs(item.elapsedMs || 0)),
            timeoutLabel ? h('span', { className: 'ca-activityTimeout' }, timeoutLabel) : null)
        })
        var budgetExceeded = Boolean(g && g.budget && g.budget.exceeded === true)
        var budgetScope = budgetExceeded
          ? (g.budget.dayTripped || g.budget.scope === 'day' ? t.statsBudgetDay : t.statsBudgetSession)
          : ''
        var budgetBanner = budgetExceeded
          ? h('div', {
            className: 'ca-probeResult ca-probeFail',
            role: 'status',
            'data-budget-exceeded': 'true',
          }, t.statsBudgetStopped + (budgetScope !== '' ? ' · ' + budgetScope : ''))
          : null
        var activityPanel = activities.length > 0
          ? h('div', { className: 'ca-activityPanel', 'data-activity-count': String(activities.length) },
            h('div', { className: 'ca-popSectionHead' }, t.statsActivityTitle),
            activityRows)
          : null
        if (!g || typeof g.totalCalls !== 'number' || g.totalCalls <= 0) {
          return h('div', { 'data-stats-status': 'empty' },
            budgetBanner,
            activityPanel,
            h('div', { className: 'ca-hint', role: 'status' }, t.statsEmpty))
        }
        var avgMs = g.totalCalls > 0 ? (g.totalDurationMs / g.totalCalls) : 0
        var callSubParts = [
          (g.okCalls || 0) + ' ' + t.statsOkLabel,
          (g.failedCalls || 0) + ' ' + t.statsFailLabel,
        ]
        if (g.proactiveCalls > 0) callSubParts.push(g.proactiveCalls + ' ' + t.statsProactiveLabel)
        if (g.sessionCount > 0) callSubParts.push(g.sessionCount + ' ' + t.statsSessionsLabel)
        var tokenValue = g.hasUsage ? (String(g.inputTokens || 0) + ' / ' + String(g.outputTokens || 0)) : '—'
        var tokenSubParts = []
        if (g.hasUsage && typeof g.totalTokens === 'number') tokenSubParts.push('total ' + g.totalTokens)
        if (typeof g.usageUnknownCalls === 'number' && g.usageUnknownCalls > 0) {
          tokenSubParts.push(String(g.usageUnknownCalls) + ' ' + t.statsUnknownUsageLabel)
        }
        var tokenSub = tokenSubParts.join(' · ')
        var lastParts = [g.lastStatus || '—']
        if (g.lastVerdict) lastParts.push(g.lastVerdict)
        var lastSubParts = []
        if (g.lastRoute) lastSubParts.push(g.lastRoute)
        if (typeof g.lastDurationMs === 'number') lastSubParts.push(formatDurationMs(g.lastDurationMs))

        // 主模型侧（按 token 计费）与顾问侧（订阅配额）单位不同，分开显示。
        var mainValue = g.hasMainUsage ? String(g.mainTotalTokens || 0) : '—'
        var mainSubParts = []
        if (g.hasMainUsage) {
          mainSubParts.push('in ' + (g.mainBilledInputTokens || 0))
          mainSubParts.push('out ' + (g.mainOutputTokens || 0))
          if ((g.mainCacheReadTokens || 0) > 0) mainSubParts.push('cache ' + g.mainCacheReadTokens)
        }

        var finalCalls = g.finalReviewCalls || 0
        var finalSubParts = []
        if (finalCalls > 0) {
          finalSubParts.push((g.finalReviewAdvices || 0) + ' ' + t.statsFinalAdviceLabel)
          if ((g.finalReviewNoConcerns || 0) > 0) finalSubParts.push(g.finalReviewNoConcerns + ' ' + t.statsFinalSilentLabel)
        }

        return h('div', { 'data-stats-status': 'ready' },
          budgetBanner,
          activityPanel,
          h('div', { className: 'ca-statsGrid' },
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsCalls),
              h('div', { className: 'ca-statValue' }, String(g.totalCalls)),
              h('div', { className: 'ca-statSub' }, callSubParts.join(' · '))),
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsAvgLatency),
              h('div', { className: 'ca-statValue' }, formatDurationMs(avgMs)),
              h('div', { className: 'ca-statSub' }, formatDurationMs(g.totalDurationMs || 0))),
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsTokens),
              h('div', { className: 'ca-statValue' }, tokenValue),
              tokenSub ? h('div', { className: 'ca-statSub' }, tokenSub) : null),
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsMainTokens),
              h('div', { className: 'ca-statValue' }, mainValue),
              mainSubParts.length > 0 ? h('div', { className: 'ca-statSub' }, mainSubParts.join(' · ')) : null),
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsFinalReview),
              h('div', { className: 'ca-statValue' }, String(finalCalls)),
              finalSubParts.length > 0 ? h('div', { className: 'ca-statSub' }, finalSubParts.join(' · ')) : null),
            h('div', { className: 'ca-statTile' },
              h('div', { className: 'ca-statLabel' }, t.statsLast),
              h('div', { className: 'ca-statValue' }, lastParts.join(' · ')),
              lastSubParts.length > 0 ? h('div', { className: 'ca-statSub' }, lastSubParts.join(' · ')) : null)))
      }

      return function AdvisorSection() {
        var t = useLang()
        var snapshot = useForm()
        var remoteReady = useRemoteReady()
        var value = valueOf(snapshot)
        var writable = snapshot === undefined || snapshot === null || snapshot.writable !== false
        var form = getForm()
        var enabled = value.enabled === true
        var resolvedRoute = resolveAdvisorRoute(value)
        var provider = resolvedRoute.provider
        var model = resolvedRoute.model
        var effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort : ''
        var strategy = value.strategy === 'breakthrough' || value.strategy === 'proactive' ? value.strategy : 'minimax'
        var reviewEverySteps = typeof value.reviewEverySteps === 'number' && Number.isFinite(value.reviewEverySteps) && value.reviewEverySteps >= 1
          ? Math.min(100, Math.round(value.reviewEverySteps))
          : 10
        var scopeMode = value.scope === 'selected' ? 'selected' : 'all'
        var finalReview = value.finalReview !== false
        var mainModels = normalizeStringList(value.mainModels)
        var decisionLogEnabled = value.decisionLogEnabled !== false
        var budgetSession = normalizeBudgetLimit(value.budgetMaxCallsPerSession)
        var budgetDay = normalizeBudgetLimit(value.budgetMaxCallsPerDay)
        // 隐私档位：'full' 完整转发；'summary' 只发对话文字（工具结果与图片都不出本机）。
        var privacyTier = value.privacyTier === 'summary' ? 'summary' : 'full'
        var confirmBeforeSend = value.confirmBeforeSend !== false
        var redactBeforeSend = value.redactBeforeSend !== false
        var secretPolicy = value.secretPolicy === 'block' ? 'block' : 'mask'
        var outboundImagesEnabled = value.outboundImagesEnabled !== false
        var maxOutboundImages = normalizeBudgetLimit(value.maxOutboundImages)
        var maxOutboundImageBytes = normalizeImageBytes(value.maxOutboundImageBytes)
        // 摘要档根本不外发图片（图片挂在用户/助手消息上），所以这里的三个控件无效。
        var imagesMoot = privacyTier === 'summary'

        var catalogState = useState({ status: 'loading', groups: [], error: undefined })
        var catalog = catalogState[0]
        var setCatalog = catalogState[1]
        var busyState = useState(false)
        var busy = busyState[0]
        var setBusy = busyState[1]
        var failState = useState(false)
        var failed = failState[0]
        var setFailed = failState[1]

        // 顾问模型选择器展开/搜索/Tab 状态
        var pickerOpenState = useState(false)
        var pickerOpen = pickerOpenState[0]
        var setPickerOpen = pickerOpenState[1]
        var queryState = useState('')
        var query = queryState[0]
        var setQuery = queryState[1]
        var tabState = useState(null)
        var selectedTab = tabState[0]
        var setSelectedTab = tabState[1]

        // 主模型多选器展开/搜索/Tab 状态
        var mainPickerOpenState = useState(false)
        var mainPickerOpen = mainPickerOpenState[0]
        var setMainPickerOpen = mainPickerOpenState[1]
        var mainQueryState = useState('')
        var mainQuery = mainQueryState[0]
        var setMainQuery = mainQueryState[1]
        var mainTabState = useState(null)
        var mainSelectedTab = mainTabState[0]
        var setMainSelectedTab = mainTabState[1]

        // 测活状态
        var probeState = useState({ status: 'idle', message: '', code: '' })
        var probe = probeState[0]
        var setProbe = probeState[1]

        // 本次运行统计状态（按需加载/刷新，避免额外后台请求）
        var statsStateHook = useState({ status: 'idle', data: null })
        var statsState = statsStateHook[0]
        var setStatsState = statsStateHook[1]

        useEffect(function () {
          if (!remoteReady || statsState.status !== 'ready' || !statsState.data || !Array.isArray(statsState.data.activeRequests) || statsState.data.activeRequests.length === 0) return
          var live = true
          if (typeof setInterval !== 'function') return
          var timer = setInterval(function () {
            fetchStats().then(function (result) {
              if (!live || !result || result.ok !== true || !result.global || typeof result.global !== 'object') return
              setStatsState({ status: 'ready', data: result.global })
            }).catch(function () {
              // 轮询瞬态失败静默忽略，不产生未捕获 Promise 拒绝。
            })
          }, 1000)
          return function () { live = false; if (typeof clearInterval === 'function') clearInterval(timer) }
        }, [remoteReady, statsState.status, statsState.data && statsState.data.activeRequests ? statsState.data.activeRequests.length : 0])

        useEffect(function () {
          if (!remoteReady) return
          var live = true
          setCatalog(function (prev) {
            return prev.status === 'ready' && prev.groups.length > 0
              ? prev
              : { status: 'loading', groups: prev.groups, error: undefined }
          })
          loadCatalog().then(function (next) {
            if (!live) return
            setCatalog({
              status: next.error !== undefined ? 'error' : 'ready',
              groups: next.groups,
              error: next.error,
            })
          })
          return function () { live = false }
        }, [remoteReady])

        var models = flattenCatalog(catalog.groups)
        var hasModel = provider !== '' && model !== ''
        var labelInfo = hasModel ? findModelLabel(models, provider, model) : { providerName: '', name: '' }
        var currentDisplay = hasModel ? (labelInfo.providerName + ' · ' + labelInfo.name) : t.menuNone
        var effortChoices = effortsFor(models, provider, model, effort, t.effortDefault)

        var unavailable = snapshot !== undefined && snapshot !== null && snapshot.status === 'unavailable'
        var disabled = !writable || unavailable || busy || snapshot === undefined || snapshot === null || snapshot.status === 'loading'

        var runOps = function (ops) {
          setFailed(false)
          setBusy(true)
          return mutateOps(form, ops).then(function (ok) {
            setBusy(false)
            if (!ok) setFailed(true)
            return ok
          })
        }

        var onToggle = function () {
          // 关闭时保留上次选择的模型；首次未选模型时点开，顺手展开模型选择器。
          if (!enabled && !hasModel) {
            setPickerOpen(true)
            return
          }
          runOps([{ op: 'set', path: ['enabled'], value: !enabled }])
        }

        var onSelectAdvisorModel = function (entry) {
          var ops = [
            { op: 'set', path: ['provider'], value: entry.provider },
            { op: 'set', path: ['model'], value: entry.id },
            { op: 'set', path: ['route'], value: entry.provider + '/' + entry.id },
          ]
          if (!enabled) ops.push({ op: 'set', path: ['enabled'], value: true })
          if (effort !== '' && entry.reasoning !== null && typeof entry.reasoning === 'object' && Array.isArray(entry.reasoning.efforts)) {
            var supported = entry.reasoning.efforts.some(function (lvl) { return lvl && lvl.id === effort })
            if (!supported) ops.push({ op: 'set', path: ['reasoningEffort'], value: '' })
          }
          setProbe({ status: 'idle', message: '', code: '' })
          setPickerOpen(false)
          setQuery('')
          runOps(ops)
        }

        var onClearModel = function () {
          setProbe({ status: 'idle', message: '', code: '' })
          runOps([
            { op: 'set', path: ['provider'], value: '' },
            { op: 'set', path: ['model'], value: '' },
            { op: 'set', path: ['route'], value: '' },
            { op: 'set', path: ['reasoningEffort'], value: '' },
            { op: 'set', path: ['enabled'], value: false },
          ])
        }

        var onPickEffort = function (nextEffort) {
          setProbe({ status: 'idle', message: '', code: '' })
          runOps([{ op: 'set', path: ['reasoningEffort'], value: nextEffort }])
        }

        var onTestAdvisor = function () {
          if (!hasModel || probe.status === 'pending') return
          setProbe({ status: 'pending', message: t.testingBtn, code: '' })
          postProbe({
            provider: provider,
            model: model,
            reasoningEffort: effort,
          }).then(function (result) {
            if (result && result.ok === true) {
              var sec = typeof result.durationMs === 'number'
                ? (result.durationMs >= 1000 ? (result.durationMs / 1000).toFixed(1) + 's' : result.durationMs + 'ms')
                : ''
              var parts = [t.testOk]
              if (sec !== '') parts.push(sec)
              if (result.replyPreview) parts.push('"' + result.replyPreview + '"')
              setProbe({ status: 'ok', message: parts.join(' · '), code: '' })
              return
            }
            if (result && result.status === 'no_endpoint') {
              setProbe({ status: 'fail', message: t.testNoEndpoint, code: 'no_endpoint' })
              return
            }
            var errCode = result && typeof result.code === 'string' ? result.code : ''
            var detail = [result && result.reason, errCode, result && result.httpStatus].filter(Boolean).join(' / ')
            var errSec = result && typeof result.durationMs === 'number' && result.durationMs > 0
              ? ' · ' + result.durationMs + 'ms'
              : ''
            setProbe({ status: 'fail', message: t.testFail + errSec + (detail ? ' · ' + detail : ''), code: errCode })
          })
        }

        var onRefreshStats = function () {
          if (statsState.status === 'loading') return
          setStatsState({ status: 'loading', data: statsState.data })
          fetchStats().then(function (result) {
            if (result && result.ok === true && result.global && typeof result.global === 'object') {
              setStatsState({ status: 'ready', data: result.global })
              return
            }
            setStatsState({ status: 'unavailable', data: null })
          }).catch(function () {
            setStatsState({ status: 'unavailable', data: null })
          })
        }

        var onPickStrategy = function (nextStrategy) {
          if (nextStrategy === strategy) return
          runOps([{ op: 'set', path: ['strategy'], value: nextStrategy }])
        }

        var onPickSteps = function (rawSteps) {
          var n = Math.round(Number(rawSteps))
          if (!Number.isFinite(n) || n < 1) return
          var clamped = Math.max(1, Math.min(100, n))
          if (clamped === reviewEverySteps) return
          runOps([{ op: 'set', path: ['reviewEverySteps'], value: clamped }])
        }

        var onPickScope = function (nextScope) {
          if (nextScope === scopeMode) return
          if (nextScope === 'selected' && mainModels.length === 0) setMainPickerOpen(true)
          runOps([{ op: 'set', path: ['scope'], value: nextScope }])
        }

        var onToggleFinalReview = function () {
          runOps([{ op: 'set', path: ['finalReview'], value: !finalReview }])
        }

        var onToggleDecisionLog = function () {
          runOps([{ op: 'set', path: ['decisionLogEnabled'], value: !decisionLogEnabled }])
        }

        var onPickPrivacyTier = function (nextTier) {
          if (nextTier !== 'full' && nextTier !== 'summary') return
          if (nextTier === privacyTier) return
          runOps([{ op: 'set', path: ['privacyTier'], value: nextTier }])
        }

        var onToggleConfirmBeforeSend = function () {
          runOps([{ op: 'set', path: ['confirmBeforeSend'], value: !confirmBeforeSend }])
        }

        var onToggleRedact = function () {
          runOps([{ op: 'set', path: ['redactBeforeSend'], value: !redactBeforeSend }])
        }

        var onPickSecretPolicy = function (nextPolicy) {
          if (nextPolicy !== 'mask' && nextPolicy !== 'block') return
          if (nextPolicy === secretPolicy) return
          runOps([{ op: 'set', path: ['secretPolicy'], value: nextPolicy }])
        }

        var onToggleOutboundImages = function () {
          runOps([{ op: 'set', path: ['outboundImagesEnabled'], value: !outboundImagesEnabled }])
        }

        var onPickMaxImages = function (raw) {
          var n = Math.round(Number(raw))
          if (!Number.isFinite(n) || n < 0) return
          if (n === maxOutboundImages) return
          runOps([{ op: 'set', path: ['maxOutboundImages'], value: n }])
        }

        var onPickMaxImageBytes = function (raw) {
          var n = Math.round(Number(raw))
          if (!Number.isFinite(n) || n <= 0) return
          if (n === maxOutboundImageBytes) return
          runOps([{ op: 'set', path: ['maxOutboundImageBytes'], value: n }])
        }

        var onPickBudget = function (path, raw) {
          var n = Math.round(Number(raw))
          if (!Number.isFinite(n) || n < 0) n = 0
          var current = path === 'budgetMaxCallsPerSession' ? budgetSession : budgetDay
          if (n === current) return
          runOps([{ op: 'set', path: [path], value: n }])
        }

        var onToggleMainModel = function (entry) {
          var key = normalizeKey(entry.provider, entry.id)
          if (key === '') return
          var exists = mainModels.indexOf(key) !== -1
          var nextList = exists
            ? mainModels.filter(function (item) { return item !== key })
            : mainModels.concat([key])
          runOps([{ op: 'set', path: ['mainModels'], value: nextList }])
        }

        var onRemoveMainModel = function (key) {
          var nextList = mainModels.filter(function (item) { return item !== key })
          runOps([{ op: 'set', path: ['mainModels'], value: nextList }])
        }

        var advisorPickerNode = null
        if (pickerOpen) {
          var built = renderCatalogBrowser({
            t: t,
            models: models,
            catalog: catalog,
            remoteReady: remoteReady,
            query: query,
            setQuery: setQuery,
            selectedTab: selectedTab,
            setSelectedTab: setSelectedTab,
            defaultProvider: provider,
            searchPlaceholder: t.searchPlaceholder,
            alwaysShowSearch: true,
            isSelected: function (entry) { return entry.provider === provider && entry.id === model },
            onSelect: onSelectAdvisorModel,
            onEscapeClose: function () { setPickerOpen(false) },
          })
          advisorPickerNode = h('div', { className: 'ca-inlinePicker', 'data-picker': 'advisor' },
            built.sticky.length > 0 ? h('div', { className: 'ca-menuSticky' }, built.sticky) : null,
            h('div', { className: 'ca-menuList' }, built.listItems))
        }

        var mainPickerNode = null
        if (scopeMode === 'selected' && mainPickerOpen) {
          var mainBuilt = renderCatalogBrowser({
            t: t,
            models: models,
            catalog: catalog,
            remoteReady: remoteReady,
            query: mainQuery,
            setQuery: setMainQuery,
            selectedTab: mainSelectedTab,
            setSelectedTab: setMainSelectedTab,
            defaultProvider: '',
            searchPlaceholder: t.mainModelsSearch,
            alwaysShowSearch: true,
            isSelected: function (entry) { return mainModels.indexOf(normalizeKey(entry.provider, entry.id)) !== -1 },
            onSelect: onToggleMainModel,
            onEscapeClose: function () { setMainPickerOpen(false) },
          })
          mainPickerNode = h('div', { className: 'ca-inlinePicker', 'data-picker': 'main-models' },
            mainBuilt.sticky.length > 0 ? h('div', { className: 'ca-menuSticky' }, mainBuilt.sticky) : null,
            h('div', { className: 'ca-menuList' }, mainBuilt.listItems))
        }

        var summaryTitle = !enabled && hasModel
          ? t.lastRemembered + currentDisplay + t.lastRememberedEnd
          : currentDisplay
        var summarySub = hasModel ? (provider + '/' + model) : t.modelHint

        var heroState = !enabled ? 'off' : (hasModel ? 'on' : 'warn')
        var heroTitle = enabled
          ? (hasModel ? (t.heroReadyPrefix + currentDisplay) : t.heroNoModel)
          : (hasModel ? (t.heroPausedPrefix + currentDisplay + t.heroPausedSuffix) : t.heroOff)

        var probeNode = null
        if (probe.status !== 'idle') {
          var probeClass = probe.status === 'ok'
            ? 'ca-probeResult ca-probeOk'
            : (probe.status === 'fail' ? 'ca-probeResult ca-probeFail' : 'ca-probeResult ca-probePending')
          probeNode = h('div', { className: probeClass, role: 'status', 'data-probe-status': probe.status },
            probe.message,
            probe.code === 'AUX_DISABLED'
              ? h('div', { style: { marginTop: '4px', opacity: 0.9 } }, t.auxDisabledHint)
              : null)
        }

        return h('div', { className: 'ca-card' },
          // 1. 状态总览卡 + 全局开关
          h('div', { className: 'ca-heroCard', 'data-state': heroState },
            h('div', { className: 'ca-heroLeft' },
              h('span', { className: 'ca-statusDot', 'data-state': heroState, 'aria-hidden': 'true' }),
              h('div', null,
                h('div', { className: 'ca-title' }, heroTitle),
                h('div', { className: 'ca-hint' }, unavailable ? t.unavailable : t.enabledHint))),
            h('button', {
              type: 'button',
              className: 'ca-switch',
              role: 'switch',
              'aria-checked': enabled,
              'data-on': enabled ? 'true' : 'false',
              'aria-label': t.enabled,
              disabled: disabled,
              onClick: onToggle,
            }, h('span', { className: 'ca-knob' }))),

          // 2. 顾问模型 + 测活 + 推理强度
          h('div', { className: 'ca-section' },
            h('div', null,
              h('div', { className: 'ca-title' }, t.model),
              h('div', { className: 'ca-hint' }, t.modelHint)),
            h('div', { className: 'ca-modelSummary' },
              h('div', { className: 'ca-modelSummaryMain' },
                h('div', { className: 'ca-modelSummaryName' }, summaryTitle),
                h('div', { className: 'ca-modelSummarySub' }, summarySub)),
              h('div', { className: 'ca-btnRow' },
                h('button', {
                  type: 'button',
                  className: 'ca-btn ca-btnPrimary',
                  'data-action': 'pick-advisor',
                  disabled: disabled,
                  onClick: function () { setPickerOpen(!pickerOpen) },
                }, pickerOpen ? t.collapsePicker : (hasModel ? t.changeModel : t.pickModel)),
                h('button', {
                  type: 'button',
                  className: 'ca-btn',
                  'data-action': 'test-advisor',
                  disabled: !hasModel || probe.status === 'pending',
                  onClick: onTestAdvisor,
                }, probe.status === 'pending' ? t.testingBtn : t.testBtn),
                hasModel
                  ? h('button', {
                    type: 'button',
                    className: 'ca-btn',
                    'data-action': 'clear-advisor',
                    disabled: disabled,
                    onClick: onClearModel,
                  }, t.clearModel)
                  : null)),
            probeNode,
            hasModel && effortChoices.length > 1
              ? renderEffortStrip(t, effortChoices, effort, disabled || !enabled, onPickEffort)
              : null,
            advisorPickerNode),

          // 3. 协作模式三档切换（节点把关 / 疑难会诊 / 定时巡检）
          h('div', { className: 'ca-section' },
            h('div', null,
              h('div', { className: 'ca-title' }, t.strategy),
              h('div', { className: 'ca-hint' },
                strategy === 'proactive'
                  ? t.strategyProactiveHint
                  : (strategy === 'breakthrough' ? t.strategyBreakthroughHint : t.strategyMinimaxHint))),
            h('div', { className: 'ca-modeGrid', role: 'group', 'aria-label': t.strategy },
              h('button', {
                type: 'button',
                className: 'ca-modeCard',
                'data-strategy': 'minimax',
                'data-active': strategy === 'minimax' ? 'true' : 'false',
                disabled: disabled,
                onClick: function () { onPickStrategy('minimax') },
              },
              h('span', { className: 'ca-modeTitle' }, t.strategyMinimax),
              h('span', { className: 'ca-modeDesc' }, t.strategyMinimaxBrief)),
              h('button', {
                type: 'button',
                className: 'ca-modeCard',
                'data-strategy': 'breakthrough',
                'data-active': strategy === 'breakthrough' ? 'true' : 'false',
                disabled: disabled,
                onClick: function () { onPickStrategy('breakthrough') },
              },
              h('span', { className: 'ca-modeTitle' }, t.strategyBreakthrough),
              h('span', { className: 'ca-modeDesc' }, t.strategyBreakthroughBrief)),
              h('button', {
                type: 'button',
                className: 'ca-modeCard',
                'data-strategy': 'proactive',
                'data-active': strategy === 'proactive' ? 'true' : 'false',
                disabled: disabled,
                onClick: function () { onPickStrategy('proactive') },
              },
              h('span', { className: 'ca-modeTitle' }, t.strategyProactive),
              h('span', { className: 'ca-modeDesc' }, t.strategyProactiveBrief))),
            strategy === 'proactive'
              ? h('div', { className: 'ca-stepsRow', 'data-proactive-steps': 'true' },
                h('div', null,
                  h('div', { className: 'ca-title', style: { fontSize: '13px' } }, t.reviewEverySteps),
                  h('div', { className: 'ca-hint', style: { marginTop: '2px' } }, t.reviewEveryStepsHint)),
                h('div', { className: 'ca-btnRow' },
                  [5, 10, 15, 20].map(function (preset) {
                    return h('button', {
                      key: String(preset),
                      type: 'button',
                      className: 'ca-menuEffortPill',
                      'data-step-preset': String(preset),
                      'data-selected': reviewEverySteps === preset ? 'true' : 'false',
                      disabled: disabled,
                      onClick: function () { onPickSteps(preset) },
                    }, preset + ' ' + t.stepsUnit)
                  }),
                  h('span', { className: 'ca-stepsInputWrap' },
                    h('input', {
                      type: 'number',
                      min: 1,
                      max: 100,
                      className: 'ca-stepsInput',
                      'aria-label': t.reviewEverySteps,
                      value: reviewEverySteps,
                      disabled: disabled,
                      onChange: function (event) { onPickSteps(event.target.value) },
                    }),
                    h('span', { className: 'ca-hint', style: { marginTop: 0 } }, t.stepsUnit))))
              : null),

          // 3.5 交付前收尾审阅开关（上游 0.8.5 final review）
          h('div', { className: 'ca-section' },
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.finalReview),
                h('div', { className: 'ca-hint' }, t.finalReviewHint)),
              h('button', {
                type: 'button',
                className: 'ca-switch',
                role: 'switch',
                'aria-checked': finalReview,
                'data-on': finalReview ? 'true' : 'false',
                'data-final-review': finalReview ? 'true' : 'false',
                'aria-label': t.finalReview,
                disabled: disabled || !enabled,
                onClick: onToggleFinalReview,
              }, h('span', { className: 'ca-knob' })))),

          // 3.6 预算上限 + 决策日志（效果观测与成本闸门）
          h('div', { className: 'ca-section', 'data-section': 'budget' },
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.budget),
                h('div', { className: 'ca-hint' }, t.budgetHint)),
              h('div', { className: 'ca-segGroup', role: 'group', 'aria-label': t.budget },
                h('span', { className: 'ca-hint', style: { marginTop: '0', marginRight: '4px' } }, t.budgetSession),
                h('input', {
                  type: 'number',
                  min: 0,
                  className: 'ca-stepsInput',
                  'aria-label': t.budgetSession,
                  'data-budget-field': 'session',
                  value: budgetSession === 0 ? '' : String(budgetSession),
                  placeholder: t.budgetUnlimited,
                  disabled: disabled,
                  onChange: function (event) { onPickBudget('budgetMaxCallsPerSession', event.target.value) },
                }),
                h('span', { className: 'ca-hint', style: { marginTop: '0', marginRight: '4px' } }, t.budgetDay),
                h('input', {
                  type: 'number',
                  min: 0,
                  className: 'ca-stepsInput',
                  'aria-label': t.budgetDay,
                  'data-budget-field': 'day',
                  value: budgetDay === 0 ? '' : String(budgetDay),
                  placeholder: t.budgetUnlimited,
                  disabled: disabled,
                  onChange: function (event) { onPickBudget('budgetMaxCallsPerDay', event.target.value) },
                }))),
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.decisionLog),
                h('div', { className: 'ca-hint' }, t.decisionLogHint)),
              h('button', {
                type: 'button',
                className: 'ca-switch',
                role: 'switch',
                'aria-checked': decisionLogEnabled,
                'data-on': decisionLogEnabled ? 'true' : 'false',
                'data-decision-log': decisionLogEnabled ? 'true' : 'false',
                'aria-label': t.decisionLog,
                disabled: disabled,
                onClick: onToggleDecisionLog,
              }, h('span', { className: 'ca-knob' })))),

          // 3.7 隐私：档位 / 脱敏与凭据 / 图片外发三道闸门
          h('div', { className: 'ca-section', 'data-section': 'privacy' },
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.privacyTier),
                h('div', { className: 'ca-hint' }, t.privacyTierHint)),
              h('div', { className: 'ca-segGroup', role: 'group', 'aria-label': t.privacyTier },
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-privacy-tier': 'full',
                  'data-active': privacyTier === 'full' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickPrivacyTier('full') },
                }, t.privacyTierFull),
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-privacy-tier': 'summary',
                  'data-active': privacyTier === 'summary' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickPrivacyTier('summary') },
                }, t.privacyTierSummary))),
            privacyTier === 'summary'
              ? h('div', { className: 'ca-hint', 'data-privacy-warning': 'true' }, t.privacyTierSummaryWarn)
              : null,
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.confirmBeforeSend),
                h('div', { className: 'ca-hint' }, t.confirmBeforeSendHint)),
              h('button', {
                type: 'button',
                className: 'ca-switch',
                role: 'switch',
                'aria-checked': confirmBeforeSend,
                'data-on': confirmBeforeSend ? 'true' : 'false',
                'data-confirm-before-send': confirmBeforeSend ? 'true' : 'false',
                'aria-label': t.confirmBeforeSend,
                disabled: disabled,
                onClick: onToggleConfirmBeforeSend,
              }, h('span', { className: 'ca-knob' }))),
            !confirmBeforeSend
              ? h('div', { className: 'ca-probeResult ca-probeFail', role: 'status', 'data-silent-send-status': 'true' }, t.silentSendStatus)
              : null,
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.redaction),
                h('div', { className: 'ca-hint' }, t.redactionHint)),
              h('div', { className: 'ca-segGroup', role: 'group', 'aria-label': t.redaction },
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-redact': 'true',
                  'data-active': redactBeforeSend ? 'true' : 'false',
                  disabled: disabled,
                  onClick: onToggleRedact,
                }, t.redactBeforeSend),
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-secret-policy': 'mask',
                  'data-active': secretPolicy === 'mask' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickSecretPolicy('mask') },
                }, t.secretPolicyMask),
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-secret-policy': 'block',
                  'data-active': secretPolicy === 'block' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickSecretPolicy('block') },
                }, t.secretPolicyBlock))),
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.outboundImages),
                h('div', { className: 'ca-hint' }, t.outboundImagesHint),
                imagesMoot ? h('div', { className: 'ca-hint', 'data-images-muted': 'true' }, t.outboundImagesMutedHint) : null),
              h('div', { className: 'ca-segGroup', role: 'group', 'aria-label': t.outboundImages },
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-outbound-images': 'true',
                  'data-active': outboundImagesEnabled ? 'true' : 'false',
                  disabled: disabled,
                  onClick: onToggleOutboundImages,
                }, t.outboundImagesEnabled),
                [0, 2, 4, 8].map(function (preset) {
                  return h('button', {
                    key: 'images-' + String(preset),
                    type: 'button',
                    className: 'ca-menuEffortPill',
                    'data-image-count-preset': String(preset),
                    'data-selected': maxOutboundImages === preset ? 'true' : 'false',
                    disabled: disabled || imagesMoot,
                    onClick: function () { onPickMaxImages(preset) },
                  }, preset === 0 ? t.budgetUnlimited : String(preset))
                }),
                [262144, 1048576, 4194304].map(function (preset) {
                  return h('button', {
                    key: 'bytes-' + String(preset),
                    type: 'button',
                    className: 'ca-menuEffortPill',
                    'data-image-bytes-preset': String(preset),
                    'data-selected': maxOutboundImageBytes === preset ? 'true' : 'false',
                    disabled: disabled || imagesMoot,
                    onClick: function () { onPickMaxImageBytes(preset) },
                  }, preset === 262144 ? '256 KB' : preset === 1048576 ? '1 MB' : '4 MB')
                })))),

          // 4. 生效范围 + 指定主模型多选
          h('div', { className: 'ca-section' },
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.scope),
                h('div', { className: 'ca-hint' }, scopeMode === 'selected' ? t.scopeSelectedHint : t.scopeAllHint)),
              h('div', { className: 'ca-segGroup', role: 'group', 'aria-label': t.scope },
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-scope': 'all',
                  'data-active': scopeMode === 'all' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickScope('all') },
                }, t.scopeAll),
                h('button', {
                  type: 'button',
                  className: 'ca-segBtn',
                  'data-scope': 'selected',
                  'data-active': scopeMode === 'selected' ? 'true' : 'false',
                  disabled: disabled,
                  onClick: function () { onPickScope('selected') },
                }, t.scopeSelected))),
            scopeMode === 'selected'
              ? h('div', { className: 'ca-btnRow' },
                h('button', {
                  type: 'button',
                  className: 'ca-btn',
                  'data-action': 'manage-main-models',
                  disabled: disabled,
                  onClick: function () { setMainPickerOpen(!mainPickerOpen) },
                }, mainPickerOpen ? t.mainModelsClose : t.mainModelsManage))
              : null,
            scopeMode === 'selected'
              ? (mainModels.length > 0
                ? h('div', { className: 'ca-chips' }, mainModels.map(function (key) {
                  var slash = key.indexOf('/')
                  var mp = key.slice(0, slash)
                  var mm = key.slice(slash + 1)
                  var info = findModelLabel(models, mp, mm)
                  return h('span', { key: key, className: 'ca-chip', 'data-main-model': key },
                    h('span', null, info.providerName + ' · ' + info.name),
                    h('button', {
                      type: 'button',
                      className: 'ca-chipRemove',
                      'aria-label': t.mainModelsRemove + ' ' + info.name,
                      disabled: disabled,
                      onClick: function () { onRemoveMainModel(key) },
                    }, '×'))
                }))
                : h('div', { className: 'ca-hint' }, t.mainModelsEmpty))
              : null,
            mainPickerNode),

          // 5. 本次运行轻量统计（按需拉取，纯元数据）
          h('div', { className: 'ca-section', 'data-section': 'stats' },
            h('div', { className: 'ca-row' },
              h('div', null,
                h('div', { className: 'ca-title' }, t.statsTitle),
                h('div', { className: 'ca-hint' }, t.statsHint)),
              h('button', {
                type: 'button',
                className: 'ca-btn',
                'data-action': 'refresh-stats',
                disabled: statsState.status === 'loading',
                onClick: onRefreshStats,
              }, statsState.status === 'loading'
                ? t.statsLoading
                : (statsState.status === 'idle' ? t.statsLoadBtn : t.statsRefreshBtn))),
            renderStatsBody(t, statsState)),

          failed ? h('div', { className: 'ca-error' }, t.failed) : null,
          h('div', { className: 'ca-notice' }, t.notice))
      }
    }

    // ---- client-src/composer-capsule.js ----
    // consult-advisor 输入框工具栏胶囊与悬浮控制面板（由 scripts/build-client.mjs 拼入 client.js）。

    function createAdvisorCapsule(deps) {
      var h = deps.h
      var useState = deps.useState
      var useEffect = deps.useEffect
      var useLayoutEffect = deps.useLayoutEffect
      var useRef = deps.useRef
      var useLang = deps.useLang
      var useForm = deps.useForm
      var useRemoteReady = deps.useRemoteReady
      var getForm = deps.getForm
      var loadCatalog = deps.loadCatalog
      var fetchStats = deps.fetchStats
      var valueOf = deps.valueOf
      var mutateOps = deps.mutateOps
      var write = deps.write
      var createPortal = deps.createPortal
      var renderCatalogBrowser = deps.renderCatalogBrowser
      var renderEffortStrip = deps.renderEffortStrip

      function renderBotIcon() {
        return h('svg', {
          viewBox: '0 0 16 16',
          width: 13,
          height: 13,
          fill: 'none',
          'aria-hidden': 'true',
        },
        h('rect', { x: 2.5, y: 4.5, width: 11, height: 8.5, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M8 2v2.5M6 8.5h.01M10 8.5h.01M6.2 10.7h3.6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
      }

      function renderCaretIcon() {
        return h('svg', {
          viewBox: '0 0 16 16',
          width: 10,
          height: 10,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M4 10l4-4 4 4' }))
      }

      return function AdvisorCapsule(props) {
        var isSubagent = false
        var sessionId = props && typeof props.sessionId === 'string' ? props.sessionId : ''
        if (props !== undefined && props !== null && typeof props.useSession === 'function') {
          try {
            isSubagent = props.useSession(function (s) {
              return s !== null && s !== undefined && s.subagent !== null && s.subagent !== undefined
            }) === true
          } catch (_error) {}
        }

        var t = useLang()
        var snapshot = useForm()
        var remoteReady = useRemoteReady()
        var value = valueOf(snapshot)
        var form = getForm()
        var writable = snapshot === undefined || snapshot === null || snapshot.writable !== false
        var unavailable = snapshot !== undefined && snapshot !== null && snapshot.status === 'unavailable'
        var locked = (props !== undefined && props !== null && props.locked === true) || !writable || unavailable

        var enabled = value.enabled === true
        var resolvedRoute = resolveAdvisorRoute(value)
        var provider = resolvedRoute.provider
        var model = resolvedRoute.model
        var effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort : ''
        var strategy = value.strategy === 'breakthrough' || value.strategy === 'proactive' ? value.strategy : 'minimax'
        var reviewEverySteps = typeof value.reviewEverySteps === 'number' && Number.isFinite(value.reviewEverySteps) && value.reviewEverySteps >= 1
          ? Math.min(100, Math.round(value.reviewEverySteps))
          : 10
        var scopeMode = value.scope === 'selected' ? 'selected' : 'all'
        var mainModels = normalizeStringList(value.mainModels)
        // 交付前收尾审阅开关（与设置页同一个 finalReview 字段，默认开启）。
        var finalReview = value.finalReview !== false

        var openState = useState(false)
        var open = openState[0]
        var setOpen = openState[1]
        var paneState = useState('home')
        var pane = paneState[0]
        var setPane = paneState[1]
        var queryState = useState('')
        var query = queryState[0]
        var setQuery = queryState[1]
        var tabState = useState(null)
        var selectedTab = tabState[0]
        var setSelectedTab = tabState[1]
        var catalogState = useState({ status: 'idle', groups: [], error: undefined })
        var catalog = catalogState[0]
        var setCatalog = catalogState[1]
        var probeState = useState({ status: 'idle', message: '', code: '' })
        var probe = probeState[0]
        var setProbe = probeState[1]
        var statsStateHook = useState({ status: 'idle', data: null })
        var statsState = statsStateHook[0]
        var setStatsState = statsStateHook[1]
        var failState = useState(false)
        var failed = failState[0]
        var setFailed = failState[1]
        var posState = useState(null)
        var popPos = posState[0]
        var setPopPos = posState[1]

        var wrapRef = useRef(null)
        var triggerRef = useRef(null)
        var popRef = useRef(null)

        useEffect(function () {
          if (!remoteReady) return
          if (catalog.status === 'ready' && catalog.groups.length > 0) return
          if (!open && catalog.status === 'error') return
          var live = true
          setCatalog(function (prev) {
            return { status: 'loading', groups: prev.groups, error: undefined }
          })
          loadCatalog().then(function (next) {
            if (!live) return
            setCatalog({
              status: next.error !== undefined ? 'error' : 'ready',
              groups: next.groups,
              error: next.error,
            })
          })
          return function () { live = false }
        }, [remoteReady, open])

        useEffect(function () {
          if (!open || typeof fetchStats !== 'function') return
          var live = true
          var timer = null
          var inFlight = false
          var hasSuccess = false
          var refresh = function () {
            if (!live || inFlight) return
            inFlight = true
            fetchStats(sessionId).then(function (result) {
              if (!live) return
              if (result && result.ok === true) {
                var hasSession = Boolean(result.session && typeof result.session === 'object')
                var target = hasSession ? result.session : result.global
                if (target && typeof target === 'object') {
                  hasSuccess = true
                  setStatsState({ status: 'ready', data: target, scope: hasSession ? 'session' : 'global' })
                }
              } else if (!hasSuccess) {
                setStatsState({ status: 'unavailable', data: null })
              }
            }).catch(function () {
              if (live && !hasSuccess) setStatsState({ status: 'unavailable', data: null })
            }).then(function () {
              inFlight = false
              if (live && typeof setTimeout === 'function') timer = setTimeout(refresh, 1000)
            })
          }
          refresh()
          return function () {
            live = false
            if (timer !== null && typeof clearTimeout === 'function') clearTimeout(timer)
          }
        }, [open, sessionId])

        useEffect(function () {
          if (!open || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
          var onMouseDown = function (event) {
            var target = event.target
            if (wrapRef.current && typeof wrapRef.current.contains === 'function' && wrapRef.current.contains(target)) return
            if (popRef.current && typeof popRef.current.contains === 'function' && popRef.current.contains(target)) return
            setOpen(false)
            setPane('home')
            setQuery('')
          }
          var onKeyDown = function (event) {
            if (event.key !== 'Escape') return
            if (pane !== 'home') {
              if (query !== '') setQuery('')
              else {
                setPane('home')
                setSelectedTab(null)
              }
              return
            }
            setOpen(false)
            if (triggerRef.current && typeof triggerRef.current.focus === 'function') {
              triggerRef.current.focus()
            }
          }
          document.addEventListener('mousedown', onMouseDown, true)
          document.addEventListener('keydown', onKeyDown, true)
          return function () {
            document.removeEventListener('mousedown', onMouseDown, true)
            document.removeEventListener('keydown', onKeyDown, true)
          }
        }, [open, pane, query])

        useLayoutEffect(function () {
          if (!open) {
            setPopPos(null)
            return
          }
          if (typeof window === 'undefined' || !triggerRef.current || typeof triggerRef.current.getBoundingClientRect !== 'function') return
          var place = function () {
            if (!triggerRef.current || typeof triggerRef.current.getBoundingClientRect !== 'function') return
            var rect = triggerRef.current.getBoundingClientRect()
            var margin = 12
            var pw = popRef.current && typeof popRef.current.offsetWidth === 'number' && popRef.current.offsetWidth > 0
              ? popRef.current.offsetWidth
              : 320
            var ph = popRef.current && typeof popRef.current.offsetHeight === 'number' && popRef.current.offsetHeight > 0
              ? popRef.current.offsetHeight
              : 300
            var zoom = 1
            if (typeof window !== 'undefined' && window.document && window.document.documentElement) {
              var declared = Number.parseFloat(window.document.documentElement.style.getPropertyValue('--dsh-interface-zoom-factor'))
              if (Number.isFinite(declared) && declared > 0) zoom = declared
            }
            var viewWidth = window.innerWidth / zoom
            var viewHeight = window.innerHeight / zoom
            var anchorLeft = rect.left / zoom
            var anchorTop = rect.top / zoom
            var anchorBottom = rect.bottom / zoom
            var x = anchorLeft
            var y = anchorTop - 6 - ph
            if (y < margin && anchorBottom + 6 + ph <= viewHeight - margin) {
              y = anchorBottom + 6
            }
            x = Math.min(Math.max(x, margin), Math.max(margin, viewWidth - pw - margin))
            y = Math.min(Math.max(y, margin), Math.max(margin, viewHeight - ph - margin))
            setPopPos({ left: Math.round(x), top: Math.round(y) })
          }
          var onScroll = function (event) {
            var target = event && event.target
            if (popRef.current && typeof popRef.current.contains === 'function' && target && popRef.current.contains(target)) return
            if (triggerRef.current && typeof triggerRef.current.getBoundingClientRect === 'function') {
              var rect = triggerRef.current.getBoundingClientRect()
              if (rect.bottom < 0 || rect.top > window.innerHeight) {
                setOpen(false)
                return
              }
            }
            place()
          }
          place()
          if (typeof window.addEventListener === 'function') {
            window.addEventListener('scroll', onScroll, true)
            window.addEventListener('resize', place)
          }
          var ro = typeof ResizeObserver === 'function' && popRef.current ? new ResizeObserver(place) : null
          if (ro && popRef.current) ro.observe(popRef.current)
          return function () {
            if (ro) ro.disconnect()
            if (typeof window.removeEventListener === 'function') {
              window.removeEventListener('scroll', onScroll, true)
              window.removeEventListener('resize', place)
            }
          }
        }, [open, pane, catalog.status, strategy, probe.status, scopeMode, provider, model])

        if (isSubagent) return null

        var models = flattenCatalog(catalog.groups)
        var hasModel = provider !== '' && model !== ''
        var labelInfo = hasModel ? findModelLabel(models, provider, model) : { providerName: '', name: '' }
        var displayName = labelInfo.name
        var effortChoices = effortsFor(models, provider, model, effort, t.effortDefault)

        var capsuleState = !enabled ? 'off' : (hasModel ? 'on' : 'warn')
        var strategyLabel = strategy === 'proactive'
          ? t.strategyProactive
          : (strategy === 'breakthrough' ? t.strategyBreakthrough : t.strategyMinimax)

        var capsuleAria = !enabled
          ? t.capsuleAriaOff
          : (hasModel ? t.capsuleAriaOn : t.capsuleAriaNoModel)
        var capsuleTitle = !enabled
          ? (hasModel ? t.nav + ': ' + t.menuOff + ' (' + displayName + ')' : t.nav + ': ' + t.menuOff)
          : (hasModel ? t.nav + ': ' + labelInfo.providerName + ' · ' + displayName + ' · ' + strategyLabel : t.nav + ': ' + t.menuNone)

        var runMutate = function (ops) {
          setFailed(false)
          return mutateOps(form, ops).then(function (ok) {
            if (!ok) setFailed(true)
            return ok
          })
        }

        var toggle = function () {
          if (locked) return
          if (!enabled && !hasModel) {
            setPane('model')
            setQuery('')
            setSelectedTab(null)
            return
          }
          runMutate([{ op: 'set', path: ['enabled'], value: !enabled }])
        }

        var chooseAdvisorModel = function (entry) {
          if (locked) return
          var ops = [
            { op: 'set', path: ['provider'], value: entry.provider },
            { op: 'set', path: ['model'], value: entry.id },
            { op: 'set', path: ['route'], value: entry.provider + '/' + entry.id },
            { op: 'set', path: ['enabled'], value: true },
          ]
          if (effort !== '' && entry.reasoning !== null && typeof entry.reasoning === 'object' && Array.isArray(entry.reasoning.efforts)) {
            var supported = entry.reasoning.efforts.some(function (lvl) { return lvl && lvl.id === effort })
            if (!supported) ops.push({ op: 'set', path: ['reasoningEffort'], value: '' })
          }
          setProbe({ status: 'idle', message: '', code: '' })
          setQuery('')
          setSelectedTab(null)
          setPane('home')
          runMutate(ops)
        }

        var chooseEffort = function (nextEffort) {
          if (locked) return
          var ops = [{ op: 'set', path: ['reasoningEffort'], value: nextEffort }]
          if (!enabled && hasModel) ops.push({ op: 'set', path: ['enabled'], value: true })
          setProbe({ status: 'idle', message: '', code: '' })
          runMutate(ops)
        }

        var chooseStrategy = function (nextStrategy) {
          if (locked || nextStrategy === strategy) return
          runMutate([{ op: 'set', path: ['strategy'], value: nextStrategy }])
        }

        var chooseSteps = function (preset) {
          if (locked || preset === reviewEverySteps) return
          runMutate([{ op: 'set', path: ['reviewEverySteps'], value: preset }])
        }

        var chooseScope = function (nextScope) {
          if (locked) return
          if (nextScope === 'selected' && mainModels.length === 0) {
            setQuery('')
            setSelectedTab(null)
            setPane('main-models')
          }
          if (nextScope !== scopeMode) {
            runMutate([{ op: 'set', path: ['scope'], value: nextScope }])
          }
        }

        var toggleFinalReview = function () {
          if (locked) return
          runMutate([{ op: 'set', path: ['finalReview'], value: !finalReview }])
        }

        var toggleMainModel = function (entry) {
          if (locked) return
          var key = normalizeKey(entry.provider, entry.id)
          if (key === '') return
          var exists = mainModels.indexOf(key) !== -1
          var nextList = exists
            ? mainModels.filter(function (item) { return item !== key })
            : mainModels.concat([key])
          runMutate([{ op: 'set', path: ['mainModels'], value: nextList }])
        }

        var runProbe = function () {
          if (!hasModel || probe.status === 'pending') return
          setProbe({ status: 'pending', message: t.capsuleTestingShort, code: '' })
          postProbe({
            provider: provider,
            model: model,
            reasoningEffort: effort,
          }).then(function (result) {
            if (result && result.ok === true) {
              var dur = typeof result.durationMs === 'number' ? formatDurationMs(result.durationMs) : ''
              var parts = [t.testOk]
              if (dur !== '') parts.push(dur)
              if (result.replyPreview) parts.push('"' + result.replyPreview + '"')
              setProbe({ status: 'ok', message: parts.join(' · '), code: '' })
              return
            }
            if (result && result.status === 'no_endpoint') {
              setProbe({ status: 'fail', message: t.testNoEndpoint, code: 'no_endpoint' })
              return
            }
            var errCode = result && typeof result.code === 'string' ? result.code : ''
            var detail = [result && result.reason, errCode, result && result.httpStatus].filter(Boolean).join(' / ')
            var errDur = result && typeof result.durationMs === 'number' && result.durationMs > 0
              ? ' · ' + formatDurationMs(result.durationMs)
              : ''
            setProbe({ status: 'fail', message: t.testFail + errDur + (detail ? ' · ' + detail : ''), code: errCode })
          })
        }

        var toggleOpen = function () {
          if (props && props.locked === true) return
          var next = !open
          setOpen(next)
          if (next) {
            setPane(!hasModel && !enabled ? 'home' : 'home')
            setQuery('')
            setSelectedTab(null)
          }
        }

        var popoverNode = null
        if (open) {
          var headerLeft
          var headerRight
          var bodyNode

          if (pane === 'model' || pane === 'main-models') {
            var subTitle = pane === 'model' ? t.menuPick : t.capsuleMainModelsTitle
            headerLeft = h('button', {
              type: 'button',
              className: 'ca-popBackBtn',
              'data-action': 'capsule-back',
              onClick: function () {
                setQuery('')
                setSelectedTab(null)
                setPane('home')
              },
            },
            h('span', { 'aria-hidden': 'true' }, '‹'),
            h('span', null, subTitle))

            headerRight = pane === 'model'
              ? h('button', {
                type: 'button',
                className: 'ca-switch',
                role: 'switch',
                'aria-checked': enabled,
                'aria-label': enabled ? t.menuOffItem : t.menuOnItem,
                'data-on': enabled ? 'true' : 'false',
                disabled: locked,
                onClick: toggle,
              }, h('span', { className: 'ca-knob' }))
              : h('span', { className: 'ca-popBadge', 'data-state': mainModels.length > 0 ? 'on' : 'off' },
                t.capsuleSelectedPrefix + mainModels.length + t.capsuleSelectedSuffix)

            var built = renderCatalogBrowser({
              t: t,
              models: models,
              catalog: catalog,
              remoteReady: remoteReady,
              query: query,
              setQuery: setQuery,
              selectedTab: selectedTab,
              setSelectedTab: setSelectedTab,
              defaultProvider: pane === 'model' ? provider : '',
              searchPlaceholder: pane === 'model' ? t.searchPlaceholder : t.mainModelsSearch,
              alwaysShowSearch: true,
              isSelected: pane === 'model'
                ? function (entry) { return entry.provider === provider && entry.id === model }
                : function (entry) { return mainModels.indexOf(normalizeKey(entry.provider, entry.id)) !== -1 },
              onSelect: pane === 'model' ? chooseAdvisorModel : toggleMainModel,
              onEscapeClose: function () {
                setQuery('')
                setSelectedTab(null)
                setPane('home')
              },
            })

            bodyNode = h('div', { className: 'ca-popPickerWrap', 'data-pane': pane },
              built.sticky.length > 0 ? h('div', { className: 'ca-menuSticky' }, built.sticky) : null,
              h('div', { className: 'ca-menuList' }, built.listItems))
          } else {
            var statusText = !enabled ? t.menuOff : (hasModel ? t.menuOn : t.menuNone)
            headerLeft = h('div', { className: 'ca-popHeaderLeft' },
              h('span', { className: 'ca-capsuleIcon' }, renderBotIcon()),
              h('span', { className: 'ca-popTitle' }, t.menuPanelTitle),
              h('span', { className: 'ca-popBadge', 'data-state': capsuleState }, statusText))

            headerRight = h('div', { className: 'ca-popHeaderRight' },
              h('button', {
                type: 'button',
                className: 'ca-switch',
                role: 'switch',
                'aria-checked': enabled,
                'aria-label': enabled ? t.menuOffItem : t.menuOnItem,
                'data-on': enabled ? 'true' : 'false',
                disabled: locked,
                onClick: toggle,
              }, h('span', { className: 'ca-knob' })))

            var modelTitle = hasModel ? (labelInfo.providerName + ' · ' + labelInfo.name) : t.capsuleModelPlaceholder
            var modelSub = hasModel ? (provider + '/' + model) : t.menuNotice

            var probeNode = null
            if (probe.status !== 'idle') {
              var probeCls = probe.status === 'ok'
                ? 'ca-probeResult ca-probeOk'
                : (probe.status === 'fail' ? 'ca-probeResult ca-probeFail' : 'ca-probeResult ca-probePending')
              probeNode = h('div', { className: probeCls, role: 'status', 'data-probe-status': probe.status },
                probe.message,
                probe.code === 'AUX_DISABLED'
                  ? h('div', { style: { marginTop: '3px', opacity: 0.9 } }, t.auxDisabledHint)
                  : null)
            }

            var dotCls = capsuleState === 'on'
              ? 'ca-pillDot ca-pillDotOk'
              : (capsuleState === 'warn' ? 'ca-pillDot ca-pillDotWarn' : 'ca-pillDot ca-pillDotMissing')

            bodyNode = h('div', { className: 'ca-popBody', 'data-pane': 'home' },
              // 当前顾问模型行（对齐 dsh-image-gen .dsh-ig-pill-option-row）+ 一键测活 + 更换
              h('div', { className: 'ca-pillOptionRow' },
                h('button', {
                  type: 'button',
                  className: 'ca-pillOption' + (capsuleState === 'on' ? ' ca-pillOptionActive' : ''),
                  'data-action': 'capsule-pick-model',
                  disabled: locked,
                  onClick: function () {
                    setQuery('')
                    setSelectedTab(null)
                    setPane('model')
                  },
                },
                h('span', { className: dotCls, 'aria-hidden': 'true' }),
                h('span', { className: 'ca-pillOptionText' },
                  h('span', { className: 'ca-pillOptionName' }, modelTitle),
                  h('span', { className: 'ca-pillOptionSub' }, modelSub))),
                h('div', { className: 'ca-popModelActions' },
                  hasModel
                    ? h('button', {
                      type: 'button',
                      className: 'ca-popMiniBtn',
                      'data-action': 'capsule-test',
                      disabled: probe.status === 'pending',
                      onClick: runProbe,
                    }, probe.status === 'pending' ? t.capsuleTestingShort : t.capsuleTestShort)
                    : null,
                  h('button', {
                    type: 'button',
                    className: hasModel ? 'ca-popMiniBtn' : 'ca-popMiniBtn ca-popMiniBtnPrimary',
                    'data-action': 'capsule-pick-model-btn',
                    disabled: locked,
                    onClick: function () {
                      setQuery('')
                      setSelectedTab(null)
                      setPane('model')
                    },
                  }, hasModel ? t.capsuleChange : t.capsulePick))),

              probeNode,

              // 协作模式三档切换
              h('div', { className: 'ca-popSection' },
                h('div', { className: 'ca-popSectionHead' },
                  h('span', null, t.strategy),
                  strategy === 'proactive' ? h('span', null, reviewEverySteps + ' ' + t.stepsUnit) : null),
                h('div', { className: 'ca-popSeg', role: 'group', 'aria-label': t.strategy },
                  h('button', {
                    type: 'button',
                    className: 'ca-popSegBtn',
                    'data-menu-strategy': 'minimax',
                    'data-active': strategy === 'minimax' ? 'true' : 'false',
                    disabled: locked,
                    onClick: function () { chooseStrategy('minimax') },
                  }, t.strategyMinimax),
                  h('button', {
                    type: 'button',
                    className: 'ca-popSegBtn',
                    'data-menu-strategy': 'breakthrough',
                    'data-active': strategy === 'breakthrough' ? 'true' : 'false',
                    disabled: locked,
                    onClick: function () { chooseStrategy('breakthrough') },
                  }, t.strategyBreakthrough),
                  h('button', {
                    type: 'button',
                    className: 'ca-popSegBtn',
                    'data-menu-strategy': 'proactive',
                    'data-active': strategy === 'proactive' ? 'true' : 'false',
                    disabled: locked,
                    onClick: function () { chooseStrategy('proactive') },
                  }, t.strategyProactive)),
                strategy === 'proactive'
                  ? h('div', { className: 'ca-hStrip', 'data-capsule-steps': 'true' },
                    [5, 10, 15, 20].map(function (preset) {
                      return h('button', {
                        key: String(preset),
                        type: 'button',
                        className: 'ca-menuEffortPill',
                        'data-step-preset': String(preset),
                        'data-selected': reviewEverySteps === preset ? 'true' : 'false',
                        disabled: locked,
                        onClick: function () { chooseSteps(preset) },
                      }, preset + ' ' + t.stepsUnit)
                    }))
                  : null),

              // 推理强度（所选模型支持多档时显示）
              hasModel && effortChoices.length > 1
                ? renderEffortStrip(t, effortChoices, effort, locked, chooseEffort)
                : null,

              // 生效范围 + 一键管理主模型
              h('div', { className: 'ca-popSection' },
                h('div', { className: 'ca-popSectionHead' },
                  h('span', null, t.scope),
                  scopeMode === 'selected'
                    ? h('button', {
                      type: 'button',
                      className: 'ca-popMiniBtn',
                      'data-action': 'capsule-manage-main',
                      disabled: locked,
                      onClick: function () {
                        setQuery('')
                        setSelectedTab(null)
                        setPane('main-models')
                      },
                    }, t.capsuleManageMain + ' ›')
                    : null),
                h('div', { className: 'ca-popSegTwo', role: 'group', 'aria-label': t.scope },
                  h('button', {
                    type: 'button',
                    className: 'ca-popSegBtn',
                    'data-capsule-scope': 'all',
                    'data-active': scopeMode === 'all' ? 'true' : 'false',
                    disabled: locked,
                    onClick: function () { chooseScope('all') },
                  }, t.capsuleAllModels),
                  h('button', {
                    type: 'button',
                    className: 'ca-popSegBtn',
                    'data-capsule-scope': 'selected',
                    'data-active': scopeMode === 'selected' ? 'true' : 'false',
                    disabled: locked,
                    onClick: function () { chooseScope('selected') },
                  }, t.capsuleSelectedPrefix + mainModels.length + t.capsuleSelectedSuffix))),

              // 交付前审阅开关（与设置页同一个 finalReview 字段）
              h('div', { className: 'ca-popSection' },
                h('div', { className: 'ca-popSectionHead' },
                  h('span', null, t.finalReview),
                  h('button', {
                    type: 'button',
                    className: 'ca-switch',
                    role: 'switch',
                    'aria-checked': finalReview,
                    'aria-label': t.finalReview,
                    'data-on': finalReview ? 'true' : 'false',
                    'data-final-review': finalReview ? 'true' : 'false',
                    title: t.finalReviewHint,
                    disabled: locked || !enabled,
                    onClick: toggleFinalReview,
                  }, h('span', { className: 'ca-knob' })))),

              unavailable ? h('div', { className: 'ca-menuNotice' }, t.unavailable) : null,
              failed ? h('div', { className: 'ca-error' }, t.failed) : null)
          }

          var footerText = ''
          var activityNode = null
          var capsuleBudgetExceeded = false
          if (statsState.status === 'ready' && statsState.data && Array.isArray(statsState.data.activeRequests)) {
            var activeRequests = statsState.data.activeRequests
            if (activeRequests.length > 0) {
              activityNode = h('div', { className: 'ca-popSection ca-activitySection', 'data-activity-count': activeRequests.length },
                h('div', { className: 'ca-popSectionHead' }, t.statsActivityTitle),
                activeRequests.map(function (item) {
                  var stateLabel = item.activity === 'quiet' ? t.statsActivityQuiet : t.statsActivityActive
                  return h('div', { className: 'ca-activityRow', key: item.requestId, 'data-activity': item.activity || 'active' },
                    h('span', { className: 'ca-activityState' }, stateLabel),
                    h('span', { className: 'ca-activityMeta' }, (item.channel || '') + ' · ' + (item.route || '') + ' · ' + formatDurationMs(item.elapsedMs || 0)))
                }))
            }
          }
          if (statsState.status === 'ready' && statsState.data) {
            capsuleBudgetExceeded = Boolean(statsState.data.budget && statsState.data.budget.exceeded === true)
            var calls = typeof statsState.data.totalCalls === 'number' ? statsState.data.totalCalls : 0
            if (calls > 0) {
              var prefix = statsState.scope === 'global' ? (t.capsuleStatsGlobalPrefix || t.capsuleStatsPrefix) : t.capsuleStatsPrefix
              var parts = [prefix + calls + t.capsuleStatsCalls]
              if (typeof statsState.data.totalDurationMs === 'number' && statsState.data.totalDurationMs > 0) {
                parts.push(formatDurationMs(statsState.data.totalDurationMs / calls))
              }
              if (typeof statsState.data.totalTokens === 'number' && statsState.data.totalTokens > 0) {
                parts.push(statsState.data.totalTokens + ' tok')
              }
              if (capsuleBudgetExceeded) parts.push(t.capsuleBudgetStopped)
              footerText = parts.join(' · ')
            } else {
              footerText = capsuleBudgetExceeded ? t.capsuleBudgetStopped : t.capsuleStatsEmpty
            }
          }

          var popDialog = h('div', {
            ref: popRef,
            className: 'ca-popover',
            role: 'dialog',
            'data-dsh-zoom-placed': 'true',
            'aria-label': t.menuPanelTitle,
            'data-advisor-popover': 'true',
            style: popPos !== null ? { left: popPos.left + 'px', top: popPos.top + 'px' } : undefined,
            onKeyDown: function (event) {
              if (event.key === 'Escape' || event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Tab') {
                event.stopPropagation()
              }
            },
          },
          h('div', { className: 'ca-popHeader' }, headerLeft, headerRight),
          bodyNode,
          activityNode,
          footerText !== '' && pane === 'home'
            ? h('div', {
              className: 'ca-popFooter',
              'data-capsule-stats': 'true',
              'data-budget-exceeded': capsuleBudgetExceeded ? 'true' : undefined,
            },
            h('span', null, footerText))
            : null)

          popoverNode = typeof createPortal === 'function' && typeof document !== 'undefined' && document.body
            ? createPortal(popDialog, document.body)
            : popDialog
        }

        return h('div', {
          ref: wrapRef,
          className: 'ca-capsuleWrap',
          'data-advisor-capsule': 'true',
          'data-advisor-open': open ? 'true' : 'false',
        },
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'ca-capsule',
          'data-state': capsuleState,
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          'aria-label': capsuleAria,
          title: capsuleTitle,
          disabled: props !== undefined && props !== null && props.locked === true,
          onMouseDown: function (event) { event.preventDefault() },
          onClick: toggleOpen,
        },
        h('span', { className: 'ca-capsuleIcon' }, renderBotIcon()),
        h('span', { className: 'ca-capsuleProvider' },
          h('span', { className: 'ca-capsuleLabel' }, t.capsuleLabel),
          enabled
            ? h('span', { className: 'ca-capsuleModel' }, '· ' + (hasModel ? displayName : t.menuNone))
            : null),
        h('span', { className: 'ca-capsuleCaret' + (open ? ' ca-capsuleCaretOpen' : ''), 'aria-hidden': 'true' }, renderCaretIcon())),
        popoverNode)
      }
    }

    // ---- client-src/review-row.js ----
    // consult-advisor 交付前审阅消息折叠行与回合修订尾注（由 scripts/build-client.mjs 拼入 client.js）。

    var ADVISOR_REVIEW_SOURCE_KIND = 'plugin:consult-advisor'
    var ADVISOR_REVIEW_OPENING_TAG = '<advisor-review>'
    var ADVISOR_REVIEW_CLOSING_TAG = '</advisor-review>'
    var ADVISOR_REVIEW_DEF_KIND = 'advisor-review'
    var ADVISOR_REVIEW_NODE_KIND = 'advisor-review'
    var ADVISOR_REVIEW_TAIL_ID = 'consult-advisor'
    function extractMessageText(content) {
      if (!Array.isArray(content)) return ''
      var out = ''
      for (var i = 0; i < content.length; i++) {
        var block = content[i]
        if (block && block.type === 'text' && typeof block.text === 'string') {
          out += block.text
        }
      }
      return out
    }

    function isAdvisorReviewMessageEvent(event) {
      if (!event || typeof event !== 'object') return false
      if (event.type !== 'user/message') return false
      if (event.surfaceOp !== 'append') return false
      var data = event.data
      if (!data || typeof data !== 'object') return false
      var source = data.source
      if (!source || typeof source !== 'object' || source.kind !== ADVISOR_REVIEW_SOURCE_KIND) return false
      var text = extractMessageText(data.content)
      return text.trimStart().indexOf(ADVISOR_REVIEW_OPENING_TAG) === 0
    }

    function extractAdviceBody(text) {
      if (typeof text !== 'string') return ''
      // 与服务端边界净化保持同一口径：匹配首个开标签与最后一个闭合标签（允许闭合标签含空白/换行）。
      var openMatch = /<advice(?:\s(?:[^>"']|"[^"]*"|'[^']*')*)?>/i.exec(text)
      if (openMatch) {
        var bodyStart = openMatch.index + openMatch[0].length
        var closeRe = /<\/advice\s*>/gi
        var lastClose = -1
        var m
        while ((m = closeRe.exec(text)) !== null) {
          if (m.index >= bodyStart) lastClose = m.index
        }
        if (lastClose >= bodyStart) {
          return text.slice(bodyStart, lastClose).trim()
        }
      }
      var trimmed = text.trim()
      if (trimmed.indexOf(ADVISOR_REVIEW_OPENING_TAG) === 0) {
        trimmed = trimmed.slice(ADVISOR_REVIEW_OPENING_TAG.length)
      }
      var closeReviewRe = /<\/advisor-review\s*>/gi
      var lastReviewClose = -1
      var rm
      while ((rm = closeReviewRe.exec(trimmed)) !== null) {
        lastReviewClose = rm.index
      }
      if (lastReviewClose !== -1) {
        trimmed = trimmed.slice(0, lastReviewClose)
      }
      return trimmed.trim()
    }

    function parseReviewSummaryMeta(summary) {
      if (typeof summary !== 'string') return { route: '', outcome: 'advice', hasOutcome: false, unresolved: null, disagreed: 0 }
      var routeMatch = summary.match(/route=([^,)\s]+)/)
      var outcomeMatch = summary.match(/outcome=([^,)\s]+)/)
      var unresolvedMatch = summary.match(/unresolved=(\d+)/)
      var disagreedMatch = summary.match(/disagreed=(\d+)/)
      return {
        route: routeMatch ? routeMatch[1] : '',
        outcome: outcomeMatch ? outcomeMatch[1] : 'advice',
        hasOutcome: outcomeMatch !== null,
        unresolved: unresolvedMatch ? Number(unresolvedMatch[1]) : null,
        disagreed: disagreedMatch ? Number(disagreedMatch[1]) : 0,
      }
    }

    /**
     * 从正文里读出失败类别（`<failure kind="...">`，由 `src/review.js` 写入）。
     * @param {unknown} text 消息正文。
     * @returns {string} 失败类别；没有则空串。
     */
    function extractFailureKind(text) {
      if (typeof text !== 'string') return ''
      var match = text.match(/<failure\s+kind="([^"\r\n]{1,64})"/)
      return match ? match[1] : ''
    }

    /**
     * 取出失败提示的正文（`<failure>` 与 `</failure>` 之间），没有就返回空串。
     * @param {unknown} text 消息正文。
     * @returns {string} 失败说明。
     */
    function extractFailureBody(text) {
      if (typeof text !== 'string') return ''
      var open = text.indexOf('<failure')
      var close = text.lastIndexOf('</failure>')
      if (open === -1 || close <= open) return ''
      var tagEnd = text.indexOf('>', open)
      if (tagEnd === -1 || tagEnd >= close) return ''
      return text.slice(tagEnd + 1, close).trim()
    }

    var PARTIAL_REASON_LABEL_KEYS = {
      input_truncated: 'reviewRowPartialReasonInputTruncated',
      images_missing: 'reviewRowPartialReasonImagesMissing',
      insufficient_evidence: 'reviewRowPartialReasonInsufficientEvidence',
      synthesis_condensed: 'reviewRowPartialReasonSynthesisCondensed',
      max_tokens: 'reviewRowPartialReasonMaxTokens',
      collection_limit: 'reviewRowPartialReasonCollectionLimit',
      local_clip: 'reviewRowPartialReasonLocalClip',
      provider_error: 'reviewRowPartialReasonProviderError',
      stream_failed: 'reviewRowPartialReasonStreamFailed',
      no_terminal_state: 'reviewRowPartialReasonNoTerminalState',
      unexpected_finish: 'reviewRowPartialReasonUnexpectedFinish',
      capacity_exceeded: 'reviewRowPartialReasonCapacityExceeded',
      refs_dropped: 'reviewRowPartialReasonRefsDropped',
      unverified_edited_evidence: 'reviewRowPartialReasonUnverifiedEditedEvidence',
      privacy_summary: 'reviewRowPartialReasonPrivacySummary',
      empty_inventory: 'reviewRowPartialReasonEmptyInventory',
      output_truncated: 'reviewRowPartialReasonOutputTruncated',
    }

    function partialReasonLabel(lang, reason) {
      var key = PARTIAL_REASON_LABEL_KEYS[reason]
      if (key && lang && typeof lang[key] === 'string' && lang[key] !== '') return lang[key]
      return lang && typeof lang.reviewRowPartialReasonUnknown === 'string'
        ? lang.reviewRowPartialReasonUnknown
        : 'Incomplete review input'
    }

    /**
     * 把旧消息开头的机器可读残缺标记拆出来，得到原因列表与真正建议。
     * 新消息直接把原因放在 source.partialReasons；这里同时兼容已写入会话的旧文本。
     * @param {string} text `<advice>` 内的正文。
     * @returns {{reasons: string[], advice: string}}
     */
    function parsePartialNoticeBody(text) {
      if (typeof text !== 'string') return { reasons: [], advice: '' }
      var trimmed = text.trim()
      var match = /^\[Partial review:\s*([^\]]*)\][ \t]*(?:\r?\n)?/.exec(trimmed)
      if (!match) return { reasons: [], advice: trimmed }
      var inside = match[1].replace(/\.\s*No clearance(?:\s*;\s*verify independently)?\.?\s*$/i, '').trim()
      var reasons = []
      var parts = inside.split(',')
      for (var i = 0; i < parts.length; i++) {
        var reason = parts[i].trim()
        if (reason !== '' && reasons.indexOf(reason) === -1) reasons.push(reason)
      }
      return { reasons: reasons, advice: trimmed.slice(match[0].length).trim() }
    }

    /**
     * 判定这一行的结局：**结构化优先，兼容旧文本**。
     *
     * 顺序固定：
     * 1. `source.outcome`（宿主透传的结构化结局）；
     * 2. `source.summary` 里的 `outcome=`（现行 notice 摘要，语言无关）；
     * 3. 正文标记：`<failure kind=…>` → 失败；`[Partial review:` → 不完整；
     * 4. 都没有就按「有建议」处理（老版本只发过建议）。
     *
     * 失败与不完整必须与「有建议」分开：把「顾问没应答」显示成「已附意见」，
     * 用户就会把一次调用失败读成「顾问看过没问题」。
     * @param {object} source 消息的 source 对象。
     * @param {string} text 消息正文。
     * @returns {{outcome: string, failureKind: string}} 结局与失败类别。
     */
    function resolveReviewOutcome(source, text) {
      var structured = source && typeof source.outcome === 'string' ? source.outcome.trim() : ''
      var failureKind = extractFailureKind(text)
      var meta = parseReviewSummaryMeta(source && typeof source.summary === 'string' ? source.summary : '')
      var unresolved = source && typeof source.unresolved === 'number' && Number.isFinite(source.unresolved) && source.unresolved >= 0
        ? Math.floor(source.unresolved)
        : meta.unresolved
      var disagreed = source && typeof source.disagreed === 'number' && Number.isFinite(source.disagreed) && source.disagreed >= 0
        ? Math.floor(source.disagreed)
        : meta.disagreed
      if (structured === 'disposition' || (structured === 'audit' && meta.outcome === 'disposition')) {
        return { outcome: 'disposition', failureKind: '', unresolved: unresolved, disagreed: disagreed }
      }
      if (structured === 'audit') {
        return { outcome: 'audit', failureKind: '', unresolved: unresolved, disagreed: 0 }
      }
      if (structured === 'failed' || structured === 'partial' || structured === 'advice' || structured === 'no_concerns') {
        return { outcome: structured, failureKind: failureKind, unresolved: null, disagreed: 0 }
      }
      if (meta.hasOutcome && (meta.outcome === 'failed' || meta.outcome === 'partial' || meta.outcome === 'audit' || meta.outcome === 'disposition')) {
        return { outcome: meta.outcome, failureKind: failureKind, unresolved: unresolved, disagreed: meta.outcome === 'disposition' ? disagreed : 0 }
      }
      if (failureKind !== '' || (typeof text === 'string' && text.indexOf('</failure>') !== -1)) {
        return { outcome: 'failed', failureKind: failureKind, unresolved: null, disagreed: 0 }
      }
      if (typeof text === 'string' && text.indexOf('[Partial review:') !== -1) {
        return { outcome: 'partial', failureKind: '', unresolved: null, disagreed: 0 }
      }
      return { outcome: meta.outcome, failureKind: '', unresolved: null, disagreed: 0 }
    }

    /**
     * 取出这条建议的**决策 id**（关联令牌）。
     *
     * 令牌由宿主在注入审阅消息时写进 `source.decisionId`：它是决策日志里那条
     * `decision` 记录的 id。客户端点「忽略」时把它原样回传，宿主就能把
     * 「用户明说不采纳」挂到**正确的**那条建议上。
     *
     * 令牌里只有 id，**没有建议正文**。
     * @param {unknown} source 消息的 source 对象。
     * @returns {string} 决策 id；没有则是空串。
     */
    function extractDecisionId(source) {
      if (!source || typeof source !== 'object') return ''
      var value = source.decisionId
      return typeof value === 'string' ? value.trim() : ''
    }

    function firstLinePreview(text, maxChars) {
      var limit = typeof maxChars === 'number' && maxChars > 0 ? maxChars : 88
      if (typeof text !== 'string') return ''
      var lines = text.split(/\r?\n/)
      var picked = ''
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim()
        if (line.length > 0) {
          picked = line
          break
        }
      }
      if (!picked) return ''
      return picked.length <= limit ? picked : picked.slice(0, limit - 1) + '…'
    }

    function createAdvisorReviewDefinition() {
      return {
        kind: ADVISOR_REVIEW_DEF_KIND,
        target: 'chat',
        match: function (event) {
          if (!isAdvisorReviewMessageEvent(event)) return null
          var id = event.data && event.data.id !== undefined && event.data.id !== null
            ? String(event.data.id)
            : ''
          if (!id) return null
          return { id: id, role: 'start', exclusive: true }
        },
        start: function (_context, match) {
          var event = match && match.event
          if (!event || event.type !== 'user/message') {
            throw new Error('advisor-review start requires user/message')
          }
          var data = event.data
          var source = data.source || {}
          var text = extractMessageText(data.content)
          var meta = parseReviewSummaryMeta(source.summary)
          var resolved = resolveReviewOutcome(source, text)
          var adviceBody = extractAdviceBody(text)
          var failureBody = resolved.outcome === 'failed' ? extractFailureBody(text) : ''
          var partialInfo = resolved.outcome === 'partial'
            ? parsePartialNoticeBody(adviceBody)
            : { reasons: [], advice: adviceBody }
          var structuredReasons = Array.isArray(source.partialReasons)
            ? source.partialReasons.filter(function (reason) { return typeof reason === 'string' && reason.trim() !== '' }).map(function (reason) { return reason.trim() })
            : []
          var partialReasons = structuredReasons.length > 0 ? structuredReasons : partialInfo.reasons
          return {
            id: String(data.id),
            seq: event.seq,
            time: event.time,
            route: meta.route,
            outcome: resolved.outcome,
            failureKind: resolved.failureKind,
            unresolved: resolved.unresolved,
            disagreed: resolved.disagreed || 0,
            failed: resolved.outcome === 'failed',
            partial: resolved.outcome === 'partial',
            summary: typeof source.summary === 'string' ? source.summary : '',
            // 失败行显示的是**失败原因**，不是「建议」。残缺行只保留真正的建议，
            // 插件自己写的机器可读警告由 partialReasons 单独呈现。
            advice: failureBody !== ''
              ? failureBody
              : (resolved.outcome === 'partial' ? partialInfo.advice : adviceBody),
            partialReasons: partialReasons,
            decisionId: extractDecisionId(source),
          }
        },
        update: function (context) {
          return context.state
        },
        buildViewNode: function (context) {
          if (!context || !context.state) return null
          var location = (context.start && context.start.location)
            || (context.matches && context.matches[0] && context.matches[0].location)
            || { kind: 'unresolved' }
          return {
            key: context.key,
            id: context.id,
            kind: ADVISOR_REVIEW_NODE_KIND,
            target: 'chat',
            anchorSeq: context.state.seq,
            location: location,
            // groupTree 'turn'：这一行留在本回合内、但站在回合过程折叠区之外。
            // 不给 groupTree 的话，宿主会把它并进「已调用工具」那一组过程折叠里，
            // 折叠状态下整行看不见（真机验收实测：尾注在、折叠行不在）。
            groupTree: 'turn',
            visibility: 'visible',
            data: context.state,
          }
        },
      }
    }

    function selectAdvisorReviewKeys(snapshot, turnNumber) {
      if (!snapshot || !snapshot.locations || typeof snapshot.locations.getTurn !== 'function' || !snapshot.nodes) {
        return ''
      }
      var keys = snapshot.locations.getTurn(turnNumber)
      if (!keys || typeof keys.length !== 'number') return ''
      var matched = []
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i]
        var node = snapshot.nodes.get(key)
        if (node && node.kind === ADVISOR_REVIEW_NODE_KIND && node.data) {
          matched.push(key)
        }
      }
      return matched.join('\n')
    }

    function hasAssistantReplyBlocks(blocks) {
      if (!Array.isArray(blocks)) return false
      for (var i = 0; i < blocks.length; i++) {
        var block = blocks[i]
        if (!block) continue
        if (block.kind === 'text' && typeof block.text === 'string' && block.text.trim() !== '') return true
        if (block.kind !== 'text' && block.kind !== 'reasoning') return true
      }
      return false
    }

    function hasPostReviewAssistant(snapshot, turnNumber) {
      if (!snapshot || !snapshot.locations || typeof snapshot.locations.getTurn !== 'function' || !snapshot.nodes) {
        return false
      }
      var keys = snapshot.locations.getTurn(turnNumber)
      if (!keys || typeof keys.length !== 'number') return false
      var lastReviewSeq = -1
      var nodes = []
      for (var i = 0; i < keys.length; i++) {
        var node = snapshot.nodes.get(keys[i])
        if (!node) continue
        nodes.push(node)
        // 处置回执行挂在 turn/end 之后，不是等待主模型回应的意见行；计算「主模型是否回应过」时跳过它。
        var nodeOutcome = node.data && typeof node.data.outcome === 'string' ? node.data.outcome : ''
        if (node.kind === ADVISOR_REVIEW_NODE_KIND
          && nodeOutcome !== 'disposition'
          && typeof node.anchorSeq === 'number'
          && node.anchorSeq > lastReviewSeq) {
          lastReviewSeq = node.anchorSeq
        }
      }
      if (lastReviewSeq < 0) return false
      for (var j = 0; j < nodes.length; j++) {
        var item = nodes[j]
        if (item.kind === 'assistant-step'
          && typeof item.anchorSeq === 'number'
          && item.anchorSeq > lastReviewSeq
          && item.data
          && hasAssistantReplyBlocks(item.data.blocks)) {
          return true
        }
      }
      return false
    }

    function countAdvisorReviewFailures(snapshot, turnNumber) {
      if (!snapshot || !snapshot.locations || typeof snapshot.locations.getTurn !== 'function' || !snapshot.nodes) {
        return 0
      }
      var keys = snapshot.locations.getTurn(turnNumber)
      if (!keys || typeof keys.length !== 'number') return 0
      var failed = 0
      for (var i = 0; i < keys.length; i++) {
        var node = snapshot.nodes.get(keys[i])
        if (node && node.kind === ADVISOR_REVIEW_NODE_KIND && node.data && node.data.outcome === 'failed') {
          failed += 1
        }
      }
      return failed
    }

    function createAdvisorReviewComponents(deps) {
      var h = deps.h
      var useState = deps.useState
      var useLang = deps.useLang

      function renderReviewIcon(size) {
        var px = size || 13
        return h('svg', {
          viewBox: '0 0 16 16',
          width: px,
          height: px,
          fill: 'none',
          'aria-hidden': 'true',
          className: 'ca-reviewIcon',
        },
        h('rect', { x: 2.5, y: 4.5, width: 11, height: 8.5, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', { d: 'M8 2v2.5M6 8.5h.01M10 8.5h.01M6.2 10.7h3.6', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))
      }

      function renderChevron(open) {
        return h('svg', {
          viewBox: '0 0 16 16',
          width: 12,
          height: 12,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.75,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          className: 'ca-reviewChevron',
          style: { transform: open ? 'rotate(90deg)' : 'rotate(0deg)' },
        },
        h('path', { d: 'M6 4l4 4-4 4' }))
      }

      function AdvisorReviewRow(props) {
        var openState = useState(false)
        var open = openState[0]
        var setOpen = openState[1]
        var noticeState = useState('')
        var notice = noticeState[0]
        var setNotice = noticeState[1]
        var lang = useLang()
        var data = props && props.node && props.node.data ? props.node.data : null
        if (!data) return null
        var outcome = typeof data.outcome === 'string' && data.outcome !== '' ? data.outcome : 'advice'
        // 失败行**单列**：标题说「本轮未给出意见」，不给「引用 / 忽略」——
        // 没有建议可引用，也没有一条建议可供用户表态忽略。
        var failed = outcome === 'failed'
        var partial = outcome === 'partial'
        var isAudit = outcome === 'audit'
        var isDisposition = outcome === 'disposition'
        var unresolved = typeof data.unresolved === 'number' && Number.isFinite(data.unresolved) ? data.unresolved : null
        var disagreed = typeof data.disagreed === 'number' && Number.isFinite(data.disagreed) && data.disagreed > 0
          ? Math.floor(data.disagreed)
          : 0
        var partialReasons = partial && Array.isArray(data.partialReasons) ? data.partialReasons : []
        var partialReasonLabels = []
        for (var r = 0; r < partialReasons.length; r++) {
          var label = partialReasonLabel(lang, partialReasons[r])
          if (partialReasonLabels.indexOf(label) === -1) partialReasonLabels.push(label)
        }
        if (partial && partialReasonLabels.length === 0) partialReasonLabels.push(partialReasonLabel(lang, ''))
        var partialReasonSummary = partialReasonLabels.join(' · ')
        var bodyText = partial ? (data.advice || '') : (data.advice || data.summary || '')
        var hasAdvice = bodyText !== ''
        var preview = partial
          ? (hasAdvice ? firstLinePreview(bodyText, 88) : partialReasonSummary)
          : firstLinePreview(bodyText, 88)
        var titleText = failed
          ? lang.reviewRowFailedTitle
          : partial
            ? lang.reviewRowPartialTitle
            : isAudit
              ? lang.reviewRowAuditTitle
              : isDisposition ? lang.reviewRowDispositionTitle : lang.reviewRowTitle
        var auditBadge = ''
        if ((isAudit || isDisposition) && unresolved !== null) {
          var disagreedText = isDisposition && disagreed > 0
            ? lang.reviewRowDisagreed.replace('{n}', String(disagreed))
            : ''
          if (unresolved > 0) {
            var unresolvedText = lang.reviewRowUnresolved.replace('{n}', String(unresolved))
            auditBadge = disagreedText !== '' ? (unresolvedText + ' · ' + disagreedText) : unresolvedText
          } else if (isDisposition) {
            auditBadge = disagreedText !== ''
              ? (lang.reviewRowAllResolved + ' · ' + disagreedText)
              : lang.reviewRowAllResolved
          }
        }
        var failureKind = typeof data.failureKind === 'string' ? data.failureKind : ''
        // 「忽略」需要关联令牌（决策 id）；没有令牌就不显示这个按钮——
        // 不能让用户点一个注定挂不上的动作。
        var decisionId = typeof data.decisionId === 'string' ? data.decisionId : ''
        var inputActions = props && props.inputActions ? props.inputActions : null
        var sessionId = props && typeof props.sessionId === 'string' ? props.sessionId : ''

        /**
         * 「忽略」：把「用户明说不采纳这条建议」写回决策日志。
         *
         * 请求只带决策 id（关联令牌）与元数据，**不带建议正文**。
         */
        function onIgnore() {
          if (decisionId === '') return
          setNotice('pending')
          postReviewAction({
            action: 'ignore',
            decisionId: decisionId,
            sessionId: sessionId,
            route: data.route || '',
          }).then(function (result) {
            if (result && result.ok === true) {
              setNotice(result.status === 'not_recorded' ? 'ignored_unlogged' : 'ignored')
              return
            }
            setNotice('failed')
          })
        }

        /**
         * 「引用到输入框」：把这条建议的正文放进输入框（**不自动发送**）。
         *
         * 用的是宿主自己的 `inputActions.insertQuote`：它把文本作为一个原子引用块
         * 插入输入框（Markdown 引用），用户可以接着写自己的话再发出去。
         */
        function onQuote() {
          if (!inputActions || typeof inputActions.insertQuote !== 'function') {
            setNotice('failed')
            return
          }
          if (bodyText === '') {
            setNotice('failed')
            return
          }
          var inserted = inputActions.insertQuote(bodyText)
          setNotice(inserted === true ? 'quoted' : 'failed')
        }

        var noticeText = notice === 'pending' ? lang.reviewActionPending
          : notice === 'ignored' ? lang.reviewActionIgnored
          : notice === 'ignored_unlogged' ? lang.reviewActionIgnoredUnlogged
          : notice === 'quoted' ? lang.reviewActionQuoted
          : notice === 'failed' ? lang.reviewActionFailed
          : ''

        return h('div', {
          className: failed ? 'ca-reviewRow ca-reviewRowFailed'
            : partial ? 'ca-reviewRow ca-reviewRowPartial' : 'ca-reviewRow',
          'data-advisor-review-row': data.id || 'true',
          'data-advisor-review-outcome': outcome,
          'data-advisor-review-partial-reasons': partial ? partialReasons.join(',') : undefined,
          'data-open': open ? 'true' : undefined,
        },
        h('button', {
          type: 'button',
          className: 'ca-reviewRowBtn',
          'aria-expanded': open,
          onClick: function () { setOpen(!open) },
        },
        renderReviewIcon(14),
        h('span', { className: 'ca-reviewTitle' }, titleText),
        data.route ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        data.route ? h('span', { className: 'ca-reviewRoute', title: data.route }, data.route) : null,
        auditBadge !== '' ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        auditBadge !== '' ? h('span', {
          className: (unresolved > 0 || (isDisposition && disagreed > 0)) ? 'ca-reviewFailureKind' : 'ca-reviewRoute',
          'data-advisor-audit-unresolved': String(unresolved),
          'data-advisor-audit-disagreed': String(disagreed),
        }, auditBadge) : null,
        failed && failureKind !== '' ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        failed && failureKind !== '' ? h('span', {
          className: 'ca-reviewFailureKind',
          'data-advisor-review-failure-kind': failureKind,
          title: failureKind,
        }, lang.reviewRowFailureKind + lang.reviewRowFailureSep + failureKind) : null,
        partial && preview ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        partial && preview ? h('span', {
          className: 'ca-reviewPreview',
          title: preview,
          'data-advisor-partial-summary': 'true',
        }, preview) : null,
        !partial && !open && preview ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        !partial && !open && preview ? h('span', { className: 'ca-reviewPreview' }, preview) : null,
        renderChevron(open)),
        open ? h('div', {
          className: 'ca-reviewBody',
          'data-advisor-review-body': 'true',
        },
        partial ? h('div', {
          className: 'ca-reviewPartialReasonLine',
          'data-advisor-review-partial-summary': 'true',
        }, partialReasonSummary) : null,
        partial && hasAdvice ? bodyText : null,
        partial && !hasAdvice ? lang.reviewRowPartialNoAdvice : null,
        partial && partialReasons.length > 0 ? h('div', {
          className: 'ca-reviewPartialDetails',
          'data-advisor-review-partial-details': 'true',
        }, lang.reviewRowPartialDetails + partialReasons.join(', ')) : null,
        !partial ? bodyText : null) : null,
        open && !failed && !isDisposition && hasAdvice ? h('div', {
          className: 'ca-reviewActions',
          'data-advisor-review-actions': 'true',
        },
        hasAdvice ? h('button', {
          type: 'button',
          className: 'ca-reviewActionBtn',
          'data-advisor-review-action': 'quote',
          onClick: onQuote,
        }, lang.reviewActionQuote) : null,
        decisionId !== '' ? h('button', {
          type: 'button',
          className: 'ca-reviewActionBtn',
          'data-advisor-review-action': 'ignore',
          onClick: onIgnore,
        }, lang.reviewActionIgnore) : null,
        noticeText ? h('span', {
          className: 'ca-reviewActionNotice',
          'data-advisor-review-notice': notice,
        }, noticeText) : null) : null)
      }

      function AdvisorRevisionTail(props) {
        var state = useState(false)
        var open = state[0]
        var setOpen = state[1]
        var lang = useLang()
        var hasTurn = props && props.turn && typeof props.turn.turn === 'number' && typeof props.useChat === 'function'
        var turnNumber = hasTurn ? props.turn.turn : -1
        var keysStr = hasTurn
          ? props.useChat(function (snapshot) { return selectAdvisorReviewKeys(snapshot, turnNumber) })
          : ''
        var responded = hasTurn
          ? props.useChat(function (snapshot) { return hasPostReviewAssistant(snapshot, turnNumber) })
          : false
        var failedCount = hasTurn
          ? props.useChat(function (snapshot) { return countAdvisorReviewFailures(snapshot, turnNumber) })
          : 0
        var parts = keysStr ? keysStr.split('\n') : []
        var lastKey = parts.length > 0 ? parts[parts.length - 1] : ''
        var latestNode = hasTurn
          ? props.useChat(function (snapshot) {
            return lastKey && snapshot && snapshot.nodes ? snapshot.nodes.get(lastKey) : undefined
          })
          : undefined

        if (!hasTurn || !keysStr || !latestNode || !latestNode.data) return null
        var data = latestNode.data
        var adviceText = data.advice || data.summary || ''
        var outcome = typeof data.outcome === 'string' && data.outcome !== '' ? data.outcome : 'advice'
        // 失败与不完整审阅都已由消息流里的单张审阅卡显示，尾注不再重复第二张卡。
        if (outcome === 'failed' || outcome === 'partial') return null
        var isAudit = outcome === 'audit'
        var isDisposition = outcome === 'disposition'
        var unresolved = typeof data.unresolved === 'number' && Number.isFinite(data.unresolved) ? data.unresolved : null
        var disagreed = typeof data.disagreed === 'number' && Number.isFinite(data.disagreed) && data.disagreed > 0
          ? Math.floor(data.disagreed)
          : 0
        // 尾注**不许声称已按顾问意见修订**：「之后有助手回复」只说明主模型
        // 回应过，证明不了它按顾问意见改了什么。
        var labelText = isAudit
          ? lang.reviewTailAudit
          : isDisposition ? lang.reviewTailDisposition : lang.reviewTailReceived
        var tailAuditBadge = ''
        if ((isAudit || isDisposition) && unresolved !== null) {
          var tailDisagreedText = isDisposition && disagreed > 0
            ? lang.reviewRowDisagreed.replace('{n}', String(disagreed))
            : ''
          if (unresolved > 0) {
            var tailUnresolvedText = lang.reviewRowUnresolved.replace('{n}', String(unresolved))
            tailAuditBadge = tailDisagreedText !== '' ? (tailUnresolvedText + ' · ' + tailDisagreedText) : tailUnresolvedText
          } else if (isDisposition) {
            tailAuditBadge = tailDisagreedText !== ''
              ? (lang.reviewRowAllResolved + ' · ' + tailDisagreedText)
              : lang.reviewRowAllResolved
          }
        }
        var respondedText = responded ? lang.reviewTailResponded : ''
        var failuresChip = failedCount > 0
          ? lang.reviewTailFailuresCount.replace('{n}', String(failedCount))
          : ''

        return h('div', {
          className: 'ca-revisionTail',
          'data-advisor-revision-tail': 'true',
          'data-outcome': outcome,
          'data-responded': responded ? 'true' : 'false',
          'data-failures': String(failedCount),
        },
        h('div', { className: 'ca-revisionHeader' },
        renderReviewIcon(13),
        h('span', { className: 'ca-revisionLabel' }, labelText),
        tailAuditBadge !== '' ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        tailAuditBadge !== '' ? h('span', {
          className: (unresolved > 0 || (isDisposition && disagreed > 0)) ? 'ca-reviewFailureKind' : 'ca-revisionRoute',
          'data-advisor-tail-unresolved': String(unresolved),
          'data-advisor-tail-disagreed': String(disagreed),
        }, tailAuditBadge) : null,
        respondedText ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        respondedText ? h('span', { className: 'ca-revisionResponded' }, respondedText) : null,
        data.route ? h('span', { className: 'ca-reviewSep', 'aria-hidden': 'true' }) : null,
        data.route ? h('span', { className: 'ca-revisionRoute', title: data.route }, data.route) : null,
        parts.length > 1 ? h('span', { className: 'ca-revisionCount' }, '×' + parts.length) : null,
        failuresChip ? h('span', { className: 'ca-revisionFailures' }, failuresChip) : null,
        adviceText ? h('button', {
          type: 'button',
          className: 'ca-revisionToggle',
          'aria-expanded': open,
          onClick: function () { setOpen(!open) },
        }, open ? lang.reviewTailHide : lang.reviewTailShow) : null),
        open && adviceText ? h('div', {
          className: 'ca-revisionBody',
          'data-advisor-revision-body': 'true',
        }, adviceText) : null)
      }

      return {
        AdvisorReviewRow: AdvisorReviewRow,
        AdvisorRevisionTail: AdvisorRevisionTail,
      }
    }

    // ---- client-src/entry.js ----
    // consult-advisor Cordis 浏览器侧入口装配（由 scripts/build-client.mjs 拼入 client.js）。

    /**
     * `models` 命名空间迟迟不到时，等多久就按「这台宿主没有它」收口。
     *
     * DSH 0.3.0-rc.1 把模型目录挪到了 `models` Remote 命名空间
     * （`remote.models.catalog()`），旧的 `remote.session.modelCatalog()`
     * 已从 session 命名空间移除。命名空间是客户端启动时**异步**挂上的，
     * 所以插件得给它一点时间；超过这个窗口还没到，就让界面给出明确的
     * 「服务未就绪」结论，而不是一直停在「读取中…」。
     */
    var MODELS_NAMESPACE_WAIT_MS = 1200

    function register(ctx) {
      if (typeof ctx.inject !== 'function') return
      ensureCss()

      // handles.catalogNamespace：`models` Remote 命名空间（0.3 起提供模型目录）。
      // handles.catalogState：该命名空间的来源状态（pending / ready / absent）。
      // handles.remoteVersion：远端状态的变化计数，供 useRemoteReady 当作
      // 「快照」使用——命名空间晚到时计数会变，依赖它的效果因此重跑并重拉目录。
      var handles = { locale: null, form: null, remote: null, catalogNamespace: null, catalogState: 'pending', remoteVersion: 0 }
      var localeListeners = new Set()
      var formListeners = new Set()
      var remoteListeners = new Set()
      var unsubLocale = null
      var unsubForm = null
      var modelsWaitTimer = null

      function notify(listeners) {
        listeners.forEach(function (fn) {
          try { fn() } catch (_error) {}
        })
      }

      function setLocale(next) {
        if (unsubLocale !== null) { unsubLocale(); unsubLocale = null }
        handles.locale = next
        if (next !== null && next !== undefined && typeof next.subscribe === 'function') {
          unsubLocale = next.subscribe(function () { notify(localeListeners) })
        }
        notify(localeListeners)
      }

      function setForm(next) {
        if (unsubForm !== null) { unsubForm(); unsubForm = null }
        handles.form = next
        if (next !== null && next !== undefined && typeof next.subscribe === 'function') {
          unsubForm = next.subscribe(function () { notify(formListeners) })
        }
        notify(formListeners)
      }

      function clearModelsWaitTimer() {
        if (modelsWaitTimer !== null) {
          if (typeof clearTimeout === 'function') clearTimeout(modelsWaitTimer)
          modelsWaitTimer = null
        }
      }

      function hasCatalogMethod(target) {
        if (target === null || target === undefined) return false
        try {
          return typeof target.catalog === 'function'
        } catch (_error) {
          return false
        }
      }

      function safeProp(target, key) {
        if (target === null || target === undefined) return undefined
        try {
          return target[key]
        } catch (_error) {
          return undefined
        }
      }

      function setRemote(next) {
        handles.remote = next
        // Cordis 4.2 的 `remote` Proxy 在仅 inject `['remote']` 时读取 `.models` 会同步抛错，
        // 所以必须用 safeProp 保护；仅当宿主把普通对象或已授权对象挂在 `remote` 上时才提前就绪。
        if (hasCatalogMethod(safeProp(next, 'models'))) {
          clearModelsWaitTimer()
          handles.catalogState = 'ready'
        }
        bumpRemoteVersion()
      }

      /**
       * 远端状态变化计数：命名空间晚到、`remote` 换了一个实例，都会让它 +1。
       *
       * 它是 useRemoteReady 的「快照」：值变了，依赖它的效果就重跑一次并重拉目录。
       */
      function bumpRemoteVersion() {
        handles.remoteVersion += 1
        notify(remoteListeners)
      }

      /**
       * 记录模型目录来源的状态，并唤醒等待它的界面。
       *
       * 'pending' → 'ready'（`models` 命名空间到位）或 'absent'（等到超时仍没有）。
       * @param {string} next 新的来源状态。
       */
      function setCatalogState(next) {
        if (handles.catalogState === next) return
        handles.catalogState = next
        bumpRemoteVersion()
      }

      function subscribeLocale(onChange) {
        localeListeners.add(onChange)
        return function () { localeListeners.delete(onChange) }
      }

      function subscribeForm(onChange) {
        formListeners.add(onChange)
        return function () { formListeners.delete(onChange) }
      }

      function subscribeRemote(onChange) {
        remoteListeners.add(onChange)
        return function () { remoteListeners.delete(onChange) }
      }

      ctx.inject(['locale'], function (scope) {
        setLocale(scope.locale)
        scope.effect(function () {
          return function () { setLocale(null) }
        }, 'consult-advisor: locale handle')
      })
      ctx.inject(['configForms'], function (scope) {
        setForm(scope.configForms.get(NS))
        scope.effect(function () {
          return function () { setForm(null) }
        }, 'consult-advisor: config form handle')
      })
      // 顶层只挂 `remote` 聚合服务：`remote.session` 仍是 0.3 的合法命名空间，
      // 但模型目录已改由 `models` 命名空间提供，硬依赖某个可能不存在（或晚到）
      // 的服务键会让整块客户端在宿主上装不起来。
      ctx.inject(['remote'], function (scope) {
        setRemote(scope.remote)
        scope.effect(function () {
          return function () { setRemote(null) }
        }, 'consult-advisor: remote handle')
      })

      // `models` 命名空间必须与 `remote` 同时声明在同一个 `ctx.inject` 里：
      // Cordis 4.2 严格校验嵌套服务访问权限，只有同时注入 `['remote', 'remote.models']`
      // 后，在该 scope 上读取 `scope.remote.models` 才合法且不会抛 `without inject`。
      ctx.inject(['remote', 'remote.models'], function (scope) {
        clearModelsWaitTimer()
        var directNs = safeProp(scope, 'remote.models')
        var scopedRemote = safeProp(scope, 'remote')
        var nestedNs = safeProp(scopedRemote, 'models')
        var ns = null
        if (hasCatalogMethod(nestedNs)) {
          ns = nestedNs
        } else if (hasCatalogMethod(directNs)) {
          ns = directNs
        } else if (hasCatalogMethod(scopedRemote)) {
          ns = scopedRemote
        }
        handles.catalogNamespace = ns
        setCatalogState('ready')
        scope.effect(function () {
          return function () {
            handles.catalogNamespace = null
            var fallbackReady = hasCatalogMethod(safeProp(handles.remote, 'models'))
            setCatalogState(fallbackReady ? 'ready' : 'absent')
          }
        }, 'consult-advisor: models namespace handle')
      })
      if (handles.catalogState === 'pending' && typeof setTimeout === 'function') {
        modelsWaitTimer = setTimeout(function () {
          modelsWaitTimer = null
          setCatalogState('absent')
        }, MODELS_NAMESPACE_WAIT_MS)
        // Node 侧（测试）不让这个计时器吊住事件循环。
        if (modelsWaitTimer !== null && typeof modelsWaitTimer.unref === 'function') modelsWaitTimer.unref()
        if (typeof ctx.effect === 'function') {
          ctx.effect(function () {
            return function () { clearModelsWaitTimer() }
          }, 'consult-advisor: models wait timer')
        }
      }

      function readLang() {
        var locale = handles.locale
        if (locale === undefined || locale === null) return 'zh'
        try {
          return pickLang(locale.getSnapshot().active)
        } catch (_error) {
          return 'zh'
        }
      }

      function makeUseLang(useSyncExternalStore) {
        return function useLang() {
          return TEXT[typeof useSyncExternalStore === 'function' ? useSyncExternalStore(subscribeLocale, readLang) : readLang()]
        }
      }

      ctx.inject(['slots'], function (scope) {
        var slots = scope.slots
        var react
        try {
          react = require('react')
        } catch (error) {
          console.error('[consult-advisor] settings card skipped:', error)
          return
        }
        if (react === undefined || react === null || typeof react.createElement !== 'function') return
        var h = react.createElement
        var useSyncExternalStore = react.useSyncExternalStore
        var useState = react.useState
        var useEffect = react.useEffect
        var useLayoutEffect = typeof react.useLayoutEffect === 'function' ? react.useLayoutEffect : useEffect
        var useRef = typeof react.useRef === 'function'
          ? react.useRef
          : function (initial) { return useState({ current: initial })[0] }
        var createPortal = null
        try {
          var reactDom = require('react-dom')
          if (reactDom && typeof reactDom.createPortal === 'function') {
            createPortal = reactDom.createPortal
          }
        } catch (_error) {}

        function loadCatalog() {
          return loadCatalogFromRemote(handles.remote, handles.catalogNamespace)
        }

        var useLang = makeUseLang(useSyncExternalStore)

        function readForm() {
          var form = handles.form
          return form !== undefined && form !== null ? form.getSnapshot() : null
        }

        function useForm() {
          return typeof useSyncExternalStore === 'function' ? useSyncExternalStore(subscribeForm, readForm) : readForm()
        }

        /**
         * 目录来源是否可用。
         *
         * 返回**版本计数**（`handles.remoteVersion`）：命名空间晚到、`remote` 换了
         * 实例都会让它变化，依赖它的效果因此重跑一次并重拉目录。
         * 目录来源还没定下来时返回 0（未就绪），界面停在「读取中…」。
         *
         * @returns {number} 版本计数；0 表示未就绪。
         */
        function readRemote() {
          if (handles.catalogState === 'pending') return 0
          return handles.remoteVersion
        }

        function useRemoteReady() {
          return typeof useSyncExternalStore === 'function' ? useSyncExternalStore(subscribeRemote, readRemote) : readRemote()
        }

        function valueOf(snapshot) {
          return snapshot !== undefined && snapshot !== null && typeof snapshot.value === 'object' && snapshot.value !== null
            ? snapshot.value
            : {}
        }

        function mutateOps(form, ops) {
          if (form === undefined || form === null || typeof form.mutate !== 'function') return Promise.resolve(false)
          return form.mutate(ops).catch(function () { return false })
        }

        function write(form, field, value) {
          return mutateOps(form, [{ op: 'set', path: [field], value: value }])
        }

        var browserHelpers = createCatalogBrowserHelpers(h)
        var sharedDeps = {
          h: h,
          useState: useState,
          useEffect: useEffect,
          useLayoutEffect: useLayoutEffect,
          useRef: useRef,
          useLang: useLang,
          useForm: useForm,
          useRemoteReady: useRemoteReady,
          getForm: function () { return handles.form },
          loadCatalog: loadCatalog,
          fetchStats: fetchStats,
          valueOf: valueOf,
          mutateOps: mutateOps,
          write: write,
          createPortal: createPortal,
          renderCatalogBrowser: browserHelpers.renderCatalogBrowser,
          renderEffortStrip: browserHelpers.renderEffortStrip,
        }

        var AdvisorSection = createAdvisorSection(sharedDeps)
        var AdvisorCapsule = createAdvisorCapsule(sharedDeps)

        slots.inject('settings.section', function () {
          return slots.register({
            name: 'settings.section',
            id: 'consult-advisor',
            order: 30,
            label: function () { return TEXT[pickLang((function () {
              try { return handles.locale.getSnapshot().active } catch (_error) { return 'zh' }
            })())].nav },
          }, AdvisorSection)
        })

        slots.inject('conversation.input.right', function () {
          return slots.register({
            name: 'conversation.input.right',
            id: 'consult-advisor',
            order: 30,
            label: function () { return TEXT[pickLang((function () {
              try { return handles.locale.getSnapshot().active } catch (_error) { return 'zh' }
            })())].capsuleLabel },
          }, AdvisorCapsule)
        })
      })

      ctx.inject(['slots', 'uiConversation'], function (scope) {
        var slots = scope.slots
        var uiConversation = scope.uiConversation
        var react
        try {
          react = require('react')
        } catch (_error) {
          return
        }
        if (react === undefined || react === null || typeof react.createElement !== 'function') return
        var h = react.createElement
        var useState = react.useState
        var useLang = makeUseLang(react.useSyncExternalStore)

        try {
          if (uiConversation && uiConversation.events && typeof uiConversation.events.register === 'function') {
            var definition = createAdvisorReviewDefinition()
            var disposeDefinition = uiConversation.events.register(definition)
            if (typeof disposeDefinition === 'function' && typeof scope.effect === 'function') {
              scope.effect(function () { return disposeDefinition }, 'consult-advisor: advisor-review definition')
            }
          }

          var reviewComponents = createAdvisorReviewComponents({
            h: h,
            useState: useState,
            useLang: useLang,
          })

          slots.inject('conversation.chat.node', function () {
            return slots.register({
              name: 'conversation.chat.node',
              key: ADVISOR_REVIEW_NODE_KIND,
            }, reviewComponents.AdvisorReviewRow)
          })

          slots.inject('conversation.chat.turnTail', function () {
            return slots.register({
              name: 'conversation.chat.turnTail',
              id: ADVISOR_REVIEW_TAIL_ID,
              order: 20,
            }, reviewComponents.AdvisorRevisionTail)
          })
        } catch (error) {
          console.error('[consult-advisor] review UI skipped:', error)
        }
      })
    }

    function apply(ctx) {
      try {
        register(ctx)
      } catch (error) {
        console.error('[consult-advisor] client half skipped:', error)
      }
    }

    exports.apply = apply
    exports.inject = []
    exports.__text = TEXT
    // 目录读取的四态（无数据 / 真实空目录 / 服务未就绪 / 调用异常失败）在界面上
    // 只有两种文案，因此单独导出原始读取结果，供测试逐态断言。
    exports.__catalog = {
      loadCatalogFromRemote: loadCatalogFromRemote,
      resolveCatalogNamespace: resolveCatalogNamespace,
    }
    exports.__reviewRow = {
      isAdvisorReviewMessageEvent: isAdvisorReviewMessageEvent,
      extractAdviceBody: extractAdviceBody,
      parseReviewSummaryMeta: parseReviewSummaryMeta,
      createAdvisorReviewDefinition: createAdvisorReviewDefinition,
      selectAdvisorReviewKeys: selectAdvisorReviewKeys,
      hasPostReviewAssistant: hasPostReviewAssistant,
    }

    return module.exports
  },
})

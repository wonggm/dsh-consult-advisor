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
      unsubForm = next.subscribe(function () {
        syncAdvisorTriggerMarker()
        notify(formListeners)
      })
    }
    syncAdvisorTriggerMarker()
    notify(formListeners)
  }

  /**
   * The host composer button shows an Advisor glyph beside the main model while
   * an advisor is active, matching MiniMax Code's desktop trigger. The label slot
   * already belongs to another plugin, so this adds a non-interactive marker for CSS.
   */
  function syncAdvisorTriggerMarker() {
    if (typeof document === 'undefined' || document.documentElement === null || document.documentElement === undefined) return
    var active = false
    try {
      var form = handles.form
      var snapshot = form !== null && form !== undefined && typeof form.getSnapshot === 'function' ? form.getSnapshot() : null
      var value = snapshot !== null && snapshot !== undefined && typeof snapshot.value === 'object' && snapshot.value !== null ? snapshot.value : {}
      var route = resolveAdvisorRoute(value)
      active = value.enabled === true && route.provider !== '' && route.model !== ''
    } catch (_error) {
      active = false
    }
    if (active) document.documentElement.setAttribute('data-consult-advisor-active', 'true')
    else document.documentElement.removeAttribute('data-consult-advisor-active')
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
    var advisorMenu = createAdvisorModelMenu(sharedDeps)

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

    slots.inject('conversation.input.model.options', function () {
      return slots.register({
        name: 'conversation.input.model.options',
        id: 'consult-advisor',
        order: 30,
      }, advisorMenu.AdvisorModelMenuRow)
    })

    slots.inject('conversation.input.model.pane', function () {
      return slots.register({
        name: 'conversation.input.model.pane',
        key: ADVISOR_MODEL_MENU_KEY,
      }, advisorMenu.AdvisorModelPane)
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

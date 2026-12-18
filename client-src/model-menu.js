// Advisor entry inside DSH's composer model menu.
// The glyph is MiniMax Code's advisor icon (viewBox 0 0 20 20).
// The pane follows MiniMax Code: Select advisor, None, provider groups, and a separate effort view.

var ADVISOR_MODEL_MENU_KEY = 'consult-advisor'
var ADVISOR_MENU_ICON_PATH = 'M10.0005 11.9408C10.3316 11.941 10.6001 12.2092 10.6001 12.5404V17.5404C10.6001 17.8716 10.3316 18.1398 10.0005 18.14C9.66912 18.14 9.40088 17.8718 9.40088 17.5404V12.5404C9.40088 12.209 9.66912 11.9408 10.0005 11.9408ZM10.0005 1.84998C13.5795 1.85012 16.7455 4.17104 17.8218 7.58435C18.8979 10.9978 17.6354 14.7151 14.7036 16.7679C14.4323 16.9575 14.0586 16.8916 13.8687 16.6205C13.6789 16.3492 13.7442 15.9747 14.0151 15.7845C16.518 14.032 17.596 10.8587 16.6772 7.9447C15.7584 5.03103 13.0556 3.04933 10.0005 3.04919C6.94543 3.0494 4.2426 5.03111 3.32373 7.9447C2.40508 10.8585 3.48234 14.032 5.98486 15.7845C6.25626 15.9746 6.32226 16.3491 6.13232 16.6205C5.94221 16.8917 5.56775 16.958 5.29639 16.7679C2.3648 14.715 1.10306 10.9977 2.1792 7.58435C3.25542 4.17101 6.42154 1.85018 10.0005 1.84998ZM6.60596 6.65564C8.48037 4.78155 11.5196 4.78161 13.394 6.65564C15.2685 8.53006 15.2683 11.5692 13.394 13.4437C13.1597 13.678 12.7797 13.678 12.5454 13.4437C12.3116 13.2094 12.3113 12.8292 12.5454 12.5951C13.951 11.1892 13.9512 8.91006 12.5454 7.50427C11.1396 6.09887 8.86037 6.09881 7.45459 7.50427C6.04883 8.91003 6.04909 11.1892 7.45459 12.5951C7.68877 12.8293 7.68849 13.2094 7.45459 13.4437C7.22028 13.678 6.84027 13.678 6.60596 13.4437C4.73183 11.5692 4.73157 8.53003 6.60596 6.65564ZM10.0005 9.14978C10.4972 9.14999 10.8996 9.55249 10.8999 10.0492C10.8999 10.5461 10.4974 10.9494 10.0005 10.9496C9.50343 10.9496 9.1001 10.5463 9.1001 10.0492C9.10036 9.55236 9.50359 9.14978 10.0005 9.14978Z'

function renderAdvisorMenuIcon(h, size) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': 'true',
    focusable: 'false', className: 'ca-mmIcon',
  }, h('path', { d: ADVISOR_MENU_ICON_PATH, fill: 'currentColor' }))
}

function renderAdvisorMenuChevron(h, direction) {
  return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', {
      d: direction === 'left' ? 'M9.5 3.5L5 8l4.5 4.5' : 'M6 3.5L10.5 8 6 12.5',
      stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round',
    }))
}

function renderAdvisorCheck(h, checked) {
  return h('span', { className: 'ca-mmCheck', 'aria-hidden': 'true' },
    checked === true
      ? h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none' },
        h('path', { d: 'M3.2 8.2l3.1 3.1 6.5-6.8', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      : null)
}

function renderAdvisorSearchClear(h) {
  return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))
}

function createAdvisorModelMenu(deps) {
  var h = deps.h
  var useState = deps.useState
  var useEffect = deps.useEffect
  var useRef = deps.useRef
  var useLang = deps.useLang
  var useForm = deps.useForm
  var useRemoteReady = deps.useRemoteReady
  var getForm = deps.getForm
  var loadCatalog = deps.loadCatalog
  var valueOf = deps.valueOf
  var mutateOps = deps.mutateOps

  /** Root-menu row, rendered by the host below Model and Effort and the other plugin rows. */
  function AdvisorModelMenuRow(props) {
    var t = useLang()
    var snapshot = useForm()
    var value = valueOf(snapshot)
    if (snapshot === null || snapshot === undefined || snapshot.status === 'unavailable') return null
    var route = resolveAdvisorRoute(value)
    var enabled = value.enabled === true
    var detail = !enabled ? t.menuOff : (route.model !== '' ? route.model : t.menuNone)
    var locked = props.locked === true || snapshot.writable === false || snapshot.status === 'loading'
    return h('button', {
      type: 'button',
      role: 'menuitem',
      className: 'ca-mmRow',
      'data-advisor-model-menu': 'true',
      'data-model-menu-pane': ADVISOR_MODEL_MENU_KEY,
      'data-state': enabled ? (route.model !== '' ? 'on' : 'warn') : 'off',
      'aria-haspopup': 'menu',
      'aria-label': t.capsuleLabel + ': ' + detail,
      disabled: locked || typeof props.openPane !== 'function',
      onClick: function () {
        if (locked || typeof props.openPane !== 'function') return
        props.openPane({ key: ADVISOR_MODEL_MENU_KEY, title: t.advisorSelectTitle })
      },
    },
    renderAdvisorMenuIcon(h, 16),
    h('span', { className: 'ca-mmRowLabel' }, t.capsuleLabel),
    h('span', { className: 'ca-mmRowDetail' }, detail),
    h('span', { className: 'ca-mmRowChevron' }, renderAdvisorMenuChevron(h, 'right')))
  }

  /** Detail pane. */
  function AdvisorModelPane(props) {
    var t = useLang()
    var snapshot = useForm()
    var value = valueOf(snapshot)
    var remoteReady = useRemoteReady()
    var catalogHook = useState({ status: 'idle', groups: [], error: undefined })
    var catalog = catalogHook[0]
    var setCatalog = catalogHook[1]
    var queryHook = useState('')
    var query = queryHook[0]
    var setQuery = queryHook[1]
    var viewHook = useState('list')
    var view = viewHook[0]
    var setView = viewHook[1]
    var busyHook = useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var listRef = useRef(null)
    var currentRef = useRef(null)
    var form = getForm()
    var route = resolveAdvisorRoute(value)
    var provider = route.provider
    var model = route.model
    var effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort : ''
    var enabled = value.enabled === true
    var hasModel = provider !== '' && model !== ''
    var locked = props.locked === true || busy || snapshot === null || snapshot === undefined
      || snapshot.writable === false || snapshot.status === 'loading'
    var activeView = view === 'params' && enabled && hasModel ? 'params' : 'list'

    useEffect(function () {
      if (!remoteReady || catalog.status === 'ready' || catalog.status === 'loading') return
      var live = true
      setCatalog({ status: 'loading', groups: catalog.groups, error: undefined })
      loadCatalog().then(function (next) {
        if (!live) return
        setCatalog({ status: next.error !== undefined ? 'error' : 'ready', groups: next.groups, error: next.error })
      })
      return function () { live = false }
    }, [remoteReady])

    useEffect(function () {
      if (activeView !== 'list' || catalog.status !== 'ready') return
      var target = currentRef.current
      var list = listRef.current
      if (target === null || list === null) return
      try {
        // Keep the provider heading above the current model visible, so the list
        // never opens halfway through an earlier heading.
        var group = typeof target.closest === 'function' ? target.closest('.ca-mmGroup') : null
        var anchor = group !== null && group !== undefined ? group : target
        list.scrollTop = Math.max(0, anchor.offsetTop - 3)
      } catch (_error) {}
    }, [activeView, catalog.status, query, enabled, provider, model])

    var models = flattenCatalog(catalog.groups)
    var labelInfo = hasModel ? findModelLabel(models, provider, model) : { providerName: '', name: '' }
    var effortChoices = effortsFor(models, provider, model, effort, t.effortDefault)
    var currentEffort = effortChoices[0]
    for (var e = 0; e < effortChoices.length; e += 1) {
      if (effortChoices[e].id === effort) { currentEffort = effortChoices[e]; break }
    }
    var needle = query.trim().toLowerCase()
    var groups = []
    for (var g = 0; g < catalog.groups.length; g += 1) {
      var group = catalog.groups[g]
      if (group === null || typeof group !== 'object' || !Array.isArray(group.models)) continue
      var entries = []
      for (var m = 0; m < group.models.length; m += 1) {
        var entry = group.models[m]
        if (entry === null || typeof entry !== 'object' || typeof entry.id !== 'string') continue
        var haystack = ((entry.name || entry.id) + ' ' + (group.name || group.id) + ' ' + entry.id).toLowerCase()
        if (needle !== '' && haystack.indexOf(needle) === -1) continue
        entries.push(entry)
      }
      if (entries.length > 0) groups.push({ id: String(group.id), name: typeof group.name === 'string' ? group.name : String(group.id), models: entries })
    }

    var run = function (ops, options) {
      if (locked) return
      setBusy(true)
      mutateOps(form, ops).then(function (ok) {
        setBusy(false)
        if (!ok) {
          if (typeof props.reportFailure === 'function') props.reportFailure(t.failed)
          return
        }
        if (options && options.close === true && typeof props.dismiss === 'function') props.dismiss()
        if (options && options.openParameters === true) setView('params')
      })
    }

    var chooseNone = function () {
      run([{ op: 'set', path: ['enabled'], value: false }], { close: true })
    }

    var chooseModel = function (entry) {
      var ops = [
        { op: 'set', path: ['provider'], value: String(entry.provider) },
        { op: 'set', path: ['model'], value: entry.id },
        { op: 'set', path: ['route'], value: String(entry.provider) + '/' + entry.id },
        { op: 'set', path: ['enabled'], value: true },
      ]
      if (effort !== '' && entry.reasoning !== null && typeof entry.reasoning === 'object' && Array.isArray(entry.reasoning.efforts)) {
        var supported = entry.reasoning.efforts.some(function (level) { return level && level.id === effort })
        if (!supported) ops.push({ op: 'set', path: ['reasoningEffort'], value: '' })
      }
      run(ops)
    }

    var chooseEffort = function (nextEffort) {
      var ops = [{ op: 'set', path: ['reasoningEffort'], value: nextEffort }]
      if (!enabled && hasModel) ops.push({ op: 'set', path: ['enabled'], value: true })
      run(ops)
    }

    if (activeView === 'params') {
      return h('div', { className: 'ca-mmPane ca-mmParams', 'data-advisor-pane': 'true', 'data-advisor-parameters': 'true', 'data-busy': busy ? 'true' : 'false' },
        h('div', { className: 'ca-mmParamsHead' },
          h('button', {
            type: 'button', className: 'ca-mmBack', 'data-advisor-params-back': 'true',
            'aria-label': t.advisorModelParams, title: t.menuBack,
            onClick: function () { setView('list') },
          }, renderAdvisorMenuChevron(h, 'left')),
          h('span', { className: 'ca-mmParamsTitle', title: labelInfo.name }, labelInfo.name)),
        h('div', { className: 'ca-mmParamsBody', role: 'group', 'aria-label': t.effort },
          h('div', { className: 'ca-mmParamsLabel' }, t.effort),
          effortChoices.map(function (choice) {
            var isCurrent = choice.id === effort
            return h('button', {
              key: 'effort-' + choice.id, type: 'button', role: 'menuitemradio',
              'aria-checked': isCurrent, 'data-selected': isCurrent ? 'true' : 'false',
              className: 'ca-mmParamOption',
              'data-advisor-effort-option': choice.id === '' ? 'default' : choice.id,
              disabled: locked, autoFocus: isCurrent, onClick: function () { chooseEffort(choice.id) },
            }, renderAdvisorCheck(h, isCurrent), h('span', { className: 'ca-mmOptionName' }, choice.name))
          })))
    }

    var showSearch = catalog.status === 'ready' && models.length > 4
    var showEffort = enabled && hasModel && effortChoices.length > 1
    return h('div', { className: 'ca-mmPane', 'data-advisor-pane': 'true', 'data-view': 'list', 'data-busy': busy ? 'true' : 'false' },
      h('div', { className: 'ca-mmHeader' },
        h('div', { className: 'ca-mmTitle' }, t.advisorSelectTitle),
        h('div', { className: 'ca-mmHint' }, t.selectHint)),
      showSearch
        ? h('div', { className: 'ca-mmSearchRow' },
          h('input', {
            type: 'text', className: 'ca-mmSearch', value: query, placeholder: t.searchPlaceholder,
            'aria-label': t.searchPlaceholder, disabled: busy, spellCheck: false, autoComplete: 'off',
            onChange: function (event) { setQuery(event.target.value) },
          }),
          query !== ''
            ? h('button', {
              type: 'button', className: 'ca-mmSearchClear', 'aria-label': t.advisorClearSearch,
              onClick: function () { setQuery('') },
            }, renderAdvisorSearchClear(h))
            : null)
        : null,
      h('div', { className: 'ca-mmList', role: 'group', 'aria-label': t.advisorSelectTitle, ref: listRef },
        h('button', {
          type: 'button', role: 'menuitemradio', 'aria-checked': !enabled,
          'data-selected': !enabled ? 'true' : 'false',
          className: 'ca-mmOption ca-mmNone', 'data-advisor-none': 'true',
          disabled: locked, autoFocus: !enabled, onClick: chooseNone,
        },
        renderAdvisorCheck(h, !enabled),
        h('span', { className: 'ca-mmOptionCopy' }, h('span', { className: 'ca-mmOptionName' }, t.advisorNone))),
        h('div', { className: 'ca-mmDivider', 'aria-hidden': 'true' }),
        catalog.status !== 'ready' && catalog.status !== 'error' && models.length === 0
          ? h('div', { className: 'ca-mmState' }, t.loading)
          : null,
        catalog.status === 'error' && models.length === 0
          ? h('div', { className: 'ca-mmState' }, catalog.error === 'no_remote' ? t.menuNotReady : t.menuFailed)
          : null,
        catalog.status === 'ready' && groups.length === 0
          ? h('div', { className: 'ca-mmState' }, query.trim() === '' ? t.menuEmpty : t.searchEmpty)
          : null,
        groups.map(function (group) {
          return h('div', { key: group.id, className: 'ca-mmGroup', role: 'group', 'aria-label': group.name },
            h('div', { className: 'ca-mmGroupLabel' }, group.name),
            group.models.map(function (entry) {
              var isSelected = enabled && entry.id === model && group.id === provider
              var isCurrent = entry.id === model && group.id === provider
              var item = { provider: group.id, id: entry.id, reasoning: entry.reasoning, providerName: group.name, name: typeof entry.name === 'string' ? entry.name : entry.id }
              var entryEfforts = entry.reasoning !== null && typeof entry.reasoning === 'object' && Array.isArray(entry.reasoning.efforts)
              var canAdjust = isSelected && entryEfforts && entry.reasoning.efforts.length > 0
              return h('button', {
                key: group.id + '/' + entry.id, type: 'button', role: 'menuitemradio',
                'aria-checked': isSelected, 'data-selected': isSelected ? 'true' : 'false',
                ref: isCurrent ? currentRef : undefined,
                className: 'ca-mmOption ca-mmModelOption',
                'data-advisor-option': group.id + '/' + entry.id,
                disabled: locked,
                autoFocus: isSelected,
                onClick: function () {
                  if (isSelected && canAdjust) { setView('params'); return }
                  chooseModel(item)
                },
              },
              renderAdvisorCheck(h, isSelected),
              h('span', { className: 'ca-mmOptionCopy' }, h('span', { className: 'ca-mmOptionName' }, item.name)),
              canAdjust ? h('span', { className: 'ca-mmOptionChevron' }, renderAdvisorMenuChevron(h, 'right')) : null)
            }))
        })),
      showEffort
        ? h('button', {
          type: 'button', className: 'ca-mmFooter', 'data-advisor-effort-open': 'true',
          'aria-label': t.effort + ': ' + currentEffort.name,
          disabled: locked, onClick: function () { setView('params') },
        },
        h('span', { className: 'ca-mmFooterLabel' }, t.effort),
        h('span', { className: 'ca-mmFooterValue' }, currentEffort.name),
        h('span', { className: 'ca-mmFooterChevron' }, renderAdvisorMenuChevron(h, 'right')))
        : null)
  }

  return { AdvisorModelMenuRow: AdvisorModelMenuRow, AdvisorModelPane: AdvisorModelPane }
}

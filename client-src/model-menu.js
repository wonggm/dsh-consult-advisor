// Advisor entry inside DSH's composer model menu.
// The entry follows MiniMax Code's shipped menu: the root row shows "Advisor" plus
// the current choice, and a detail pane contains None, provider-grouped models, and effort.

var ADVISOR_MODEL_MENU_KEY = 'consult-advisor'

function renderAdvisorMenuIcon(h, size) {
  return h('svg', {
    width: size, height: size, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': 'true',
    className: 'ca-mmIcon',
  },
  h('circle', { cx: 10, cy: 10, r: 7, stroke: 'currentColor', strokeOpacity: '.28', strokeWidth: 2.2 }),
  h('path', { d: 'M10 3a7 7 0 0 1 7 7', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' }))
}

function renderAdvisorMenuChevron(h) {
  return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M6 3.5L10.5 8 6 12.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
}

function renderAdvisorCheck(h, checked) {
  return h('span', { className: 'ca-mmCheck', 'aria-hidden': 'true' },
    checked === true
      ? h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none' },
        h('path', { d: 'M3.2 8.2l3.1 3.1 6.5-6.8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      : null)
}

function createAdvisorModelMenu(deps) {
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

  /** Root-menu row, rendered by the host below Model and Effort. */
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
        props.openPane({ key: ADVISOR_MODEL_MENU_KEY, title: t.menuPick })
      },
    },
    renderAdvisorMenuIcon(h, 16),
    h('span', { className: 'ca-mmRowLabel' }, t.capsuleLabel),
    h('span', { className: 'ca-mmRowDetail' }, detail),
    h('span', { className: 'ca-mmRowChevron' }, renderAdvisorMenuChevron(h)))
  }

  /** Detail pane: None, provider-grouped models, then effort for the chosen model. */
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
    var providerHook = useState('')
    var providerChoice = providerHook[0]
    var setProviderChoice = providerHook[1]
    var busyHook = useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var form = getForm()
    var route = resolveAdvisorRoute(value)
    var provider = route.provider
    var model = route.model
    var effort = typeof value.reasoningEffort === 'string' ? value.reasoningEffort : ''
    var enabled = value.enabled === true
    var hasModel = provider !== '' && model !== ''
    var locked = props.locked === true || busy || snapshot === null || snapshot === undefined
      || snapshot.writable === false || snapshot.status === 'loading'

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

    var models = flattenCatalog(catalog.groups)
    var labelInfo = hasModel ? findModelLabel(models, provider, model) : { providerName: '', name: '' }
    var effortChoices = effortsFor(models, provider, model, effort, t.effortDefault)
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
    var providerIds = groups.map(function (group) { return group.id })
    var chosenProvider = needle !== ''
      ? ''
      : (providerIds.indexOf(providerChoice) !== -1
        ? providerChoice
        : (providerIds.indexOf(provider) !== -1 ? provider : (providerIds[0] || '')))
    var visibleGroups = needle !== '' ? groups : groups.filter(function (group) { return group.id === chosenProvider })

    var run = function (ops, closeAfter) {
      if (locked) return
      setBusy(true)
      mutateOps(form, ops).then(function (ok) {
        setBusy(false)
        if (!ok) {
          if (typeof props.reportFailure === 'function') props.reportFailure(t.failed)
          return
        }
        if (closeAfter === true && typeof props.dismiss === 'function') props.dismiss()
      })
    }

    var chooseNone = function () {
      run([{ op: 'set', path: ['enabled'], value: false }], true)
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
      run(ops, false)
    }

    var chooseEffort = function (nextEffort) {
      var ops = [{ op: 'set', path: ['reasoningEffort'], value: nextEffort }]
      if (!enabled && hasModel) ops.push({ op: 'set', path: ['enabled'], value: true })
      run(ops, false)
    }

    var selectedExists = false
    for (var s = 0; s < models.length; s += 1) {
      if (models[s].provider === provider && models[s].id === model) { selectedExists = true; break }
    }

    return h('div', { className: 'ca-mmPane', 'data-advisor-pane': 'true', 'data-busy': busy ? 'true' : 'false' },
      h('div', { className: 'ca-mmPaneHead' },
        h('span', { className: 'ca-mmPaneTitle' }, t.menuPick),
        h('span', { className: 'ca-mmPaneHint' }, t.selectHint)),
      catalog.status === 'ready' && catalog.groups.length > 4
        ? h('input', {
          type: 'text', className: 'ca-mmSearch', value: query, placeholder: t.menuSearch === undefined ? t.menuPick : t.menuSearch,
          'aria-label': t.menuPick, disabled: busy,
          onChange: function (event) { setQuery(event.target.value) },
        })
        : null,
      catalog.status === 'ready' && needle === '' && groups.length > 1
        ? h('select', {
          className: 'ca-mmProviderSelect', 'aria-label': t.menuPick, 'data-advisor-provider': chosenProvider,
          value: chosenProvider, disabled: busy,
          onChange: function (event) { setProviderChoice(event.target.value) },
        }, groups.map(function (group) {
          return h('option', { key: group.id, value: group.id }, group.name + ' · ' + group.models.length)
        }))
        : null,
      h('div', { className: 'ca-mmList', role: 'group', 'aria-label': t.menuPick },
        h('button', {
          type: 'button', role: 'menuitemradio', 'aria-checked': !enabled,
          className: 'ca-mmOption ca-mmNone', 'data-advisor-none': 'true',
          disabled: locked, onClick: chooseNone, autoFocus: !enabled,
        },
        h('span', { className: 'ca-mmOptionCopy' }, h('span', { className: 'ca-mmOptionName' }, t.advisorNone)),
        renderAdvisorCheck(h, !enabled)),
        catalog.status !== 'ready' && catalog.status !== 'error' && models.length === 0 ? h('div', { className: 'ca-mmState' }, t.loading) : null,
        catalog.status === 'error' && models.length === 0
          ? h('div', { className: 'ca-mmState' }, catalog.error === 'no_remote' ? t.menuNotReady : t.menuFailed)
          : null,
        catalog.status === 'ready' && groups.length === 0 ? h('div', { className: 'ca-mmState' }, query.trim() === '' ? t.menuEmpty : t.searchEmpty) : null,
        visibleGroups.map(function (group) {
          return h('div', { key: group.id, className: 'ca-mmGroup', role: 'group', 'aria-label': group.name },
            h('div', { className: 'ca-mmGroupLabel' }, group.name),
            group.models.map(function (entry) {
              var selected = enabled && entry.id === model && group.id === provider
              var item = { provider: group.id, id: entry.id, reasoning: entry.reasoning, providerName: group.name, name: typeof entry.name === 'string' ? entry.name : entry.id }
              return h('button', {
                key: group.id + '/' + entry.id, type: 'button', role: 'menuitemradio',
                'aria-checked': selected, className: 'ca-mmOption',
                'data-advisor-option': group.id + '/' + entry.id,
                disabled: locked, onClick: function () { chooseModel(item) }, autoFocus: selected,
              },
              h('span', { className: 'ca-mmOptionCopy' }, h('span', { className: 'ca-mmOptionName' }, item.name)),
              renderAdvisorCheck(h, selected))
            }))
        })),
      enabled && hasModel && effortChoices.length > 1
        ? h('div', { className: 'ca-mmEffort', 'data-advisor-effort': 'true' },
          h('div', { className: 'ca-mmGroupLabel' }, t.effort + (labelInfo.name !== '' ? ' · ' + labelInfo.name : '')),
          h('div', { className: 'ca-mmEfforts', role: 'group', 'aria-label': t.effort },
            effortChoices.map(function (choice) {
              return h('button', {
                key: 'effort-' + choice.id, type: 'button', role: 'menuitemradio',
                'aria-checked': choice.id === effort, className: 'ca-mmEffortOption',
                'data-advisor-effort-option': choice.id === '' ? 'default' : choice.id,
                disabled: locked, onClick: function () { chooseEffort(choice.id) },
              }, renderAdvisorCheck(h, choice.id === effort), h('span', null, choice.name))
            })))
        : null,
      enabled && hasModel && selectedExists ? h('div', { className: 'ca-mmCurrent' },
        h('span', null, labelInfo.providerName + ' · ' + labelInfo.name)) : null)
  }

  return { AdvisorModelMenuRow: AdvisorModelMenuRow, AdvisorModelPane: AdvisorModelPane }
}

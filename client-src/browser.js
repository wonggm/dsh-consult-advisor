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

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

  // ---- MiniMax Code-style Advisor settings (neutral semantic tokens, Beta badge, compact rows) ----
  '.ca-mcode-card{display:flex;flex-direction:column;margin:0 0 8px;padding:2px 0;color:var(--dsw-alias-label-primary,inherit)}',
  '.ca-mcode-row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:11px 2px}',
  '.ca-mcode-copy{min-width:0;flex:1 1 auto}',
  '.ca-mcode-title-line,.ca-mcode-label-line{display:flex;align-items:center;gap:6px}',
  '.ca-mcode-title{font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}',
  '.ca-mcode-beta{display:inline-flex;align-items:center;height:16px;padding:0 5px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));border-radius:4px;color:var(--dsw-alias-label-secondary,#666);font-size:10px;line-height:14px;font-weight:500;letter-spacing:.01em}',
  '.ca-mcode-desc{margin-top:4px;max-width:640px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:12px;line-height:18px}',
  '.ca-mcode-divider{height:.5px;margin:0 2px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.16))}',
  '.ca-mcode-label{font-size:13px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}',
  '.ca-mcode-hint{margin-top:3px;max-width:560px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:12px;line-height:18px}',
  '.ca-mcode-info{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border:1px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));border-radius:50%;color:var(--dsw-alias-label-tertiary,#8a8a8a);font:600 10px/1 var(--dsw-font-sans,sans-serif);cursor:help}',
  '.ca-mcode-info:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4c78ff));outline-offset:2px}',
  '.ca-mcode-select{box-sizing:border-box;width:208px;flex:0 0 auto;height:32px;padding:0 24px 0 9px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-sm,6px);outline:none;background:var(--dsw-alias-bg-layer-2,transparent);color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:12px;line-height:18px;text-overflow:ellipsis;cursor:pointer}',
  '.ca-mcode-select:focus-visible{box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4c78ff))}',
  '.ca-mcode-select:disabled{opacity:.5;cursor:default}',
  '.ca-mcode-steps{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto}',
  '.ca-mcode-number{box-sizing:border-box;width:72px;height:32px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:var(--dsw-radius-sm,6px);outline:none;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:18px;text-align:right;font-variant-numeric:tabular-nums}',
  '.ca-mcode-number:focus-visible{box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4c78ff))}',
  '.ca-mcode-number:disabled{opacity:.5;cursor:default}',
  '.ca-mcode-unit{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}',
  '.ca-mcode-advanced{display:block;margin-top:6px;border-top:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16))}',
  '.ca-mcode-advanced-summary{display:flex;align-items:center;gap:5px;padding:12px 2px;color:var(--dsw-alias-label-secondary,#666);font-size:13px;line-height:20px;font-weight:500;cursor:pointer;user-select:none;list-style:none}',
  '.ca-mcode-advanced-summary::-webkit-details-marker{display:none}',
  '.ca-mcode-advanced-summary::before{content:"›";display:inline-block;width:10px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:16px;line-height:16px;transition:transform .12s ease}',
  '.ca-mcode-advanced[open] .ca-mcode-advanced-summary::before{transform:rotate(90deg)}',
  '.ca-mcode-advanced-summary:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4c78ff));outline-offset:-2px;border-radius:4px}',
  '.ca-mcode-advanced-body{display:flex;flex-direction:column;gap:14px;padding:0 0 6px}',

  // ---- Advisor inside DSH's composer model menu (MiniMax Code icon, menu and effort view) ----
  '.ca-mmRow{box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;min-width:100%;height:34px;margin:0;padding:0 8px;border:0;border-radius:var(--dsw-radius-md,8px);outline:none;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);font:inherit;font-size:13px;line-height:20px;font-weight:400;text-align:left;cursor:pointer}',
  '.ca-mmRow:hover:not(:disabled),.ca-mmRow:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}',
  '.ca-mmRow:disabled{color:var(--dsw-alias-label-dimmed,#adb2b8);cursor:default}',
  '.ca-mmIcon{display:block;flex:0 0 auto;color:var(--dsw-alias-label-primary,#0f1115)}',
  '.ca-mmRow[data-state="off"] .ca-mmIcon{color:var(--dsw-alias-label-secondary,#61666b)}',
  '.ca-mmRow[data-state="warn"] .ca-mmIcon{color:var(--dsw-alias-state-warn-label,#b45309)}',
  '.ca-mmRow:disabled .ca-mmIcon{color:inherit}',
  '.ca-mmRowLabel{flex:0 0 auto;white-space:nowrap}',
  '.ca-mmRowDetail{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:var(--dsw-alias-label-tertiary,#81858c)}',
  '.ca-mmRow[data-state="off"] .ca-mmRowDetail{color:var(--dsw-alias-label-caption,#adb2b8)}',
  '.ca-mmRow[data-state="warn"] .ca-mmRowDetail{color:var(--dsw-alias-state-warn-label,#b45309)}',
  '.ca-mmRowChevron{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#81858c)}',
  '.ca-mmPane{box-sizing:border-box;display:flex;flex-direction:column;width:100%;min-width:0;height:348px;height:min(348px,calc(100dvh - 104px));max-height:100%;overflow:hidden;color:var(--dsw-alias-label-primary,#0f1115);font-size:13px;line-height:19px;-webkit-font-smoothing:antialiased}',
  '.ca-mmHeader{display:flex;flex:0 0 auto;flex-direction:column;gap:1px;padding:7px 8px 8px}',
  '.ca-mmTitle{font-size:13px;line-height:19px;font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}',
  '.ca-mmHint{font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary,#81858c)}',
  '.ca-mmSearchRow{position:relative;flex:0 0 auto;margin:0 4px 5px}',
  '.ca-mmSearch{box-sizing:border-box;display:block;width:100%;height:28px;margin:0;padding:0 28px 0 8px;border:0;border-radius:var(--dsw-radius-md,8px);outline:none;background:var(--dsw-alias-bg-module-platform,#f5f6f7);color:var(--dsw-alias-label-primary,#0f1115);font:inherit;font-size:12px;line-height:18px}',
  '.ca-mmSearch::placeholder{color:var(--dsw-alias-label-tertiary,#81858c);opacity:1}',
  '.ca-mmSearch:focus-visible{box-shadow:inset 0 0 0 1px var(--dsw-alias-state-business-primary,#4176e6)}',
  '.ca-mmSearch:disabled{opacity:.6}',
  '.ca-mmSearchClear{position:absolute;top:50%;right:4px;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#81858c);cursor:pointer}',
  '.ca-mmSearchClear:hover,.ca-mmSearchClear:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06));color:var(--dsw-alias-label-primary,#0f1115);outline:none}',
  '.ca-mmList{position:relative;display:flex;flex:1 1 auto;flex-direction:column;min-height:0;min-width:0;overflow-x:hidden;overflow-y:auto;padding:0 0 4px;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-scrollbar-bg-l2,rgba(127,127,127,.35)) transparent}',
  '.ca-mmList::-webkit-scrollbar{width:4px}',
  '.ca-mmList::-webkit-scrollbar-track{background:transparent}',
  '.ca-mmList::-webkit-scrollbar-thumb{border-radius:4px;background:var(--dsw-alias-scrollbar-bg-l2,rgba(127,127,127,.35))}',
  '.ca-mmDivider{flex:0 0 auto;height:.5px;min-height:.5px;margin:4px 8px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.16))}',
  '.ca-mmGroup{display:flex;flex:0 0 auto;flex-direction:column;min-width:0}',
  '.ca-mmGroupLabel{padding:7px 8px 3px;color:var(--dsw-alias-label-tertiary,#81858c);font-size:11px;line-height:16px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.ca-mmOption{box-sizing:border-box;display:flex;flex:0 0 auto;align-items:center;gap:7px;width:100%;min-height:30px;margin:0;padding:5px 8px;border:0;border-radius:var(--dsw-radius-md,8px);outline:none;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);font:inherit;font-size:13px;line-height:19px;font-weight:400;text-align:left;cursor:pointer}',
  '.ca-mmOption:hover:not(:disabled),.ca-mmOption:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}',
  '.ca-mmOption[data-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 9%,transparent);font-weight:500}',
  '.ca-mmOption[data-selected="true"]:hover:not(:disabled),.ca-mmOption[data-selected="true"]:focus-visible{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 13%,transparent)}',
  '.ca-mmOption:disabled{opacity:.5;cursor:default}',
  '.ca-mmCheck{display:inline-flex;flex:0 0 14px;width:14px;height:14px;align-items:center;justify-content:center;color:var(--dsw-alias-state-business-primary,#4176e6)}',
  '.ca-mmOptionCopy{display:flex;flex:1 1 auto;min-width:0;flex-direction:column}',
  '.ca-mmOptionName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.ca-mmOptionChevron{display:inline-flex;flex:0 0 auto;align-items:center;color:var(--dsw-alias-label-tertiary,#81858c)}',
  '.ca-mmState{padding:8px;color:var(--dsw-alias-label-tertiary,#81858c);font-size:12px;line-height:18px}',
  '.ca-mmFooter{box-sizing:border-box;display:flex;flex:0 0 auto;align-items:center;gap:5px;width:100%;height:36px;margin:0;padding:0 8px;border:0;border-top:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.16));border-radius:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer}',
  '.ca-mmFooter:hover:not(:disabled),.ca-mmFooter:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}',
  '.ca-mmFooter:disabled{opacity:.55;cursor:default}',
  '.ca-mmFooterLabel{flex:0 0 auto;color:var(--dsw-alias-label-secondary,#61666b)}',
  '.ca-mmFooterValue{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}',
  '.ca-mmFooterChevron{display:inline-flex;flex:0 0 auto;align-items:center;color:var(--dsw-alias-label-tertiary,#81858c)}',
  '.ca-mmParams{height:auto;max-height:100%}',
  '.ca-mmParamsHead{display:flex;flex:0 0 auto;align-items:center;gap:3px;padding:7px 4px 8px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.16))}',
  '.ca-mmBack{display:inline-flex;flex:0 0 auto;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:var(--dsw-radius-md,8px);outline:none;background:transparent;color:var(--dsw-alias-label-secondary,#61666b);cursor:pointer}',
  '.ca-mmBack:hover,.ca-mmBack:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06));color:var(--dsw-alias-label-primary,#0f1115)}',
  '.ca-mmParamsTitle{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:19px;font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}',
  '.ca-mmParamsBody{display:flex;flex:1 1 auto;flex-direction:column;min-height:0;overflow-y:auto;padding:6px 0 4px}',
  '.ca-mmParamsLabel{padding:5px 8px 4px;color:var(--dsw-alias-label-secondary,#61666b);font-size:12px;line-height:16px;font-weight:500}',
  '.ca-mmParamOption{box-sizing:border-box;display:flex;flex:0 0 auto;align-items:center;gap:7px;width:100%;min-height:32px;margin:0;padding:6px 8px;border:0;border-radius:var(--dsw-radius-md,8px);outline:none;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);font:inherit;font-size:13px;line-height:19px;font-weight:400;text-align:left;cursor:pointer}',
  '.ca-mmParamOption:hover:not(:disabled),.ca-mmParamOption:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}',
  '.ca-mmParamOption[aria-checked="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4176e6) 9%,transparent);font-weight:500}',
  '.ca-mmParamOption:disabled{opacity:.5;cursor:default}',
  'html[data-consult-advisor-active="true"] button[aria-haspopup="menu"]:has(> span[class*="triggerLabel"] > span[data-provider-id])::before{content:"";display:block;flex:0 0 auto;width:18px;height:18px;background-color:var(--dsw-alias-label-primary,#0f1115);-webkit-mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20fill%3D%22%23000%22%20d%3D%22M10.0005%2011.9408C10.3316%2011.941%2010.6001%2012.2092%2010.6001%2012.5404V17.5404C10.6001%2017.8716%2010.3316%2018.1398%2010.0005%2018.14C9.66912%2018.14%209.40088%2017.8718%209.40088%2017.5404V12.5404C9.40088%2012.209%209.66912%2011.9408%2010.0005%2011.9408ZM10.0005%201.84998C13.5795%201.85012%2016.7455%204.17104%2017.8218%207.58435C18.8979%2010.9978%2017.6354%2014.7151%2014.7036%2016.7679C14.4323%2016.9575%2014.0586%2016.8916%2013.8687%2016.6205C13.6789%2016.3492%2013.7442%2015.9747%2014.0151%2015.7845C16.518%2014.032%2017.596%2010.8587%2016.6772%207.9447C15.7584%205.03103%2013.0556%203.04933%2010.0005%203.04919C6.94543%203.0494%204.2426%205.03111%203.32373%207.9447C2.40508%2010.8585%203.48234%2014.032%205.98486%2015.7845C6.25626%2015.9746%206.32226%2016.3491%206.13232%2016.6205C5.94221%2016.8917%205.56775%2016.958%205.29639%2016.7679C2.3648%2014.715%201.10306%2010.9977%202.1792%207.58435C3.25542%204.17101%206.42154%201.85018%2010.0005%201.84998ZM6.60596%206.65564C8.48037%204.78155%2011.5196%204.78161%2013.394%206.65564C15.2685%208.53006%2015.2683%2011.5692%2013.394%2013.4437C13.1597%2013.678%2012.7797%2013.678%2012.5454%2013.4437C12.3116%2013.2094%2012.3113%2012.8292%2012.5454%2012.5951C13.951%2011.1892%2013.9512%208.91006%2012.5454%207.50427C11.1396%206.09887%208.86037%206.09881%207.45459%207.50427C6.04883%208.91003%206.04909%2011.1892%207.45459%2012.5951C7.68877%2012.8293%207.68849%2013.2094%207.45459%2013.4437C7.22028%2013.678%206.84027%2013.678%206.60596%2013.4437C4.73183%2011.5692%204.73157%208.53003%206.60596%206.65564ZM10.0005%209.14978C10.4972%209.14999%2010.8996%209.55249%2010.8999%2010.0492C10.8999%2010.5461%2010.4974%2010.9494%2010.0005%2010.9496C9.50343%2010.9496%209.1001%2010.5463%209.1001%2010.0492C9.10036%209.55236%209.50359%209.14978%2010.0005%209.14978Z%22%2F%3E%3C%2Fsvg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2020%2020%22%3E%3Cpath%20fill%3D%22%23000%22%20d%3D%22M10.0005%2011.9408C10.3316%2011.941%2010.6001%2012.2092%2010.6001%2012.5404V17.5404C10.6001%2017.8716%2010.3316%2018.1398%2010.0005%2018.14C9.66912%2018.14%209.40088%2017.8718%209.40088%2017.5404V12.5404C9.40088%2012.209%209.66912%2011.9408%2010.0005%2011.9408ZM10.0005%201.84998C13.5795%201.85012%2016.7455%204.17104%2017.8218%207.58435C18.8979%2010.9978%2017.6354%2014.7151%2014.7036%2016.7679C14.4323%2016.9575%2014.0586%2016.8916%2013.8687%2016.6205C13.6789%2016.3492%2013.7442%2015.9747%2014.0151%2015.7845C16.518%2014.032%2017.596%2010.8587%2016.6772%207.9447C15.7584%205.03103%2013.0556%203.04933%2010.0005%203.04919C6.94543%203.0494%204.2426%205.03111%203.32373%207.9447C2.40508%2010.8585%203.48234%2014.032%205.98486%2015.7845C6.25626%2015.9746%206.32226%2016.3491%206.13232%2016.6205C5.94221%2016.8917%205.56775%2016.958%205.29639%2016.7679C2.3648%2014.715%201.10306%2010.9977%202.1792%207.58435C3.25542%204.17101%206.42154%201.85018%2010.0005%201.84998ZM6.60596%206.65564C8.48037%204.78155%2011.5196%204.78161%2013.394%206.65564C15.2685%208.53006%2015.2683%2011.5692%2013.394%2013.4437C13.1597%2013.678%2012.7797%2013.678%2012.5454%2013.4437C12.3116%2013.2094%2012.3113%2012.8292%2012.5454%2012.5951C13.951%2011.1892%2013.9512%208.91006%2012.5454%207.50427C11.1396%206.09887%208.86037%206.09881%207.45459%207.50427C6.04883%208.91003%206.04909%2011.1892%207.45459%2012.5951C7.68877%2012.8293%207.68849%2013.2094%207.45459%2013.4437C7.22028%2013.678%206.84027%2013.678%206.60596%2013.4437C4.73183%2011.5692%204.73157%208.53003%206.60596%206.65564ZM10.0005%209.14978C10.4972%209.14999%2010.8996%209.55249%2010.8999%2010.0492C10.8999%2010.5461%2010.4974%2010.9494%2010.0005%2010.9496C9.50343%2010.9496%209.1001%2010.5463%209.1001%2010.0492C9.10036%209.55236%209.50359%209.14978%2010.0005%209.14978Z%22%2F%3E%3C%2Fsvg%3E") center/contain no-repeat}',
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

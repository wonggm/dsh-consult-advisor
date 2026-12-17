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

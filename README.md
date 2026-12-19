# dsh-consult-advisor · DSH advisor mode

[English](README.md) · [简体中文](README.zh.md)

[![npm](https://img.shields.io/npm/v/dsh-consult-advisor?registry=https%3A%2F%2Fregistry.npmjs.org)](https://www.npmjs.com/package/dsh-consult-advisor)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1%20%3C0.3.0--0-blue)](package.json)

> **Give your main model an independent, read-only second opinion — with zero execution rights and silence by default.**
> While your main model works, it can request a review from a second model at key checkpoints, covering conversation context and tool arguments (subject to byte-budget trimming and `compact` compression of early read-only output). Checkpoint Review starts without an automatic end-of-turn check, matching MiniMax Code's normal on-demand mode. An optional Turn-End Review is available and off by default; when enabled, it only interrupts to trigger a follow-up or rewrite when something actually needs fixing (`NO_CONCERNS` stays silent). Aligned with [MiniMax Code advisor mode](https://code.minimax.cn/docs/code/agents/advisor) and extended to multi-domain hard-case consultation and proactive patrol.

![dsh-consult-advisor overview](assets/preview.png)

| What you might worry about | How this plugin handles it |
|---|---|
| Touching files or running tools | **Zero execution rights**: no tools, no read/write access — returns written advice only |
| Noisy interruptions every turn | **Quiet by default**: Checkpoint Review consults only on a request from the main model. The optional Turn-End Review stays silent on `NO_CONCERNS` and speaks up only on real issues |
| Leaking local paths or secrets | **Redacted by default**: paths, emails, long IDs, and credentials are masked or blocked ([`src/outbound.js`](src/outbound.js)) |
| Switching & device support | **Live config**: model menu, Settings, and `/advisor` stay in sync on Desktop and [DSH Go](#dsh-go-phone) |

**30-second quick start:**

```bash
dsh plugin --profile desktop add dsh-consult-advisor
```

> Enable it in **Plugins**, then open the composer model menu, choose **Advisor**, and pick your advisor model.
> Jump to: [Discover Market](#option-3-discover-plugin-market) · [Three Strategies](#three-collaboration-strategies) · [Three Entry Points](#three-entry-points-one-live-config) · [Explicit Independent Audit](#explicit-independent-audit-advisor-audit) · [Core Features](#core-features) · [DSH Go (Phone)](#dsh-go-phone) · [Data & Privacy](#data-and-privacy) · [Config Reference](#configuration-reference) · [Design](docs/DESIGN.md) · [Roadmap](docs/ROADMAP.md)

## Quick directory & use cases

| What you need | Recommended mode / control | Jump to |
|---|---|---|
| **Code review & debugging dead-ends** | `minimax` (checkpoint) or `breakthrough` (hard-case) | [Three collaboration strategies](#three-collaboration-strategies) |
| **Paper verification, slide structure & trade-offs** | `breakthrough` + optional turn-end `finalReview` | [Three collaboration strategies](#three-collaboration-strategies) |
| **Hands-off periodic patrol on long runs** | `proactive` (hides tool, checks every N steps) | [Three collaboration strategies](#three-collaboration-strategies) |
| **Attach an advisor only to selected main models** | `scope: selected` + `mainModels` filter | [Configuration reference](#configuration-reference) |
| **Toggle, probe routes, or list host models via CLI** | `/advisor` (`on\|off\|status\|test\|models\|reset`) | [Three entry points](#three-entry-points-one-live-config) |
| **Ask for one explicit independent review of your next turn** | `/advisor audit` (register / cancel / status) | [Explicit independent audit](#explicit-independent-audit-advisor-audit) |
| **Use across Desktop & mobile** | Model menu / Settings + DSH Go cards & pickers | [DSH Go (phone)](#dsh-go-phone) |
| **Outbound redaction, secret blocking & preview** | `redactBeforeSend` / `secretPolicy` / `confirmBeforeSend` | [Data and privacy](#data-and-privacy) |

> **Boundary with DSH 0.3 built-ins**: this plugin focuses on **independent second-model written review** (read-only context, zero tools, no tool-action approval or blocking). It is orthogonal to host action-approval experiments (e.g. `dsh-experimental-auto-review`) and global execution timelines (`dsh-timeline`), and does not replace them.

## Install

### Option 1: npm (recommended)

Enable it in **Plugins** or configure it directly in your profile's `cordis.patch.yml`:

```yaml
- id: consult-advisor
  name: 'dsh-consult-advisor'
  config:
    enabled: true
    provider: your-provider
    model: your-model
    strategy: minimax
```

### Option 2: GitHub source

```bash
dsh plugin --profile desktop add github:raj601822-debug/dsh-consult-advisor
```

No build step is required (`client.js` ships with the repository), so there is no build script to approve.

### Option 3: Discover plugin market

This repository ships a format 1 index hosted on GitHub Pages:

```
https://raj601822-debug.github.io/dsh-consult-advisor/index.json
```

In DSH: **Plugins → Experimental plugins → Custom plugin market**, turn the switch on, then go to **Discover → Add index source** and paste the URL above.

Community indexes are also being updated: [Open Plugin Market](https://dshopen.org/en/), [DSH Marketplace](https://dshmarketplace.dev/) (auto-listed via the `dsh-plugin` topic), and [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin).

## Three entry points, one live config

The settings page, the composer model menu, and `/advisor` all write the same configuration. They stay in sync and take effect immediately, without restarting the host.

| MiniMax Code | This plugin | Where it lives |
|---|---|---|
| Settings → **Advisor (Beta)** global switch | Settings → Advisor section (switch, model, reasoning effort, three strategies, scope, test response) | `client.js` registers `settings.section` |
| Composer model menu → Advisor → pick a model | The host model menu includes an Advisor row. Selecting it opens a Select advisor pane matching MiniMax Code. MiniMax's advisor glyph appears in the menu and on the active composer model trigger. Choose None to turn the advisor off. Select the active model again for its separate Reasoning effort view. The Settings page shows the Advisor switch, join mode and interval; DSH-specific controls appear under Advanced settings. | `client.js` registers `conversation.input.model.options` and `conversation.input.model.pane` |
| `/advisor` slash command | `/advisor`, `/advisor on\|off\|status\|test\|models\|reset\|provider/model`, `/advisor audit [off\|status]` | `src/advisor-command.js` |

### Explicit independent audit (`/advisor audit`)

`/advisor audit` registers **one independent review for your next human message**; `/advisor audit off|cancel|revoke|clear` cancels the registration, and `/advisor audit status|show` only reads its state. The command **only registers**: it does not dispatch anything, does not change the global switch, and is not consumed by background notifications. Registration is refused when the advisor switch is off, when no advisor route is configured, or when `auditPolicy` is `off`; the mark expires after 30 minutes by default (`auditMarkTtlMs=1800000`).

- **Channel and ordering**: at turn close the audit channel diverges on its own — it is registered **before** the ordinary turn-end review and claims the turn in the synchronous segment, so the ordinary turn-end review yields; **even if the audit fails, times out, or is declined, the ordinary turn-end review does not run as a fallback**. Audit is an explicit entry point **orthogonal to the three strategies**: it is not a fourth strategy and not a seventh stage, and the fixed system prompts of silent-review and of the ordinary turn-end review are unchanged.
- **Evidence pack (deterministic, selected by source; first & last human messages + this turn's tool results only)**: this turn's human request = the last human message, and everything after it belongs to this turn; task anchor = the first human message of the session (not selected again when it is this turn's request); **restate any multi-turn context in this turn's message**; this turn's tool results are included under `privacyTier=full` (dropped as a whole under `summary`), while tool call arguments and images never leave the machine (images are stripped with counts kept even if global image outbound is on); the main model's own replies and drafts, runtime notices, earlier advisor opinions, earlier human messages and earlier tool results are excluded and counted by category on the confirmation card, in the pack header, and in the review row. The pack version looks like `ev1-<12 hex>` and changes only with the selected material — **rewriting the main reply does not change the pack version**.
- **Dispatch & mandatory confirmation floor**: structurally zero tools (`tools: []`); the advisor returns a single JSON object of `audit-v1` (stage `blind`); **regardless of global `confirmBeforeSend`, an audit always presents a whole-pack confirmation preview (including omission counts) before sending**. If the user declines, times out, or the host has no confirmation surface, the audit terminates visibly with `outcome=failed` and never falls back to silent sending.
- **Delivery & "all items responded" wording**: the review row is injected into the main model, which must post one public receipt per risk id — `[audit-disposition] <ID> accept|partial|maintain|defer | reason | refs=… | check=…`. At turn end a disposition report is posted. **A receipt with an empty reason or `refs` outside the evidence pack does not count as responded (`resolved`) and stays unresolved**; missing items are shown as **not addressed** and stay unresolved. `resolved` means **"all items responded"** (not agreement); when the main model chooses `maintain` or `defer`, the collapsed row shows the open disagreement count rather than only "all items responded".
- **Unfinished is never endorsed**: policy off, the switch being off, out of scope, a missing route, the advisor being the main model, the route contract, unverified lineage, concurrency, budget, blocked content, the user declining, advisor call failure, timeout, cancellation, a contract mismatch, insufficient evidence, unstructured output, a failed hand-back and an interrupted/ended turn all close as a terminal state and hang a user-visible row with `outcome=failed`, whose body states that **no independent opinion was obtained, the ordinary turn-end review does not run as a fallback, and it does not constitute a pass**. When the advisor declares the evidence insufficient, or its output is not structured, the readable text is kept but **not delivered to the main model**.
- **Lineage and isolation are labelled as they are**: the first version always reports lineage as `unknown` (the host cannot verify model families, and collapsed audit rows display "lineage unverified" in the title); isolation is `assisted_main` (whenever the main model consulted the advisor or received a patrol review in this turn, regardless of later tool calls or rewrites) / `selected_evidence` (the pack contains tool results) / `input_isolated`. The plugin never claims that both sides formed the judgment independently. Automatic detection of `anchored_source` (when the user pastes an existing conclusion into the prompt) is not implemented in the first version.
- **Config** (not exposed in the settings page yet — the defaults and a profile patch are the only ways to change it): `auditPolicy` (`off`|`explicit`, default `explicit`), `auditDepth` (fixed `blind` in the first version), `auditTemplate` (fixed `general` in the first version), `auditFamilyPolicy` (`require_verified_different`|`prefer_different`, default `prefer_different`; `require_verified_different` does not send when the lineage cannot be verified locally and closes as `family_unverified`), `auditTimeoutMs` (default `100000`) and `auditMarkTtlMs` (default `1800000`).
- **Not in the first version**: the A2 verification request, cross-lineage constraints, domain templates and automatic queueing by risk.

Status: 0.12.0-rc.5 prerelease (DSH 0.3.0-rc.1 track, including all 0.11.4 CT-06 output-integrity P1/P2 fixes: partial-audit clearance warnings, structured audit byte clipping, host-prune deduplication and anchor hardening, antigravity zero-observation route guard, input floor clamping and 0.3 lifecycle isolation hardening).

## Three collaboration strategies

| Strategy | Config value | When and how it fires |
|---|---|---|
| **Checkpoint review** | `minimax` (default) | The main model requests advice before acting, when stuck, after a direction change, and when it considers the task finished; a concise ~300-word three-part review, `full` context by default, up to 4 times per turn. The runtime adds no automatic Turn-End Review |
| **Hard-case consultation** | `breakthrough` | For common multi-step tasks (coding, papers, slides, study, trade-offs): minimal interruption on routine work, steps in on hard problems (`solve`/`decide`), conflicting evidence, or ≥2 consecutive tool failures; fresh installs default to `compact` compressing early read-only output, up to 2 times per turn |
| **Periodic patrol** | `proactive` | Hides the `consult_advisor` tool; the runtime automatically asks for a review on `agent/pre-step` every `reviewEverySteps` steps (default 10), `compact` by default on fresh installs, fail-open on errors so the main loop is never blocked |

An optional extra backstop is available in every strategy: the **turn-end review (initial reply may already be visible)**
(`finalReview`, off by default). Enable it when you want a deterministic review even if the main
model never requests advice. When a turn is about to close (`agent/turn-stopping`), the
runtime deterministically requests one advisor review of the work — corresponding to upstream
MiniMax Code 0.8.5's `createFinalReviewHook`. If there is advice, the advice goes back to the main model so it can
follow up or rewrite its reply; if the advisor finds nothing that must be fixed (`NO_CONCERNS`), it stays silent.
Checkpoint Review leaves this off so it stays on-demand like MiniMax Code's normal mode.

> **Boundary & host-iteration note (when Turn-End Review is enabled)**: Because DSH's `agent/turn-stopping` fires after the initial
> reply is already committed, the initial draft remains in the session transcript (the turn-end review
> runs **after the first reply is shown** — it is a post-delivery re-check, not a pre-delivery gate).
> On the client, the plugin claims its `<advisor-review>` notice as a collapsible "Advisor review" row
> and marks the closing reply with an "Advisor review attached · main model responded" tail indicator
> (without deleting host messages or overriding the user's Chat `foldedReplies` setting). The tail
> **no longer claims** "Revised after advisor review" — a later reply does not prove the main model
> revised anything per the advice. When the advisor produced no advice this turn (failure / timeout /
> not confirmed), the row is rendered **separately** as "Advisor gave no advice this turn" with the
> failure kind: there is no advice to quote or ignore, so neither action is offered. A failed or
> incomplete review shows one card only; the turn-end tail is omitted because the notice already
> shows the reason. Incomplete reviews use plain labels for trimmed history, omitted images and other
> gaps; machine codes appear only under expanded technical details. A warning alone never counts as advice.
> Because DSH continues to iterate rapidly and `turn-stopping` or client slot
> semantics may change, re-run `node evaluation/probe-final-review.mjs` and verify the UI after host
> upgrades.

### Controlled multi-batch tool review

Multi-batch evidence review is scoped to the active `tool` channel only. Set `multiBatchEnabled=true` to allow the planner to split required evidence when the single-payload budget cannot fit it; `maxBatchesPerReview` limits evidence batches to 1–16 (default `6`) and `maxChunkRetries` limits retries per failed evidence batch to 0–3 (default `1`). A synthesis call follows the evidence batches, so the plan preview reports both logical calls and worst-case physical dispatches, including configured fallback routes.

A feasible multi-batch plan always requires one whole-plan confirmation, even when `confirmBeforeSend=false`. The preview binds the exact batch payloads and boundaries, `planVersion`, planned call/retry/worst-case dispatch limits, image/truncation flags, and the route/scope guard; changed content, batch boundaries, count, route or relevant settings invalidate the approval. Decline, no answer, timeout or a missing confirmation surface produces a visible terminal result and zero dispatches. Ordinary single-payload tool calls retain the configured silent/confirmed behavior. Automatic turn-end and proactive reviews never inherit this switch: they remain single-payload and use their existing clipping/coverage reporting. If a batch fails or synthesis is truncated, coverage remains partial and the baseline does not advance.

## Core features

- **Bounded conversation context + tool arguments (trimmed & compactable)**: rebuilds user messages, assistant text, tool call arguments and results, non-offloaded image blocks, and the 10 task-relevant runtime notices (`schedule`, `webhook`, `tool-jobs`, `team-message`, `agent-teams`, `subagent-settled`, `agent-message`, `goal`, `tool-goal`, `user-question-reply`, excluding host time/memory/catalog snapshots and `outcome=failed` notices), with the transcript portion bounded by the `maxConversationBytes` transcript byte budget and per-message limits; `compact` compresses early read-only output while keeping argument summaries.
- **Optional turn-end review (initial reply may already be visible)** (upstream 0.8.5 counterpart, off by default): when enabled, the runtime requests one advisor review at turn close and hands any advice back to the main model so it follows up or rewrites its reply; silent on `NO_CONCERNS`, with a per-turn cap that prevents feedback loops.
- **Coverage watermarks and strategy epoch**: a coverage baseline only advances when the advisor **actually returns successfully** (one watermark each for the tool channel and the turn-end review); failures, timeouts and unconfirmed sends never advance it, otherwise unreviewed work would be recorded as "the advisor saw it". Switching strategy mid-flight increments `strategyEpoch`, which voids in-flight dispatches with zero delivery — but **already spent call quota is not refunded**.
- **One shared system prompt for every consultation**: tool consultations (review and breakthrough), the mid-turn review and the turn-end review all send the same byte-identical system prompt; the note after the transcript names the kind for this call, and the review kinds stay silence-first and only report what must change or be checked now. Keeping the system prompt fixed lets the provider prefix cache carry over between manual and automatic consultations.
- **A frozen transcript prefix (`src/transcript-seal.js`)**: the transcript already sent to the advisor is kept verbatim per session and only newer messages are appended, so consecutive consultations share one prompt prefix and the provider's prompt cache can hit. Everything that changes per call (review phase, trimmed and omitted counts, consultation kind, focus, brevity hint) is written after the transcript, and the tool channel uses one fixed system prompt for both the review and the breakthrough kind. A frozen prefix leaves a tenth of the transcript budget free for appends. The oldest frozen parts are dropped in half-budget steps only when required evidence no longer fits, the model window is exceeded, or the budget shrinks; user messages stay in place and the first one is never dropped. Optional history that does not fit is omitted without changing the prefix. A host rewrite of already-frozen history resets the prefix. On the chat-completions path the gateway matches the cache at message boundaries, and a second user message right after a user message never hits. Consecutive transcript chunks are therefore separated by a short identical assistant turn; the chunk texts and that turn stay verbatim from one call to the next.
- **Reviews are not user words**: advice handed back to the main model is wrapped in `<advisor-review>` tags and says plainly that it came from the runtime, not the user.
- **Unified outbound pipeline (`src/outbound.js`)**: applies path/email/long-number redaction and high-confidence credential handling to both text and tool arguments (`secretPolicy: 'mask' | 'block'`); `focus` hard-rejects on high-confidence credentials; optional per-send confirmation preview for ordinary channels and mandatory whole-pack confirmation for independent audit.
- **No self-consultation**: automatically skipped when the main and advisor models are exactly the same.
- **Connectivity test**: the settings "Test response" button and `/advisor test` share a real route probe.
- **Reads the host model catalog**: `/advisor models` lists the providers and models this host currently supports (read engine-side through `ctx.llm` — the same data the desktop picker uses).
- **Cross-vendor multimodal fallback**: if the advisor route rejects images as unsupported or corrupt, the payload is downgraded to text and retried once. The route is remembered for this process, so later requests omit images before dispatch.
- **Image limits during review**: the advisor follows the host's recorded image offload decisions. If an image count or byte budget error arrives for the selected route, the request retries once after removing the stated number of oldest images. The review then marks those images as not reviewed.
- **Lightweight runtime stats**: the settings "Runtime stats" card and `/advisor status` show call counts, success/failure, average latency and cumulative tokens (metadata only, no message text).
- **Decision log**: every call's metadata is written to `$DSH_HOME/consult-advisor/decisions.jsonl` — timestamp, session, channel, **the writing plugin's version** (older records group as `unknown`), outcome, latency, tokens (total plus the uncached input, cache read, cache write and output buckets) and the first 12 hex digits of the advice's SHA-256. **Neither the advice text nor any conversation content is written**; the file rotates by size and keeps 3 files by default, and the log can be switched off in the settings.
- **Adoption inference**: what the main model does after delivery decides whether the advice counted — a mutating action records `write`, a follow-up/rewrite after a turn-end review records `rewrite`, and a turn that ends without either records `none`.
- **Budget gate (single-process scope)**: per-session and per-day caps on advisor calls and tokens (0 = unlimited); **actually dispatched failures count toward call caps and known tokens, while pre-dispatch early exits do not**; crossing a cap stops sending, the daily cap survives restarts, reservations align with request timeouts and renew while streaming, and the status panel says when sending stopped. Note: budget and concurrency guarantees are **single-process only**; multi-process/multi-client shared caps are not implemented.
- **Effectiveness report**: `npm run report` summarizes the NO_CONCERNS rate, delivery rate (using dispatched calls as denominator and deducting `delivery=failed`), p50/p90 latency, tokens per delivered advice (aligned numerator and denominator), adoption rate and a per-channel breakdown, with the turn-end review increment called out separately. It also breaks decisions down **by version × channel** (decision count, actually dispatched count, tokens, latency samples, p99 for reference only — an empty channel shows zero samples, never a 0% failure rate) and lists `coverage.status`, `partialReasons`, input/output truncation causes and host pruning separately. The necessary-evidence missing rate only uses samples whose denominator is known, greater than zero and whose counts are complete, so "necessary evidence all present but the output was exhausted" is separable from "only background was compressed".
- **Visible failures**: every failure collapses into a decidable kind (rate-limited / 5xx / timeout / route unavailable / unparsable output / truncated output / cancelled / unknown), and each one says "no advice was given this turn" — an unrecognised failure is never silent. Failure rows are rendered **separately** on the client, with the quote / ignore actions and the "attached / revised after advisor review" wording disabled.
- **Failure notices: first one visible, same-cause repeats merged**: within one task, the same failure kind produces exactly one visible notice; repeats are merged into a count (diagnostics record `*-failure-notice-merged`). The cooldown clears on a new task, a different failure kind, or any successful advisor call.
- **No re-asking after the user declines**: once the user explicitly picks "do not send" (or types instead of choosing) on the confirmation card, the automatic channels (periodic patrol, turn-end review) stop asking for **that task** and never re-prompt the same request across channels. A new human message is a new task and restores them. An unanswered card (`no_answer`) or a host without a confirmation surface (`no_answerer`) is not a user decision.
- **Patrol request timeout**: one periodic patrol request is bounded to 120s (`proactiveTimeoutMs`, patchable); a timeout is classified as `timeout` and fails open, never blocking the main loop.
- **Fallback route**: with `fallbackRoute` set, a rate-limited / 5xx / unavailable main route is retried once on that route (4xx except 429, statusless generic errors, timeouts, unparsable output and cancellation never fall back; observable routes never fall back, so the single-dispatch contract holds; in silent mode the retry sends the full redacted payload automatically without prompting).
- **Review row actions**: the review row can quote the advice into the composer or ignore it; "ignore" writes the user's explicit verdict to the decision log (metadata only) and takes precedence over inference in the report.
- **Privacy tiers and image gates**: `privacyTier=summary` sends only user and assistant text turns; in `full` tier images pass a master switch, a count cap and a per-image size cap.
- **Truncation visibility**: per-message, tool-arg, anchor-budget, whole-message and edited-payload clipping are all declared in the payload or the result instead of silently cutting the tail.
- **Zero-dependency modular frontend**: sources under `client-src/` are assembled into a single `client.js` by a dependency-free script.

## DSH Go (phone)

This plugin works with [DSH Go](https://github.com/ccch1mneyyy/dsh-Go), the third-party phone app for DSH. The adaptation has two layers:

| Surface | What it takes | Where it shows |
|---|---|---|
| **Native tool card** | `{"dsh-go/view": …}` in the tool's `output.presentationMeta` (`src/dsh-go/card.js`) | **Every host**: the advisor's written review renders as a card in the dsh-go app; other hosts keep the generic tool row |
| **Capsule → model picker** | the `dshGo` manifest in `package.json` plus the `ctx.dshGo` host half (`src/dsh-go/host.js`) | **Hosts with the dsh-go bridge**: the "Advisor" capsule in the composer opens a single-screen view with **advisor toggle, turn-end review toggle, segmented reasoning effort, and drill-down single-column provider/model lists**; full settings and stats live in Official Web → Settings → Advisor |
| **Advisor model picker** | the same, plus the host model catalog (`src/dsh-go/model-catalog.js`) | Same hosts: lists the provider / model **this host actually supports**; picking one writes the global config and enables it |

Notes:

- `ctx.dshGo` only exists on hosts with the bridge, so it is mounted with `ctx.inject(['dshGo'], …)` and **not** in the plugin's top-level `inject` — otherwise the plugin fails to start on hosts without the bridge.
- **The native config form on the phone now renders real pickers**: `route` / `Strategy` / `Scope` / `Reasoning effort` are built as **union-of-consts** in the `Config` schema, so dsh-go renders them as dropdown selectors rather than free-text inputs. Model options come from `ctx.llm.listProviders()` / `listModels()` at runtime (rebuilt in place when the host catalog updates), and deprecated previously saved values remain valid so loading never fails.
- Changing the provider in the panel also **corrects the model** (a model that is not in the new provider's catalog falls back to that provider's first model), so no mismatched route is ever written.
- The panel carries **aggregate numbers only**, never message text. The advisor's advice itself already enters the conversation as the tool result, so the tool card may show it.
- The panel has no "main model credits" row: the rate lives in the profile's `creditMultiplier`, which the host does not expose and the plugin has not wired up yet — better one row fewer than a fabricated zero.
- `/advisor models` lists what the host supports on any host, not just dsh-go.
- Installing on the phone's local engine: run `dsh plugin --profile web add /absolute/path/to/plugin` in the app's terminal; on a remote host, run it on that host.
- Verify with `node sdk/plugin-kit/bin/check.mjs . --load` (the dsh-go SDK lives in that repository and is not published to npm).


## Data and privacy

The advisor model receives your conversation content (redacted by default). Configure it according to how much you trust that model service:

| Config | Default | Effect |
|---|---|---|
| `redactBeforeSend` | `true` | Redact paths, emails, and long numbers before sending |
| `secretPolicy` | `mask` | Mask high-confidence credentials; `block` rejects the whole send |
| `confirmBeforeSend` | `false` written by the install patch (code default is `true`) | When `true`, every send requires your confirmation preview. Fresh installs ship silent via the patch for ordinary channels (including automatic full-payload retries on configured fallback routes), with an explicit status notice and toggle in Settings; **explicit independent audit (`/advisor audit`) always requires a whole-pack confirmation preview regardless of `confirmBeforeSend`**; check your actual profile after upgrades |
| `maxConversationBytes` | `120000` (default; fits the model window for `tool`, `audit` & `finalReview`) | With this key omitted and a model window from `resolveModelInfo` / catalog / `modelContextWindow`, `tool`, explicit `audit`, and `finalReview` requests use the remaining token capacity. An explicit setting, including `120000`, sets the ceiling. Unknown windows and `proactive` use `120000`. System policy, notes, slots and images are counted separately. |

See [SECURITY.md](.github/SECURITY.md) for details.

## Configuration reference

| Field | UI writable | Description |
|---|---|---|
| `enabled` | Yes | Global switch; remembers the last advisor model when off |
| `provider` / `model` | Yes | Advisor route, required when enabled; no implicit fallback |
| `reasoningEffort` | Yes | Advisor reasoning effort; empty uses the adapter default |
| `strategy` | Yes | `minimax` / `breakthrough` / `proactive` |
| `reviewEverySteps` | Yes | Patrol interval for `proactive`, default `10` (1–100) |
| `finalReview` | Yes | Optional extra turn-end review (initial reply may already be visible), default `false`. Enable it to opt in; Checkpoint Review stays on-demand by default (upstream 0.8.5 counterpart when enabled) |
| `finalReviewInterimMode` | Native form (DSH Go) / patch | Handling of progress-only turns: `skip` (default) or `review` (uses interim rubric); not yet exposed in Web Settings |
| `finalReviewProactiveFallback` | Native form (DSH Go) / patch | Early-stop backstop for `proactive`, default `true`: review once at turn close when the turn ended before reaching the patrol interval and no patrol covered it this turn; not yet exposed in Web Settings |
| `scope` / `mainModels` | Yes | `all` or `selected` (only listed main models) |
| `decisionLogEnabled` | Yes | Decision log switch, default `true` (metadata only, never text) |
| `privacyTier` | Yes | `full` sends bounded conversation context (tool results/args plus the 10 task-relevant runtime notice kinds, excluding host system snapshots and failure notices); `summary` sends only user/assistant text turns (tool results, tool args and runtime notices never leave the machine); invalid values fail closed to `summary` |
| `outboundImagesEnabled` / `maxOutboundImages` / `maxOutboundImageBytes` | Yes | Image gate: master switch, count cap (`0` = unlimited) and per-image byte cap (metadata is whitelist-filtered; raw image data itself is forwarded as-is without OCR) |
| `redactBeforeSend` / `secretPolicy` | Yes | Redaction switch and credential policy (`mask` or `block`; invalid values fail closed to `block`) |
| `fallbackRoute` | Yes | `provider/model` retried once when the main route is rate-limited, 5xx or unavailable; empty disables fallback |
| `budgetMaxCallsPerSession` / `budgetMaxCallsPerDay` | Yes | Per-session / per-day advisor call caps, `0` = unlimited (single-process scope; actually dispatched failures count) |
| `pilotPreset` | No (patch) | Pilot preset; empty means no filtering |
| `maxConversationBytes` | No (patch) | Transcript byte budget. Default `120000`. When omitted with a verified window, `tool`, `audit` and `finalReview` use the remaining token capacity. An explicit value sets the ceiling. `proactive` and unknown windows use `120000`. |
| `maxOutputTokens` | No (patch) | Output token cap. Default `4096`. Thinking models reserve `8192–16384`; `audit` uses `8192`. `maxResponseBytes` defaults to `32768`. |
| `maxEvents` | No (patch) | Local event window limit. Default `20000`. |
| `maxFocusCodePoints` | No (patch) | `focus` Unicode code-point cap. Default `2048`, clamped to `256–8192`. Over-limit requests are rejected with exact counts and excess. **Privacy note**: `focus` is still sent under `privacyTier=summary`. Avoid raising this cap in strict minimization setups. |
| `contextMode` / `reviewProfile` | No (patch) | `full` / `compact`; `general` / `security`. **Actual source**: the install patch omits `contextMode`; tool channel and turn-end review use `args.context` → an explicitly configured `contextMode` → `compact` under the `breakthrough` strategy → otherwise `full`; the periodic patrol uses `compact` unless `contextMode` is set explicitly |
| `confirmBeforeSend` | Yes | Per-send confirmation preview for ordinary single-payload channels (Settings displays an explicit silent-send & fallback-retry notice when off). **Actual source**: the code default is `true`, the install patch (`cordis.patch.yml`) writes `false`; once the user explicitly declines, automatic channels stop asking for that task. **Tool multi-batch plans always require one whole-plan confirmation even when this is `false`**; the preview covers every evidence batch, the synthesis call, retry/fallback limits and worst-case physical dispatch count. Automatic turn-end/proactive review never inherits tool batching and remains single-payload. **Explicit independent audit (`/advisor audit`) always requires whole-pack confirmation regardless of this setting** |
| `routeContract` / `routeTransport` / `routeSandbox` | No (patch) | Single-dispatch contract, CLI transport pinning, sandbox toggle |
| `decisionLogPath` / `decisionLogMaxBytes` / `decisionLogMaxFiles` | No (patch) | Log path and rotation thresholds |
| `budgetMaxTokensPerSession` / `budgetMaxTokensPerDay` | No (patch) | Per-session / per-day advisor token caps, `0` = unlimited (single-process scope; known tokens from dispatched failures count) |
| `auditPolicy` / `auditDepth` / `auditTemplate` / `auditFamilyPolicy` / `auditTimeoutMs` / `auditMarkTtlMs` | No (patch, no Settings UI) | Explicit independent audit channel settings (`off`\|`explicit`, fixed `blind`/`general`, lineage policy, 100s timeout, 30 min mark TTL); see [Explicit independent audit](#explicit-independent-audit-advisor-audit) |

`maxOutputTokens` follows the advisor model and reasoning effort when it is not pinned. The model sets the ceiling. The effort sets the allowance. An old saved limit of `2048` output tokens, together with its paired `6000` input cap, is ignored at startup so this automatic budget applies. The old saved context limits of 120,000 bytes and 2,000 events are also ignored. Other explicit values remain fixed.

## Contributing

Long-term usability needs more than one maintainer; contributions are welcome:

- **Report bugs / request features**: open an [issue](https://github.com/raj601822-debug/dsh-consult-advisor/issues). Please discuss new features in an issue first to avoid wasted work.
- **Pick up a task**: [CONTRIBUTING.md](.github/CONTRIBUTING.md) lists good starting points (documentation translation, evaluation samples, provider adapters, UI polish, regression coverage).
- **Roadmap**: [docs/ROADMAP.md](docs/ROADMAP.md) lists what is next and what is explicitly out of scope; PRs are welcome there.
- **Open a PR**: see the hard constraints and checklist in [CONTRIBUTING.md](.github/CONTRIBUTING.md); run `npm run check && npm test` locally.
- **Security issues**: do not open a public issue; report privately via [SECURITY.md](.github/SECURITY.md).
- **Code of conduct**: [CODE_OF_CONDUCT.md](.github/CODE_OF_CONDUCT.md).

Release flow: push a `vX.Y.Z` tag → CI validates and publishes to npm → a GitHub Release is generated automatically → the Discover index is rebuilt. Maintainer details are in [docs/PUBLISHING.md](docs/PUBLISHING.md) ([中文](docs/PUBLISHING.zh.md)).

## Development

> Run `npm install` before running the full test suite: `index.js` imports `@deepseek-ai/schemastery` (declared in both `dependencies` and `peerDependencies`), so test files importing `index.js` cannot load without installed dependencies.

```bash
npm install         # install dependencies (including @deepseek-ai/schemastery; required for full tests)
npm test            # offline unit tests
npm run check       # client bundle sync check + syntax checks
npm run build:client
```

## License

[MIT](LICENSE)

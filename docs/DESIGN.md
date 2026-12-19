# Advisor review: design notes and evolution record

[English](DESIGN.md) · [简体中文](DESIGN.zh.md)

## 2026-12-07 v0.3.0 evolution: from basic alignment to complete context and engineering convergence

After the three-entry hot updates and three collaboration strategies (`minimax` / `breakthrough` / `proactive`), this round converged on context quality, performance, security consistency, and observability:

1. **Tool call arguments passed through (removing the core context blind spot)**
   - `buildConversation()` previously used `tool/call` only to build a `callId -> name` map, so the advisor saw tool output but not the file paths, command flags, or search terms the main model passed in.
   - Normalized `tool/call` arguments (`MAX_TOOL_ARGS_BYTES = 2000`, empty `{}` omitted as noise) are now paired with the matching `tool/result` and rendered as `Args: ...`. Even if the tool output is empty, a record is kept when arguments are non-empty.
   - `compactConversation()` still keeps argument summaries (up to 400 bytes) when compressing early large read-only output.
2. **Shared outbound pipeline (`src/outbound.js`)**
   - `src/tool.js` and `src/proactive.js` each maintained their own "read snapshot → compact → credential check → redact → trim → render" logic.
   - The logic is now unified in `src/outbound.js`, so both paths apply exactly the same `secretPolicy` (`block`/`mask`) and `redactBeforeSend` (`scrubText` + `maskSecrets`) to `message.content` and `message.args`.
3. **Fixed four O(N²) UTF-8 byte truncations**
   - `src/redaction.js` (`cutToBytes` / `cutToBytesKeepingEnds`), `src/conversation.js` (`clip`), and `src/advisor-protocol.js` (`clipToBytes`) used a per-character `slice(0, -1)` + recompute `Buffer.byteLength` loop, taking about 1.67 seconds for a single 100 KB message.
   - They now use one `Buffer.from(text, 'utf8')` plus at most 3 bytes of UTF-8 continuation alignment, dropping below 1 ms without cutting Chinese or 4-byte emoji.
4. **Chinese verdict classification and false-positive protection**
   - `ON_TRACK_PATTERNS` / `INSUFFICIENT_PATTERNS` in `src/advisor-protocol.js` now cover common Chinese phrasing and add contrast-risk protection (e.g. "overall normal, but there is a concurrency race" still classifies as `issues_found`).
5. **Lightweight runtime stats (command + UI)**
   - `src/runtime.js` aggregates metadata by `sessionId` and globally (capped at 500 sessions to avoid leakage); `tool.js` and `proactive.js` record automatically.
   - `src/probe.js` registers the read-only `GET /plugins/consult-advisor/stats` endpoint (same-origin/CSRF check), the settings "Runtime stats" card fetches and refreshes on demand, and `/advisor status` shows the same session stats.
6. **Zero-dependency modular frontend (`client-src/` + `scripts/build-client.mjs`)**
  - The original 1500-line single `client.js` was split into focused source modules (`i18n` / `styles` / `catalog` / `browser` / `settings-section` / `model-menu` / `review-row` / `entry`), assembled deterministically into `client.js` by a dependency-free build script and verified byte-for-byte against the sources in `npm run check` and unit tests.

---

## Early fix retrospective: why "installed and restarted, but advisor is nowhere to be found"

1. **`pilotPreset: 'standard'` blocked other presets**: now empty (no preset filtering).
2. **Two of three entry points were missing and `/advisor` failed silently**: `commands` is now in `inject`, and the `client.js` settings section and model menu entries were added.
3. **No writable live config**: `Config` is now exported with 23 `.volatile()` fields (`enabled`, `route`, `provider`, `model`, `reasoningEffort`, `strategy`, `reviewEverySteps`, `scope`, `finalReview`, `finalReviewInterimMode`, `finalReviewProactiveFallback`, `mainModels`, `decisionLogEnabled`, `privacyTier`, `outboundImagesEnabled`, `maxOutboundImages`, `maxOutboundImageBytes`, `redactBeforeSend`, `secretPolicy`, `confirmBeforeSend`, `fallbackRoute`, `budgetMaxCallsPerSession`, `budgetMaxCallsPerDay`), editable immediately without restart.

---

## Design baseline and cross-project borrowing

This plugin uses [MiniMax Code advisor mode](https://code.minimax.io/docs/code/agents/advisor) as its behavioral baseline and selectively incorporates mature interactions from other systems:

| Source | Borrowed idea | Implementation here | Status |
|---|---|---|---|
| MiniMax Code (incl. v3.1.22) | Three-entry hot updates, full conversation forwarding, three-part prose review, `proactive` periodic patrol | `index.js` / `client.js` / `src/policy.js` / `src/proactive.js` | Implemented |
| MiniMax Code 0.8.5 (now fully open source) | Turn-end review (initial reply may already be visible; counterpart of `createFinalReviewHook`), the dedicated review prompt family (silence-first + `NO_CONCERNS`), and the `<advisor-review>` tag | `src/final-review.js` / `src/review.js` / `src/policy.js` (`silent-review` mode) | Implemented |
| Claude Code Advisor | In-session `/advisor` management, system prompt at tail to protect prefix cache, user-side brevity hint | `src/advisor-command.js` / `order: 10300` / `advisorBrevityHint` | Implemented |
| OpenHands Critic | Improvement hints when the advisor's self-rated completeness falls below a threshold | `src/refinement.js` | **Experimental, frozen (off by default)** |
| aider architect/editor | Separate reasoning and editing models | Not adopted (different responsibility boundary) | Explicitly rejected |

> About `src/refinement.js`: since the default advisor system policy does not ask the model to output a completeness score, the module is kept off by default as an experiment. Do not expand or enable it until a long-term real evaluation set proves net benefit from automatic follow-ups.

---

## Module layout

| Module | Responsibility |
|---|---|
| `index.js` | Activation; registers tool/command/prompt/patrol/probe routes and cleans up listeners |
| `client-src/*` + `scripts/build-client.mjs` | 8 browser-side source modules (text/styles/catalog/model browser/settings section/model menu/review row/entry) and the dependency-free bundler |
| `client.js` | Generated artifact: DSH browser-side lazy-CJS bundle (never edit by hand; edit `client-src/` then run `npm run build:client`) |
| `src/config.js` / `src/live.js` | Config normalization, volatile ref reading, preset/native top-level/main-model whitelist/self-consultation checks |
| `src/conversation.js` | Event stream → conversation context (including `tool/call` arguments), `compact` compression, and window trimming |
| `src/outbound.js` | Shared snapshot reading, redaction/credential rejection, privacy tiers, image gates, trimming, and rendering across channels |
| `src/transcript-seal.js` | Per-session frozen transcript prefix: verbatim reuse of what was already sent, half-budget eviction steps, pinned user messages, and stale detection after host rewrites |
| `src/policy.js` | Fixed system prompts: one shared prompt carrying the review, breakthrough and silent-review kinds, the audit prompt, security emphasis, consultation kind notes, and brevity hints |
| `src/tool.js` / `src/stuck-detector.js` | `consult_advisor` tool entrypoint, staged `phase`/`focus` contract, and multi-signal stuck detector |
| `src/proactive.js` | `agent/pre-step` periodic patrol engine and `plugin:consult-advisor` notice construction |
| `src/delivery.js` | Tool semantic classification (`mutating`/`readonly`/`async`/`unknown`), 3-way turn classification (`final`/`answer`/`interim`), false-claim guard, and explicit artifact mutation check for follow-up re-arming |
| `src/review.js` | The stage notes of the review prompt family (proactive / final / answer / follow-up), `NO_CONCERNS` outcome parsing, the `<advisor-review>` tag, and incremental-correction advice-text construction |
| `src/final-review.js` | The `agent/turn-stopping` turn-end review engine (initial reply may already be visible; DSH landing point of upstream `createFinalReviewHook`) and its loop guards |
| `src/audit.js` | The explicit independent audit channel: registration, turn-close divergence, mandatory whole-pack confirmation, delivery to the main model, disposition collection, and visible terminal rows |
| `src/audit-protocol.js` | The `audit-v1` output contract, strict parsing, and main-model disposition receipt validation (empty reason & out-of-pack ref checks) |
| `src/evidence-pack.js` | Deterministic selection of the audit evidence pack by source (first/last human messages + this turn's tool results), pack version, and visible omission counts |
| `src/dispatch.js` | The shared single dispatch: confirmation card, version re-check before sending, reservation renewal, and budget reservation |
| `src/turn-guard.js` | The shared cancellation / version guard across channels (dispatch check, write check, submit check) |
| `src/probe.js` / `src/http-route.js` / `src/review-action.js` | Connectivity probe, `POST /test`, `GET /stats`, and `POST /review-action` (origin/CSRF checks and rate limiting) |
| `src/advisor-protocol.js` | Prose advice parsing (single outer fence stripping, O(1) byte truncation, Chinese/English verdict classification) |
| `src/advisor-client.js` / `src/failure.js` | Independent single-dispatch route, bounded consumption, decidable failure classification, fallback route & multimodal fallback retry |
| `src/advisor-state.js` | Per-session model override table (`/advisor provider/model`) and the audit registration state machine (mark / claim / deliver / revoke) |
| `src/advisor-command.js` | `/advisor` slash command (including `test`, `audit`, and per-session lightweight stats) |
| `src/route-observer.js` | `antigravity` single-dispatch / zero-native-tool contract observation |
| `src/consent.js` | Outbound confirmation preview and hash tamper protection |
| `src/result.js` | Tool output JSON schema and result rendering |
| `src/runtime.js` / `src/usage.js` / `src/main-usage.js` / `src/diag.js` | Concurrency control, per-turn quota, stats & usage normalization, main-model 4-bucket folding, in-flight activity tracking, and diagnostics |
| `src/insights.js` / `src/decision-log.js` / `src/adoption.js` / `src/budget.js` | Observation layer: write-whitelisted decision log, structural adoption inference, single-process budget gate, and reservation renewal |
| `src/redaction.js` | Path/email/long-number redaction, credential scanning/masking, and O(1) UTF-8 byte truncation |
| `src/refinement.js` | Experimental completeness reading and improvement hint construction (frozen, off by default) |
| `src/dsh-go/*` (5 modules) | DSH Go phone native tool card, capsule/panel host bridge, model catalog, and union choice fields |

---

## Native / Bridge(MCP) / unverifiable route support matrix

| Dimension | Native DSH | Bridge / MCP main model | Unverifiable external route |
|---|---|---|---|
| Tool call (`consult_advisor`) | Full | Supported | Depends on the main model |
| Strategy prompt injection (`order: 10300`) | Full | Not guaranteed to reach the external main model; falls back to tool description | Depends on the main model |
| Dynamic consecutive-failure reminder (`breakthrough`) | Full | DSH native tool event stream only | Depends on the main model |
| `proactive` periodic patrol | Full | DSH native `agent/pre-step` only | Depends on the main model |
| Turn-end review (`finalReview`, initial reply may already be visible) | Full | DSH native `agent/turn-stopping` only | Depends on the main model |
| Redaction, credential rejection, confirmation preview | Full | Full | Full |
| Strong single-dispatch contract on the advisor side | `antigravity` + `cli` | `antigravity` + `cli` | Requires `allow-unverified` or a confirmed single-dispatch adapter |

---

## Privacy boundary and fixed route contract

- The advisor receives **bounded conversation context** (including tool call arguments, tool results, and non-offloaded images, with the transcript portion bounded by the `maxConversationBytes` transcript byte budget and early read-only output compressed in `compact` mode). `redactBeforeSend: true` and `secretPolicy: 'mask'` are on by default; sensitive scenarios can switch to `secretPolicy: 'block'` and `confirmBeforeSend: true`. Explicit independent audit (`/advisor audit`) always enforces whole-pack confirmation preview regardless of `confirmBeforeSend`.
- Budget caps (counting actually dispatched failures and known tokens; excluding pre-dispatch early exits) and concurrency reservations are **single-process only**; multi-process/multi-client shared caps are not implemented. Reservation TTL aligns with request timeouts and renews on in-flight stream events.
- The fixed route contract for the `antigravity` route remains `routeTransport: 'cli'` + `agyOnEvent` observation; the **scope decision (2026-12-06) still applies**: no additional custom constraints for third-party adapter internal retries.

---

## Validation status

- **Offline validation**: `npm test` (630/630) and `npm run check` are green, covering three strategies, turn-end review (advice handed back / `NO_CONCERNS` silence / no work no review / per-turn cap / read-only follow-up guard / `final`·`answer`·`interim` routing), the explicit independent audit channel (`audit-v1`, including mandatory confirmation preview with omission counts, strict disposition validation, open disagreement display, and isolation semantics), ordinary strategy contract checks (staged `phase`/`focus` validation with `legacy_default` compatibility, snapshot-based coverage deduplication, write-side log allowlists, and zero-call turn denominators), dispatched-failure budget accounting and streaming reservation renewal, the dedicated review prompt family and the `<advisor-review>` tag, tool argument passing and redaction/rejection, O(1) UTF-8 boundary truncation, Chinese verdicts, multimodal fallback, connectivity probe (with pre-body rate limiting and `Retry-After`), global/session stats, in-flight activity tracking, UI interactions, separate failure rows and notice merging, `client.js` build sync, and the dsh-go native tool card, advisor capsule and panel.
- **Real-machine acceptance (passed 2026-12-07)**: see [evaluation/V3-VALIDATION.md](../evaluation/V3-VALIDATION.md) — zero-schema-rejection load self-check on `DeepSeek Harness.exe`, plus a human-confirmed per-send `antigravity/gemini-4-hydrogen-medium` single dispatch (`attempts=1`), zero native tools (`toolSteps=0`), and a canary leak check (`canaryHeld=true`).
- **Final review live validation (passed 2026-12-09)**: see [evaluation/FINAL-REVIEW-VALIDATION.md](../evaluation/FINAL-REVIEW-VALIDATION.md) — `agent/turn-stopping` really fires on a live host, the review request really goes out (`antigravity/gemini-4-neon`, 69.4s), the outcome is classified as `advice`, the `<advisor-review>` message enters the conversation, **the main model really rewrites its reply** (3 assistant messages), the turn is reviewed only once (`finalReviewStarts=1`), and there are no schema errors. The advisor's judgement caught two constraints quoted from the user and the case of file content posing as a user requirement.
  - Known boundary: DSH's `turn-stopping` fires after the reply is committed, so the user sees the first reply and then the rewritten one in the same turn.
- **Optional follow-up evaluation**: for a long-term effectiveness baseline, record `independent` / `restated` / `missed`, false positives, p90 latency, token usage, and human adoption rate on the main route using `evaluation/samples-v3.json`.
- **Context rebuild and turn-end review semantics alignment (landed 2026-12-10, 258/258 tests green)**:
  - **Runtime notices in transcript**: `buildConversation()` admits `schedule` / `tool-jobs` / `subagent-settled` / `agent-message` / `team-message` / `agent-teams` / `goal` / `tool-goal` / `webhook` / `user-question-reply` as `role: 'notice'` (`[runtime notice · <kind>]`), without counting them as human inputs (`requireOwnerSource` unchanged), grounded in 2,218 local real session logs (401,728 events).
  - **Keep key tool results uncompacted**: task board, timers, teams, todos, user-questions, background jobs, and terminal-output tools enter `COMPACT_TOOL_KEEP` so they are not truncated to 1,200-byte previews (grounded in measured payload sizes such as `task_board_get` up to 18,550 B and `job_output` up to 12,101 B).
  - **Substantive delivery vs. interim progress**: `src/delivery.js` classifies tools (`mutating` / `readonly` / `async` / `unknown`); high-confidence progress-only turns default to `skip` (`finalReviewInterimMode: 'skip'`) or can switch to `'review'` with the interim rubric without consuming review quota when skipped.
  - **Dual-anchor trimming**: `trimConversation()` reserves budget for both the first human task instruction and the latest human instruction (degrading latest-first over original task) before packing recent turns.
  - **Proactive early-stop fallback**: `finalReviewProactiveFallback` (on by default) runs one turn-end review under `proactive` when a short turn closes before reaching the patrol step interval and no patrol has covered it.
- **Final-review anti-drift and re-arming refinement (landed 2026-12-10, 267/267 tests green)**:
  - **Three-way delivery rubrics**: `classifyTurnDelivery()` now returns `final` / `answer` / `interim`; read-only turns without artifact-change claims use `REVIEW_NOTE_ANSWER` (change rubric rather than disabling the check), while zero-write replies that claim unperformed edits stay on `final` to catch false claims.
  - **Explicit-mutation follow-up re-arming**: `finalReviewMaxPerTurn` stays `2`, but follow-up reviews (`done > 0`) only re-arm when explicit artifact mutations occur after the prior review (`isExplicitArtifactMutation`: mutating tools or shell commands with explicit write/script-write markers), and append `REVIEW_NOTE_FOLLOWUP` so second reviews only inspect new changes or unresolved defects rather than read-only verification scripts.
  - **Anti-drift & incremental correction**: the silent-review kind in the shared `ADVISOR_POLICY` (still one verbatim prompt, now shared with the tool and breakthrough kinds, for prefix-cache hits) forbids citing the review itself, forbids demanding deletion of bounded judgments without direct contradiction, and separates factual contradictions from pure style (no `optional` tier). `REVIEW_NOTE_FINAL` / `REVIEW_NOTE_ANSWER` prioritize answering the user's latest human message for the turn, and `FINAL_REVIEW_PREAMBLE` switches from full rewrites to brief user-facing incremental corrections from the first review onward.
- **Effectiveness observation layer and budget gate (landed 2026-12-11, 286/286 tests green)**:
  - **Decision log** (`src/decision-log.js`): every call appends one `decision` record to `$DSH_HOME/consult-advisor/decisions.jsonl` (append-only, byte-rotated, 3 files kept by default). **Only metadata and an advice hash** are stored: timestamp, session, turn, channel (tool / proactive / finalReview), outcome, latency, tokens, and the first 12 hex digits of the advice's SHA-256 — never the advice text or any conversation content. On by default (`decisionLogEnabled`); turning it off writes nothing at all.
  - **Adoption inference** (`src/adoption.js`): adoption is judged from structural facts, not semantics — a mutating tool call after delivery records `write`; an assistant reply after a **final review** records `rewrite`; a turn that ends without either records `none`. A "next reply" on the tool channel does not count as a rewrite (it is simply that model's normal next step), otherwise the metric would be pinned at 100%. Conclusions are appended as `response` records keyed by decision id.
  - **Budget gate** (`src/budget.js`): per-session and per-day caps on calls and tokens (0 = unlimited). Crossing a cap **stops sending** rather than blocking only the next call: a session cap holds until the session ends, a daily cap holds across sessions and restarts (daily totals are counted from the decision log by local calendar day). All three channels check the gate before dispatching — the tool channel returns `unavailable` with a reason, patrol and final review skip silently.
  - **Effectiveness report** (`scripts/report.mjs`, `npm run report`): summarizes NO_CONCERNS rate, delivery rate, p50/p90 latency, tokens per delivered advice, adoption rate and a per-channel breakdown, with the final-review increment called out separately. Attribution and gaps are separated: every decision record carries the writing plugin's `pluginVersion` (older records group as `unknown`, see `src/plugin-version.js`), the report breaks down **version × channel** (decision count, actually dispatched count, tokens, latency samples, p99 for reference only; an empty channel shows zero samples, not a 0% failure rate), and lists `coverage.status`, `partialReasons`, input/output truncation causes and host pruning separately. The necessary-evidence missing rate only uses samples whose denominator is known, greater than zero and whose counts are complete, so "necessary evidence all present but the output was exhausted" stays separable from "only background was compressed".
  - **Live validation (2026-12-11)**: the final-review probe on a real host produced one `decision` plus one `response` (`rewrite`, i.e. the main model really did rewrite its reply), and `npm run report` read the same data back; re-running with a daily cap of 1 changed the probe's `finalReviewStarts` from 1 to 0, so the gate really did stop the review.

- **Failure fallback, review actions, privacy tiers and truncation visibility (landed 2026-12-12, 0.9.0, 407/407 tests green)**:
  - **Failure kinds** (`src/failure.js`): every failure collapses into eight decidable kinds (`rate_limited` / `server_error` / `timeout` / `route_unavailable` / `unparsable_output` / `truncated_output` / `cancelled` / `unknown`), each with a visible "no advice was given this turn" message. **An unrecognised failure still says so — never silence**, because a silent final-review failure used to read as "the advisor saw no problem".
  - **Fallback route** (`fallbackRoute`): retries once on a **user-configured** route, and only for rate-limit / 5xx / route-unavailable. 4xx errors (except 429), statusless generic errors, timeouts, unparsable output and cancellation never fall back; observable routes (antigravity) never fall back either, since that would bypass the single-dispatch contract. A fallback is a second outbound request (to the fallback provider) carrying the same redacted payload: it was confirmed upfront when `confirmBeforeSend: true`, whereas under `confirmBeforeSend: false` (silent mode) it retries the full redacted payload once automatically without prompting. It shares no field and no decision path with #9's `gates.fallback` (malformed output → conservative rewrite).
  - **Review row actions** (`src/review-action.js`): `POST /plugins/consult-advisor/review-action` accepts only `ignore` and writes the user's explicit verdict to the decision log as a new `kind:'ignore'` record that never overwrites the `response` record written by adoption inference; the report gives an explicit ignore precedence. The endpoint writes metadata only — no advice text ever reaches disk.
  - **Privacy tiers and image gates** (`privacyTier` / `outboundImagesEnabled` / `maxOutboundImages` / `maxOutboundImageBytes`): `summary` drops tool results, tool arguments and runtime notices **before** scanning and redaction (images too, since the promise is text-only); `full` passes images through three gates (master switch → count → per-image size), and a dropped image is simply not sent while the `[image]` placeholder stays in the text.
  - **Explicit focus limit** (`src/tool.js`): the silent `.slice(0, 500)` is gone. The limit is 2048 Unicode code points after trimming, stated in both the tool description and the parameter description; going over returns `not_applicable` + `focus_too_long` without sending, counting or echoing the text.
  - **Truncation visibility** (`src/conversation.js` / `src/outbound.js`): per-message 24KB, tool-arg 2KB and anchor-budget clipping are declared in a language-neutral payload header; `omitted` and `clipped` / `compacted` are counted against the messages **actually kept** (`compactedMessages` is a subset of `clippedMessages`), and all three diagnostic channels report them. An edited payload that gets clipped says so and reports `payloadTruncated`. An over-long response now keeps the text already collected and marks `truncated` instead of discarding it.

- **Failure display and notice merging (P0-1c, landed 2026-12-12, 552/552 tests green)**:
  - **Failure rows are rendered separately** (`client-src/review-row.js` / `i18n.js` / `styles.js`): the outcome is resolved **structured-first** — `source.outcome` → `outcome=` in the summary → text markers (`<failure kind="…">` / `[Partial review:`) → fall back to "advice". A failure row is titled "Advisor gave no advice this turn" and shows the failure kind; it renders **no** quote / ignore actions (there is no advice to quote and none for the user to verdict). An incomplete review is titled "Advisor review incomplete — no clearance". Its reasons use plain language; raw codes appear only in expanded technical details. Warnings without advice do not offer quote or ignore actions.
  - **Turn-end summary without mislabels or repeats**: for advice, the summary text is "Advisor review attached · main model responded". A failed or incomplete review gets no turn-end summary because the single review row already includes the reason. The user sees one silent incomplete notice per route and reason set; a complete success resets it. **"Revised after advisor review" is gone entirely** — a later assistant reply does not prove the main model revised anything per the advice (`data-revised` is removed in favour of `data-outcome` / `data-responded` / `data-failures`).
  - **Failure notices: first one visible, same-cause repeats merged** (`runtime.noteFailureNotice` / `clearFailureNotice`): deduplicated by task (human-input generation) plus failure kind, so one task produces exactly one visible notice per cause; repeats merge into a count and are recorded in diagnostics (`final-review:failure-notice-merged` / `proactive:failure-notice-merged`). Three resets: a new human message, a different failure kind, or any successful advisor call.
  - **No re-asking after the user declines** (`dispatch.isUserDeclined` + `runtime.noteUserDeclined` / `autoChannelDeclined`): only "do not send" (`not_selected`) and typing instead of choosing (`custom_answer`) count as a **user decision**; within that task the periodic patrol and the final review skip outright (diagnostics `proactive:declined-suppressed` / `final-review:declined-suppressed`) and the same request is never re-prompted across channels. A new human message is a new task and restores them; `no_answer` / `no_answerer` are not user decisions, and automatic channels surface the deduplicated visible failure notice instead of failing silently.
  - **Completed wording**: one patrol request is bounded to 120s (`proactiveTimeoutMs`); coverage watermarks only advance after the advisor really returns, and switching strategy mid-flight increments `strategyEpoch` to void in-flight dispatches **without refunding spent quota**; `confirmBeforeSend` defaults to `true` in code but the install patch writes `false`, and `contextMode` defaults per channel (tool / final review use `compact` under `breakthrough`, the patrol uses `compact` unless explicitly configured); the final review runs **after the first reply is shown** (host `turn-stopping` timing), and `finalReviewProactiveFallback` is the proactive early-stop backstop switch.

---

## Explicit independent audit (`audit-v1`): protocol and channel

The explicit audit is an **entry point orthogonal to the three strategies**: it is not a fourth strategy and not a seventh stage, and the fixed system prompts of `silent-review` and of the ordinary final review are unchanged.

### Command and registration

- `/advisor audit` registers **one independent review for the next human message**; `/advisor audit off|cancel|revoke|clear` cancels the registration; `/advisor audit status|show` reads the state only.
- The command **only registers**: it does not dispatch, does not change the global switch, and is not consumed by background notifications.
- Registration is refused when the advisor switch is off, when no advisor route is configured, or when `auditPolicy` is `off`. The mark expires after `auditMarkTtlMs` (default `1800000`, i.e. 30 minutes).

### Channel and ordering

The audit hook is registered **before** the ordinary turn-end review hook on `agent/turn-stopping`, and claims the turn in the **synchronous** segment (`createAuditState` in `src/advisor-state.js`). The ordinary turn-end review then yields (`final-review:yield-to-audit`); **even if the audit fails, times out, or is declined, the ordinary turn-end review does not run as a fallback**. The audit turn is closed by its own observer: `user/message` claims the mark (a new human message voids the previous turn's audit), `assistant/message` collects the per-item receipts, and `turn/end` posts the disposition report.

### Evidence pack (`src/evidence-pack.js`)

Selection is deterministic and by source only (**first and last human messages plus this turn's tool results only; restate any multi-turn context in this turn's message**):

- this turn's human request = the **last** human message; everything after it belongs to this turn;
- task anchor = the **first** human message of the session (not selected again when it is this turn's request);
- this turn's **tool results are included under `privacyTier=full` (dropped as a whole under `summary`); tool call arguments and images never leave the machine** (images are stripped with counts kept even if global image outbound is enabled);
- the main model's replies and drafts, runtime notices, earlier advisor opinions, earlier human messages and earlier tool results are excluded, and every excluded category is counted on the confirmation card, in the pack header, and in the review row.

The pack version is `ev1-<12 hex>`: a SHA-256 prefix over the selected items only. It changes when any selected item changes and **does not change when the main model rewrites its reply** (that reply is not in the pack). The pack header states what the pack is and is not and lists the excluded counts; evidence dropped by the context window after selection is listed item by item (`droppedEvidenceIds`) and surfaced on the confirmation card.

### Dispatch and protocol (`src/audit-protocol.js`)

- The dispatch is structurally zero-tool (`tools: []`); a tool call from the advisor makes the output invalid.
- The advisor must return exactly one JSON object of the `audit-v1` contract (stage `blind`): the preferred reading and the strongest competing explanation, the risks that must not be missed, the decisive gaps, what would overturn the reading, and the time window.
- **Mandatory whole-pack confirmation floor** (`src/dispatch.js` + `src/consent.js`): regardless of global `confirmBeforeSend`, an audit always previews the entire pack (including omission counts) via the confirmation card before sending; declining, timing out, or lacking a confirmation surface terminates the audit visibly with `outcome=failed` and never falls back to silent sending.
- The pack goes out through the shared outbound pipeline (redaction, credential policy, byte budget).

### Delivery and disposition

The review row is injected into the main model with the requirement of one public receipt per risk id: `[audit-disposition] <ID> accept|partial|maintain|defer | reason | refs=… | check=…`. At turn end a disposition report is posted. **A receipt with an empty reason or `refs` outside the evidence pack is rejected and stays unresolved**; missing items are shown as **not addressed** and stay unresolved. Terminal `resolved` means **"all items responded"** (not consensus); when the main model chooses `maintain` or `defer`, the collapsed row and tail explicitly surface the open disagreement count (`disagreed=N`) rather than showing only "all items responded".

### Unfinished is never endorsed

Every incomplete path closes as a terminal state and hangs a user-visible row with `outcome=failed`, whose body states that no independent opinion was obtained, the ordinary turn-end review does not run as a fallback, and it does not constitute a pass: `policy_off`, `advisor_disabled`, `out_of_scope`, `route_missing`, `not_applicable` (the advisor is the main model), `route_blocked`, `family_unverified`, `busy`, `budget_exhausted`, `blocked_content`, `declined`, `confirmation_timeout`, `not_confirmed`, `advisor_failed`, `timeout`, `cancelled`, `superseded`, `invalid_output`, `insufficient_evidence`, `unstructured_output`, `handoff_failed`, `no_evidence`, `interrupted`. When the advisor declares the evidence insufficient, or its output is not structured, the readable text is kept for the user but **not delivered to the main model**, and no risk id is produced.

### Lineage and isolation

The first version always records lineage as `unknown` (the host cannot verify model families; collapsed audit rows label "lineage unverified" in the title) and never claims that both sides formed the judgment independently. Isolation is labelled `assisted_main` (whenever the main model consulted the advisor or received a patrol review in this turn, regardless of later tool calls or rewrites) / `selected_evidence` (the pack contains tool results) / `input_isolated`. Automatic detection of `anchored_source` (when the user pastes an existing conclusion into their prompt) is not implemented in the first version.

### Decision log

The audit metadata is written through a **write-side whitelist** (`normalizeAuditMeta` in `src/decision-log.js`): the protocol, stage, isolation and family enums, non-negative counts, the partial-reason enum, the terminal reason, and the pack version (itself a hash). Neither the opinion text nor any excluded content is written to disk.

### Configuration and first-version scope

`auditPolicy` (`off`|`explicit`, default `explicit`), `auditDepth` (fixed `blind`), `auditTemplate` (fixed `general`), `auditFamilyPolicy` (`require_verified_different`|`prefer_different`, default `prefer_different`; `require_verified_different` does not send when the lineage cannot be verified locally and closes as `family_unverified`), `auditTimeoutMs` (default `100000`), `auditMarkTtlMs` (default `1800000`). **None of these is exposed in the settings page yet**: only the defaults and a profile patch take effect.

Not in the first version: the A2 verification request, cross-lineage constraints, domain templates, and automatic queueing by risk.

### Status

- Implemented on `main` — not released yet.
- The offline unit suite is 630/630 (39 in `tests/audit.test.js`) and covers the registration flow, turn-close divergence and ordinary turn-end review yielding, the deterministic evidence pack and its version (including `summary` tier, stripped images, window clipping and `agy_tool` unwrapping), the mandatory confirmation preview floor, strict `audit-v1` contract and disposition validation (rejecting empty reasons / out-of-pack refs and surfacing open disagreements), isolation semantics, host reentrant `session.append` deferral, and the core incomplete terminal rows and superseding boundaries. Real-host acceptance passed on `advisor-pilot` (`dsh-web-app`) and `advisor-arm` (`HOST_SCHEMA_ERRORS: 0`).

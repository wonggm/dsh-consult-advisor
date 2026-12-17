# Security policy

[English](SECURITY.md) · [简体中文](../docs/SECURITY.zh.md)

## Supported versions

| Version | Supported |
|---|---|
| 0.11.x | ✅ |
| 0.10.x | ✅ |
| < 0.10 | ❌ |

## Reporting a vulnerability

Do **not** report security issues in a public issue. Use GitHub's private vulnerability report: **Security** → **Report a vulnerability** on the repository page, or contact the maintainer `raj601822-debug` directly.

Please include when possible:

- the affected version and your DSH version;
- reproduction steps or a minimal config snippet;
- the potential impact (whether content that should stay local could be sent to the advisor model).

We will confirm receipt as soon as possible and credit the reporter after a fix is released, unless you prefer to remain anonymous.

## Plugin-specific security boundary

This plugin sends **conversation content** to a second model you configure (the advisor model). Treat it as an outbound data transfer when configuring:

| Mechanism | Default | Effect |
|---|---|---|
| `redactBeforeSend` | `true` | Redact paths (Windows backslash/JSON-escaped/forward-slash, UNC, POSIX user/data roots including `/data`/`/srv`/`/Volumes`/`/media`/`/storage`, `%USERPROFILE%`/`$HOME`, `smb://`, host-bearing `file://`; free-text relative paths only when prefixed with `./`/`../`/`.\`/`..\`, while structured path-like keys omit relative paths/bare filenames or keep only the extension), emails (including fullwidth `＠` and IDN/non-ASCII addresses), and long/grouped phone, ID, and bank-card numbers (turning this off never disables `secretPolicy`) |
| `secretPolicy` | `mask` | Always active across full message bodies, structured tool args (plain-data snapshots immune to `toJSON`/getter resurrection, with object keys and tool names also scanned/sanitized), and notes: scans and masks before clipping/compaction, or rejects the whole send when set to `block`. **Invalid privacy config values fail closed** (`privacyTier` → `summary`, `secretPolicy` → `block`, with validation problems recorded) |
| `confirmBeforeSend` | code default `true`, install patch writes `false` | Require your confirmation preview before every ordinary single-payload send. **A fresh install ships silent for ordinary single-payload channels** (including automatic full-payload retries on configured fallback routes). **Exception: a tool multi-batch plan always requires one whole-plan confirmation, even when this is `false`; the card enumerates all evidence batches, the synthesis call, retry/fallback bounds and worst-case physical dispatches.** Automatic turn-end/proactive review never inherits tool batching and remains single-payload. The settings page shows an explicit status notice and toggle, and you should check your actual profile after upgrades. **Explicit independent audit (`/advisor audit`) always requires a full-pack confirmation preview regardless of `confirmBeforeSend`** |
| `maxConversationBytes` | `120000` (full-window for `tool`, `audit` & `finalReview`) | Per-request **transcript byte budget**. When omitted with a verified model window, `tool`, explicit `audit`, and `finalReview` use the model's remaining token capacity. `proactive` and unknown windows use `120000`. An explicit setting sets the ceiling. This budget excludes system policy, notes, focus/extra slots, and image blocks. Session reconstruction also enforces event-count and per-message raw-scan bounds. |

The advisor model has **no tools, no read access, and no execution rights**; it only returns text advice. Before entering the main model, advisor responses strip C0 control characters (keeping `\n`/`\t`) and Unicode bidi controls, delete Markdown reference link/image definitions, strip remote/external images and dangerous link protocols, and whitelist-escape all remaining raw HTML tags and review framing-tag variants. It is still an external model service and will see the (redacted) conversation body; valid `https://` Markdown links remain clickable, so users should judge link destinations before opening them. For cross-vendor use, choose `secretPolicy` and `confirmBeforeSend` according to how much you trust that provider's data policy.

### Bounded transcript & retention semantics

- **`full`-tier scope and exclusions**: Under `privacyTier=full`, ordinary consultations send **bounded conversation context** — human messages, assistant text, tool names/args, tool results, and the 10 task-relevant runtime notice kinds (`schedule`, `webhook`, `tool-jobs`, `team-message`, `agent-teams`, `subagent-settled`, `agent-message`, `goal`, `tool-goal`, `user-question-reply`). Host snapshots and periodic system noise (`time-context`, `runtime-context`, `dsh-mnemon`, `agent-instructions`, `skill-catalog`, `repeat-tool-reminder`, etc.) are excluded.
- **Review-row retention, prior opinions, and route switching**: Review rows remain in the host session history; subsequent ordinary `full`-tier consultations include earlier advisor opinions (while `/advisor audit` evidence packs exclude prior opinions). Switching the advisor route or triggering a fallback route changes the external recipient to the new provider/model.
- **Failure notices stay local**: Failure / timeout / not-confirmed notices (`outcome=failed`, including patrol and turn-end review) stay local for user visibility, carry no conversation content in body or summary, and are explicitly excluded when rebuilding transcripts so they are never re-sent to the advisor.

### Multi-batch dispatch and confirmation

Multi-batch planning is enabled only for the active `tool` channel. A feasible plan means one or more evidence-batch dispatches followed by a synthesis dispatch; `maxBatchesPerReview` and `maxChunkRetries` bound the plan, while configured fallback routes can multiply the physical dispatch count. Because the same evidence may leave the machine more than once, a feasible plan always requires one whole-plan confirmation even when ordinary confirmation is disabled. The confirmation hash covers the single-payload body, `planVersion` (binding the inventory version and chunk byte ranges/hashes), each batch's index/count and rendered payload, planned batch/call counts, retry and worst-case physical dispatch bounds, and image/truncation flags (`images`, `imagesDropped`, `imagesMissing`, `payloadTruncated`), while the dispatch guard verifies the active route, task version, and dispatch scope; any change to those payloads, plan bounds, or scope requires a fresh confirmation.

Turn-end and proactive reviews are separate automatic channels and never inherit `multiBatchEnabled`; they remain single-payload and report clipped or partial coverage. A declined, unanswered, timed-out or unavailable confirmation surface produces a visible terminal result with zero dispatches. A single-payload tool request keeps the ordinary `confirmBeforeSend` behavior, and independent audit keeps its mandatory whole-pack confirmation.

### What confirmation and declining actually mean

- **Only an explicit choice counts as "the user declined"**: picking "do not send" on the confirmation card, or typing instead of choosing. After that, the automatic channels (periodic patrol, turn-end review) stop asking for **that task** and never re-prompt the same request across channels; a new human message is a new task and restores them.
- **An unanswered card, confirmation timeout, or a host without a confirmation surface is not a user decision** (`no_answer` / `confirmation_timeout` / `no_answerer`): automatic channels do not silently stall — both periodic patrol and turn-end review surface a deduplicated user-visible failure notice (`outcome=failed`); the independent audit channel always closes as `not_confirmed` / `timeout` and never falls back to silent sending.
- **Single-process budget & concurrency scope**: budget caps (counting every actually dispatched call including failures and known tokens; pre-dispatch early exits do not count) and concurrency reservations are enforced **per process only**; multi-process or multi-client shared caps are not implemented. The `/probe` route enforces its own synchronous in-flight guard, daily cap, and budget check.
- **Local HTTP route origin verification**: When the host exposes `requestRejection`, the host check is authoritative. The fallback verifier additionally requires a loopback peer address (`127.0.0.0/8`, `::1`, `::ffff:127.*`; write endpoints fail closed if the peer address is unavailable), requires a valid loopback `Host` header, and restricts app-scheme `Origin` values to a narrowed trusted allowlist rather than assuming every host is loopback-bound.

### The explicit independent audit channel: outbound boundary

The explicit audit (`/advisor audit`) sends a **selected evidence pack**, not the whole transcript:

| What leaves the machine | What does not |
|---|---|
| This turn's human request (the last human message) and the session's first human message as the task anchor | The main model's own replies and drafts |
| This turn's tool **results** (`privacyTier=full` only; dropped as a whole under `summary`) | Tool call **arguments**, and **images** (stripped with counts kept even if global image outbound is enabled) |
| — | Runtime notices, earlier advisor opinions, earlier human messages, earlier tool results |

The selection is deterministic and by source (**only the first and last human messages plus this turn's tool results** — restate any multi-turn context in this turn's message), and every excluded category is counted on the confirmation card, in the pack header, and in the review row. The pack version (`ev1-<12 hex>`) is a hash of the selected material, so it does not change when the main model rewrites its reply.

- **Zero tools**: the audit dispatch is structurally `tools: []`; the advisor returns one structured JSON object and nothing else.
- **Mandatory whole-pack confirmation floor**: regardless of the global `confirmBeforeSend` setting, an audit always presents a whole-pack preview (including omission counts) via the confirmation card before sending; if the user declines, times out, or the host has no confirmation surface, the audit terminates visibly with `outcome=failed` and never falls back to silent dispatch.
- **Unfinished is never endorsed, and ordinary turn-end review does not fill in**: every incomplete path — policy off, the switch off, out of scope, a missing route, the advisor being the main model, the route contract, unverified lineage, concurrency, budget, blocked content, the user declining, advisor call failure, timeout, cancellation, a contract mismatch, insufficient evidence, unstructured output, a failed hand-back, an interrupted/ended turn — closes as a terminal state and hangs a user-visible row with `outcome=failed` whose body states that **no independent opinion was obtained, the ordinary turn-end review does not run as a fallback, and it does not constitute a pass**. When the advisor declares the evidence insufficient, or its output is not structured, the readable text is kept for the user but **not delivered to the main model**.
- **Lineage and isolation are stated as they are**: the first version always reports lineage as `unknown` (the host cannot verify model families, and the collapsed row title explicitly shows "lineage unverified"), and labels the isolation as `assisted_main` (whenever the main model consulted the advisor or received a patrol review in this turn, even if it later ran more tools or rewrote its reply) / `selected_evidence` / `input_isolated`. It never claims that both sides formed the judgment independently. If the user manually edits the audit payload on the confirmation card, isolation is downgraded to `user_edited`, the pack version is recomputed as `ev1-edited-<12 hex>`, and `unverified_edited_evidence` is recorded (edited free text cannot be structurally verified against source bounds). If the user pastes an existing conclusion directly into the prompt, automatic detection of `anchored_source` is not yet implemented.

### Decision log wording

For the audit channel the decision log writes and reads through strict allowlists (dropping unknown `kind`, clamping numeric fields to bounded non-negative ranges, and deduplicating/bounding enum arrays): only **enums, counts and short hashes** are persisted — the protocol, stage, isolation and family enums, non-negative counts, partial-reason enums, terminal reason, and the evidence pack version (itself a hash). **Neither the opinion text nor any excluded content is written to disk.**

### Known & explicit non-goal boundaries

- **Image metadata whitelist & raw image forwarding (no OCR)**: Outbound image blocks pass through a strict field whitelist (`type`, `data`, `mediaType`, and `attachment.{attachmentId,bytes,mediaType}` — stripping unredacted `path`, `name`, `alt`, `exif`, `url`, etc.). **Raw image pixel/base64 data itself is forwarded as-is** to multimodal advisors by design; text embedded inside images is not OCR-scanned or redacted. When an attachment reference omits byte-size metadata and carries no inline base64 data, `maxOutboundImageBytes` (where config values `<= 0` fall back to the 1 MB default) cannot verify its size and applies best-effort rather than silently dropping the attachment.
- **Relative path boundary in free text**: To avoid corrupting ordinary prose containing slashes, free-text relative path scrubbing applies only when an explicit prefix (`./`, `../`, `.\`, `..\`) is present; bare relative-looking tokens in prose are not automatically rewritten.
- **Residual click risk on retained `https://` links**: Plain `https://` Markdown links in advisor replies remain clickable; evaluate link destinations before opening them.
- **Unquoted multi-word passwords & non-standard DSN forms**: Unquoted multi-word passphrases containing spaces (e.g., `password=word1 word2`) only match the first token under bare-value rules; LDAP DN-style DSNs (containing commas/equals in userinfo, such as `ldap://cn=admin,dc=example:pass@host`) fall outside standard RFC 3986 userinfo parsing and remain a known boundary.
- **Local HTTP read-only stats endpoint & webview origin scope**: `GET /plugins/consult-advisor/stats` serves aggregate counters only (no message or advice text) and permits fallback verification when `remoteAddress` is unavailable, whereas write endpoints (`/test`, `/review-action`) fail closed when `remoteAddress` is missing. The `vscode-webview://<id>` origin allowlist accepts any valid local webview id within the same-machine IDE trust boundary.
- **`maxFocusCodePoints` under `privacyTier=summary`**: The `focus` slot is still sent under `privacyTier=summary` (after redaction and `secretPolicy` checks). `maxFocusCodePoints` is clamped to `256–8192` (default `2048`); raising it expands the free-text channel from the main model, so keep it conservative in strict minimization profiles.
- **Short, encoded, or context-free secrets**: Passwords shorter than rule thresholds or opaque strings without credential key context are not guaranteed to trigger high-confidence `block`; secrets encoded in base64, hex, or URL-encoding are not decoded before high-confidence scanning; private IPs and long hex strings remain in the low-confidence scan channel (scan-only, not auto-masked).
- **Code variable references vs. bare config literals**: Explicit declarations and spaced receiver assignments (such as `const token = defaultAuthToken`, `this.password = incomingToken`, `local password = someVar`) are intentionally exempted to preserve normal code readability, while unspaced Shell `export`/`local`/`readonly` assignments and unspaced `.properties` keys (such as `local PASSWORD=...`, `user.password=...`) fail closed.
- **Provider retention & transport**: Governed by the external model provider you configure and outside this plugin's control.

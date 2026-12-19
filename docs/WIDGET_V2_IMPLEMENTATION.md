# Widget v2 implementation plan

Status: draft, 2026-12-20. Scope and decisions: `docs/WIDGET_V2_PLAN.md`.
Visual target: design-system `/vorschau/widget`
(https://github.com/zauberware/design-system/pull/1).

## Ground rules

- **Nothing changes for a customer until they opt in or we switch `current/`.**
  v2 ships under `versions/v2.x/` first; `current/` stays v1 until sign-off.
- **No feature switches on by itself.** Every voice feature in the widget needs
  an agent flag that is off by default and that a person turned on (see
  "Voice gating").
- Existing script tags (`Hermine.HermineChat({...})`) keep working unchanged.
- Repos: `hermine-chat` (widget), `hermine-ai-saas` (endpoints, broadcasts,
  agent settings). No change in hermine-services.

## Voice gating (checked on prod, 2026-12-20)

| Feature | Agent flag | Default | Public agents on prod with flag on | Server-side gate today |
|---|---|---|---|---|
| Voice call | `public_voice_call_enabled` | `false` | 0 of 64 | `VoiceSessionsController#find_conversation` refuses anonymous calls unless the flag is on |
| Dictation | `public_stt_enabled` | `false` | 1 of 64 (M2, Klara von talklegal.ai) | `MessagesController#generate_stt` refuses anonymous unless the flag is on |
| Read aloud | `tts_enabled` | **`true`** | **60 of 64** | `Messages::SpeechService` checks `tts_enabled` only |

Consequences:

- Call and dictation are safe: the widget shows them only when the existing
  public flag is on, and today that is 0 and 1 agents.
- Read aloud is **not** safe to tie to `tts_enabled`: v2 would suddenly offer
  read aloud (billed TTS) on 60 customer websites. Therefore:
  - new column `agents.public_tts_enabled`, boolean, default `false`, not null;
  - agent form: toggle "Vorlesen im öffentlichen Chat und Widget" next to the
    existing audio settings, with a cost note like the image-detection hint;
  - the widget shows the speaker only when `public_tts_enabled` is on;
  - `Messages::SpeechService` additionally requires `public_tts_enabled` for an
    anonymous caller (user nil). **Side effect:** the public chatbot page
    (`/c/:account/:slug`) loses read aloud for those 60 agents until someone
    turns the new flag on. Decide before WP2: either accept that (consistent,
    nobody pays for something they did not choose) or set
    `public_tts_enabled = true` in the migration for agents whose public page
    already shows it, and gate only the widget.
- M2 (dictation on) gets the dictation button in the widget once they move to
  v2. Tell them before their switch.

## Host page constraints (checked on frankenberg.de, 2026-12-20)

The widget runs inside pages we do not control. frankenberg.de sends a strict
Content-Security-Policy, and other municipal sites will too. What it allows
decides several design points:

| Policy on frankenberg.de | Consequence for v2 |
|---|---|
| `script-src-elem` and `connect-src` allow exactly `https://cdn.zauberware.com/hermine-chat/current/esm/index.js` | One file, no code splitting, no lazy `import()`. A pinned `versions/v2.0.0/` URL is **blocked** there, so a pilot by script tag needs the city to change its CSP first. |
| `font-src 'self' data:` | Fonts inlined as `data:` URIs (Onest and Plus Jakarta Sans variable woff2 are 60 KB together), system font stack as fallback. |
| `img-src` allows `app.hermine.ai` and `data:` only | All icons and the hermine wordmark as inline SVG; agent image through the proxy URL (SaaS #1402). |
| no `media-src`, so `default-src 'self'` applies | `<audio src=...>` from our host is blocked. Read aloud fetches the audio (`connect-src` allows app.hermine.ai) and plays it through the Web Audio API. The TTS audio URL must not redirect to the object storage (`rails_blob_url` does today): return the proxy URL. |
| `style-src 'self' 'unsafe-inline'` | Fine there; to be safe on stricter hosts, attach styles as constructed stylesheets (`adoptedStyleSheets`), not `<style>` tags. |
| `connect-src` allows `wss:` and `sentry.zauberware.com` | ActionCable and Sentry keep working. |
| no `Permissions-Policy` header | Microphone is available there. Other hosts may deny it: dictation and call hide with a short explanation when `getUserMedia` is refused. |

Other findings on the same page:

- The root font size is 15px. Tailwind's `rem` values would shrink the whole
  widget by 6 % there and differ per host. The widget theme uses `px` (spacing
  scale, text sizes, radii), never `rem`.
- Tailwind 4 relies on `@property` (documented). Rules inside a shadow root do
  not register properties, so shadows, rings and transforms may lose their
  defaults. To prove in the scaffold (WP3); the fallback is to set the initial
  values on `:host`.
- v1's bundle is 725 KB. Budget for v2: not larger, measured in CI.

Verified in SaaS and not a change: CORS is open for every route
(`rack_cors.rb`, `origins '*'`), ActionCable origin checks are off in
production, and the privacy endpoints exist (`GET
/chat/conversations/:id/export`, `DELETE /chat/conversations/:id`, `POST
/chat/conversations/:id/rerun`, header `X-Conversation-Token`).

## Work packages

### WP1, SaaS: widget payload and agent settings (hermine-ai-saas)

- `Chat::ConversationsController#show`: add `voice: { call, dictation,
  readAloud }` from the three public flags, `agentName`, `agentImageUrl` (proxy
  URL, already done in #1402), `welcomeMessage`, `subtitle`.
- Migration `public_tts_enabled` (see above), form toggle, locale texts de/en,
  `Agents::DuplicateService` and API v3 serializer/contract fields.
- `generate_tts` / `tts_status`: `audio_url` as proxy URL instead of
  `rails_blob_url` (host CSPs block the redirect to the object storage).
- Tests: controller spec for the payload (each flag on/off), service spec for
  the anonymous TTS gate, request spec for the proxy audio URL, form view spec
  for the toggle and cost note.

### WP2, SaaS: progress events (hermine-ai-saas)

- `Api::V1::BuildingBlockRequestsController#log` already receives every tool
  step live from hermine-services (`tool_call`, then `tool_result` with the
  same `tool_run_id`). There, for conversations of public agents, also
  `ChatbotChannel.broadcast_to conversation, { type: 'step', id:
  tool_run_id, state:, label: }`.
- v1 ignores the new event (it reads `result` and `is_finished` only; check
  with a test before the SaaS release, since v1 and v2 share the channel).
- `Chatbot::PublicStepLabel`: maps tool names to fixed de/en labels
  (knowledge base, web search, web page, register, thinking, fallback). Never
  sends tool names, arguments, URLs, results.
- Tests: label mapping (unknown tool falls back), broadcast payload contains
  only `type id state label`, nothing for internal conversations.

### WP3, widget scaffold (hermine-chat, branch `v2`)

- React 19, Tailwind 4, library build to **one** file `dist/esm/index.js`
  (same entry name as v1, no chunks, see host constraints). Theme in `px`.
- Shadow DOM mount: one host element, styles attached as constructed
  stylesheets. Fonts (Onest, Plus Jakarta Sans, variable woff2) inlined as
  `data:` URIs; `@font-face` registered on the document once (a font face
  declared only inside a shadow root is not loaded).
- Spike first (half a day): Tailwind 4 in a shadow root (`@property`
  defaults), Radix portals inside the shadow root, bundle size. If the spike
  fails on Tailwind 4, fall back to plain CSS with the tokens.
- Copy from design-system: `@hermine/ui` parts in use (button, avatar,
  dropdown-menu, alert-dialog, tooltip), `@hermine/chat` parts (ChatThread,
  MessageBubble, MessageActions, SuggestionPills, StreamingText,
  TypingIndicator, ToolCallTrace, TraceStepRow, SourceChips, SendGlyph),
  tokens CSS. Radix portals must target the shadow root, not `document.body`.
- Public API: `HermineChat(settings)` with v1 keys; mapping of old colour keys
  to the action colour; unknown keys logged once.
- Tests: Vitest + Testing Library for the settings mapping and mount; a
  Playwright smoke test against a static host page that styles bare
  `textarea`, `button`, `img` aggressively, sets a 15px root font size and
  sends frankenberg.de's CSP (regression for the CSS leak, the blocked image
  and the constraints above). A second check loads the real frankenberg.de
  with the request for `current/esm/index.js` answered by the local v2 build
  (Playwright route), which tests v2 under the real CSP without touching
  production.

### WP4, widget surface (hermine-chat)

Port of the preview, wired to the v1 transport (REST + ActionCable):
button and tooltip, teaser, splash with prompts and AI notice, header (agent,
call, new chat, full screen, close), thread, composer with stop, consent with
TTL, privacy menu (copy id, export, delete via the existing endpoints and the
conversation ownership token), feedback, regenerate, retry, error and limit
messages, de/en (the design-system labels are German only, the English set
is new), downloads, link to the full chat page, attribution "Bereitgestellt
von hermine", `theme` light/dark/auto, Sentry as in v1. Every v1 setting key
is either honoured, mapped or listed as ignored in the README.
Tests: component tests per state, Playwright flow (consent, ask, stream, menu,
delete) against a mocked backend.

### WP5, widget progress and sources (hermine-chat)

Consume WP2 `step` events into a trace part, collapse when text starts,
source chips from the answer's links. Tests with recorded event sequences.

### WP6, widget voice (hermine-chat)

Only what `voice` in the payload allows: dictation (`generate_stt`), read aloud
(`generate_tts`, `tts_status`), call (`voice_session`, WebRTC connect,
mute, hang up, "no free line" on 503). Microphone permission on first use.
Tests: hidden when flags are off (the important one), happy path with mocked
endpoints.

### WP7, accessibility (hermine-chat)

Keyboard path, focus trap and return, live region for streaming and steps,
labels, reduced motion, contrast check of the action colour (fall back to a
darker shade when the customer colour fails AA on white). axe in Playwright.

### WP8, CDN and rollout

1. CDN: `Cache-Control: max-age=300` for `hermine-chat/current/`, long cache
   for `versions/` (needs whoever runs cdn.zauberware.com).
2. Fix or remove the failing npm publish step in `release.yml`.
3. Release `v2.0.0-beta.N` to `versions/` only; test on the design-system
   host page, on our own sites and on frankenberg.de through the Playwright
   route check from WP3.
4. Pilot on a customer page: only where the site's CSP allows the versioned
   URL. frankenberg.de does not; either the city adds the URL to its CSP for
   the pilot, or the pilot runs on another customer and Frankenberg moves with
   `current/`.
5. Switch `current/` to v2 after the pilot; announce to customers beforehand
   (new look, colours reduced to the action colour); rollback = copy v1.0.23
   back to `current/`. With the 5 minute cache from step 1 a rollback reaches
   visitors quickly.

### WP9, SaaS: embed configurator (hermine-ai-saas)

The agent's "Chatbot einbetten" configurator (`Agent#embed_default_settings`,
`widget_configurator_controller.js`, API v3 `agents/widgets`) offers the ~40
colour options of v1. After the switch: action colour, theme, position,
teaser, texts, as in the design-system preview. Stored old values stay and are
mapped by the widget. Can ship after WP8.

## Order, pull requests and estimate

```
WP8.1 (CDN cache) ── first, independent
WP1 ──┬─> WP4 ─> WP6
WP3 ──┘    │
WP2 ──────> WP5
WP4..WP6 ─> WP7 ─> WP8.3-5 ─> WP9
```

| Package | Repo | Pull requests | Rough estimate |
|---|---|---|---|
| WP1 payload, `public_tts_enabled`, proxy audio URL | saas | 2 (payload; flag and form) | 8 h |
| WP2 step events | saas | 1 | 6 h |
| WP3 spike and scaffold | chat | 2 (spike result; scaffold with host-page tests) | 16 h |
| WP4 surface | chat | 4 (launcher, teaser, window; thread and composer; consent and privacy menu; feedback, errors, languages) | 28 h |
| WP5 progress and sources | chat | 1 | 6 h |
| WP6 voice | chat | 2 (dictation and read aloud; call) | 16 h |
| WP7 accessibility | chat | 1 | 8 h |
| WP8 CDN, release, rollout | chat, infra | 1 plus manual steps | 6 h |
| WP9 configurator | saas | 1 | 8 h |

About 100 hours in total. Every package above 8 hours becomes subtasks along
its pull requests. The v2 work lives on a long-running `v2` branch in
hermine-chat with small PRs into it; `main` stays releasable for v1 fixes.

## Proof

| Requirement | Check |
|---|---|
| Existing script tags keep working | Vitest: every v1 setting key honoured, mapped or ignored without error |
| Host page cannot break the widget | Playwright on the hostile host page (styles, 15px root, CSP) |
| Works under frankenberg.de's CSP | Playwright route check on the real page: no CSP violation in the console, image and fonts shown |
| No voice feature appears unasked | Widget tests: all three hidden when the flags are off; SaaS specs: anonymous call, dictation and read aloud refused when off |
| Visitors never see tool details | SaaS spec: broadcast holds only `type id state label`; widget test with recorded events |
| Privacy functions as in v1 | Playwright flow: consent with TTL, copy id, export, delete |
| Accessible | axe in Playwright, keyboard path test, contrast check of the action colour |
| No surprise for customers | `current/` unchanged until sign-off; rollback rehearsed once on staging CDN path |

## Risks

- Tailwind 4 in a shadow root (see spike). Fallback is known.
- Bundle size with React 19, Radix and a markdown renderer in one file.
- The switch of `current/` changes the look on every customer page at once and
  cannot be staged per customer under strict CSPs. Mitigation: announcement,
  short cache, rehearsed rollback.
- `public_tts_enabled` touches a paid feature on public pages (decision 1).

## Open decisions

1. Read aloud gate: new flag for widget and public page, or widget only (see
   "Voice gating"). Recommendation: widget only, nothing changes for existing
   public pages.
2. Pilot: ask Frankenberg to allow the versioned URL in their CSP, or pilot
   elsewhere and move Frankenberg with `current/`. Recommendation: pilot on a
   page of ours plus the route check on frankenberg.de, no CSP change needed.
3. Build tool: keep Rollup (as v1) or Vite library mode. Recommendation: Vite,
   single-file output, Vitest comes with it.
4. Who sets the CDN cache header on cdn.zauberware.com.
5. Teamwork: one parent task with a subtask per package, estimates as above.

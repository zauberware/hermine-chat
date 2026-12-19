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

## Work packages

### WP1, SaaS: widget payload and agent settings (hermine-ai-saas)

- `Chat::ConversationsController#show`: add `voice: { call, dictation,
  readAloud }` from the three public flags, `agentName`, `agentImageUrl` (proxy
  URL, already done in #1402), `welcomeMessage`, `subtitle`.
- Migration `public_tts_enabled` (see above), form toggle, locale texts de/en,
  `Agents::DuplicateService` and API v3 serializer/contract fields.
- Tests: controller spec for the payload (each flag on/off), service spec for
  the anonymous TTS gate, form view spec for the toggle and cost note.

### WP2, SaaS: progress events (hermine-ai-saas)

- Where the building block request log is updated with a tool step, also
  `ChatbotChannel.broadcast_to conversation, { type: 'step', id:, state:,
  label: }` for conversations of public agents.
- `Chatbot::PublicStepLabel`: maps tool names to fixed de/en labels
  (knowledge base, web search, web page, register, thinking, fallback). Never
  sends tool names, arguments, URLs, results.
- Tests: label mapping (unknown tool falls back), broadcast payload contains
  only `type id state label`, nothing for internal conversations.

### WP3, widget scaffold (hermine-chat, branch `v2`)

- React 19, Tailwind 4, Vite or Rollup library build to `dist/esm/index.js`
  (same entry name as v1).
- Shadow DOM mount: one host element, styles and fonts (Onest, Plus Jakarta
  Sans, woff2) injected into the shadow root; `@font-face` registered on the
  document once (fonts do not load from inside a shadow root otherwise).
- Copy from design-system: `@hermine/ui` parts in use (button, avatar,
  dropdown-menu, alert-dialog, tooltip), `@hermine/chat` parts (ChatThread,
  MessageBubble, MessageActions, SuggestionPills, StreamingText,
  TypingIndicator, ToolCallTrace, TraceStepRow, SourceChips, SendGlyph),
  tokens CSS. Radix portals must target the shadow root, not `document.body`.
- Public API: `HermineChat(settings)` with v1 keys; mapping of old colour keys
  to the action colour; unknown keys logged once.
- Tests: Vitest + Testing Library for the settings mapping and mount; a
  Playwright smoke test against a static host page that styles bare
  `textarea`, `button`, `img` aggressively (regression for the frankenberg.de
  CSS leak).

### WP4, widget surface (hermine-chat)

Port of the preview, wired to the v1 transport (REST + ActionCable):
button and tooltip, teaser, splash with prompts and AI notice, header (agent,
call, new chat, full screen, close), thread, composer with stop, consent with
TTL, privacy menu (copy id, export, delete via the existing endpoints and the
conversation ownership token), feedback, regenerate, retry, error and limit
messages, de/en, downloads, attribution "Bereitgestellt von hermine".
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
3. Release `v2.0.0-beta.N` to `versions/` only; test page in the
   design-system host page and our own sites.
4. Pilot: one municipality pins `versions/v2.0.0/` in its script tag after we
   told them what changes (Frankenberg is the obvious candidate).
5. Switch `current/` to v2 after the pilot; announce to customers beforehand;
   rollback = copy v1.0.23 back to `current/`.

## Order and dependencies

```
WP1 ──┬─> WP4 ─> WP6
WP3 ──┘    │
WP2 ──────> WP5
WP4..WP6 ─> WP7 ─> WP8
```

WP1, WP2 and WP3 can start in parallel. WP8 step 1 should happen first anyway,
it also helps v1 fixes reach visitors.

## Open decisions

1. Read aloud gate: new flag for widget and public page, or widget only (see
   "Voice gating").
2. Build tool for the widget: keep Rollup (as v1) or move to Vite library mode.
3. Who owns the CDN cache header change.

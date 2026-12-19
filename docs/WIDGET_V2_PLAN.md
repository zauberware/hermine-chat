# Widget v2 plan

Status: draft for review, 2026-12-20.

## Goal

Bring the embeddable chat widget onto the new hermine design: shadcn basis and
design tokens as in Desk, the Office add-ins, Capture and hermine-website. The
target look already exists as Tobias' widget preview in hermine-design-system
(`apps/docs/app/(vorschau)/vorschau/widget`, decisions D20, D21 and the widget
section of `DECISIONS.md`). This plan moves that preview into a shippable
widget, keeps every feature the current widget has, and adds what is missing.

Customers keep their identity through three things only (D20): image mark,
name, action colour. Existing script tags keep working without changes.

## Current state (v1.0.23)

- React 18, CSS modules, rendered straight into the host page's DOM. Host
  styles leak in (frankenberg.de: textarea margin, inset shadow, fixed height).
- About 40 colour options per embed.
- Streaming over ActionCable (`ChatbotChannel`) carries only the answer text
  (`result`, `is_finished`). The widget never learns that a search or a page
  read is running.
- `current/` on the CDN has no `Cache-Control` header, so browsers keep an old
  build for a long time after a release.

## Target architecture

- React 19, Tailwind 4, shadcn components copied from `@hermine/ui` and
  `@hermine/chat` (copy, do not install, D21). `ChatThread`, `MessageActions`,
  `PromptBar` parts, `ToolCallTrace` / `TraceStepRow`, `SourceChips`,
  `StreamingText`, `TypingIndicator`.
- Rendered inside a Shadow DOM root. Tokens, fonts (Onest, Plus Jakarta Sans)
  and styles ship inside the bundle, nothing from the host page applies.
- Public API unchanged: `Hermine.HermineChat({...})` with the current keys.
  Old colour keys map to the action colour where it is unambiguous
  (`buttonBackgroundColor`, `messageBackgroundColor`, `chatTitleColor`), the
  rest is ignored with a console note.
- Same backend endpoints as today (`/c/:account/:slug/new`,
  `/chat/conversations/...`, `ChatbotChannel`), plus the additions below.

## Feature list

### Kept from the current widget

| Feature | Note |
|---|---|
| Floating button, tooltip, agent image as button | image served via proxy URL (SaaS #1402) |
| Teaser bubble | new look |
| Splash with example prompts | as in the preview |
| Full screen, reset / new conversation | |
| Privacy consent before the first message, with TTL | `privacyDisclaimerTtlHours` |
| Privacy menu: copy chat id, download my data (Art. 15), delete chat (Art. 17) | the preview only has the note text |
| Feedback per answer (thumbs, dialog) | the preview only has copy / read aloud |
| Error state with retry, rerun of an answer | |
| Conversation kept across reloads, optional list of past chats | `withConversationManagement` |
| German and English, placeholders per language | |
| File downloads from answers | |
| Markdown answers | streamdown, as in the shell |

### New

| Feature | Note |
|---|---|
| Progress in the background | see "Progress events" |
| Stop button while answering | |
| Sources as chips | `SourceChips` |
| Voice | see "Voice" |
| Imprint and privacy policy links | new embed keys `imprintUrl`, `privacyPolicyUrl`; default to the hermine pages |
| AI notice (EU AI Act Art. 50) | always visible, short: answers come from an AI and can be wrong |
| Hand-off to a person | optional per agent: link, phone number, later Desk hand-off |
| Clear messages for limits and outages | instead of a generic error |
| Attribution in the footer | the usual pattern: small text link "Bereitgestellt von hermine" / "Powered by hermine" with the wordmark, linking to hermine.ai (new tab, `rel="noopener"`). Replaces the preview's "mit" plus the lone owl mark, which reads like an emoji. |
| Accessibility, BITV 2.0 / WCAG 2.1 AA | keyboard, focus trap in the dialog, live region for streaming, contrast check for customer colours |

### Not carried over

- The ~40 single colours and per-customer CSS (D20).

## Progress events (SaaS)

`ChatbotChannel` gets an additional event while a turn runs:

```json
{ "type": "step", "id": "<step id>", "state": "running|done", "label": "Durchsucht die Wissensdatenbank" }
```

- Labels are fixed, user-friendly texts per tool category (knowledge base,
  web page, web search, register, answer writing), German and English.
- Public bots never receive tool names, arguments, URLs or raw results.
- Source: the tool steps SaaS already receives from hermine-services for the
  web chat (building block request log).
- The widget shows the steps as a trace with a progress icon and collapses it
  when the answer starts streaming.

## Voice

SaaS already has the pieces per agent:

| Agent setting | Endpoint | Widget |
|---|---|---|
| `public_stt_enabled` | `generate_stt` (public when the agent allows it) | dictation button in the composer |
| `tts_enabled`, `tts_voice` | `generate_tts`, `tts_status` | speaker under each answer |
| `public_voice_call_enabled` | `voice_session`, `voice_session/:id/connect` (WebRTC via the hermine-services voice worker) | call button, full-window call view |

The widget reads these flags from the conversation endpoint and shows only what
the agent allows. Microphone access is requested on first use only.

## Phases

0. **Alignment with Tobias.** Confirm the preview as the target; confirm the
   colour-key mapping; confirm who provides imprint and privacy policy (city as
   controller, hermine as processor).
1. **Scaffold.** React 19, Tailwind 4, Shadow DOM mount, tokens and fonts,
   copied components, unchanged public API, build to `dist/esm`.
2. **Surface.** Button, teaser, splash, header, `ChatThread`, composer, privacy
   consent and menu, feedback, reset, errors, languages, downloads, links,
   AI notice. Wired to the existing endpoints and ActionCable.
3. **Progress events.** SaaS broadcast with fixed labels, widget trace, stop
   button, source chips.
4. **Voice.** Dictation, read aloud, voice call.
5. **Accessibility pass.** Keyboard, screen reader, contrast with customer
   colours.
6. **Rollout.** CDN `Cache-Control` for `current/` first (short max-age). Then
   `versions/v2.0.0`, test page and frankenberg.de pinned to v2 by script tag,
   then switch `current/`. Rollback: `current/` back to v1.0.23.

## Open questions

- Imprint and privacy policy: links from the embed, from the agent settings in
  SaaS, or both?
- Hand-off to a person: which channel first (link, phone, Desk)?
- Should signed-in internal use get the detailed tool trace, or the same
  simplified steps as public bots?
- npm publish fails since 1.0.22 (`E404`); fix or drop the npm step.

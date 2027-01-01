# Hermine-Chat

Hermine-Chat is a react package to integrate a hermine.ai-based chat component on any website.
Come and create and account on [hermine.ai](https://hermine.ai) to get started. Build custom GPTs and profit from the knowhow of talented data engineers, software-developers and product owners.

## Integration

It doesn't matter if it's hosted via a bundled javascript environment or plain javascript.

### Integration via npm

To install the package run:

```bash
npm install --save @zauberware/hermine-chat
```

Setup the Chat component by doing this:

```javascript
import HermineChat from "@zauberware/hermine-chat";
HermineChat({
  accountId: "<your-account-id>",
  agentSlug: "<your-agent-slug>",
  // your settings going in here
});
```

### Integration via CDN

Put both script tags at the end of the page, right before the closing `</body>` tag:

```html
    <script
      type="module"
      src="https://cdn.zauberware.com/hermine-chat/current/esm/index.js"
      crossorigin="anonymous"
    ></script>
    <script type="module">
      window.HermineChat({
        accountId: "<your-account-id>",
        agentSlug: "<your-agent-slug>",
        // your settings going in here
      });
    </script>
  </body>
</html>
```

Do not load the widget in the `<head>` if your page uses an import map (`<script type="importmap">`), as Rails apps with importmap-rails do. Older browsers ignore an import map that comes after the first module, and the JavaScript of your page then fails there with `Failed to resolve module specifier`. This also applies to loading the widget with `import()`. If the widget has to stay in the `<head>`, put it after the import map.

#### Versions

This README describes version 2, which `current` serves. The options marked as new have no effect in version 1. The README of version 1 is on [`main`](https://github.com/zauberware/hermine-chat/tree/main).

The example above always fetches the most recent version (`current`). Be aware that there might be some breaking changes. To use a specific version number, load the widget from this address instead:

```html
<script
  type="module"
  src="https://cdn.zauberware.com/hermine-chat/versions/v<VERSION_NUMBER>/esm/index.js"
  crossorigin="anonymous"
></script>
```

### Content Security Policy

If your page has a Content Security Policy, allow `https://app.hermine.ai` and `wss://app.hermine.ai` in `connect-src`, and `https://app.hermine.ai` in `img-src`. Without `wss://app.hermine.ai` the answers still come, but in large pieces every 10 seconds.

### Voice

Visitors only see what the agent allows. Nothing is recorded or played before they click.

If the agent allows public voice input, visitors can dictate their message. The browser asks for the microphone when they click on it for the first time. When they end the recording, it is sent to hermine.ai to be turned into text. The text goes into the message field, the visitor sends it. Your page needs HTTPS, and if it sends a `Permissions-Policy`, that has to allow `microphone=(self)`. Where a browser cannot record, the button is missing.

If the agent allows read aloud in the widget, visitors can listen to an answer. This needs no `media-src` in your Content Security Policy, the audio is loaded from `https://app.hermine.ai` through `connect-src`.

If the agent allows public voice calls, visitors can talk to the assistant. The button is at the top of the chat once they have agreed to the privacy notice. A call needs HTTPS and the microphone too, with the same `Permissions-Policy`, but no change of your Content Security Policy. It ends when the visitor closes the chat or leaves the page. What was said is in the chat afterwards.

If your page is shown in an `<iframe>`, that element needs `allow="microphone"` for dictation and calls. If the page around it sends a `Permissions-Policy` too, that has to name the origin of your page, for example `microphone=(self "https://www.customer.example")`. Chrome and Edge tell the widget when a page forbids the microphone: the buttons are missing then, and a line in the browser console says why.

### What is loaded and stored, and when

| When | What happens |
| --- | --- |
| Your page opens | The browser loads the widget from `cdn.zauberware.com`. With `teaserEnabled` or `floatingButtonIcon: "image"`, or without an [action color](#colors), it also loads the name, the texts and the picture of the agent and the color and logo of your account from hermine.ai. No chat is created for that. |
| The visitor opens the chat | The name, the texts, the picture and the privacy notice of the agent are loaded, if they are not there yet. |
| The visitor agrees to the privacy notice | Only now hermine.ai creates a chat, which holds the IP address of the visitor, and the widget opens a live connection (WebSocket) for the answers. A chat from an earlier visit is loaded instead of creating one. |
| The visitor closes the chat or withdraws the consent | The live connection ends. The chat stays on hermine.ai until the visitor deletes it or its storage time there is over. |
| The visitor starts a new conversation | A new chat takes the place of the last one, which the widget then forgets. If the last one has messages, the widget asks first and offers to delete it on hermine.ai. With `privacyActionsEnabled: false` it asks without that offer. If another tab has already started the next chat, the widget goes on with that one. |
| The visitor deletes the chat | hermine.ai deletes it, and the widget removes its entry. As long as the consent is valid, a new chat is created at once, as after the consent. |

If there is no privacy notice, there is nothing to agree to, and the chat is created when the visitor opens the chat window. hermine.ai sends a default notice for agents without one of their own.

The widget itself sets no cookies. It stores this in the browser of the visitor, for your website only:

| Entry | Content |
| --- | --- |
| `hermine_chat_conversation:<accountId>/<agentSlug>` in `localStorage` | The id of the last chat with this agent and the token that proves it belongs to the visitor. Without them, the visitor could not go on with the chat, download or delete it. |
| `hermine_chat_consent:<accountId>/<agentSlug>` in `localStorage` | When the visitor has agreed to the privacy notice of this agent, and its text. Removed when the visitor withdraws the consent in the menu below the message field, together with the consent of version 1 (`hermine_chat_privacy_accepted`). |
| `hermine_teaser_dismissed` in `sessionStorage` | That the visitor has closed the teaser or opened the chat while it was there, until the tab is closed. |

Version 1 keeps its chats under `hermine_conversation_ids` and `hermine_conversation_tokens`, for all agents together. Version 2 goes on with them, and only changes these entries when a visitor deletes such a chat. Until then, the id and the token of a chat from version 1 stay there, also after a new conversation or a withdrawal.

### Error reporting

The widget reports its own errors to `sentry.zauberware.com`, so that we can fix them. If your page has a Content Security Policy, allow this host in `connect-src`. A report contains the error, the version of the widget, the address of the page without its query string and the browser. Sentry also stores the IP address the report comes from. Errors of your page, sessions and performance data are not recorded, and a Sentry of your own is not affected.

If you installed the widget via npm, only failed requests to hermine.ai and conversations that could not be loaded are reported.

## Configuration Options

`accountId` and `agentSlug` are required. All settings of version 1 are still allowed, you do not have to change your page. An empty value counts as not set, and so does a text that is blank or no string.

Call `HermineChat()` once per page. While the widget is there, every further call is ignored, with a warning in the browser console.

The first call returns a function that removes the widget and ends an open chat, a call and a recording. What an ignored call returns does nothing. After that you can call `HermineChat()` again, the chat is still there.

```javascript
const removeChat = HermineChat({ accountId: "<your-account-id>", agentSlug: "<your-agent-slug>" });
// later
removeChat();
```

| Option | Description | Type | Example |
| --- | --- | --- | --- |
| `accountId` | Required. Your account id, generated by hermine.ai. | `uuid` | `11111111-2222-3333-4444-555555555555` |
| `agentSlug` | Required. The slug of your agent, generated by hermine.ai. | `slug` | `hermine-gpt` |
| `target` | Address of the hermine.ai application, by default `https://app.hermine.ai`. | `url` | `https://app.hermine.ai` |
| `chatTitle` | Title of the chat window and name of the chat button. Without it, the window has the name of the agent. | `string` | `Hermine-Chat` |
| `chatSubTitle` | Line below the title, by default the description of the agent. | `string` | `We are here to help` |
| `chatDescription` | Second line of the teaser if there is no `teaserSubText`. | `string` | `Ask us anything` |
| `textInputPlaceholder` | Placeholder of the message field. | `string` | `Your question` |
| `location` | Where the chat button sits at the right edge, by default `bottom`. On phones `center` is `bottom`. | `'top' \| 'center' \| 'bottom'` | `top` |
| `spacingTop` | Space to the top of the screen (with location `top`), or below the middle (with location `center`). By default 24px, with `center` 0, in version 1 always 0. | `number \| css size` | `10 \| '10px' \| '10%'` |
| `spacingBottom` | Space to the bottom of the screen (with location `bottom`). By default 24px, in version 1 it was 0. | `number \| css size` | `10 \| '10px' \| '10%'` |
| `spacingRight` | Space to the right of the screen, by default 24px, in version 1 it was 0. On phones all three are 10px. | `number \| css size` | `10 \| '10px' \| '10%'` |
| `floatingButtonIcon` | Icon of the chat button, by default `chat`, in version 1 it was `robot`. `image` shows the picture of the agent, or the `chat` icon if there is none. | `'robot' \| 'chat' \| 'logo' \| 'image'` | `image` |
| `floatingButtonWidth` | Width of the chat button, by default 56px, in version 1 it was 70px. | `number \| string` | `70 \| '70px' \| '5rem'` |
| `floatingButtonHeight` | Height of the chat button, by default 56px, in version 1 it was 70px. | `number \| string` | `70 \| '70px' \| '5rem'` |
| `floatingButtonTooltipText` | Tooltip of the chat button. | `string` | `Chat with us` |
| `floatingButtonTooltipShowOnMobile` | `false` hides the tooltip on touch devices. | `boolean` | `false` |
| `withConversationManagement` | Makes the title a link to the chat page on hermine.ai. The page starts a conversation of its own, the one in the widget stays there. | `boolean` | `true` |
| `fullScreenEnabled` | `false` removes the button for the full screen. On screens below 768px the chat always fills it. | `boolean` | `false` |
| `theme` | New in version 2. `dark` for dark pages, `auto` follows the system of the visitor. By default `light`. | `'light' \| 'dark' \| 'auto'` | `auto` |
| `language` | New in version 2. Language of the widget, by default `auto`: German in a German browser, otherwise English. Also applies to the default privacy notice, the progress steps and calls. The welcome message and the example questions are texts of the agent and stay as they are. | `'de' \| 'en' \| 'auto'` | `de` |
| `shadow` | Shadow of the chat button and window, by default `large`. | `'none' \| 'small' \| 'large'` | `small` |
| `privacyDisclaimerTtlHours` | Hours until visitors are asked for their consent again. `0` asks every time the chat is opened, without a value once is enough. The text is the privacy notice of the agent. Visitors are also asked again when this text changes, and once after the switch from version 1, which did not store what the consent was for. | `number` | `24` |
| `privacyActionsEnabled` | `false` hides copying the chat id, the data export and the deletion in the menu below the message field. The privacy notice and the withdrawal of the consent stay there. The default notice mentions these actions, so write one of your own for the agent then. | `boolean` | `false` |
| `teaserEnabled` | Shows a teaser next to the chat button, until a visitor closes it or opens the chat. Not on phones. | `boolean` | `true` |
| `teaserText` | First line of the teaser, by default the `chatTitle`. | `string` | `Do you have a question?` |
| `teaserSubText` | Second line of the teaser. | `string` | `We answer right away` |

### Colors

Version 2 has one color of yours, the action color for buttons, links and focus. Everything else comes from the hermine design. These settings of version 1 set it, the first one with a valid value that is not transparent, white or nearly white wins. Without one it is the main color of your account on hermine.ai, which the widget loads with your page, so the button changes its color when it is there. Without that one too, it is the wine red `#a01f53`, in version 1 it was the gray `#6B7280`. A value such as `var(--brand)` is read once, when the widget starts.

The widget keeps texts readable (4.5:1, WCAG 2.1 AA). A light action color stays as it is on buttons, with dark text on it, but links and small icons on a light surface get a darker shade. A color that neither white nor dark text can be read on, for example `#ff0000`, gets a little darker on buttons too.

| Option | Description | Type | Example |
| --- | --- | --- | --- |
| `buttonBackgroundColor` | 1. choice for the action color, in version 1 the color of the send button. | `css color` | `rgb(15, 15, 15) \| 'red' \| '#e20'` |
| `floatingButtonBackgroundColor` | 2. choice for the action color, in version 1 the color of the chat button. | `css color` | `rgb(15, 15, 15) \| 'red' \| '#e20'` |
| `messageBackgroundColor` | 3. choice for the action color, in version 1 the color of the visitor's messages. | `css color` | `rgb(15, 15, 15) \| 'red' \| '#e20'` |
| `chatTitleColor` | 4. choice for the action color, in version 1 the color of the title. | `css color` | `rgb(15, 15, 15) \| 'red' \| '#e20'` |

### Without effect in version 2

The widget names the ones you use in the browser console. You can remove them.

- Set by the design: `aiMessageBackgroundColor`, `aiMessageTextColor`, `chatBackgroundColor`, `chatSubTitleColor`, `floatingButtonBorderColor`, `fontFamily`, `messageColor`, `teaserBackgroundColor`, `teaserBorderColor`, `teaserTextColor`
- Follow from the action color: `buttonColor`, `floatingButtonIconColor`, `messageTextColor`
- Had no effect in version 1 either: `chatDescriptionColor`, `useCustomLogo`

### Your page and the widget

The widget lives in a shadow root. The CSS and the selectors of your page do not reach into it, and it does not change your page. You can still hide it with `display` or `visibility` on `#hermine-chat-container`. If your page does that or takes the element away while the chat is open, the chat closes after a moment, and a call or a recording ends. It lies on layer 9999, a `z-index` on that element has no effect.

On small screens and in full screen the chat covers your page, and the Tab key stays in it until the visitor closes it, for example with Escape. What your page shows on a higher layer meanwhile, such as a cookie banner, can be reached with the pointer, and with the keyboard after closing the chat.

It needs Chrome 111, Safari 16.4, Firefox 128 or newer. In older browsers it may look different or not appear at all, your page is not affected.

## FAQ

### Is there a way to open the chatwindow from outside?

Yes, in two ways:

- Give an element of your page the class `hermine-chat-opener`, and a click on it opens the chat window. With `hermine-chat-toggler`, a click also closes it. It does not matter when the element is added to the page.
- Add the query parameter `?hermine_chat_open=true` to a link, and the chat window opens with the page, for example `https://hermine.ai/agents?hermine_chat_open=true`. The widget removes the parameter from the address again, everything else in the address and in `history.state` stays.

### How to change the picture of the chat?

The header of the chat shows the logo of your account. Without a logo it shows the picture of the agent, as does the button with `floatingButtonIcon: "image"`. Change the logo in the settings of your account in hermine.ai, the picture at the agent.

## Development

This branch is version 2, still under construction. Version 1 is on `main` and is what `current` on the CDN serves.

You need Node 24 (see `.nvmrc`).

```bash
npm ci
npm run dev           # local page with the widget, settings in index.html
npm run typecheck
npm test              # unit tests
npm run build         # dist/esm/index.js, one file, and the types
npm run test:browser  # the built file in Chromium, Firefox and WebKit
```

The browser tests need the browsers of Playwright (`npx playwright install --with-deps`). Without installing them, after `npm run build`:

```bash
docker run --rm --init --ipc=host --ulimit core=0 -v "$PWD":/widget -w /widget \
  mcr.microsoft.com/playwright:v1.66.1-noble npx playwright test
```

One more test tries the build on a real page that embeds the widget, under the content security policy the page really has. It is skipped without an address:

```bash
npm run build
REAL_PAGE=https://www.customer.example/ npx playwright test -g "real page" --project chromium
```

With Docker, add `-e REAL_PAGE` to the command further up and the same options at its end, or the page is loaded in all three browsers. The test answers the address of `current` with the local file. Only GET requests to the page's own host leave it, and what that host redirects to. The widget reaches neither hermine.ai nor Sentry. A screenshot of the page is in `test-results/`. Give the final address, the test stops when it is redirected to another host. The page is a live website: every run loads it twice, with and without the widget, so run it a few times at most and never in a CI. What the page's policy refuses without the widget too is printed and does not count.

Read [docs/shadow-dom.md](docs/shadow-dom.md) before you add styles, menus or dialogs.

## Release

Every tag starts `.github/workflows/release.yml`. The tag has to name the version in `package.json`, or the workflow stops before it publishes anything.

| Tag | `versions/<tag>/` on the CDN | `current` on the CDN | npm | GitHub |
|---|---|---|---|---|
| `v2.1.0-beta.0`, any prerelease | yes | untouched | `beta` | prerelease |
| `v2.1.0` | yes | **replaced, on the pages of all customers** | `latest` | release |

npm trusts this workflow ([trusted publishing](https://docs.npmjs.com/trusted-publishers)), so there is no token. The settings of the package on npmjs.com name the repository and `release.yml`: a renamed file cannot publish. If only the `npm` job fails, run that job again. It touches neither the CDN nor the release.

Version 2 needs a hermine.ai that has `GET /chat/agent`. The platform goes live first, without it the chat does not open.

The widget reports its errors under the version in `package.json`. Raise it without creating a tag:

```bash
npm version patch --no-git-tag-version
```

Version 1 is released from `main`, the README there says how.

// Prints what each part adds to a single minified file, raw and with gzip.
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "vite";

// Not a file, the plugin below answers for it.
const entry = resolve("entry.js");

const reactRoot = `import { createRoot } from "react-dom/client"; keep(createRoot);`;
const radix = `${reactRoot} import * as ui from "/src/ui.tsx"; keep(ui);`;
const styles = `${radix} import { createWidgetStyles } from "/src/widgetStyles.ts"; keep(createWidgetStyles);`;
const spike = `import { mountSpike } from "/src/index.tsx"; keep(mountSpike);`;
const transport = `${spike} import { createConsumer } from "@rails/actioncable"; keep(createConsumer);`;
const markdown = `${transport}
  import Markdown from "react-markdown"; import remarkGfm from "remark-gfm"; keep(Markdown, remarkGfm);`;
const languages = `
  import i18next from "i18next"; import { initReactI18next } from "react-i18next";
  import Detector from "i18next-browser-languagedetector"; keep(i18next, initReactI18next, Detector);`;
const sentryErrors = `import { init } from "@sentry/browser"; keep(init);`;
const sentryAsInV1 = `
  import { init, browserTracingIntegration, replayIntegration } from "@sentry/browser";
  keep(init, browserTracingIntegration, replayIntegration);`;

const cases = {
  "A: React 19": reactRoot,
  "B: A + button, menu, dialogs, tooltip": radix,
  "C: B + Tailwind CSS": styles,
  "D: C + sample page and two fonts (the spike)": spike,
  "E: D + ActionCable": transport,
  "F: E + react-markdown, remark-gfm": markdown,
  "F + Sentry, errors only": markdown + sentryErrors,
  "F + i18next": markdown + languages,
  "F + i18next, Sentry errors only": markdown + languages + sentryErrors,
  "F + i18next, Sentry with tracing and replay (all of v1)": markdown + languages + sentryAsInV1,
  "E + streamdown 1.6 (design system) instead": `${transport} import { Streamdown } from "streamdown-1"; keep(Streamdown);`,
  "E + streamdown 2.8 instead": `${transport} import { Streamdown } from "streamdown"; keep(Streamdown);`,
};

async function measure(code) {
  const { output } = (
    await build({
      logLevel: "error",
      plugins: [
        {
          name: "entry",
          resolveId: (id) => (id === entry ? entry : undefined),
          load: (id) =>
            id === entry ? `const keep = (...parts) => globalThis.kept.push(...parts);${code}` : undefined,
        },
      ],
      build: {
        write: false,
        copyPublicDir: false,
        lib: { entry },
      },
    })
  )[0];
  const contents = output.map((file) => Buffer.from(file.code ?? file.source));
  const sum = (sizes) => sizes.reduce((total, size) => total + size, 0);
  return {
    files: output.map((file) => file.fileName).join(", "),
    bytes: sum(contents.map((content) => content.length)),
    gzip: sum(contents.map((content) => gzipSync(content, { level: 9 }).length)),
  };
}

const results = await Promise.all(
  Object.entries(cases).map(async ([name, code]) => ({ name, ...(await measure(code)) })),
);
console.table(results);

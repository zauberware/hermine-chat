import { createRoot } from "react-dom/client";
import { loadFonts } from "./fonts";
import { Showcase } from "./Showcase";
import { createWidgetStyles } from "./widgetStyles";

type Options = {
  /** false renders into the page itself, the reference for how it should look. */
  shadow?: boolean;
  /** false leaves out the initial values, to show what breaks without them. */
  initialValues?: boolean;
  theme?: "light" | "dark";
};

export function mountSpike({ shadow = true, initialValues = true, theme = "light" }: Options = {}) {
  loadFonts();
  const host = document.createElement("div");
  host.id = "hermine-chat-container";
  document.body.appendChild(host);

  const root = shadow ? host.attachShadow({ mode: "open" }) : document;
  root.adoptedStyleSheets.push(createWidgetStyles({ initialValues: shadow && initialValues }));

  const wrapper = document.createElement("div");
  wrapper.className = "widget-root";
  wrapper.dataset.theme = theme;
  (shadow ? host.shadowRoot! : host).appendChild(wrapper);
  const app = wrapper.appendChild(document.createElement("div"));
  const overlays = wrapper.appendChild(document.createElement("div"));

  createRoot(app).render(<Showcase overlays={overlays} />);
}

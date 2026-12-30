import { mountSpike } from "./index.js";

const params = new URLSearchParams(location.search);
mountSpike({
  shadow: !location.pathname.endsWith("reference.html"),
  initialValues: params.get("initialValues") !== "off",
  theme: params.get("theme") === "dark" ? "dark" : "light",
});

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const port = Number(process.env.PORT ?? 4173);

// A strict policy: unlike many real pages it allows no inline styles.
const contentSecurityPolicy =
  "default-src 'self'; font-src 'self' data:; img-src 'self' data:; style-src 'self'";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: "index" },
    // minify: Vite leaves the whitespace in for ES libraries, about a quarter more.
    rolldownOptions: { output: { codeSplitting: false, minify: true } },
  },
  preview: {
    port,
    strictPort: true,
    headers: { "Content-Security-Policy": contentSecurityPolicy },
  },
});

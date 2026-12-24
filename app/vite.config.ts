import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import vercel from "../vercel.json" with { type: "json" };

const PAGES = ["index", "privacy", "terms", "404"];
// Google sends people back to this exact port, so another one would not do.
const server = { port: 5173, strictPort: true };
/** What Vercel sends with every page, so `npm run e2e` meets the same content policy as visitors do. */
const headers = Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value]));

export default defineConfig({
  plugins: [react()],
  server,
  preview: { ...server, headers },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: PAGES.map((page) => new URL(`${page}.html`, import.meta.url).pathname) },
  },
});

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Google sends people back to this exact port, so another one would not do.
const server = { port: 5173, strictPort: true };

export default defineConfig({
  plugins: [react()],
  server,
  preview: server,
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 1500,
    rollupOptions: { input: ["index.html", "privacy.html"].map((page) => new URL(page, import.meta.url).pathname) },
  },
});

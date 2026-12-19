// Static demo build: the real workspace UI with the API served in the browser
// (lib/reviewlens/browser-api.ts). Output is plain files for any static host.
//   npm run build:static  ->  dist-static/
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url)).replace(/\\/g, "/");

export default defineConfig({
  root: "static",
  base: "./",
  publicDir: false,
  plugins: [react()],
  resolve: {
    alias: [
      { find: "next/link", replacement: `${root}/static/next-link.tsx` },
      {
        find: "@/lib/reviewlens/device-client",
        replacement: `${root}/static/device-client.ts`,
      },
      { find: /^@\/(.*)$/, replacement: `${root}/$1` },
    ],
  },
  build: { outDir: "../dist-static", emptyOutDir: true },
});

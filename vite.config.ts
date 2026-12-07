import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // serv00/ct8 Node 版只用客户端产物：输出目录固定为 dist/client，
  // build-node.sh 再拷到 dist-node/public/（此前由 @cloudflare/vite-plugin 决定）。
  build: { outDir: "dist/client" },
});

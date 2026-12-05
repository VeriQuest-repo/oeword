import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 빌드 버전 (#82, src/lib/build.ts): 화면과 Worker 에 같은 값을 넣어, 예전 화면이 열려 있으면 새로고침을 안내합니다.
const build = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify(build) },
  plugins: [react(), tailwindcss(), cloudflare()],
});

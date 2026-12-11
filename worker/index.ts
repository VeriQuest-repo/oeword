import { BUILD_HEADER, BUILD_ID } from "../src/lib/build";
import { checkDatabase } from "./db/health";
import { isOldHost, movedResponse } from "./moved";
import { handleBookApi } from "./routes/books";
import { handleExportApi } from "./routes/export";
import { handleRecordApi } from "./routes/records";
import { handleScheduleApi } from "./routes/schedules";
import { handleSessionApi } from "./routes/session";
import { handleSettingsApi } from "./routes/settings";
import { handleStudyApi } from "./routes/study";
import { handleTestApi } from "./routes/tests";
import { handleWordApi } from "./routes/words";

export interface HealthResponse {
  ok: boolean;
  database: boolean;
}

function json(body: unknown, init?: ResponseInit): Response {
  return Response.json(body, init);
}

export async function handleApi(request: Request, env: Env, now: Date = new Date()): Promise<Response> {
  const url = new URL(request.url);

  const session = await handleSessionApi(request, env.DB, now);
  if (session) return session;

  const books = await handleBookApi(request, env.DB, now);
  if (books) return books;

  const words = await handleWordApi(request, env.DB, now);
  if (words) return words;

  const study = await handleStudyApi(request, env.DB, now);
  if (study) return study;

  const tests = await handleTestApi(request, env.DB, now);
  if (tests) return tests;

  const records = await handleRecordApi(request, env.DB, now);
  if (records) return records;

  const schedules = await handleScheduleApi(request, env.DB, now);
  if (schedules) return schedules;

  const settings = await handleSettingsApi(request, env.DB, now);
  if (settings) return settings;

  const exported = await handleExportApi(request, env.DB, now);
  if (exported) return exported;

  if (url.pathname === "/api/health") {
    if (request.method !== "GET") {
      return json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET" } });
    }
    const database = await checkDatabase(env.DB);
    const body: HealthResponse = { ok: true, database };
    return json(body);
  }

  return json({ error: "not_found" }, { status: 404 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 옛 주소(workers.dev)는 "주소가 바뀌었어요" 안내만 보여 줍니다 (#97).
    if (isOldHost(url)) return movedResponse(request);
    if (url.pathname.startsWith("/api/")) {
      // 화면이 예전 버전인지 알 수 있게 서버 버전을 붙여 보냅니다 (#82).
      const res = await handleApi(request, env);
      const headers = new Headers(res.headers);
      headers.set(BUILD_HEADER, BUILD_ID);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    // 화면 파일(React)은 그대로 내보냅니다. 없는 주소는 assets 설정대로 index.html 로 갑니다.
    // 주소(호스트)를 먼저 봐야 해서 모든 요청이 Worker 를 거칩니다 (wrangler.jsonc run_worker_first).
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

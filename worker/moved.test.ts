import { describe, expect, it } from "vitest";
import worker from "./index";
import { isOldHost, NEW_ORIGIN } from "./moved";

const OLD = "https://oeword.veriquest.workers.dev";

function fakeEnv() {
  const assetCalls: string[] = [];
  const env = {
    DB: { prepare: () => ({ first: async () => ({ ok: 1 }) }) },
    ASSETS: {
      fetch: async (req: Request) => {
        assetCalls.push(new URL(req.url).pathname);
        return new Response("<!doctype html><div id=root></div>", {
          headers: { "Content-Type": "text/html" },
        });
      },
    },
  } as unknown as Env;
  return { env, assetCalls };
}

async function call(url: string, init?: RequestInit) {
  const { env, assetCalls } = fakeEnv();
  const fetch = worker.fetch as unknown as (r: Request, e: Env) => Promise<Response>;
  const res = await fetch(new Request(url, init), env);
  return { res, assetCalls };
}

describe("옛 주소 가려내기", () => {
  it("workers.dev 는 옛 주소", () => {
    expect(isOldHost(new URL(`${OLD}/books`))).toBe(true);
  });
  it("새 주소와 로컬 개발 주소는 옛 주소가 아니다", () => {
    expect(isOldHost(new URL(`${NEW_ORIGIN}/`))).toBe(false);
    expect(isOldHost(new URL("http://localhost:5173/"))).toBe(false);
  });
});

describe("옛 주소로 들어오면", () => {
  it("어느 화면 주소든 안내 화면을 보여 주고 화면 파일은 내보내지 않는다", async () => {
    for (const path of ["/", "/study", "/books/3", "/manifest.webmanifest"]) {
      const { res, assetCalls } = await call(`${OLD}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("text/html");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const html = await res.text();
      expect(html).toContain("외워드 주소가 바뀌었어요");
      expect(html).toContain(`href="${NEW_ORIGIN}/"`);
      expect(html).toContain("홈 화면에 추가");
      expect(assetCalls).toEqual([]);
    }
  });

  it("/api/* 는 410 moved", async () => {
    const { res } = await call(`${OLD}/api/health`);
    expect(res.status).toBe(410);
    expect(await res.json()).toMatchObject({ error: "moved" });
  });

  it("로그인 같은 쓰기 요청도 처리하지 않고 410", async () => {
    const { res } = await call(`${OLD}/api/session/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(410);
  });
});

describe("새 주소로 들어오면", () => {
  it("화면 주소는 화면 파일로 보낸다", async () => {
    const { res, assetCalls } = await call(`${NEW_ORIGIN}/study`);
    expect(res.status).toBe(200);
    expect(assetCalls).toEqual(["/study"]);
  });

  it("/api/health 는 그대로 동작한다", async () => {
    const { res, assetCalls } = await call(`${NEW_ORIGIN}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, database: true });
    expect(assetCalls).toEqual([]);
  });
});

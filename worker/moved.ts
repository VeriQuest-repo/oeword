/**
 * 옛 주소 안내 (#97).
 *
 * 외워드 주소가 oeword.veriquest.workers.dev 에서 oeword.veriquest.kr 로 바뀌었습니다.
 * 옛 주소로 들어오면 화면 주소는 "주소가 바뀌었어요" 안내 화면을, /api/* 는 410 을 돌려줍니다.
 * 홈 화면 앱은 주소에 묶여 있어 새 주소로 다시 설치해야 하므로, 넘기기(301) 대신 방법을 보여 줍니다.
 */

export const NEW_ORIGIN = "https://oeword.veriquest.kr";
const NEW_HOST = new URL(NEW_ORIGIN).host;

/** 옛 주소(workers.dev)로 들어온 요청인지. 새 주소와 로컬 개발 주소는 false. */
export function isOldHost(url: URL): boolean {
  return url.hostname.endsWith(".workers.dev");
}

export function movedResponse(request: Request): Response {
  const url = new URL(request.url);
  const headers = { "Cache-Control": "no-store" };
  if (url.pathname.startsWith("/api/")) {
    return Response.json(
      { error: "moved", message: `외워드 주소가 바뀌었어요. ${NEW_HOST} 에서 열어 주세요.` },
      { status: 410, headers },
    );
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: "GET, HEAD" } });
  }
  return new Response(request.method === "HEAD" ? null : movedPage(), {
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

/** 서버에서 바로 만드는 한 장짜리 안내 화면. React 와 화면 파일 없이 혼자 보입니다. */
export function movedPage(): string {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#4f46e5">
<title>외워드 주소가 바뀌었어요</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 24px 16px; background: #f8fafc; color: #0f172a;
    font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
    line-height: 1.6; word-break: keep-all; overflow-wrap: anywhere;
  }
  main {
    width: 100%; max-width: 480px; background: #fff; border: 1px solid #e2e8f0;
    border-radius: 16px; padding: 28px 24px;
  }
  .logo {
    width: 56px; height: 56px; border-radius: 14px; background: #4f46e5; color: #fff;
    display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700;
  }
  h1 { font-size: 24px; margin: 16px 0 8px; }
  .address { font-size: 18px; margin: 0 0 20px; }
  .address strong { color: #4f46e5; }
  .go {
    display: block; text-align: center; background: #4f46e5; color: #fff; text-decoration: none;
    font-size: 18px; font-weight: 600; padding: 14px; border-radius: 12px;
  }
  h2 { font-size: 16px; margin: 28px 0 8px; }
  ol { margin: 0; padding-left: 22px; }
  li { margin: 4px 0; }
  .keep { margin: 20px 0 0; color: #475569; }
</style>
</head>
<body>
<main>
  <div class="logo" aria-hidden="true">외</div>
  <h1>외워드 주소가 바뀌었어요</h1>
  <p class="address">새 주소: <strong>${NEW_HOST}</strong></p>
  <a class="go" href="${NEW_ORIGIN}/">새 주소로 가기</a>
  <h2>홈 화면에 앱을 설치했다면</h2>
  <ol>
    <li>지금 앱을 길게 눌러 지워 주세요.</li>
    <li>위 <strong>새 주소로 가기</strong>를 누르거나, 브라우저에서 ${NEW_HOST} 를 열어 주세요.</li>
    <li>가족 비밀번호로 다시 로그인해 주세요.</li>
    <li>다시 설치해 주세요. 아이패드·아이폰(Safari)은 공유 → <strong>홈 화면에 추가</strong>, 갤럭시(크롬)는 메뉴 → <strong>앱 설치</strong>예요.</li>
  </ol>
  <p class="keep">단어장과 공부 기록은 그대로 남아 있어요.</p>
</main>
</body>
</html>
`;
}

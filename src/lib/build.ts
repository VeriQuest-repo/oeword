// 빌드 버전 (#82): 화면과 서버(Worker)에 같은 값이 들어갑니다.
//
// 배포 전부터 열어 둔 브라우저 탭은 새로고침하기 전까지 예전 화면을 씁니다.
// 서버는 /api/* 응답 헤더로 자기 버전을 알려 주고, 화면은 자기 버전과 다르면 "새 버전이 있어요" 띠를 보여 줍니다.

// oxlint-disable-next-line no-underscore-dangle -- vite.config.ts 의 define 으로 넣는 값
declare const __APP_BUILD__: string | undefined;

/** 이 화면(또는 서버)이 만들어진 빌드. 테스트처럼 빌드를 거치지 않으면 "dev" */
export const BUILD_ID: string = typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : "dev";

/** 서버가 빌드 버전을 알려 주는 응답 헤더 */
export const BUILD_HEADER = "X-Oeword-Build";

/** 서버가 알려 준 버전이 이 화면과 다른지. 헤더가 없으면(예전 서버, 오류 응답) 모른다고 보고 false */
export function isNewerBuild(serverBuild: string | null, clientBuild: string = BUILD_ID): boolean {
  return serverBuild !== null && serverBuild !== "" && serverBuild !== clientBuild;
}

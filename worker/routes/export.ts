// 내 데이터 내려받기 (#86, 관리 권한)
//   GET /api/export   가족 전체의 단어장·시험 기록·공부 기록을 엑셀 파일(.xlsx) 하나로
// 기록 보관용이라 다시 올리기는 없습니다 (2026-12-05 결정).
import { exportFileName, exportSheets } from "../../src/lib/export";
import { buildXlsx, XLSX_TYPE } from "../../src/lib/xlsx";
import { readExportData } from "../db/export";
import { dispatch, requireActor, type Route } from "./http";

export const EXPORT_ROUTES: Route[] = [
  {
    pattern: "/api/export",
    methods: {
      async GET(request, db, now) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const file = buildXlsx(exportSheets(await readExportData(db, actor.familyId)));
        const name = exportFileName(now);
        const ascii = name.replace("외워드-기록", "oeword-records");
        return new Response(file, {
          headers: {
            "Content-Type": XLSX_TYPE,
            "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
];

export function handleExportApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(EXPORT_ROUTES, request, db, now);
}

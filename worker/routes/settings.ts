// 가족 설정 API
//   GET   /api/settings   가족 설정 (문제 수 등). 구성원을 고른 누구나
//   PATCH /api/settings   { questionCount: 30 | 40 | 50 } 스마트 출제 기본 문제 수 (#14, 관리 권한)
//   관리 방식(#18)은 다음 이슈에서 더합니다.
import { QUESTION_COUNTS, type QuestionCount } from "../../src/lib/smart";
import { getSettings, updateSettings } from "../db/family";
import { dispatch, fail, json, readJson, requireActor, type Route } from "./http";

export interface SettingsView {
  questionCount: QuestionCount;
}

export const SETTINGS_ROUTES: Route[] = [
  {
    pattern: "/api/settings",
    methods: {
      async GET(request, db, now) {
        const actor = await requireActor(request, db, now);
        if (actor instanceof Response) return actor;
        const settings = await getSettings(db, actor.familyId);
        const body: SettingsView = { questionCount: settings?.question_count ?? 30 };
        return json(body);
      },
      async PATCH(request, db, now) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const input = (await readJson(request)) as { questionCount?: unknown } | undefined;
        const count = input?.questionCount;
        if (!QUESTION_COUNTS.includes(count as QuestionCount)) {
          return fail(400, "invalid_input", "문제 수는 30·40·50 중에서 골라 주세요.");
        }
        const settings = await updateSettings(db, actor.familyId, { questionCount: count as QuestionCount });
        const body: SettingsView = { questionCount: settings?.question_count ?? (count as QuestionCount) };
        return json(body);
      },
    },
  },
];

export function handleSettingsApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(SETTINGS_ROUTES, request, db, now);
}

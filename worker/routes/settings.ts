// 가족 설정 API (관리 권한)
//   GET    /api/settings                가족 설정 (문제 수). 구성원을 고른 누구나
//   PATCH  /api/settings                { questionCount: 30 | 40 | 50 } 스마트 출제 기본 문제 수 (#14)
//   POST   /api/members                 { name, role } 구성원 추가 (#18)
//   PATCH  /api/members/:memberId       { name } 이름 고치기 (#18)
//   PUT    /api/family/password         { currentPassword, newPassword } 가족 비밀번호 바꾸기 (#18)
//
// 관리 방식 전환은 넣지 않습니다 (2026-12-04 결정: 보호자 관리 하나로 유지, 혼자 학습은 v1.0 이후 따로 기획).
// 구성원 지우기도 만들지 않습니다. 지우면 그 구성원의 시험·공부 기록이 함께 사라지기 때문입니다 (2026-12-04 결정).
import { checkMemberName, MEMBER_MAX_COUNT, type MemberSummary, passwordProblem } from "../../src/lib/session";
import { QUESTION_COUNTS, type QuestionCount } from "../../src/lib/smart";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  addMember,
  getLoginFamily,
  getSettings,
  listMembers,
  nextMemberSortOrder,
  renameMember,
  setPasswordHash,
  updateSettings,
} from "../db/family";
import { clearLoginFailures, countLoginFailures, deleteOtherSessions, recordLoginFailure } from "../db/session";
import type { Member } from "../db/types";
import { dispatch, fail, json, readJson, requireActor, type Route } from "./http";
import { LOCKOUT_FAILURES, LOCKOUT_MINUTES } from "./session";

export interface SettingsView {
  questionCount: QuestionCount;
}

function iso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function summaries(members: Member[]): { members: MemberSummary[] } {
  return { members: members.map((m) => ({ id: m.id, name: m.name, role: m.role })) };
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
  {
    pattern: "/api/members",
    methods: {
      async POST(request, db, now) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const input = (await readJson(request)) as { name?: unknown; role?: unknown } | undefined;
        if (input?.role !== "guardian" && input?.role !== "student") {
          return fail(400, "invalid_input", "보호자·학생 중에서 골라 주세요.");
        }
        const members = await listMembers(db, actor.familyId);
        if (members.length >= MEMBER_MAX_COUNT) {
          return fail(409, "too_many_members", `구성원은 ${MEMBER_MAX_COUNT}명까지 넣을 수 있어요.`);
        }
        const checked = checkMemberName(input.name, members.map((m) => m.name));
        if (!checked.ok) return fail(400, "invalid_input", checked.message);
        await addMember(db, {
          familyId: actor.familyId,
          name: checked.name,
          role: input.role,
          sortOrder: await nextMemberSortOrder(db, actor.familyId),
        });
        return json(summaries(await listMembers(db, actor.familyId)));
      },
    },
  },
  {
    pattern: "/api/members/:memberId",
    methods: {
      async PATCH(request, db, now, { memberId }) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const input = (await readJson(request)) as { name?: unknown } | undefined;
        const members = await listMembers(db, actor.familyId);
        if (!members.some((m) => m.id === memberId)) return fail(404, "not_found", "구성원을 찾지 못했어요.");
        const checked = checkMemberName(
          input?.name,
          members.filter((m) => m.id !== memberId).map((m) => m.name),
        );
        if (!checked.ok) return fail(400, "invalid_input", checked.message);
        await renameMember(db, actor.familyId, memberId!, checked.name);
        return json(summaries(await listMembers(db, actor.familyId)));
      },
    },
  },
  {
    pattern: "/api/family/password",
    methods: {
      async PUT(request, db, now) {
        const actor = await requireActor(request, db, now, { manage: true });
        if (actor instanceof Response) return actor;
        const input = (await readJson(request)) as { currentPassword?: unknown; newPassword?: unknown } | undefined;
        const current = input?.currentPassword;
        const next = input?.newPassword;
        if (typeof current !== "string" || !current) {
          return fail(400, "invalid_input", "지금 가족 비밀번호를 적어 주세요.");
        }
        if (typeof next !== "string") return fail(400, "invalid_input", "새 가족 비밀번호를 적어 주세요.");
        const problem = passwordProblem(next);
        if (problem) return fail(400, "invalid_input", problem);

        const family = await getLoginFamily(db);
        if (!family || family.id !== actor.familyId) return fail(409, "not_set_up", "가족을 찾지 못했어요.");
        // 로그인과 같은 횟수 제한으로 지금 비밀번호를 여러 번 넣어 보는 것을 막습니다.
        const since = iso(new Date(now.getTime() - LOCKOUT_MINUTES * 60 * 1000));
        if ((await countLoginFailures(db, family.id, since)) >= LOCKOUT_FAILURES) {
          return fail(429, "too_many_attempts", `비밀번호를 여러 번 틀렸어요. ${LOCKOUT_MINUTES}분 뒤에 다시 해 주세요.`, {
            "Retry-After": String(LOCKOUT_MINUTES * 60),
          });
        }
        if (!(await verifyPassword(current, family.password_hash))) {
          await recordLoginFailure(db, family.id, iso(now));
          return fail(400, "wrong_password", "지금 가족 비밀번호가 맞지 않아요.");
        }
        await clearLoginFailures(db, family.id);
        await setPasswordHash(db, family.id, await hashPassword(next));
        await deleteOtherSessions(db, family.id, actor.tokenHash);
        return json({ ok: true });
      },
    },
  },
];

export function handleSettingsApi(request: Request, db: D1Database, now: Date = new Date()): Promise<Response | null> {
  return dispatch(SETTINGS_ROUTES, request, db, now);
}

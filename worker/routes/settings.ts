// 가족 설정 API
//   GET    /api/settings                가족 설정 (관리 방식·문제 수). 구성원을 고른 누구나
//   PATCH  /api/settings                { manageMode?: "guardian" | "self", questionCount?: 30 | 40 | 50 }
//                                       관리 방식은 보호자만(#18), 문제 수는 관리 권한(#14)
//   POST   /api/members                 { name, role } 구성원 추가 (보호자만, #18)
//   PATCH  /api/members/:memberId       { name } 이름 고치기 (보호자만, #18)
//   DELETE /api/members/:memberId       구성원 지우기. 공부 기록이 없을 때만 (보호자만, #18)
//   PUT    /api/family/password         { currentPassword, newPassword } 가족 비밀번호 바꾸기 (보호자만, #18)
//
// 관리 방식은 요청마다 requireActor 가 다시 읽으므로, 바꾸면 서버 권한이 바로 바뀝니다.
import type { ManageMode } from "../../src/lib/permissions";
import { checkMemberName, MEMBER_MAX_COUNT, type MemberSummary, passwordProblem } from "../../src/lib/session";
import { QUESTION_COUNTS, type QuestionCount } from "../../src/lib/smart";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  addMember,
  deleteMember,
  getLoginFamily,
  getMember,
  getSettings,
  listMembers,
  memberHasRecords,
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
  manageMode: ManageMode;
  questionCount: QuestionCount;
}

const MANAGE_MODES: ManageMode[] = ["guardian", "self"];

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
        const body: SettingsView = {
          manageMode: settings?.manage_mode ?? "guardian",
          questionCount: settings?.question_count ?? 30,
        };
        return json(body);
      },
      async PATCH(request, db, now) {
        const input = (await readJson(request)) as { manageMode?: unknown; questionCount?: unknown } | undefined;
        const mode = input?.manageMode;
        const count = input?.questionCount;
        if (mode === undefined && count === undefined) {
          return fail(400, "invalid_input", "바꿀 설정을 골라 주세요.");
        }
        if (mode !== undefined && !MANAGE_MODES.includes(mode as ManageMode)) {
          return fail(400, "invalid_input", "관리 방식은 보호자 관리·혼자 관리 중에서 골라 주세요.");
        }
        if (count !== undefined && !QUESTION_COUNTS.includes(count as QuestionCount)) {
          return fail(400, "invalid_input", "문제 수는 30·40·50 중에서 골라 주세요.");
        }
        const actor = await requireActor(request, db, now, {
          family: mode !== undefined,
          manage: count !== undefined,
        });
        if (actor instanceof Response) return actor;
        const settings = await updateSettings(db, actor.familyId, {
          manageMode: mode as ManageMode | undefined,
          questionCount: count as QuestionCount | undefined,
        });
        const body: SettingsView = {
          manageMode: settings?.manage_mode ?? "guardian",
          questionCount: settings?.question_count ?? 30,
        };
        return json(body);
      },
    },
  },
  {
    pattern: "/api/members",
    methods: {
      async POST(request, db, now) {
        const actor = await requireActor(request, db, now, { family: true });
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
        const actor = await requireActor(request, db, now, { family: true });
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
      async DELETE(request, db, now, { memberId }) {
        const actor = await requireActor(request, db, now, { family: true });
        if (actor instanceof Response) return actor;
        const member = await getMember(db, actor.familyId, memberId!);
        if (!member) return fail(404, "not_found", "구성원을 찾지 못했어요.");
        if (member.id === actor.member.id) {
          return fail(409, "member_in_use", "지금 쓰고 있는 구성원은 지울 수 없어요.");
        }
        const members = await listMembers(db, actor.familyId);
        if (member.role === "guardian" && members.filter((m) => m.role === "guardian").length <= 1) {
          return fail(409, "last_guardian", "보호자는 한 명 이상 있어야 해요.");
        }
        if (await memberHasRecords(db, member.id)) {
          return fail(409, "has_records", `${member.name}의 시험·공부 기록이 있어서 지울 수 없어요.`);
        }
        await deleteMember(db, actor.familyId, member.id);
        return json(summaries(await listMembers(db, actor.familyId)));
      },
    },
  },
  {
    pattern: "/api/family/password",
    methods: {
      async PUT(request, db, now) {
        const actor = await requireActor(request, db, now, { family: true });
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

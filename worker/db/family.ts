// 가족·구성원·가족 설정 읽기·쓰기. D1 쿼리는 worker/db/ 안에만 둡니다 (CLAUDE.md 4장).
import type { Family, FamilySettings, ManageMode, Member, MemberRole, QuestionCount } from "./types";

/** 가족을 만들고 기본 설정(보호자 관리, 30문제)도 함께 만듭니다. */
export async function createFamily(db: D1Database, name: string): Promise<Family> {
  const family = await db
    .prepare("INSERT INTO family (name) VALUES (?) RETURNING id, name, created_at")
    .bind(name)
    .first<Family>();
  if (!family) throw new Error("가족을 만들지 못했습니다.");
  await db.prepare("INSERT INTO family_settings (family_id) VALUES (?)").bind(family.id).run();
  return family;
}

/** 처음 쓰는지(가족이 하나도 없는지) 확인할 때 씁니다. */
export async function countFamilies(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT count(*) AS n FROM family").first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * 첫 버전은 한 가족만 씁니다. 비밀번호를 정한 가족 중 가장 먼저 만든 가족을 로그인 대상으로 합니다.
 * 여러 가족을 받게 되면(회원가입) 이 부분을 바꿉니다.
 */
export async function getLoginFamily(
  db: D1Database,
): Promise<{ id: number; password_hash: string } | null> {
  return db
    .prepare(
      "SELECT id, password_hash FROM family WHERE password_hash IS NOT NULL ORDER BY id LIMIT 1",
    )
    .first<{ id: number; password_hash: string }>();
}

export async function setPasswordHash(
  db: D1Database,
  familyId: number,
  passwordHash: string,
): Promise<void> {
  await db
    .prepare("UPDATE family SET password_hash = ? WHERE id = ?")
    .bind(passwordHash, familyId)
    .run();
}

export async function getFamily(db: D1Database, familyId: number): Promise<Family | null> {
  return db
    .prepare("SELECT id, name, created_at FROM family WHERE id = ?")
    .bind(familyId)
    .first<Family>();
}

export async function addMember(
  db: D1Database,
  input: { familyId: number; name: string; role: MemberRole; sortOrder?: number },
): Promise<Member> {
  const member = await db
    .prepare(
      `INSERT INTO member (family_id, name, role, sort_order) VALUES (?, ?, ?, ?)
       RETURNING id, family_id, name, role, sort_order, created_at`,
    )
    .bind(input.familyId, input.name, input.role, input.sortOrder ?? 0)
    .first<Member>();
  if (!member) throw new Error("구성원을 추가하지 못했습니다.");
  return member;
}

/** "누가 쓰나요?" 목록. 정한 순서, 같으면 만든 순서. */
export async function listMembers(db: D1Database, familyId: number): Promise<Member[]> {
  const { results } = await db
    .prepare(
      `SELECT id, family_id, name, role, sort_order, created_at FROM member
       WHERE family_id = ? ORDER BY sort_order, id`,
    )
    .bind(familyId)
    .all<Member>();
  return results;
}

export async function getMember(
  db: D1Database,
  familyId: number,
  memberId: number,
): Promise<Member | null> {
  return db
    .prepare(
      `SELECT id, family_id, name, role, sort_order, created_at FROM member
       WHERE family_id = ? AND id = ?`,
    )
    .bind(familyId, memberId)
    .first<Member>();
}

export async function getSettings(db: D1Database, familyId: number): Promise<FamilySettings | null> {
  return db
    .prepare(
      "SELECT family_id, manage_mode, question_count, updated_at FROM family_settings WHERE family_id = ?",
    )
    .bind(familyId)
    .first<FamilySettings>();
}

export async function updateSettings(
  db: D1Database,
  familyId: number,
  changes: { manageMode?: ManageMode; questionCount?: QuestionCount },
): Promise<FamilySettings | null> {
  return db
    .prepare(
      `UPDATE family_settings
       SET manage_mode = COALESCE(?, manage_mode),
           question_count = COALESCE(?, question_count),
           updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
       WHERE family_id = ?
       RETURNING family_id, manage_mode, question_count, updated_at`,
    )
    .bind(changes.manageMode ?? null, changes.questionCount ?? null, familyId)
    .first<FamilySettings>();
}

/** 구성원 이름 고치기 (#18). 고친 구성원, 없으면 null. */
export async function renameMember(
  db: D1Database,
  familyId: number,
  memberId: number,
  name: string,
): Promise<Member | null> {
  return db
    .prepare(
      `UPDATE member SET name = ? WHERE family_id = ? AND id = ?
       RETURNING id, family_id, name, role, sort_order, created_at`,
    )
    .bind(name, familyId, memberId)
    .first<Member>();
}

/** 새 구성원을 목록 맨 뒤에 붙일 때 쓰는 순서 값. */
export async function nextMemberSortOrder(db: D1Database, familyId: number): Promise<number> {
  const row = await db
    .prepare("SELECT coalesce(max(sort_order), -1) + 1 AS n FROM member WHERE family_id = ?")
    .bind(familyId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * 구성원에게 남은 공부 기록이 있는지 (#18). 시험·단어별 기록·외우기 완료 중 하나라도 있으면 true.
 * 구성원을 지우면 이 기록이 모두 함께 지워지므로, 있으면 지우지 않습니다.
 */
export async function memberHasRecords(db: D1Database, memberId: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM test WHERE student_id = ?1)
           OR EXISTS (SELECT 1 FROM word_stat WHERE student_id = ?1)
           OR EXISTS (SELECT 1 FROM study_completion WHERE student_id = ?1) AS has`,
    )
    .bind(memberId)
    .first<{ has: number }>();
  return (row?.has ?? 0) === 1;
}

/** 구성원 지우기 (#18). 학원 일정 등 그 구성원의 데이터도 함께 지워집니다(ON DELETE CASCADE). */
export async function deleteMember(db: D1Database, familyId: number, memberId: number): Promise<boolean> {
  const result = await db.prepare("DELETE FROM member WHERE family_id = ? AND id = ?").bind(familyId, memberId).run();
  return (result.meta.changes ?? 0) > 0;
}

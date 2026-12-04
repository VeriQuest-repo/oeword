import { type FormEvent, useState } from "react";
import { api, errorMessage } from "../../api";
import { ErrorText, inputClass, OutlineButton, Panel, PrimaryButton, TextField } from "../../components/ui";
import type { MemberRole } from "../../lib/permissions";
import { MEMBER_MAX_COUNT, type MemberSummary, NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordProblem } from "../../lib/session";

// 설정 화면의 가족 칸 (#18): 구성원·가족 비밀번호.

const ROLE_LABEL: Record<MemberRole, string> = { guardian: "보호자", student: "학생" };

/** 구성원 추가·이름 고치기. 지우기는 기록이 함께 사라져서 만들지 않습니다 (2026-12-04 결정). */
export function MembersSetting({
  members,
  onChange,
}: {
  members: MemberSummary[];
  onChange: (members: MemberSummary[]) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("student");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("구성원 이름을 적어 주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onChange((await api.addMember(name, role)).members);
      setName("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">구성원</h2>
        <p className="mt-1 text-base text-slate-500">
          새 구성원은 "누가 쓰나요?"에 바로 나와요. 이름을 고쳐도 시험·공부 기록은 그대로예요.
        </p>
      </div>
      <Panel>
        <ul className="divide-y divide-slate-100">
          {members.map((m) => (
            <MemberRow key={m.id} member={m} onChange={onChange} />
          ))}
        </ul>
        {members.length < MEMBER_MAX_COUNT ? (
          <form onSubmit={add} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label="새 구성원 이름"
                placeholder="새 구성원 이름"
                maxLength={NAME_MAX_LENGTH}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`${inputClass} flex-1 basis-40`}
              />
              <RolePicker value={role} onChange={setRole} />
            </div>
            <ErrorText message={error} />
            <PrimaryButton type="submit" disabled={busy}>
              {busy ? "추가하는 중…" : "구성원 추가"}
            </PrimaryButton>
          </form>
        ) : (
          <p className="mt-4 text-sm text-slate-500">구성원은 {MEMBER_MAX_COUNT}명까지 넣을 수 있어요.</p>
        )}
      </Panel>
    </section>
  );
}

function RolePicker({ value, onChange }: { value: MemberRole; onChange: (role: MemberRole) => void }) {
  return (
    <div role="radiogroup" aria-label="새 구성원 역할" className="flex gap-1 rounded-2xl bg-slate-100 p-1">
      {(["guardian", "student"] as const).map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={`min-h-12 rounded-xl px-4 text-base font-medium ${
            value === r ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500"
          }`}
        >
          {ROLE_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

function MemberRow({
  member,
  onChange,
}: {
  member: MemberSummary;
  onChange: (members: MemberSummary[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(member.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rename() {
    setBusy(true);
    setError(null);
    try {
      await onChange((await api.renameMember(member.id, value)).members);
      setEditing(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="py-3">
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            aria-label={`${member.name} 새 이름`}
            maxLength={NAME_MAX_LENGTH}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={`${inputClass} flex-1 basis-40`}
          />
          <PrimaryButton type="submit" disabled={busy}>
            저장
          </PrimaryButton>
          <OutlineButton
            onClick={() => {
              setEditing(false);
              setValue(member.name);
              setError(null);
            }}
            className="min-h-14"
          >
            취소
          </OutlineButton>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 text-lg font-semibold text-slate-900">
            {member.name}
            <span className="ml-2 rounded-lg bg-slate-100 px-2 py-0.5 text-sm font-medium text-slate-600">
              {ROLE_LABEL[member.role]}
            </span>
          </p>
          <OutlineButton onClick={() => setEditing(true)} className="shrink-0">
            이름 고치기
          </OutlineButton>
        </div>
      )}
      <ErrorText message={error} />
    </li>
  );
}

/** 가족 비밀번호 바꾸기. 바꾸면 이 기기만 남고 다른 기기는 새 비밀번호로 다시 들어가야 합니다. */
export function PasswordSetting() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setDone(false);
    if (!current) return setError("지금 가족 비밀번호를 적어 주세요.");
    const problem = passwordProblem(next);
    if (problem) return setError(problem);
    if (next !== confirm) return setError("새 비밀번호 확인이 맞지 않아요.");
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">가족 비밀번호</h2>
        <p className="mt-1 text-base text-slate-500">
          바꾸면 이 기기만 그대로 쓰고, 다른 기기는 새 비밀번호로 다시 들어가야 해요.
        </p>
      </div>
      <Panel>
        <form onSubmit={submit} className="space-y-4">
          <TextField
            label="지금 가족 비밀번호"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <TextField
            label="새 가족 비밀번호"
            type="password"
            autoComplete="new-password"
            hint={`${PASSWORD_MIN_LENGTH}자 이상`}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <TextField
            label="새 가족 비밀번호 확인"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <ErrorText message={error} />
          {done && (
            <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-700">
              가족 비밀번호를 바꿨어요.
            </p>
          )}
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? "바꾸는 중…" : "비밀번호 바꾸기"}
          </PrimaryButton>
        </form>
      </Panel>
    </section>
  );
}

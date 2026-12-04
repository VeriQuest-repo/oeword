import { type FormEvent, useState } from "react";
import { api, errorMessage } from "../../api";
import { ChoiceButton, ConfirmButton, ErrorText, inputClass, OutlineButton, Panel, PrimaryButton, TextField } from "../../components/ui";
import { MANAGE_MODE_LABEL, type ManageMode, type MemberRole } from "../../lib/permissions";
import { MEMBER_MAX_COUNT, type MemberSummary, NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH, passwordProblem } from "../../lib/session";

// 설정 화면의 가족 칸 (#18): 관리 방식·구성원·가족 비밀번호. 관리 방식과 상관없이 보호자에게만 보입니다.

const ROLE_LABEL: Record<MemberRole, string> = { guardian: "보호자", student: "학생" };

const MODE_DETAIL: Record<ManageMode, string> = {
  guardian: "보호자가 단어장·시험 만들기·학원 일정을 관리해요. 학생은 외우기·시험·셀프 테스트만 봐요.",
  self: "학생이 단어장·시험 만들기·학원 일정을 직접 관리해요. 보호자는 기록만 봐요.",
};

/** 관리 방식 (보호자 관리 / 혼자 관리). 바꾸면 메뉴와 권한이 바로 바뀝니다. */
export function ManageModeSetting({ mode, onChange }: { mode: ManageMode; onChange: (mode: ManageMode) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(next: ManageMode) {
    if (next === mode || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onChange(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">관리 방식</h2>
        <p className="mt-1 text-base text-slate-500">
          누가 단어장과 시험을 관리할지 정해요. 혼자 관리로 바꿔도 보호자는 여기서 언제든 되돌릴 수 있어요.
        </p>
      </div>
      <Panel>
        <ErrorText message={error} />
        <div className="grid gap-2 sm:grid-cols-2">
          {(["guardian", "self"] as const).map((m) => (
            <ChoiceButton key={m} selected={mode === m} disabled={busy} onClick={() => choose(m)} className="h-full">
              <span className="block text-lg">{MANAGE_MODE_LABEL[m]}</span>
              <span className={`mt-1 block text-sm font-normal ${mode === m ? "text-indigo-100" : "text-slate-500"}`}>
                {MODE_DETAIL[m]}
              </span>
            </ChoiceButton>
          ))}
        </div>
      </Panel>
    </section>
  );
}

/** 구성원 추가·이름 고치기·지우기. */
export function MembersSetting({
  members,
  me,
  onChange,
}: {
  members: MemberSummary[];
  me: MemberSummary;
  onChange: (members: MemberSummary[]) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("student");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guardians = members.filter((m) => m.role === "guardian").length;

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
          시험·공부 기록이 있는 구성원은 기록을 지키려고 지울 수 없어요. 보호자는 한 명 이상 있어야 해요.
        </p>
      </div>
      <Panel>
        <ul className="divide-y divide-slate-100">
          {members.map((m) => (
            <MemberRow
              key={m.id}
              member={m}
              removable={m.id !== me.id && !(m.role === "guardian" && guardians <= 1)}
              onChange={onChange}
            />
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
  removable,
  onChange,
}: {
  member: MemberSummary;
  removable: boolean;
  onChange: (members: MemberSummary[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(member.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<{ members: MemberSummary[] }>) {
    setBusy(true);
    setError(null);
    try {
      await onChange((await action()).members);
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
            void run(() => api.renameMember(member.id, value));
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
          <div className="flex shrink-0 gap-2">
            <OutlineButton onClick={() => setEditing(true)}>이름 고치기</OutlineButton>
            {removable && (
              <ConfirmButton
                label="지우기"
                confirmLabel="정말 지우기"
                disabled={busy}
                onConfirm={() => void run(() => api.deleteMember(member.id))}
              />
            )}
          </div>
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

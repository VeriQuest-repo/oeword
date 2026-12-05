import { useEffect, useState } from "react";
import { onNewVersion } from "../api";

// 새 버전 알림 띠 (#82). 배포 전부터 열어 둔 화면이면 맨 위에 새로고침 버튼을 보여 줍니다.
// 시험 보는 중에 저절로 새로고침되면 적던 답이 날아가므로, 자동으로 하지 않고 버튼으로만 합니다.
export default function NewVersionBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => onNewVersion(() => setShow(true)), []);
  if (!show) return null;
  return (
    <div role="status" className="sticky top-0 z-50 bg-amber-100 print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <p className="min-w-0 text-base text-amber-900">새 버전이 있어요. 하던 시험이나 입력을 마치고 새로고침해 주세요.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-12 shrink-0 rounded-2xl bg-amber-600 px-5 text-base font-semibold text-white hover:bg-amber-700"
        >
          새로고침
        </button>
      </div>
    </div>
  );
}

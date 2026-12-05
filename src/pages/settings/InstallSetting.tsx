import { Panel, PrimaryButton } from "../../components/ui";
import { useInstall } from "../../install";

/** 홈 화면에 설치 (#19). 설치하면 주소창 없이 앱처럼 꽉 찬 화면으로 열려요. 오프라인 사용은 넣지 않았습니다. */
export default function InstallSetting() {
  const { guide, installed, install } = useInstall();

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">홈 화면에 설치</h2>
        <p className="mt-1 text-base text-slate-500">
          홈 화면의 외워드 아이콘으로 열면 주소창 없이 앱처럼 꽉 찬 화면으로 떠요. 인터넷이 연결돼 있어야 써요.
        </p>
      </div>
      <Panel className="space-y-3">
        {installed ? (
          <p className="text-base text-slate-700">설치했어요. 홈 화면에서 외워드 아이콘을 찾아 열어 주세요.</p>
        ) : guide === "installed" ? (
          <p className="text-base text-slate-700">지금 홈 화면 앱으로 쓰고 있어요.</p>
        ) : guide === "button" ? (
          <>
            <p className="text-base text-slate-700">버튼을 누르고 설치 창에서 '설치'를 누르면 홈 화면에 외워드가 생겨요.</p>
            <PrimaryButton type="button" onClick={() => void install()} className="w-full sm:w-auto">
              앱 설치
            </PrimaryButton>
          </>
        ) : guide === "ios" ? (
          <>
            <ol className="list-decimal space-y-1 pl-6 text-base text-slate-700">
              <li>사파리에서 공유 버튼(네모에서 화살표가 위로 나온 모양)을 눌러요.</li>
              <li>'홈 화면에 추가'를 누르고, 오른쪽 위 '추가'를 눌러요.</li>
            </ol>
            <p className="text-sm text-slate-500">홈 화면 앱으로 처음 열 때 가족 로그인을 한 번 더 해야 할 수 있어요.</p>
          </>
        ) : (
          <>
            <p className="text-base text-slate-700">
              브라우저 메뉴(⋮ 또는 ≡)에서 '홈 화면에 추가'나 '앱 설치'를 눌러 주세요.
            </p>
            <p className="text-sm text-slate-500">갤럭시에서는 크롬으로 열면 이 자리에 '앱 설치' 버튼이 나와요.</p>
          </>
        )}
      </Panel>
    </section>
  );
}

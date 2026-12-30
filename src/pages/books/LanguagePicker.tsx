import { ChoiceButton } from "../../components/ui";
import { type Language, LANGUAGES, languageText } from "../../lib/language";

/** 단어장 언어 고르기 (#109). 발음·화면 문구·다시 볼 단어가 이 언어를 따릅니다. */
export default function LanguagePicker({ value, onChange }: { value: Language; onChange: (language: Language) => void }) {
  return (
    <div role="group" aria-label="단어장 언어" className="flex gap-2">
      {LANGUAGES.map((language) => (
        <ChoiceButton key={language} selected={value === language} onClick={() => onChange(language)}>
          {languageText(language).name}
        </ChoiceButton>
      ))}
    </div>
  );
}

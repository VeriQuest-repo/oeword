-- 단어장 언어 (#109)
--
-- 단어장마다 외우는 말(영어 en, 일본어 ja)을 정합니다. 발음·화면 문구·다시 볼 단어를 이 값으로 나눕니다.
-- 지금 있는 단어장은 모두 영어입니다. 시험의 방향 값 en_ko·ko_en 은 일본어에서도 '단어→뜻'·'뜻→단어'로 그대로 씁니다.
ALTER TABLE book ADD COLUMN language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ja'));

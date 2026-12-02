-- 시험 날짜·커트라인·재시험 (#68, #69)
--
-- 테스트 4 피드백(12/2 대표 결정): 보호자가 시험 날짜와 커트라인을 정해 시험을 내고,
-- 커트라인을 넘지 못하면 같은 단어로 재시험(2차, 3차 …)이 이어집니다.
-- 모든 시험은 학생 화면으로 보내고, 출력해서 종이로 봤으면 보호자가 결과를 입력합니다.

-- 학생 화면 '오늘의 시험'에 뜨는 날 (한국 시간 YYYY-MM-DD). 학생이 직접 본 시험(셀프 테스트)은 NULL.
ALTER TABLE test ADD COLUMN test_date TEXT;
-- 커트라인 점수 (0~100). NULL 이면 커트라인 없음 (셀프 테스트, 이전에 만든 시험)
ALTER TABLE test ADD COLUMN pass_score INTEGER CHECK (pass_score BETWEEN 0 AND 100);
-- 재시험이면 처음 시험의 id, 처음 시험이면 NULL
ALTER TABLE test ADD COLUMN retake_of INTEGER REFERENCES test(id) ON DELETE CASCADE;
-- 몇 차 시험인지 (처음 시험 1, 재시험 2, 3 …)
ALTER TABLE test ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1);
-- 시험지를 출력한 시각. 출력한 시험은 '종이 시험 체크'의 체크할 시험에 나옵니다.
ALTER TABLE test ADD COLUMN printed_at TEXT;

-- 이미 만들어 둔 시험은 만든 날을 시험 날짜로 둡니다 (아직 안 본 시험, 종이 시험).
-- 보호자가 만들어 낸 시험(만든 사람이 학생 본인이 아님)도 '시험' 메뉴의 이전 시험으로 가도록 날짜를 채웁니다 (#71).
UPDATE test SET test_date = date(created_at, '+9 hours')
WHERE finished_at IS NULL OR medium = 'paper' OR (created_by IS NOT NULL AND created_by <> student_id);
-- 이미 만든 종이 시험은 출력한 것으로 봅니다.
UPDATE test SET printed_at = created_at WHERE medium = 'paper';

CREATE INDEX test_student_date ON test(student_id, test_date);
CREATE INDEX test_retake ON test(retake_of);

-- 학원 휴강 (#72)
--
-- 수업마다 '휴강'을 누르면 그날을 수업에서 빼고, 그날 범위가 다음 수업으로 그대로 넘어갑니다 (12/2 대표 결정).
-- 학생별로 휴강한 날(한국 시간 YYYY-MM-DD)만 적어 둡니다. '휴강 취소'면 지웁니다.
CREATE TABLE schedule_skip (
  student_id INTEGER NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  date       TEXT    NOT NULL,
  PRIMARY KEY (student_id, date)
);

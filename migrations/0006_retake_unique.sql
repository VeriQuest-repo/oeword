-- 같은 시험의 같은 차 재시험은 하나만 (#89)
--
-- 학생이 채점을 여러 번 눌러 요청이 동시에 들어오면 재시험(2차)이 여러 개 생겼습니다 (12/5).
-- 서버에서도 막지만, 데이터베이스가 (처음 시험, 몇 차) 마다 한 줄만 받게 합니다.

-- 이미 생긴 중복 가운데 아직 안 본 것을 지웁니다. 본 것(채점한 것)이 있으면 그것을, 모두 안 봤으면 먼저 만든 것을 남깁니다.
-- 문항·시험 범위(test_item, test_day)는 ON DELETE CASCADE 로 함께 지워집니다.
DELETE FROM test
WHERE retake_of IS NOT NULL AND finished_at IS NULL
  AND EXISTS (
    SELECT 1 FROM test AS other
    WHERE other.retake_of = test.retake_of AND other.attempt = test.attempt AND other.id <> test.id
      AND (other.finished_at IS NOT NULL OR other.id < test.id)
  );

-- 처음 시험은 retake_of 가 NULL 이라 이 규칙에 걸리지 않습니다 (NULL 은 서로 다른 값으로 봄).
CREATE UNIQUE INDEX test_retake_attempt ON test(retake_of, attempt);

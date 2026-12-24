// 배포 D1 백업 (#20). Windows·macOS 모두에서 돌도록 Node 로만 씁니다.
//
//   npm run backup                      배포 D1 전체를 SQL 파일로 받기 (읽기만 함)
//   npm run backup:check -- <파일>       받은 파일을 빈 임시 로컬 D1에 복원해 보고 표마다 줄 수 보여 주기
//
// 저장 위치: 구글 드라이브 베리퀘스트/6_백업/oeword/oeword-YYYY-MM-DD.sql (한국 날짜).
// 드라이브 데스크톱 앱이 연결한 폴더를 찾아 저장합니다. 앱이 꺼져 있으면 저장하지 않고 멈춥니다.
// 가족 비밀번호 해시·로그인 세션이 들어 있으므로 git·메신저로 올리지 않고, 드라이브 폴더도 공유하지 않습니다.
// 다른 곳에 두려면 BACKUP_DIR 환경 변수로 폴더를 바꿉니다.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DB = "oeword";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wranglerBin = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
/** 복원 확인 때 줄 수를 보여 줄 표 (migrations 순서) */
const TABLES = [
  "family",
  "member",
  "book",
  "day",
  "word",
  "meaning",
  "schedule",
  "schedule_skip",
  "test",
  "test_item",
  "word_stat",
  "study_completion",
];

/** wrangler 를 npx 없이 node 로 바로 실행합니다 (Windows 의 .cmd·경로 공백 문제를 피함). */
function wrangler(args, options = {}) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], { cwd: root, encoding: "utf8", ...options });
  if (result.error) throw result.error;
  return result;
}

/** 한국 시간 날짜·시각. 예: { date: "2026-12-06", time: "2130" } */
function kstNow(now = new Date()) {
  const iso = new Date(now.getTime() + 9 * 3600 * 1000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16).replace(":", "") };
}

/** 드라이브 데스크톱 앱이 연결한 '내 드라이브' 후보 (맥: CloudStorage 아래 계정별 폴더, Windows: 드라이브 문자) */
function driveRoots() {
  let bases = [];
  if (process.platform === "win32") {
    bases = [..."DEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => `${letter}:\\`);
  } else {
    const cloud = join(homedir(), "Library", "CloudStorage");
    if (existsSync(cloud)) {
      bases = readdirSync(cloud).filter((name) => name.startsWith("GoogleDrive-")).map((name) => join(cloud, name));
    }
  }
  return bases.flatMap((base) => [join(base, "내 드라이브"), join(base, "My Drive")]);
}

/** 백업을 저장할 폴더. 못 찾거나 열리지 않으면 다른 곳에 저장하지 않고 멈춥니다. */
function backupDir() {
  if (process.env.BACKUP_DIR) {
    const dir = resolve(process.env.BACKUP_DIR);
    mkdirSync(dir, { recursive: true });
    return dir;
  }
  const found = driveRoots().map((drive) => join(drive, "베리퀘스트", "6_백업")).filter((dir) => existsSync(dir));
  if (found.length === 1) {
    const dir = join(found[0], DB);
    try {
      mkdirSync(dir, { recursive: true });
      readdirSync(dir); // 드라이브 앱이 꺼져 있으면 폴더가 보여도 여기서 실패합니다
      return dir;
    } catch {
      // 아래 안내로 이어집니다
    }
  }
  console.error(
    found.length > 1
      ? "구글 드라이브 계정이 여러 개라 백업 폴더를 고를 수 없어요. BACKUP_DIR 환경 변수로 폴더를 정해 주세요."
      : "구글 드라이브의 '베리퀘스트/6_백업' 폴더를 열 수 없어요. Google Drive 앱이 켜져 있고 로그인돼 있는지 확인해 주세요.",
  );
  process.exit(1);
}

function backup() {
  const dir = backupDir();
  const { date, time } = kstNow();
  let file = join(dir, `${DB}-${date}.sql`);
  if (existsSync(file)) file = join(dir, `${DB}-${date}-${time}.sql`); // 같은 날 두 번 받으면 덮어쓰지 않음
  console.log(`배포 D1(${DB})을 받는 중이에요. 받는 몇 초 동안은 앱이 잠깐 기다릴 수 있어요.`);
  const result = wrangler(["d1", "export", DB, "--remote", "--output", file], { stdio: "inherit" });
  if (result.status !== 0 || !existsSync(file)) {
    console.error("\n백업을 받지 못했어요. `npx wrangler login` 으로 Cloudflare에 로그인했는지 확인해 주세요.");
    process.exit(1);
  }
  const kb = Math.max(1, Math.round(statSync(file).size / 1024));
  console.log(`\n백업 완료: ${file} (${kb} KB)`);
  console.log(`복원해 보려면: npm run backup:check -- "${file}"`);
}

function check(file) {
  if (!file || !existsSync(file)) {
    console.error("복원해 볼 백업 파일 경로를 적어 주세요. 예: npm run backup:check -- \"<백업 파일 경로>\"");
    process.exit(1);
  }
  // 개발용 로컬 D1(.wrangler/)은 건드리지 않고, 빈 임시 폴더에 새로 복원합니다.
  const temp = mkdtempSync(join(tmpdir(), "oeword-restore-"));
  try {
    const restored = wrangler(["d1", "execute", DB, "--local", "--persist-to", temp, "--file", resolve(file), "--yes"]);
    if (restored.status !== 0) {
      console.error(restored.stdout, restored.stderr);
      console.error("\n복원하지 못했어요. 파일이 `npm run backup` 으로 받은 것인지 확인해 주세요.");
      process.exitCode = 1;
      return;
    }
    const sql = `SELECT ${TABLES.map((t) => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(", ")}`;
    const counted = wrangler(["d1", "execute", DB, "--local", "--persist-to", temp, "--command", sql, "--json"]);
    if (counted.status !== 0) {
      console.error(counted.stdout, counted.stderr);
      process.exitCode = 1;
      return;
    }
    const counts = JSON.parse(counted.stdout.slice(counted.stdout.indexOf("[")))[0].results[0];
    console.log(`복원 확인: ${file}\n`);
    for (const table of TABLES) console.log(`  ${table.padEnd(18)} ${String(counts[table]).padStart(6)}줄`);
    console.log("\n복원이 잘 됐어요. 앱의 단어장·시험 기록 수와 비슷한지 한 번 견줘 보세요.");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const [command, file] = process.argv.slice(2);
if (command === "check") check(file);
else backup();

/**
 * 텔레그램 미션 회귀 테스트 (PROJECT-PAGES.md M4).
 *
 * 위젯 서명 검증 · 계정 값(HMAC) · 템플릿 검사. 봇 API 는 부르지 않는다.
 *
 *   pnpm check
 */
import {createHash, createHmac} from "node:crypto";

const {verifyTelegramAuth, telegramIdentityHandle, classifyMembership, consumeTelegramAuth} = await import("../lib/server/telegram.js");
const {missionProblem, missionTermsProblem, missionAccessProblem} = await import("../lib/core/mission.js");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const TOKEN = "123456789:AAEhBP0av28d0Ls8xyz-TEST-TOKEN-NOT-REAL0";
const NOW = 1_760_000_000;
/** 텔레그램 문서의 방식 그대로 서명한다 — 서버 구현과 따로 계산해 대조한다 */
function sign(user: Record<string, string | number>, token = TOKEN) {
  const check = Object.keys(user).sort().map((k) => `${k}=${user[k]}`).join("\n");
  const key = createHash("sha256").update(token).digest();
  return {...user, hash: createHmac("sha256", key).update(check).digest("hex")};
}
const user = {id: 4242, first_name: "Kim", username: "kim_naru", auth_date: NOW - 60};

console.log("1) 위젯 서명");
const good = verifyTelegramAuth(sign(user), TOKEN, NOW);
ok("제대로 서명된 값은 통과", good.ok && good.userId === 4242);
ok("한 칸이라도 바꾸면 거부", !verifyTelegramAuth({...sign(user), id: 4243}, TOKEN, NOW).ok);
ok("다른 봇 토큰으로 서명하면 거부", !verifyTelegramAuth(sign(user, "999:OTHERBOTTOKENOTHERBOTTOKENOTHERBOT"), TOKEN, NOW).ok);
const old = verifyTelegramAuth(sign({...user, auth_date: NOW - 20 * 60}), TOKEN, NOW);
ok("15분이 지난 값은 만료", !old.ok && old.code === "tg_auth_expired");
ok("hash 가 없으면 거부", !verifyTelegramAuth({...user}, TOKEN, NOW).ok);
ok("객체가 아니면 거부", !verifyTelegramAuth("x", TOKEN, NOW).ok);

console.log("2) 계정 값");
const SECRET = "s".repeat(40);
ok("같은 사람은 같은 값", telegramIdentityHandle(4242, SECRET) === telegramIdentityHandle(4242, SECRET));
ok("다른 사람은 다른 값", telegramIdentityHandle(4242, SECRET) !== telegramIdentityHandle(4243, SECRET));
ok("비밀이 다르면 다른 값 (그래서 비밀을 바꾸면 안 된다)", telegramIdentityHandle(4242, SECRET) !== telegramIdentityHandle(4242, "t".repeat(40)));
ok("user id 가 값에 그대로 드러나지 않는다", !telegramIdentityHandle(4242, SECRET).includes("4242"));

console.log("3) 템플릿");
const TG = (chat: unknown, url?: unknown) => ({template: "telegram_join", params: url === undefined ? {chat} : {chat, url}, rules: []});
ok("공개 그룹 @이름", missionProblem(TG("@naru_group") as any) === null);
ok("비공개 그룹 숫자 id", missionProblem(TG("-1001234567890", "https://t.me/+v7UsTRF2viczYmY1") as any) === null);
ok("chat 이 없으면 거부", missionProblem(TG(undefined) as any) !== null);
ok("t.me 가 아닌 초대 링크 거부", missionProblem(TG("@naru_group", "https://evil.com/x") as any) !== null);
ok("1인 1회가 아니면 거부", missionTermsProblem([{mission: TG("@naru_group"), perPerson: 2, requirePreApproval: false}] as any) !== null);
ok("평판 모집만", missionAccessProblem("open", [{mission: TG("@naru_group")}] as any) !== null);

console.log("4) M4 코드 리뷰에서 나온 것");
const st = (b: unknown) => classifyMembership(b).status;
ok("멤버 · 관리자 · 만든 사람은 가입", st({ok: true, result: {status: "member"}}) === "member" && st({ok: true, result: {status: "creator"}}) === "member");
ok("제한됐지만 멤버면 가입", st({ok: true, result: {status: "restricted", is_member: true}}) === "member");
ok("나간 사람 · 쫓겨난 사람은 미가입", st({ok: true, result: {status: "left"}}) === "not_member" && st({ok: true, result: {status: "kicked"}}) === "not_member");
ok("user not found 는 미가입", st({ok: false, error_code: 400, description: "Bad Request: user not found"}) === "not_member");
ok("봇이 그룹에 없으면 모름", st({ok: false, error_code: 400, description: "Bad Request: chat not found"}) === "unreadable");
ok("명단을 못 보면 모름", st({ok: false, error_code: 400, description: "Bad Request: member list is inaccessible"}) === "unreadable");
ok("슈퍼그룹 전환인데 새 id 가 없으면 모름", st({ok: false, error_code: 400, description: "Bad Request: group chat was upgraded to a supergroup chat"}) === "unreadable");
ok("봇이 쫓겨났으면 모름", st({ok: false, error_code: 403, description: "Forbidden: bot was kicked"}) === "unreadable");
const mig = classifyMembership({ok: false, error_code: 400, description: "Bad Request: group chat was upgraded to a supergroup chat", parameters: {migrate_to_chat_id: -1001234567890}});
ok("슈퍼그룹 전환은 새 id 를 따라간다", mig.status === "migrated" && (mig as any).to === "-1001234567890");
ok("위젯 값은 한 번만", consumeTelegramAuth("h1", NOW) && !consumeTelegramAuth("h1", NOW + 1));
ok("만료된 기록은 잊는다", consumeTelegramAuth("h1", NOW + 16 * 60));
ok("양수 chat id(개인 대화)는 거부", missionProblem(TG("1234567890") as any) !== null);

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 텔레그램 전부 통과");

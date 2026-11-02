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
{
  const {migrationTarget} = await import("../lib/server/telegram.js");
  ok("전환 응답에서 새 id 를 꺼낸다 (가입 이벤트 매칭)", migrationTarget({ok: false, parameters: {migrate_to_chat_id: -1004365925140}}) === "-1004365925140");
  ok("전환이 아니면 null", migrationTarget({ok: true, result: 6}) === null && migrationTarget(null) === null);
}
ok("위젯 값은 한 번만", consumeTelegramAuth("h1", NOW) && !consumeTelegramAuth("h1", NOW + 1));
ok("만료된 기록은 잊는다", consumeTelegramAuth("h1", NOW + 16 * 60));
ok("양수 chat id(개인 대화)는 거부", missionProblem(TG("1234567890") as any) !== null);

/* 봇 이벤트 — 들어가는 순간 적립 (2026-10-15 · TODO.md §3.8) */
{
  const {parseTelegramUpdate, parseDiscordDispatch} = await import("../lib/server/botEvents.js");
  const cm = (was: string, now: string, extra: Record<string, unknown> = {}) => ({update_id: 1, chat_member: {chat: {id: -100123}, old_chat_member: {status: was}, new_chat_member: {status: now, user: {id: 42}, ...extra}}});
  const j = parseTelegramUpdate(cm("left", "member"));
  ok("나가 있던 사람이 들어오면 가입", j?.kind === "join" && (j as any).userId === 42 && (j as any).chat === "-100123");
  const pub = parseTelegramUpdate({chat_member: {chat: {id: -1007, username: "bitbake_kr"}, old_chat_member: {status: "left"}, new_chat_member: {status: "member", user: {id: 1}}}});
  ok("공개 그룹은 @이름으로도 맞춘다 (미션 chat 이 @이름일 수 있다)", JSON.stringify((pub as any)?.names) === JSON.stringify(["-1007", "@bitbake_kr"]));
  ok("이미 들어가 있던 사람의 권한 변경은 가입이 아님", parseTelegramUpdate(cm("member", "administrator")) === null);
  ok("나가면 가입이 아님", parseTelegramUpdate(cm("member", "left")) === null);
  ok("제한된 멤버도 is_member 면 가입", parseTelegramUpdate(cm("left", "restricted", {is_member: true}))?.kind === "join");
  ok("봇이 들어온 건 가입이 아님", parseTelegramUpdate({chat_member: {chat: {id: -1}, old_chat_member: {status: "left"}, new_chat_member: {status: "member", user: {id: 7, is_bot: true}}}}) === null);
  const bot = parseTelegramUpdate({my_chat_member: {chat: {id: -1009, title: "BitBake KR", type: "supergroup"}, from: {id: 5}, new_chat_member: {status: "administrator"}}});
  ok("봇 추가는 넣은 사람과 함께 남긴다", bot?.kind === "bot" && (bot as any).from === 5 && (bot as any).title === "BitBake KR");
  ok("디스코드 가입 디스패치", JSON.stringify(parseDiscordDispatch("GUILD_MEMBER_ADD", {guild_id: "9", user: {id: "8"}})) === JSON.stringify({userId: "8", guild: "9"}));
  ok("디스코드 다른 이벤트 · 봇은 무시", parseDiscordDispatch("MESSAGE_CREATE", {}) === null && parseDiscordDispatch("GUILD_MEMBER_ADD", {guild_id: "9", user: {id: "8", bot: true}}) === null);
}
{
  const {rememberPending, takePending} = await import("../lib/server/joinCredit.js");
  /* 색인기 DB 로 옮기면서 비동기가 됐다 (MISSION-GAPS.md D2) — INDEXER_URL 이 비면 메모리 판으로 돈다 */
  await rememberPending("tg", "h", 1000000, 3);
  await rememberPending("tg", "h", 1000001, 3);
  const first = await takePending("tg", "h", 1000000);
  const again = await takePending("tg", "h", 1000000);
  ok("참여 전 가입은 그 캠페인 참여 때 꺼낸다", first.join() === "3" && again.length === 0);
  ok("다른 캠페인 몫은 남는다", (await takePending("tg", "h", 1000001)).join() === "3");
}

{
  /* 연결 직후 가입 이벤트 — 색인기가 아직 신원을 모를 때도 방금 묶은 지갑을 찾는다 (2026-10-22 QA) */
  const {rememberIssuedIdentity, withRecentIdentities} = await import("../lib/server/identity.js");
  const id = (uid: string, address: string) => ({address: address as `0x${string}`, platform: "TelegramUser", handle: "h1", authorId: "h1", followers: 0, verifiedAt: 0, sourceHash: "0x00" as `0x${string}`, uid: uid as `0x${string}`});
  rememberIssuedIdentity(id("0xaa", "0x0000000000000000000000000000000000000001"));
  ok("색인에 없는 방금 발급한 신원을 덧붙인다", withRecentIdentities([]).length === 1);
  ok("색인에 이미 있으면 겹치지 않는다", withRecentIdentities([id("0xAA", "0x0000000000000000000000000000000000000001")]).length === 1);
  ok("주소로 거를 때 남의 것은 안 붙인다", withRecentIdentities([], "0x0000000000000000000000000000000000000002").length === 0);
  rememberIssuedIdentity(id("0xbb", "0x0000000000000000000000000000000000000003"), Date.now() - 16 * 60_000);
  ok("15분 지난 것은 버린다 (색인기가 따라잡았다)", !withRecentIdentities([]).some((x) => x.uid === "0xbb"));
}

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 텔레그램 전부 통과");

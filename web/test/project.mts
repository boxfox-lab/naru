/**
 * 프로젝트 레코드 회귀 테스트 (PROJECT-PAGES.md M2).
 *
 * slug 규칙 · 레코드 검사 · 체인 레코드 → 현재 프로젝트 정리(첫 소유자 우선 · 수정 · X 중복).
 *
 *   pnpm check
 */
const {slugProblem, projectProblem, resolveProjects, slugForXHandle, sameRecord, projectBrands, isProjectBrand} = await import("../lib/core/project.js");
const {buildLeaderboards} = await import("../lib/server/projectPage.js");
const {encodeProject, decodeProject, PROJECT_SCHEMA_UID, PROJECT_SCHEMA_DEF} = await import("../lib/chain/project.js");
const {keccak256, encodePacked, encodeAbiParameters} = await import("viem");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const A = "0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa";
const B = "0xBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBb";
const rec = (over: any = {}) => ({
  v: 1 as const, slug: "kachi", name: "Kachi", about: "한 줄", links: {site: "https://kachi.xyz"},
  xHandle: "kachidotxyz", xAuthorId: "111", ...over,
});
const entry = (owner: string, over: any = {}, time = 1, revoked = false) => ({uid: `0x${time}`, owner, time, record: rec(over), revoked});

console.log("1) slug");
ok("소문자·숫자·하이픈", slugProblem("giwa-swap2") === null);
ok("대문자 거부", slugProblem("Kachi") === "format");
ok("하이픈으로 끝나면 거부", slugProblem("kachi-") === "format");
ok("두 글자 거부", slugProblem("ab") === "format");
ok("예약어 거부", slugProblem("app") === "reserved" && slugProblem("naru") === "reserved");
ok("운영 도구는 예약어 허용", slugProblem("naru", {allowReserved: true}) === null);

console.log("2) 레코드 검사");
ok("정상 레코드", projectProblem(rec()) === null);
ok("http 링크 거부", projectProblem(rec({links: {site: "http://kachi.xyz"}})) === "url");
ok("javascript: 거부", projectProblem(rec({logo: "javascript:alert(1)"})) === "url");
ok("t.me 가 아닌 텔레그램 거부", projectProblem(rec({links: {telegram: "https://evil.com/x"}})) === "telegram");
ok("불변 식별자 없으면 거부", projectProblem(rec({xAuthorId: ""})) === "x_author_id");

console.log("3) 체인 레코드 → 프로젝트");
const m1 = resolveProjects([entry(A), entry(B, {name: "가짜 Kachi", xAuthorId: "222"}, 2)]);
ok("첫 소유자가 이긴다", m1.get("kachi")?.owner === A && m1.get("kachi")?.name === "Kachi");
const m2 = resolveProjects([entry(A), entry(A, {name: "Kachi v2"}, 2)]);
ok("같은 소유자의 나중 레코드는 수정", m2.get("kachi")?.name === "Kachi v2");
const m3 = resolveProjects([entry(A), entry(B, {slug: "kachi2"}, 2)]);
ok("같은 X 로 다른 slug 는 무시", !m3.has("kachi2"));
const m4 = resolveProjects([entry(A), entry(A, {xAuthorId: "333", xHandle: "kachi_new"}, 2), entry(B, {slug: "other"}, 3)]);
ok("수정으로 X 를 바꾸면 옛 X 는 풀린다", m4.get("other")?.owner === B);
const m5 = resolveProjects([entry(A, {slug: "Bad Slug"})]);
ok("형식이 틀린 레코드는 무시", m5.size === 0);

console.log("4) 인코딩 · 스키마");
const enc = encodeProject(rec());
ok("왕복", decodeProject(enc)?.name === "Kachi");
/* 디코딩 전에 slug 칸으로 거르는데, JSON 안의 slug 가 다르면 그 거름이 거짓말이 된다 */
const mismatched = encodeAbiParameters([{type: "string"}, {type: "string"}], ["kachi", JSON.stringify(rec({slug: "other"}))]);
ok("slug 칸과 JSON 의 slug 가 다르면 거부", decodeProject(mismatched) === null);
ok("스키마 UID = keccak(def, 0, true)",
  PROJECT_SCHEMA_UID === keccak256(encodePacked(["string", "address", "bool"], [PROJECT_SCHEMA_DEF, "0x0000000000000000000000000000000000000000", true])));

console.log("5) 코드 리뷰에서 나온 것");
/* H1: 수정 두 번 뒤 마지막 것만 철회하고 B 에게 이전 — 옛 레코드가 되살아나면 안 된다 */
const moved = resolveProjects([
  entry(A, {}, 1), entry(A, {name: "Kachi v2"}, 2, true), entry(B, {name: "Kachi (B)", xAuthorId: "444", xHandle: "kachi_b"}, 3),
]);
ok("철회는 그 소유자의 앞선 레코드까지 놓는다", moved.get("kachi")?.owner === B);
ok("철회한 소유자의 옛 X 도 풀린다", resolveProjects([
  entry(A, {}, 1), entry(A, {}, 2, true), entry(B, {slug: "other"}, 3),
]).get("other")?.owner === B);
ok("철회 뒤에 같은 소유자가 다시 받을 수 있다", resolveProjects([
  entry(A, {}, 1, true), entry(A, {name: "다시"}, 5),
]).get("kachi")?.name === "다시");
/* M3: 칸이 빠진 레코드 하나가 전체를 죽이면 안 된다 */
const broken = {uid: "0xbad", owner: A, time: 0, record: {v: 1, slug: "bad", name: "x", links: {}} as any};
let threw = false;
let survived: any;
try { survived = resolveProjects([broken, entry(B, {slug: "fine", xAuthorId: "555"}, 2)]); } catch { threw = true; }
ok("칸이 빠진 레코드는 그 하나만 버린다", !threw && survived.has("fine") && !survived.has("bad"));
ok("X 핸들 → slug", slugForXHandle("Kachi_xyz") === "kachi-xyz" && slugForXHandle("@ab") === null);
ok("같은 레코드는 같다", sameRecord(rec(), rec()) && !sameRecord(rec(), rec({about: "다름"})));
/* M5: 같은 심볼, 다른 토큰 */
const camp = (id: number, token: string, chainToken: string) => ({onchainId: id, token, chainToken, tokenDecimals: 18}) as any;
const boards = buildLeaderboards(
  [camp(1, "USDC", "0x1111"), camp(2, "USDC", "0x2222")],
  [{campaignId: 1, influencer: A, amountRaw: 10n ** 18n}, {campaignId: 2, influencer: A, amountRaw: 5n * 10n ** 18n},
    {campaignId: 2, influencer: B, amountRaw: 7n * 10n ** 18n}, {campaignId: 9, influencer: B, amountRaw: 1n}],
  new Map([[A.toLowerCase(), "alice"]]),
);
ok("같은 심볼이라도 토큰 주소가 다르면 따로 센다", boards.length === 2);
const b2 = boards.find((b: any) => b.tokenAddress === "0x2222");
ok("순위는 큰 금액부터", b2?.rows[0].address === B.toLowerCase() && b2?.rows[0].amount === 7);
ok("핸들을 붙인다", boards.find((b: any) => b.tokenAddress === "0x1111")?.rows[0].handle === "alice");

/* v1 지급(Paid)과 v2 적립(Accrued)이 같은 토큰이면 한 순위표로 합친다 — 옛 캠페인을 v2 로 옮겨도 순위가 이어진다 */
const merged = buildLeaderboards(
  [camp(13, "KRWx", "0xkrw"), camp(1000003, "KRWx", "0xKRW")],
  [{campaignId: 13, influencer: A, amountRaw: 3n * 10n ** 18n}, {campaignId: 1000003, influencer: A, amountRaw: 2n * 10n ** 18n}],
  new Map(),
);
ok("v1 지급 + v2 적립이 같은 토큰이면 합친다", merged.length === 1 && merged[0].rows[0].amount === 5);

/* 편집 화면의 칸 검사 — 서버(projectProblem)와 같은 규칙 (2026-10-15) */
{
  const {projectFieldProblem} = await import("../lib/core/project.js");
  ok("이름: 비면 · 40자 넘으면 name", projectFieldProblem("name", " ") === "name" && projectFieldProblem("name", "a".repeat(41)) === "name" && projectFieldProblem("name", "BitBake") === null);
  ok("소개: 160자까지", projectFieldProblem("about", "a".repeat(160)) === null && projectFieldProblem("about", "a".repeat(161)) === "about");
  ok("주소: 비우면 지우기라 문제 아님", projectFieldProblem("site", "") === null && projectFieldProblem("logo", "  ") === null);
  ok("주소: https 만", projectFieldProblem("site", "http://bitbake.io") === "url" && projectFieldProblem("site", "https://bitbake.io") === null);
  ok("텔레그램: t.me 모양만", projectFieldProblem("telegram", "https://telegram.me/x") === "telegram" && projectFieldProblem("telegram", "https://t.me/bitbake_kr") === null);
}

/* 관리 대시보드 시즌 합계 (2026-10-15) */
{
  const {seasonStats} = await import("../lib/core/seasonStats.js");
  const D = 86_400_000;
  const now = Date.UTC(2026, 9, 15);
  const term = (unitPrice: number, budget: number, spent: number) => ({unitPrice, budget, spent}) as never;
  const c = {createdAt: now - 10 * D, deadlineDays: 30, status: "active", terms: [term(5000, 1_000_000, 500_000), term(10000, 100_000, 95_000)]} as never;
  const s = seasonStats(c, now);
  ok("합계 · 남은 예산", s.budget === 1_100_000 && s.spent === 595_000 && s.left === 505_000);
  ok("하루 평균 = 적립 ÷ 지난 날", s.perDay === 59_500 && s.daysLeft === 20);
  ok("예상은 예산을 넘지 않는다", s.projected === 1_100_000 && s.leftAtEnd === 0);
  ok("항목: 완료 · 상한 · 바닥 임박(10% 밑)", s.terms[0].done === 100 && s.terms[0].cap === 200 && !s.terms[0].low && s.terms[1].low && s.terms[1].left === 5_000);
  const slow = seasonStats({...(c as object), terms: [term(5000, 1_000_000, 100_000)]} as never, now);
  ok("느리면 남을 돈이 생긴다", slow.leftAtEnd === 1_000_000 - (100_000 + 10_000 * 20));
  const ended = seasonStats(c, now + 40 * D);
  ok("마감 뒤에는 끝남 · 남은 날 0", !ended.active && ended.daysLeft === 0);
}

{
  /* 소유 지갑을 옮긴 프로젝트 — 예전 광고주 캠페인도 그 프로젝트 것으로 센다 (2026-11-10 키 교체) */
  const naru = {slug: "naru", owner: "0x27369b9F11645107A656681B0e2Af0031541Cd7d"};
  ok("naru: 새 소유 지갑이 먼저, 예전 광고주가 뒤", JSON.stringify(projectBrands(naru)) === JSON.stringify(["0x27369b9f11645107a656681b0e2af0031541cd7d", "0xacac15ce971d48012c26acbdf2ae62dd8446dcf2", "0x0e260345baacf04437775dd407dd63e05772f4a1"]));
  ok("naru: 예전 광고주 캠페인도 naru 것", isProjectBrand(naru, "0x0E260345BAACF04437775dD407DD63e05772f4a1"));
  ok("naru: 이관받은 광고주(0xaCAc) 캠페인도 naru 것", isProjectBrand(naru, "0xaCAc15ce971D48012c26aCbDF2ae62DD8446dCF2"));
  ok("naru: 새 소유 지갑 캠페인", isProjectBrand(naru, "0x27369b9f11645107a656681b0e2af0031541cd7d"));
  ok("naru: 남의 주소는 아니다", !isProjectBrand(naru, "0x0000000000000000000000000000000000000001") && !isProjectBrand(naru, null));
  ok("소유자가 아직 옛 키여도 중복이 없다", projectBrands({slug: "naru", owner: "0x0E260345BAACF04437775dD407DD63e05772f4a1"}).length === 2);
  ok("다른 프로젝트는 소유 지갑만", JSON.stringify(projectBrands({slug: "kachi", owner: "0xAbC0000000000000000000000000000000000001"})) === JSON.stringify(["0xabc0000000000000000000000000000000000001"]));
  ok("다른 프로젝트는 naru 의 예전 광고주를 못 가져간다", !isProjectBrand({slug: "kachi", owner: "0xabc0000000000000000000000000000000000001"}, "0x0e260345baacf04437775dd407dd63e05772f4a1"));
}

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 프로젝트 레코드 전부 통과");

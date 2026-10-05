/**
 * 미션 항목 회귀 테스트 (PROJECT-PAGES.md M1).
 *
 * 한 캠페인에 **규칙이 다른 트윗 미션 둘**(소개 · 주간)을 넣고, 예치 → 메타 → 판정
 * 경로를 체인 없이 관통시킨다. 옛 캠페인 경로가 그대로인지도 같이 본다.
 *
 *   pnpm check
 */
/* fund.ts 가 모듈을 읽을 때 스키마 UID 를 잡는다. 체인에 안 나가므로 아무 값이면 된다 */
process.env.NEXT_PUBLIC_SOCIAL_SCHEMA_UID ||= "0x" + "11".repeat(32);
const {GOALS, draftFromGoal} = await import("../lib/core/presets.js");
const {missionHash, missionsRootHash, missionTermsProblem, missionProblem, stableJson} = await import(
  "../lib/core/mission.js"
);
const {checkBrief, computeBriefHash, taggedHandles} = await import("../lib/core/brief.js");
const {buildCampaignMeta, campaignFromChain, metaVerified, termVerified} = await import(
  "../lib/chain/campaignMeta.js"
);
const {toChainTerms, campaignRulesHash} = await import("../lib/chain/fund.js");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

const INTRO = {
  template: "tweet" as const,
  params: {code: "NARU-S1"},
  rules: [
    {id: "m1", kind: "must" as const, text: "@narupay_com 태그", check: "mentions_any" as const,
      params: {handles: ["@narupay_com"], min: 1}},
    {id: "m2", kind: "must" as const, text: "본문 앞 세 줄에 코드", check: "code_in_head" as const},
  ],
};
const WEEKLY = {
  template: "tweet" as const,
  params: {},
  rules: [
    {id: "b1", kind: "must" as const, text: "GIWA 프로젝트 2곳 태그 (주간 미션)", check: "mentions_any" as const,
      params: {handles: ["@kachidotxyz", "@flizyapp", "@giwa_cn"], min: 2}},
    {id: "b2", kind: "forbid" as const, text: "수익 약속 금지", check: "no_return_promise" as const},
  ],
};

function missionCampaign(): any {
  const goal = GOALS.find((g: any) => g.segment === "web3") ?? GOALS[0];
  const draft: any = draftFromGoal(goal, "NARU", {});
  const base = draft.terms[0];
  const term = (id: string, mission: any) => ({
    ...base, id, kind: "post", mission, unitPrice: 500, perPerson: 1, budget: 50_000,
    requirePreApproval: false, retentionDays: 0,
  });
  return {...draft, id: "cmp_mission", terms: [term("intro", INTRO), term("weekly", WEEKLY)], rules: []};
}

console.log("1) 항목마다 해시가 따로 고정된다");
const c = missionCampaign();
const chainTerms = toChainTerms(c, [10n, 10n], 1, 18);
ok("소개 · 주간 해시가 다르다", chainTerms[0].briefHash !== chainTerms[1].briefHash);
ok("항목 해시 = missionHash", chainTerms[0].briefHash === missionHash(INTRO));
ok("캠페인 해시 = 항목 해시들의 루트", campaignRulesHash(c) === missionsRootHash([INTRO, WEEKLY]));
ok("예치 전 검사 통과", missionTermsProblem(c.terms) === null);

console.log("2) 입력값도 해시 안에 있다");
const weeklyFewerTags = {...WEEKLY, rules: [{...WEEKLY.rules[0], params: {handles: ["@kachidotxyz"], min: 1}}, WEEKLY.rules[1]]};
ok("태그 명단을 바꾸면 해시가 바뀐다", missionHash(weeklyFewerTags) !== missionHash(WEEKLY));
ok("키 순서는 해시에 영향 없다",
  missionHash({rules: INTRO.rules, params: INTRO.params, template: "tweet"} as any) === missionHash(INTRO));

console.log("3) 메타 왕복 · 항목 대조");
const meta = buildCampaignMeta(c, 18);
const chain: any = {
  id: 11, brand: "0xB0b0", deadline: Math.floor(Date.now() / 1000) + 86400, access: 2, cancelled: false,
  token: "0x0", claimGrace: 0, disputeWindow: 0, attestor: "0x0", rulesHash: campaignRulesHash(c),
  fundedRaw: 20n, releasedRaw: 0n,
  eligibility: {minScore: 0, minFollowers: 10, category: "0x" + "0".repeat(64), platform: "0x" + "0".repeat(64)},
  terms: chainTerms.map((t: any) => ({briefHash: t.briefHash, unitPriceRaw: 1n, maxUnits: 1,
    requirePreApproval: false, budgetRaw: 10n, spentRaw: 0n, retentionDays: 0})),
};
const read = JSON.parse(JSON.stringify(meta));
ok("메타 전체가 체인과 맞다", metaVerified(read, chain));
ok("항목 1 대조 통과", termVerified(read, chain, 1));
const back = campaignFromChain(chain, read);
ok("체인 → 캠페인에 미션이 살아 있다", back.terms[1].mission?.template === "tweet");

const tampered = JSON.parse(JSON.stringify(meta));
tampered.terms[1].mission.rules[0].params.handles = ["@kachidotxyz"];
ok("메타의 명단을 바꾸면 그 항목은 거부", !termVerified(tampered, chain, 1));
ok("다른 항목은 그대로 통과", termVerified(tampered, chain, 0));

console.log("4) 나중에 붙인 항목 (addTerm) — 메타가 늦어도 다른 항목은 산다");
const chainPlus = {...chain, terms: [...chain.terms, {...chain.terms[0], briefHash: missionHash(weeklyFewerTags)}]};
ok("메타가 모르는 새 항목은 거부", !termVerified(read, chainPlus, 2));
ok("기존 항목은 계속 통과", termVerified(read, chainPlus, 0) && termVerified(read, chainPlus, 1));
ok("캠페인 전체 판정은 거짓 (새 항목 메타 없음)", !metaVerified(read, chainPlus));

console.log("5) 판정 — 같은 글이 항목마다 다르게 판정된다");
const introPost = "NARU-S1\n지급이 체인에 남는 광고 @narupay_com 써봤다";
const weeklyPost = "이번 주 GIWA 소식 @kachidotxyz @flizyapp";
const passed = (checks: any[]) => checks.every((x) => x.state !== "fail");
ok("소개 글은 소개 미션 통과", passed(checkBrief(introPost, back, 0)));
ok("소개 글은 주간 미션 탈락", !passed(checkBrief(introPost, back, 1)));
ok("주간 글은 주간 미션 통과", passed(checkBrief(weeklyPost, back, 1)));
ok("주간 글은 소개 미션 탈락", !passed(checkBrief(weeklyPost, back, 0)));

console.log("6) 태그는 정확히 일치해야 한다");
ok("@giwa_cnxyz 는 @giwa_cn 이 아니다", !passed(checkBrief("@giwa_cnxyz @kachidotxyz", back, 1)));
ok("대소문자는 가리지 않는다", passed(checkBrief("@KachiDotXyz @FLIZYAPP", back, 1)));
ok("같은 곳을 두 번 태그해도 1곳", !passed(checkBrief("@kachidotxyz @kachidotxyz", back, 1)));
ok("이메일 주소는 태그가 아니다", !taggedHandles("me@flizyapp.com").has("@flizyapp"));

console.log("7) 예치 전에 막는 것");
ok("미션 · 옛 항목 섞기 거부",
  missionTermsProblem([{mission: INTRO, requirePreApproval: false}, {requirePreApproval: false}] as any) !== null);
ok("판정기 없는 템플릿 거부",
  missionTermsProblem([{mission: {...INTRO, template: "telegram_join"}, requirePreApproval: false}] as any) !== null);
ok("미션 항목 사전승인 거부",
  missionTermsProblem([{mission: INTRO, requirePreApproval: true}] as any) !== null);

console.log("8) 옛 캠페인은 옛 경로 그대로");
const legacy: any = {...missionCampaign(), terms: missionCampaign().terms.map((t: any) => ({...t, mission: undefined})),
  rules: WEEKLY.rules, briefHash: computeBriefHash(WEEKLY.rules)};
ok("옛 캠페인 해시 = 캠페인 규칙 해시", campaignRulesHash(legacy) === legacy.briefHash);
ok("옛 캠페인 항목은 캠페인 해시를 받는다",
  toChainTerms(legacy, [1n, 1n], 1, 18).every((t: any) => t.briefHash === legacy.briefHash));
const legacyMeta = JSON.parse(JSON.stringify(buildCampaignMeta(legacy, 18)));
ok("옛 메타 대조는 캠페인 해시로", metaVerified(legacyMeta, {rulesHash: legacy.briefHash, terms: []} as any));
ok("옛 캠페인은 항목 번호를 줘도 캠페인 규칙으로 판정",
  passed(checkBrief(weeklyPost, campaignFromChain({...chain, rulesHash: legacy.briefHash}, legacyMeta), 0)));

console.log("9) 코드 리뷰에서 나온 것");
/* 구 화면은 항목 번호 없이 판정한다 — 첫 게시 항목(소개)의 규칙으로 봐야 한다 */
ok("항목 번호 없으면 첫 게시 항목으로 판정 (주간 글 탈락)", !passed(checkBrief(weeklyPost, back)));
ok("항목 번호 없으면 첫 게시 항목으로 판정 (소개 글 통과)", passed(checkBrief(introPost, back)));
ok("줄 맨 앞 태그도 잡힌다", taggedHandles("@flizyapp 좋다").has("@flizyapp"));
ok("괄호 안 태그도 잡힌다", taggedHandles("(@flizyapp)").has("@flizyapp"));
let threw = false;
try { stableJson([1, , 2]); } catch { threw = true; }
ok("빈 칸 있는 배열은 거부하지 않고 null 로 메운다", !threw && stableJson([1, , 2]) === "[1,null,2]");
threw = false;
try { stableJson({d: new Date(0)}); } catch { threw = true; }
ok("Date 는 해시에 못 넣는다", threw);
ok("빈 명단 mentions_any 거부", missionProblem({...WEEKLY, rules: [{...WEEKLY.rules[0], params: {handles: []}}]} as any) !== null);
ok("명단보다 큰 min 거부", missionProblem({...WEEKLY, rules: [{...WEEKLY.rules[0], params: {handles: ["@a1"], min: 2}}]} as any) !== null);
ok("코드 없는 code_in_head 거부", missionProblem({...INTRO, params: {}}) !== null);
ok("기계 판정 규칙 없는 미션 거부",
  missionProblem({template: "tweet", params: {}, rules: [{id: "t", kind: "tone", text: "톤", check: "manual"}]} as any) !== null);
ok("핸들 모양이 아니면 거부", missionProblem({...WEEKLY, rules: [{...WEEKLY.rules[0], params: {handles: ["kachi"], min: 1}}]} as any) !== null);
const broken = JSON.parse(JSON.stringify(meta));
broken.terms[0].mission.params = {};
const chainBroken = {...chain, terms: [{...chain.terms[0], briefHash: missionHash(broken.terms[0].mission)}, chain.terms[1]]};
ok("해시가 맞아도 판정할 수 없는 모양이면 거부", !termVerified(broken, chainBroken, 0));
ok("체인 항목이 없으면 미션 메타는 맞지 않다", !metaVerified(read, {...chain, terms: []}));

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 미션 항목 전부 통과");

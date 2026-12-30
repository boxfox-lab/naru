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
const {missionHash, missionsRootHash, missionTermsProblem, missionProblem, stableJson, missionAccessProblem, firstPostTermId, tweetDraft} =
  await import("../lib/core/mission.js");
const {visibleText} = await import("../lib/observe/x.js");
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

console.log("10) M3 — 참여 · 초대 · 게시 유지");
const T = (mission: any, perPerson = 1) => ({mission, perPerson, requirePreApproval: false, kind: "post"});
const JOIN = {template: "join", params: {}, rules: []};
const REF = (source: number) => ({template: "referral", params: {source}, rules: []});
const KEEP = (source: number, days = 7) => ({template: "keep_post", params: {source, days}, rules: []});
const season = [T(JOIN), T(INTRO), T(REF(1), 10), T(KEEP(1))];
ok("시즌 구성 통과", missionTermsProblem(season as any) === null);
ok("참여 보상이 1인 1회가 아니면 거부", missionTermsProblem([T(JOIN, 2), T(INTRO)] as any) !== null);
ok("초대 기준이 트윗이 아니면 거부", missionTermsProblem([T(JOIN), T(INTRO), T(REF(0), 10)] as any) !== null);
ok("초대 기준이 자기 자신이면 거부", missionTermsProblem([T(INTRO), T(REF(1), 10)] as any) !== null);
ok("기준 트윗이 1인 여러 번이면 거부", missionTermsProblem([T(INTRO, 3), T(REF(0), 10)] as any) !== null);
ok("게시 유지 기간 범위 밖 거부", missionTermsProblem([T(INTRO), T(KEEP(0, 0))] as any) !== null);
ok("게시 아닌 미션에 규칙을 달면 거부", missionProblem({...JOIN, rules: [INTRO.rules[0]]} as any) !== null);
ok("참여 · 초대 보상은 평판 모집만", missionAccessProblem("open", season as any) !== null && missionAccessProblem("reputation", season as any) === null);
ok("구 화면은 참여 보상이 아니라 첫 트윗 미션으로 청구", firstPostTermId(season as any) === 1);
ok("옛 캠페인은 첫 post 항목", firstPostTermId([{kind: "referral"}, {kind: "post"}] as any) === 1);
const draft = tweetDraft(INTRO as any, "friend_a", "me");
ok("트윗 초안에 코드(앞 세 줄 안) · 필수 태그 · 초대자", draft.split("\n").slice(0, 3).includes("NARU-S1") && draft.includes("@narupay_com") && draft.includes("@friend_a"));
ok("자기 자신은 초대자로 넣지 않는다", !tweetDraft(INTRO as any, "me", "me").includes("@me"));
ok("답글 앞 자동 @ 를 뺀다", visibleText("@kachidotxyz @flizyapp 좋아요", [23, 26]) === "좋아요");
ok("이모지가 있어도 코드 포인트로 자른다", visibleText("@a 🎉 hi", [5, 7]) === "hi");
ok("범위가 없으면 그대로", visibleText("hello") === "hello");

console.log("11) M3 코드 리뷰에서 나온 것");
const {isSuperseded} = await import("../lib/observe/x.js");
ok("고친 글의 옛 판은 최신이 아니다", isSuperseded("1", ["1", "2"]) && !isSuperseded("2", ["1", "2"]) && !isSuperseded("1"));
ok("기준이 숫자가 아니면 지급 때도 거부", missionProblem({template: "referral", params: {source: "1"}, rules: []} as any) !== null);

console.log("12) M5 — 카탈로그");
const {seasonCampaign, seasonProblem, draftMission} = await import("../lib/core/catalog.js");
const COPY = {tags: (h: string[], m: number) => `${h.join(",")}:${m}`, code: (c: string) => `code ${c}`, disclosure: "ad", noPromise: "no", reply: (id: string) => `reply ${id}`, quote: (id: string) => `quote ${id}`};
const drafts: any[] = [
  {template: "join", reward: 100, slots: 50},
  {template: "tweet", reward: 500, slots: 50, tags: ["narupay_com", "@kachidotxyz"], minTags: 5, code: "S1", disclosure: true, noPromise: true},
  {template: "referral", reward: 500, slots: 50, source: 1},
  {template: "keep_post", reward: 300, slots: 50, days: 7, source: 1},
];
const s1 = seasonCampaign({brand: "Kachi", title: "Kachi S1", token: {symbol: "KCH", address: "0x" + "ab".repeat(20), decimals: 18}, days: 28, minFollowers: 10, drafts, copy: COPY});
ok("카탈로그로 만든 시즌이 예치 전 검사를 통과", seasonProblem(s1, drafts) === null, String(seasonProblem(s1, drafts)));
const tw = draftMission(drafts[1], COPY);
ok("태그에 @ 를 붙이고 min 은 명단 크기로 자른다", (tw.rules[0].params as any).handles[0] === "@narupay_com" && (tw.rules[0].params as any).min === 2);
ok("규칙 문장은 입력에서 만든다", tw.rules.some((r: any) => r.check === "code_in_head" && r.text === "code S1"));
ok("예치 총액 = 보상 × 건수 합", s1.funded === (100 + 500 + 500 + 300) * 50);
ok("유지 기간보다 청구 유예가 길다", s1.claimGraceDays >= 14);
ok("이름이 없으면 막는다", seasonProblem({...s1, title: " "}, drafts) === "title");
ok("미션이 없으면 막는다", seasonProblem(seasonCampaign({brand: "K", title: "x", token: {symbol: "K", address: "0x", decimals: 18}, days: 28, minFollowers: 10, drafts: [], copy: COPY}), []) === "no_missions");
const bad = [...drafts.slice(0, 1), {...drafts[2], source: 0}];
ok("초대 기준이 트윗이 아니면 막는다", seasonProblem(seasonCampaign({brand: "K", title: "x", token: {symbol: "K", address: "0x", decimals: 18}, days: 28, minFollowers: 10, drafts: bad, copy: COPY}), bad) !== null);

console.log("13) M5 코드 리뷰에서 나온 것");
const {MANAGE_ABI} = await import("../lib/chain/fund.js");
const {toFunctionSelector} = await import("viem");
const addTermAbi = (MANAGE_ABI as any[]).find((f) => f.name === "addTerm");
ok("addTerm 셀렉터가 배포된 컨트랙트와 같다", toFunctionSelector(addTermAbi) === "0x133b13d9", toFunctionSelector(addTermAbi));
/* 미션 추가: 메타 먼저(체인보다 한 칸 많음) → 체인 추가 */
const appended = {...back, terms: [...back.terms, {...back.terms[1], id: "extra", mission: weeklyFewerTags}]};
const metaAhead = JSON.parse(JSON.stringify(buildCampaignMeta(appended as any, 18)));
ok("메타가 체인보다 한 칸 많아도 기존 항목은 통과", metaVerified(metaAhead, chain) && termVerified(metaAhead, chain, 0));
const chainAfter = {...chain, terms: [...chain.terms, {...chain.terms[0], briefHash: missionHash(weeklyFewerTags)}]};
ok("체인에 붙인 뒤 새 항목도 통과", termVerified(metaAhead, chainAfter, 2) && metaVerified(metaAhead, chainAfter));
const base: any = {brand: "K", title: "x", token: {symbol: "KCH", address: "0x" + "ab".repeat(20), decimals: 18}, days: 28, minFollowers: 10, copy: COPY};
const frac = [{template: "join", reward: 0.4, slots: 10}];
ok("소수 보상은 막는다", seasonProblem(seasonCampaign({...base, drafts: frac}), frac) === "reward_slots");
const j1 = [{template: "join", reward: 100, slots: 10}];
ok("등록 심볼(USDT)은 막는다", seasonProblem(seasonCampaign({...base, token: {...base.token, symbol: "usdt"}, drafts: j1}), j1) === "token_symbol");
{
  const usdt = seasonCampaign({...base, token: {...base.token, symbol: "USDT"}, drafts: j1});
  ok("등록 심볼이어도 주소가 바로 그 토큰이면 통과 (새 시즌에서 KRWx 고르기)", seasonProblem(usdt, j1, usdt.tokenAddress) === null);
  ok("등록 심볼 + 다른 주소는 여전히 막는다", seasonProblem(usdt, j1, "0x" + "9".repeat(40)) === "token_symbol");
}
ok("토큰 주소가 없으면 막는다", seasonProblem(seasonCampaign({...base, token: {...base.token, address: ""}, drafts: j1}), j1) === "token_address");

console.log("13) 초대 — 상한 없음 · 유지 연동 (MISSIONS.md M5)");
const {roomLeft, referralGroup} = await import("../lib/core/mission.js");
const s15 = [T(JOIN), T(INTRO), T(REF(1), 10), T(KEEP(1)), T(JOIN), T(REF(1), 0), T(REF(3), 0)];
s15[4] = T({template: "telegram_join", params: {chat: "-5240350189"}, rules: []});
ok("#15 + 무제한 초대 + 유지 연동 초대 통과", missionTermsProblem(s15 as any) === null, String(missionTermsProblem(s15 as any)));
ok("초대 기준이 게시 유지여도 된다", missionTermsProblem([T(INTRO), T(KEEP(0)), T(REF(1), 0)] as any) === null);
ok("유지 보너스의 기준은 여전히 트윗만", missionTermsProblem([T(INTRO), T(KEEP(0)), T(KEEP(1))] as any) !== null);
ok("초대 기준 유지 항목이 깨져 있으면 거부", missionTermsProblem([T(INTRO, 2), T(KEEP(0)), T(REF(1), 0)] as any) !== null);
ok("상한 0 은 무제한", roomLeft(0, 1_000) === Infinity && roomLeft(10, 10) === 0 && roomLeft(10, 3) === 7);
ok("같은 기준의 초대 항목을 순서대로 묶는다", referralGroup(s15 as any, 1).join() === "2,5" && referralGroup(s15 as any, 3).join() === "6");
const refOnly = [{template: "join", reward: 100, slots: 10}, {template: "tweet", reward: 500, slots: 10, tags: [], minTags: 1, code: "C", disclosure: true, noPromise: true}, {template: "referral", reward: 500, slots: 10, source: 1}];
const sRef = seasonCampaign({...base, drafts: refOnly});
ok("카탈로그 초대 항목은 1인 상한이 없다", sRef.terms[2].perPerson === 0 && seasonProblem(sRef, refOnly) === null);

console.log("14) 답글 · 인용 · 온체인 tx · 프로젝트 확인 미션");
const {xPostId} = await import("../lib/core/catalog.js");
const {judgeTx} = await import("../lib/server/txMission.js");
const {replyTarget} = await import("../lib/core/mission.js");
const OFFICIAL = "2105562617200910432";
ok("글 주소에서 id 를 꺼낸다", xPostId(`https://x.com/narupay_com/status/${OFFICIAL}?s=20`) === OFFICIAL && xPostId(OFFICIAL) === OFFICIAL && xPostId("https://example.com/1") === "");
const spread = [{template: "tweet", reward: 100, slots: 10, tags: [], minTags: 1, code: "", disclosure: false, noPromise: false, reply: `https://x.com/narupay_com/status/${OFFICIAL}`}];
const sSpread = seasonCampaign({...base, drafts: spread});
ok("답글만 거는 트윗 미션도 예치된다 (기계 판정 규칙이 있다)", seasonProblem(sSpread, spread) === null, String(seasonProblem(sSpread, spread)));
const replyMission = sSpread.terms[0].mission!;
ok("답글 대상이 작성 창에 실린다", replyTarget(replyMission) === OFFICIAL);
const pass = (checks: any[]) => checks.every((c) => c.state !== "fail");
const asX = (replyTo: string | null, quoted: string | null = null) => ({platform: "x", replyTo, quoted});
ok("그 글에 단 답글은 통과", pass(checkBrief("좋아요", sSpread, 0, asX(OFFICIAL))));
ok("다른 글에 단 답글은 탈락", !pass(checkBrief("좋아요", sSpread, 0, asX("1"))));
ok("답글이 아닌 새 글은 탈락", !pass(checkBrief("좋아요", sSpread, 0, asX(null))));
ok("답글 여부를 모르는 매체는 탈락 (모름 ≠ 통과)", !pass(checkBrief("좋아요", sSpread, 0, {platform: "x"})) && !pass(checkBrief("좋아요", sSpread, 0, {platform: "telegram", replyTo: OFFICIAL})));
ok("초안 화면(관측 전)은 미룬다", checkBrief("좋아요", sSpread, 0)[0].state === "later");
const quoteDrafts = [{...spread[0], reply: "", quote: OFFICIAL}];
const sQuote = seasonCampaign({...base, drafts: quoteDrafts});
ok("인용은 통과", pass(checkBrief("보세요", sQuote, 0, asX(null, OFFICIAL))));
ok("본문에 그 글 링크가 있으면 인용으로 친다", pass(checkBrief(`보세요 https://x.com/i/status/${OFFICIAL}`, sQuote, 0, asX(null))));
ok("id 가 앞부분만 같은 링크는 아니다", !pass(checkBrief(`https://x.com/i/status/${OFFICIAL}9`, sQuote, 0, asX(null))));
ok("인용 초안에 링크가 들어간다", tweetDraft(sQuote.terms[0].mission!, null, null).includes(`/status/${OFFICIAL}`));
ok("답글 대상이 글 주소가 아니면 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...spread[0], reply: "아무거나"}]}), [{...spread[0], reply: "아무거나"}] as any) === "post_link");
ok("대상 id 없는 답글 규칙은 판정 불가로 거부", missionProblem({template: "tweet", params: {}, rules: [{id: "t5", kind: "must", text: "x", check: "replies_to", params: {}}]} as any) !== null);

const ROUTER = "0x" + "aa".repeat(20);
const USER = "0x" + "bb".repeat(20);
const txDrafts = [{template: "onchain_tx", reward: 300, slots: 50, perPerson: 3, to: ROUTER.toUpperCase().replace("0X", "0x"), since: 1_000}];
const sTx = seasonCampaign({...base, drafts: txDrafts});
const txMission = sTx.terms[0].mission!;
ok("tx 미션 예치 통과 · 주소는 소문자로 실린다", seasonProblem(sTx, txDrafts as any) === null && txMission.params.to === ROUTER && sTx.terms[0].perPerson === 3);
ok("대문자 주소가 실린 tx 미션은 거부", missionProblem({...txMission, params: {...txMission.params, to: ROUTER.toUpperCase().replace("0X", "0x")}}) !== null);
ok("since 없는 tx 미션은 거부", missionProblem({...txMission, params: {to: ROUTER}}) !== null);
ok("tx 미션은 평판 모집이 아니어도 된다", missionAccessProblem("open", sTx.terms) === null);
const facts = {status: "success" as const, from: USER, to: ROUTER, logs: [] as any[], time: 2_000};
ok("대상을 직접 부른 성공 tx 통과", judgeTx(facts, txMission, USER, 3_000).ok);
ok("라우터를 거쳐 대상이 로그만 남겨도 통과", judgeTx({...facts, to: "0x" + "cc".repeat(20), logs: [{address: ROUTER.toUpperCase().replace("0X", "0x"), topics: [], data: "0x"}]}, txMission, USER, 3_000).ok);
const code = (v: any) => (v.ok ? "ok" : v.code);
ok("남이 보낸 tx 는 탈락", code(judgeTx(facts, txMission, "0x" + "dd".repeat(20), 3_000)) === "tx_not_sender");
ok("실패한 tx 는 탈락", code(judgeTx({...facts, status: "reverted"}, txMission, USER, 3_000)) === "tx_failed");
ok("대상과 무관한 tx 는 탈락", code(judgeTx({...facts, to: "0x" + "cc".repeat(20)}, txMission, USER, 3_000)) === "tx_wrong_target");
ok("미션 전 tx 는 탈락", code(judgeTx({...facts, time: 999}, txMission, USER, 3_000)) === "tx_too_early");
ok("마감 뒤 tx 는 탈락", code(judgeTx({...facts, time: 3_001}, txMission, USER, 3_000)) === "tx_too_late");
ok("tx 대상 주소가 틀리면 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...txDrafts[0], to: "0x12"}]}), [{...txDrafts[0], to: "0x12"}] as any) === "tx_target");

const manualDrafts = [{template: "manual", reward: 2000, slots: 10, perPerson: 1, task: "밈을 만들어 텔레그램 #meme 에 올려 주세요"}];
const sManual = seasonCampaign({...base, drafts: manualDrafts});
ok("프로젝트 확인 미션 예치 통과", seasonProblem(sManual, manualDrafts as any) === null);
ok("할 일이 비면 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...manualDrafts[0], task: " "}]}), [{...manualDrafts[0], task: " "}] as any) === "manual_task");
ok("할 일이 너무 길면 판정 불가로 거부", missionProblem({template: "manual", params: {task: "x".repeat(281)}, rules: []}) !== null);
ok("1인 횟수 범위 밖은 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...manualDrafts[0], perPerson: 0}]}), [{...manualDrafts[0], perPerson: 0}] as any) === "per_person");
ok("새 템플릿도 해시가 왕복에서 같다", missionHash(JSON.parse(JSON.stringify(txMission))) === missionHash(txMission));

console.log("15) tx 조건 · 다른 체인 · 보유 · 퀴즈 · Farcaster · 디스코드");
process.env.SESSION_SECRET ||= "test-session-secret-0123456789";
const {spentBy} = await import("../lib/server/txMission.js");
const {keccak256: k256, toHex: hx} = await import("viem");
const TRANSFER = k256(hx("Transfer(address,address,uint256)"));
const SWAP = "Swap(address,uint256)";
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const USDT = "0x" + "ee".repeat(20);
const amt = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
const swapLogs = [
  {address: USDT, topics: [TRANSFER, pad(USER), pad(ROUTER)], data: amt(60n)},
  {address: USDT, topics: [TRANSFER, pad(USER), pad(ROUTER)], data: amt(50n)},
  {address: USDT, topics: [TRANSFER, pad(ROUTER), pad(USER)], data: amt(999n)},
  {address: ROUTER, topics: [k256(hx(SWAP))], data: "0x"},
];
ok("보낸 양은 참여자가 보낸 Transfer 만 더한다", spentBy(swapLogs, USDT, USER) === 110n);
const evDrafts = [{...txDrafts[0], chain: 8453, event: "Swap(address, uint256)", spendToken: USDT, spendRaw: "100", spendLabel: "100 USDT"}];
const sEv = seasonCampaign({...base, drafts: evDrafts});
const evMission = sEv.terms[0].mission!;
ok("체인 · 이벤트 · 보낸 양 조건이 실린다", seasonProblem(sEv, evDrafts as any) === null && evMission.params.chain === 8453 && evMission.params.event === SWAP);
ok("이벤트 · 양을 다 만족하면 통과", judgeTx({...facts, logs: swapLogs}, evMission, USER, 3_000).ok);
ok("이벤트가 없으면 tx_no_event", code(judgeTx({...facts, logs: swapLogs.slice(0, 2)}, evMission, USER, 3_000)) === "tx_no_event");
ok("보낸 양이 모자라면 tx_too_small", code(judgeTx({...facts, logs: [swapLogs[0], swapLogs[3]]}, evMission, USER, 3_000)) === "tx_too_small");
ok("지원 안 하는 체인은 거부", missionProblem({...evMission, params: {...evMission.params, chain: 999}}) !== null);
ok("체인 칸 없는 옛 tx 미션은 GIWA 로 통과", missionProblem(txMission) === null);
ok("이벤트 모양이 틀리면 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...evDrafts[0], event: "swap!"}]}), [{...evDrafts[0], event: "swap!"}] as any) === "tx_event");
/* 남이 보내 주는 tx — Mergit 바운티 지급. settle 은 검증자가 보내고 개발자는 topic 2, 검증자는 topic 3 */
const SETTLED = "BountySettled(uint256,address,address,uint256,uint256,bytes32)";
const MERGIT = "0x" + "a1".repeat(20);
const VERIFIER = "0x" + "c3".repeat(20);
const settleLog = (dev: string, ver = VERIFIER) => ({address: MERGIT, topics: [k256(hx(SETTLED)), amt(51n), pad(dev), pad(ver)], data: "0x"});
const bounty = {template: "onchain_tx", params: {to: MERGIT, since: 1_000, event: SETTLED, actorTopic: 2, topicIs: [`3:${VERIFIER}`], title: "Mergit 바운티", topic: "Mergit 바운티를 받은 지급 tx 해시를 넣으세요"}, rules: []} as any;
const settleFacts = {status: "success" as const, from: VERIFIER, to: MERGIT, logs: [settleLog(USER)], time: 2_000};
ok("받는 쪽 미션 — 검증자가 보낸 지급 tx 도 받은 개발자면 통과", missionProblem(bounty) === null && judgeTx(settleFacts, bounty, USER, 3_000).ok);
const other = judgeTx({...settleFacts, logs: [settleLog("0x" + "dd".repeat(20))]}, bounty, USER, 3_000) as any;
ok("남이 받은 지급 tx 는 탈락 · 받은 지갑을 돌려준다", other.code === "tx_not_actor" && other.sender === "0x" + "dd".repeat(20));
ok("한 tx 에 여러 지급 — 내 것이 뒤에 있어도 통과", judgeTx({...settleFacts, logs: [settleLog("0x" + "dd".repeat(20)), settleLog(USER)]}, bounty, USER, 3_000).ok);
ok("다른 컨트랙트가 같은 이벤트를 남기면 탈락", code(judgeTx({...settleFacts, to: "0x" + "cc".repeat(20), logs: [{...settleLog(USER), address: "0x" + "cc".repeat(20)}]}, bounty, USER, 3_000)) === "tx_wrong_target");
ok("노드가 대문자 topic 을 줘도 통과", judgeTx({...settleFacts, logs: [{...settleLog(USER), topics: settleLog(USER).topics.map((x) => x.toUpperCase().replace("0X", "0x"))}]}, bounty, USER, 3_000).ok);
ok("actorTopic 만 있고 topicIs 가 없으면 거부 (자기 승인 지급)", missionProblem({...bounty, params: {...bounty.params, topicIs: undefined}}) !== null);
ok("받는 쪽 미션에 보낸 양 조건은 거부", missionProblem({...bounty, params: {...bounty.params, spendToken: USDT, spendRaw: "1"}}) !== null);
ok("topicIs 같은 번호 두 번은 거부", missionProblem({...bounty, params: {...bounty.params, topicIs: [`3:${VERIFIER}`, `3:${USER}`]}}) !== null);
ok("topicIs 만 쓰면 보낸 주소 검사는 그대로", code(judgeTx({...settleFacts, logs: [settleLog(USER)]}, {...bounty, params: {...bounty.params, actorTopic: undefined, topicIs: [`3:${VERIFIER}`]}}, USER, 3_000)) === "tx_not_sender");
ok("공식 검증자가 아닌 지급은 탈락 (자기 바운티 자기 승인)", code(judgeTx({...settleFacts, from: USER, logs: [settleLog(USER, USER)]}, bounty, USER, 3_000)) === "tx_no_event");
ok("지급 이벤트가 없으면 탈락", code(judgeTx({...settleFacts, logs: [{...settleLog(USER), topics: [TRANSFER]}]}, bounty, USER, 3_000)) === "tx_no_event");
ok("actorTopic 은 이벤트가 있어야 한다", missionProblem({...bounty, params: {...bounty.params, event: undefined}}) !== null);
ok("actorTopic 범위 밖은 거부", missionProblem({...bounty, params: {...bounty.params, actorTopic: 4}}) !== null);
ok("topicIs 주소가 대문자면 거부", missionProblem({...bounty, params: {...bounty.params, topicIs: [`3:${VERIFIER.toUpperCase().replace("0X", "0x")}`]}}) !== null);
ok("topicIs 가 참여자 자리를 덮으면 거부", missionProblem({...bounty, params: {...bounty.params, topicIs: [`2:${VERIFIER}`]}}) !== null);
ok("actorTopic 없는 옛 미션은 여전히 보낸 주소로 본다", code(judgeTx(settleFacts, {...bounty, params: {to: MERGIT, since: 1_000, event: SETTLED}}, USER, 3_000)) === "tx_not_sender");
/* 검증자 여럿(자체 검증자를 쓰는 팀) · 자기가 건 바운티를 자기가 받는 지급 제외 — Mergit 제안 2026-12-02 */
const VERIFIER2 = "0x" + "c4".repeat(20);
const bounty2 = {...bounty, params: {...bounty.params, topicIs: [`3:${VERIFIER}|${VERIFIER2}`], actorNotCall: "getBounty(uint256):1:0"}} as any;
const {actorNotCalls, returnsActor, parseActorNotCall} = await import("../lib/server/txMission.js");
ok("검증자 여럿 · 자기 지급 제외 미션은 통과", missionProblem(bounty2) === null);
ok("검증자 목록의 둘째 검증자가 승인한 지급도 통과", judgeTx({...settleFacts, logs: [settleLog(USER, VERIFIER2)]}, bounty2, USER, 3_000).ok);
ok("검증자 목록에 없는 검증자는 탈락", code(judgeTx({...settleFacts, logs: [settleLog(USER, USER)]}, bounty2, USER, 3_000)) === "tx_no_event");
ok("검증자 목록에 같은 주소 두 번은 거부", missionProblem({...bounty2, params: {...bounty2.params, topicIs: [`3:${VERIFIER}|${VERIFIER}`]}}) !== null);
ok("검증자 목록 여섯 개는 거부", missionProblem({...bounty2, params: {...bounty2.params, topicIs: [`3:${[1, 2, 3, 4, 5, 6].map((n) => "0x" + `a${n}`.repeat(20)).join("|")}`]}}) !== null);
ok("검증자 목록에 빈 칸은 거부", missionProblem({...bounty2, params: {...bounty2.params, topicIs: [`3:${VERIFIER}|`]}}) !== null);
ok("actorNotCall 모양이 틀리면 거부", missionProblem({...bounty2, params: {...bounty2.params, actorNotCall: "getBounty(address):1:0"}}) !== null);
ok("actorNotCall 인자가 참여자 칸이면 거부", missionProblem({...bounty2, params: {...bounty2.params, actorNotCall: "getBounty(uint256):2:0"}}) !== null);
ok("actorNotCall 은 actorTopic 이 있어야 한다", missionProblem({...bounty2, params: {...bounty2.params, actorTopic: undefined, actorNotCall: "getBounty(uint256):1:0"}}) !== null);
ok("actorNotCall 풀기", JSON.stringify(parseActorNotCall("getBounty(uint256):1:0")) === JSON.stringify({fn: "getBounty(uint256)", arg: 1, word: 0}) && parseActorNotCall("x") === null);
const calls = actorNotCalls({...settleFacts, logs: [settleLog("0x" + "dd".repeat(20)), settleLog(USER)]}, bounty2, USER);
ok("물어볼 call 은 내가 받은 지급의 바운티 번호로 하나", calls !== null && calls.length === 1 && calls[0].length === 10 + 64 && calls[0].endsWith(amt(51n).slice(2)));
ok("actorNotCall 없는 미션은 묻지 않는다", actorNotCalls(settleFacts, bounty, USER)!.length === 0);
ok("바운티 번호 칸이 없는 이벤트면 묻지 않고 못 읽은 것으로", actorNotCalls({...settleFacts, logs: [{...settleLog(USER), topics: [k256(hx(SETTLED)), "0x", pad(USER), pad(VERIFIER)]}]}, bounty2, USER) === null);
ok("한 tx 에 내 지급이 여섯 건이면 못 읽은 것으로 (call 상한)", actorNotCalls({...settleFacts, logs: [1n, 2n, 3n, 4n, 5n, 6n].map((n) => ({...settleLog(USER), topics: [k256(hx(SETTLED)), amt(n), pad(USER), pad(VERIFIER)]}))}, bounty2, USER) === null);
ok("다섯 건까지는 묻는다", actorNotCalls({...settleFacts, logs: [1n, 2n, 3n, 4n, 5n].map((n) => ({...settleLog(USER), topics: [k256(hx(SETTLED)), amt(n), pad(USER), pad(VERIFIER)]}))}, bounty2, USER)!.length === 5);
ok("0 주소가 돌아오면 못 읽은 것 (지워진 기록)", returnsActor("0x" + "00".repeat(64), 0, USER) === null);
ok("앞 12바이트에 다른 값이 섞여도 같은 주소로 본다", returnsActor("0x" + "ff".repeat(12) + USER.slice(2), 0, USER) === true);
ok("돈을 건 사람이 나면 자기 지급", returnsActor(pad(USER) + "00".repeat(32), 0, USER) === true);
ok("돈을 건 사람이 남이면 통과", returnsActor(pad("0x" + "dd".repeat(20)) + "00".repeat(32), 0, USER) === false);
ok("대문자로 와도 같은 주소로 본다", returnsActor(pad(USER).toUpperCase().replace("0X", "0x"), 0, USER) === true);
ok("돌아온 값이 모자라면 못 읽은 것", returnsActor("0x", 0, USER) === null && returnsActor(undefined, 0, USER) === null);
/* 이벤트에 사람이 없는 미션 — 대상의 view 함수가 참여자를 알려 준다 (Numen 졸업 → curve(token).creator, 2026-12-13) */
const GRAD = "Graduated(address,address,uint256,uint256,uint256,uint256)";
const LAUNCHPAD = "0x" + "b7".repeat(20);
const TOKEN = "0x" + "e1".repeat(20);
const gradLog = (token = TOKEN) => ({address: LAUNCHPAD, topics: [k256(hx(GRAD)), pad(token), pad("0x" + "99".repeat(20))], data: "0x"});
const grad = {template: "onchain_tx", params: {to: LAUNCHPAD, since: 1_000, event: GRAD, actorCall: "curve(address):1:0"}, rules: []} as any;
const gradFacts = {status: "success" as const, from: "0x" + "dd".repeat(20), to: LAUNCHPAD, logs: [gradLog()], time: 2_000};
const {actorCalls, parseActorCall} = await import("../lib/server/txMission.js");
ok("actorCall 미션은 검사를 통과", missionProblem(grad) === null);
ok("actorCall 미션은 남이 보낸 tx 도 판정을 넘긴다 (참여자는 call 로 가린다)", judgeTx(gradFacts, grad, USER, 3_000).ok);
ok("actorCall 은 이벤트가 있어야 한다", missionProblem({...grad, params: {...grad.params, event: undefined}}) !== null);
ok("actorCall 과 actorTopic 은 같이 못 쓴다", missionProblem({...grad, params: {...grad.params, actorTopic: 2, topicIs: [`3:${VERIFIER}`]}}) !== null);
ok("actorCall 과 보낸 양 조건은 같이 못 쓴다", missionProblem({...grad, params: {...grad.params, spendToken: USDT, spendRaw: "1"}}) !== null);
ok("actorCall 모양이 틀리면 거부", missionProblem({...grad, params: {...grad.params, actorCall: "curve(bytes):1:0"}}) !== null && missionProblem({...grad, params: {...grad.params, actorCall: "curve(address):4:0"}}) !== null);
ok("actorCall 풀기", JSON.stringify(parseActorCall("curve(address):1:0")) === JSON.stringify({fn: "curve(address)", arg: 1, word: 0}) && parseActorCall("curve(uint256):2:3")?.word === 3 && parseActorCall("x") === null);
const gc = actorCalls({...gradFacts, logs: [gradLog(), gradLog()]}, grad);
ok("물어볼 call 은 토큰마다 하나 (같은 토큰은 한 번)", gc !== null && gc.length === 1 && gc[0].length === 10 + 64 && gc[0].endsWith(TOKEN.slice(2)));
ok("다른 컨트랙트의 같은 이벤트로는 묻지 않는다", actorCalls({...gradFacts, logs: [{...gradLog(), address: "0x" + "cc".repeat(20)}]}, grad)!.length === 0);
ok("토큰 칸이 없는 이벤트면 못 읽은 것으로", actorCalls({...gradFacts, logs: [{...gradLog(), topics: [k256(hx(GRAD))]}]}, grad) === null);
ok("actorCall 없는 옛 미션은 보낸 주소로 본다", code(judgeTx(gradFacts, {...grad, params: {to: LAUNCHPAD, since: 1_000, event: GRAD}}, USER, 3_000)) === "tx_not_sender");

/* 이벤트를 남긴 주소가 참여자 — EIP-7702 위임 계정(Leviosa). tx 는 릴레이어가 보내고 이벤트는 사용자 주소에서 나온다 (2026-12-22) */
const {isDelegatedTo} = await import("../lib/server/txMission.js");
const BATCH = "BatchExecuted(bytes32,uint256,uint256,uint8,bool)";
const SESSION = "SessionExecuted(address,bytes32,uint256,uint256)";
const DELEGATE = "0x3b091a05ce72ef813f1d2c4ecba98b4c77ded611";
const DELEGATE_OLD = "0x8741e182a22271e0ed1c7c401cd6e2437e629353";
const DELEGATE_OLD2 = "0x3db5c49dcc8573cb465fd5f8624c3cb814e3f766";
const RELAYER = "0x" + "ee".repeat(20);
const batchLog = (emitter = USER) => ({address: emitter, topics: [k256(hx(BATCH)), "0x" + "5a".repeat(32)], data: "0x"});
const lev = {template: "onchain_tx", params: {since: 1_000, chain: 91342, event: BATCH, actorEmitter: true, delegates: [DELEGATE, DELEGATE_OLD, DELEGATE_OLD2], title: "Leviosa 첫 거래", topic: "Leviosa 로 거래한 tx 해시를 넣으세요"}, rules: []} as any;
const levFacts = {status: "success" as const, from: RELAYER, to: USER, logs: [batchLog()], time: 2_000};
ok("emitter 미션은 검사를 통과 (to 없음)", missionProblem(lev) === null);
ok("릴레이어가 보낸 tx 도 내 주소가 이벤트를 남겼으면 통과", judgeTx(levFacts, lev, USER, 3_000).ok);
ok("SessionExecuted 로도 같다", judgeTx({...levFacts, logs: [{...batchLog(), topics: [k256(hx(SESSION))]}]}, {...lev, params: {...lev.params, event: SESSION}}, USER, 3_000).ok);
const levOther = judgeTx({...levFacts, logs: [batchLog("0x" + "dd".repeat(20))]}, lev, USER, 3_000) as any;
ok("남의 주소가 남긴 이벤트는 탈락 · 남긴 주소를 돌려준다", levOther.code === "tx_not_actor" && levOther.sender === "0x" + "dd".repeat(20));
ok("한 tx 에 여러 계정의 이벤트 — 내 것이 뒤에 있어도 통과", judgeTx({...levFacts, logs: [batchLog("0x" + "dd".repeat(20)), batchLog()]}, lev, USER, 3_000).ok);
ok("이벤트 서명이 다르면 tx_no_event", code(judgeTx({...levFacts, logs: [{...batchLog(), topics: [k256(hx(SESSION))]}]}, lev, USER, 3_000)) === "tx_no_event");
ok("이벤트가 아예 없으면 tx_no_event", code(judgeTx({...levFacts, logs: []}, lev, USER, 3_000)) === "tx_no_event");
ok("실패한 tx 는 탈락", code(judgeTx({...levFacts, status: "reverted"}, lev, USER, 3_000)) === "tx_failed");
ok("미션 열리기 전 · 마감 뒤 tx 는 탈락", code(judgeTx({...levFacts, time: 500}, lev, USER, 3_000)) === "tx_too_early" && code(judgeTx({...levFacts, time: 4_000}, lev, USER, 3_000)) === "tx_too_late");
ok("대소문자가 섞인 주소 · topic 도 같은 주소로 본다", judgeTx({...levFacts, logs: [{...batchLog(), address: USER.toUpperCase().replace("0X", "0x"), topics: batchLog().topics.map((x) => x.toUpperCase().replace("0X", "0x"))}]}, lev, USER, 3_000).ok);
ok("emitter 없는 옛 미션은 여전히 보낸 주소로 본다", code(judgeTx(levFacts, {...lev, params: {to: USER, since: 1_000, event: BATCH}}, USER, 3_000)) === "tx_not_sender");
/* 계정 코드 — 정확히 0xef0100 + 허용한 위임 주소 */
const designator = (d: string) => "0xef0100" + d.slice(2);
const DELEGATES = [DELEGATE, DELEGATE_OLD, DELEGATE_OLD2];
ok("현재 위임 컨트랙트면 통과", isDelegatedTo(designator(DELEGATE), DELEGATES));
ok("옛 위임 컨트랙트도 통과", isDelegatedTo(designator(DELEGATE_OLD), DELEGATES) && isDelegatedTo(designator(DELEGATE_OLD2), DELEGATES));
ok("대소문자는 가리지 않는다", isDelegatedTo(designator(DELEGATE).toUpperCase().replace("0X", "0x"), DELEGATES) && isDelegatedTo(designator(DELEGATE), DELEGATES.map((d) => d.toUpperCase().replace("0X", "0x"))));
ok("목록에 없는 위임이면 탈락", !isDelegatedTo(designator("0x" + "12".repeat(20)), DELEGATES));
ok("코드가 없는 지갑(일반 EOA)은 탈락", !isDelegatedTo("0x", DELEGATES) && !isDelegatedTo(undefined, DELEGATES));
ok("일반 컨트랙트 코드는 탈락", !isDelegatedTo("0x6080604052348015600f57600080fd5b50", DELEGATES));
ok("위임 표시 뒤에 코드가 더 붙으면 탈락", !isDelegatedTo(designator(DELEGATE) + "00", DELEGATES));
ok("위임 표시가 짧으면 탈락", !isDelegatedTo(designator(DELEGATE).slice(0, -2), DELEGATES));
ok("버전 바이트가 다르면 탈락 (0xef0101)", !isDelegatedTo("0xef0101" + DELEGATE.slice(2), DELEGATES));
ok("위임 주소가 들어 있어도 앞에 다른 바이트가 있으면 탈락", !isDelegatedTo("0x00" + designator(DELEGATE).slice(2), DELEGATES));
ok("빈 목록이면 아무것도 통과 못 한다", !isDelegatedTo(designator(DELEGATE), []));
/* 설정 검사 */
ok("delegates 가 없으면 거부", missionProblem({...lev, params: {...lev.params, delegates: undefined}}) !== null);
ok("delegates 가 빈 목록이면 거부", missionProblem({...lev, params: {...lev.params, delegates: []}}) !== null);
ok("delegates 주소 모양이 틀리면 거부", missionProblem({...lev, params: {...lev.params, delegates: ["0x1234"]}}) !== null && missionProblem({...lev, params: {...lev.params, delegates: [DELEGATE + "00"]}}) !== null);
ok("delegates 대문자 주소는 거부 (같은 주소가 다른 해시가 된다)", missionProblem({...lev, params: {...lev.params, delegates: [DELEGATE.toUpperCase().replace("0X", "0x")]}}) !== null);
ok("delegates 같은 주소 두 번은 거부", missionProblem({...lev, params: {...lev.params, delegates: [DELEGATE, DELEGATE]}}) !== null);
ok("delegates 아홉 개는 거부", missionProblem({...lev, params: {...lev.params, delegates: Array.from({length: 9}, (_, i) => "0x" + (i + 1).toString(16).padStart(40, "0"))}}) !== null);
ok("delegates 가 목록이 아니면 거부", missionProblem({...lev, params: {...lev.params, delegates: DELEGATE}}) !== null);
ok("delegates 만 있고 actorEmitter 가 없으면 거부", missionProblem({...lev, params: {...lev.params, actorEmitter: undefined}}) !== null && missionProblem({...lev, params: {...lev.params, to: ROUTER, actorEmitter: undefined}}) !== null);
ok("actorEmitter 가 true 가 아니면 거부", missionProblem({...lev, params: {...lev.params, actorEmitter: false}}) !== null && missionProblem({...lev, params: {...lev.params, actorEmitter: "true"}}) !== null);
ok("actorEmitter 는 이벤트가 있어야 한다", missionProblem({...lev, params: {...lev.params, event: undefined}}) !== null);
ok("actorEmitter 는 to 와 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, to: ROUTER}}) !== null);
ok("actorEmitter 는 actorTopic · topicIs 와 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, actorTopic: 1, topicIs: [`3:${VERIFIER}`]}}) !== null && missionProblem({...lev, params: {...lev.params, topicIs: [`3:${VERIFIER}`]}}) !== null);
ok("actorEmitter 는 actorCall · actorNotCall · 보낸 양과 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, actorCall: "curve(address):1:0"}}) !== null && missionProblem({...lev, params: {...lev.params, actorNotCall: "getBounty(uint256):1:0"}}) !== null && missionProblem({...lev, params: {...lev.params, spendToken: USDT, spendRaw: "1"}}) !== null);
ok("to 도 없고 actorEmitter 도 없으면 여전히 거부", missionProblem({template: "onchain_tx", params: {since: 1_000, chain: 91342, event: BATCH}, rules: []} as any) !== null);
ok("지원 안 하는 체인은 거부", missionProblem({...lev, params: {...lev.params, chain: 999}}) !== null);
/* H1 — 값 단위(distinctTopic · distinctActor)와는 같이 못 쓴다: 열쇠가 `ev:…` 로 바뀌어 `tx:<해시>:<지갑>` 이 아니게 된다 */
ok("actorEmitter 는 distinctTopic 과 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, distinctTopic: 1}}) !== null);
ok("actorEmitter 는 distinctActor 와 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, distinctActor: 2}}) !== null);
ok("actorEmitter 는 distinctTopic + distinctActor 한 쌍과도 같이 못 쓴다", missionProblem({...lev, params: {...lev.params, distinctTopic: 1, distinctActor: 2}}) !== null);
ok("값 단위 미션은 actorEmitter 없이는 그대로 통과한다 (옛 설정 불변)", missionProblem({template: "onchain_tx", params: {to: ROUTER, since: 1_000, chain: 91342, event: "BetPlaced(uint256,address,uint256,uint256)", distinctTopic: 1, distinctActor: 2}, rules: []} as any) === null);
/* M4 — 블록 시점 `getCode` 는 GIWA 에서만 확인했다 */
ok("actorEmitter 는 GIWA(91342) 에서 통과", missionProblem({...lev, params: {...lev.params, chain: 91342}}) === null);
ok("actorEmitter 는 chain 칸이 없어도(GIWA) 통과", missionProblem({...lev, params: {...lev.params, chain: undefined}}) === null);
const {EVM_CHAINS} = await import("../lib/chain/evmChains.js");
const OTHER_CHAINS = EVM_CHAINS.map((c) => c.id).filter((id) => id !== 91342);
ok("actorEmitter 는 다른 체인이면 거부 (지원하는 다른 체인 전부)", OTHER_CHAINS.length > 0 && OTHER_CHAINS.every((c) => missionProblem({...lev, params: {...lev.params, chain: c}}) !== null));
ok("다른 체인의 일반 tx 미션은 그대로 통과한다 (옛 설정 불변)", missionProblem({template: "onchain_tx", params: {to: ROUTER, since: 1_000, chain: 8453}, rules: []} as any) === null);
/* L3 — 0 주소는 위임 대상이 될 수 없다 */
const ZERO_ADDR = "0x" + "0".repeat(40);
ok("delegates 에 0 주소가 있으면 거부 (emitter)", missionProblem({...lev, params: {...lev.params, delegates: [ZERO_ADDR]}}) !== null && missionProblem({...lev, params: {...lev.params, delegates: [DELEGATE, ZERO_ADDR]}}) !== null);
/* 예치 경로 — 초안 → 미션, 1인 3회 (활동 지갑: 서로 다른 tx 3건) */
const levDrafts = [
  {template: "onchain_tx", reward: 10, slots: 1_000, perPerson: 1, to: "", since: 1_000, chain: 91342, event: BATCH, actorEmitter: true, delegates: DELEGATES.map((d) => d.toUpperCase().replace("0X", "0x"))},
  {template: "onchain_tx", reward: 5, slots: 3_000, perPerson: 3, to: "", since: 1_000, chain: 91342, event: BATCH, actorEmitter: true, delegates: DELEGATES},
];
const sLev = seasonCampaign({...base, drafts: levDrafts});
ok("emitter 초안 예치 통과 · to 가 없고 주소는 소문자", seasonProblem(sLev, levDrafts as any) === null && sLev.terms[0].mission!.params.to === undefined && JSON.stringify(sLev.terms[0].mission!.params.delegates) === JSON.stringify(DELEGATES));
ok("1인 상한은 항목에 그대로 실린다 (서로 다른 tx 마다 한 번씩 · 체인이 센다)", sLev.terms[0].perPerson === 1 && sLev.terms[1].perPerson === 3);
const levChain = toChainTerms(sLev, [1n, 1n], 1, 18);
ok("체인의 1인 상한(maxUnitsPerInfluencer)이 1 · 3 으로 고정된다 — 활동 지갑은 이 상한 안에서 서로 다른 tx 마다 한 번씩", levChain[0].maxUnitsPerInfluencer === 1n && levChain[1].maxUnitsPerInfluencer === 3n);
ok("delegates 없는 emitter 초안은 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], delegates: undefined}]}), [{...levDrafts[0], delegates: undefined}] as any) === "delegates");
ok("주소 모양이 틀린 delegates 초안은 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], delegates: ["0x12"]}]}), [{...levDrafts[0], delegates: ["0x12"]}] as any) === "delegates");
ok("이벤트 없는 emitter 초안은 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], event: undefined}]}), [{...levDrafts[0], event: undefined}] as any) === "tx_event");
ok("emitter 초안이 보낸 양 조건과 같이 오면 미션 검사가 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], spendToken: USDT, spendRaw: "1"}]}), [{...levDrafts[0], spendToken: USDT, spendRaw: "1"}] as any) !== null);
ok("delegates 만 있고 emitter 가 아닌 초안도 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...txDrafts[0], delegates: DELEGATES}]}), [{...txDrafts[0], delegates: DELEGATES}] as any) === "delegates");
ok("emitter 아닌 옛 초안은 to 가 여전히 필요하다", seasonProblem(seasonCampaign({...base, drafts: [{...txDrafts[0], to: ""}]}), [{...txDrafts[0], to: ""}] as any) === "tx_target");
/* 지갑을 만들었다 — 청구할 때 계정 코드를 본다 */
const {draftProblem} = await import("../lib/core/catalog.js");
const walletDrafts = [{template: "delegated_account", reward: 20, slots: 1_000, chain: 91342, delegates: DELEGATES.map((d) => d.toUpperCase().replace("0X", "0x")), title: "Create a Leviosa wallet", topic: "Switch your wallet to Leviosa, then check here."}];
const sWallet = seasonCampaign({...base, drafts: walletDrafts});
const walletMission = sWallet.terms[0].mission!;
ok("지갑 생성 미션 예치 통과 · 1인 1회 · 주소 소문자 · 이름과 안내가 실린다", seasonProblem(sWallet, walletDrafts as any) === null && sWallet.terms[0].perPerson === 1 && JSON.stringify(walletMission.params.delegates) === JSON.stringify(DELEGATES) && walletMission.params.title === "Create a Leviosa wallet");
ok("지갑 생성 미션 검사 통과", missionProblem(walletMission) === null);
ok("지갑 생성 미션은 delegates 가 있어야 한다", missionProblem({...walletMission, params: {...walletMission.params, delegates: undefined}}) !== null && missionProblem({...walletMission, params: {...walletMission.params, delegates: []}}) !== null);
ok("지갑 생성 미션은 지원하는 체인이어야 한다", missionProblem({...walletMission, params: {...walletMission.params, chain: 999}}) !== null && missionProblem({...walletMission, params: {...walletMission.params, chain: undefined}}) !== null);
ok("지갑 생성 미션 delegates 대문자 · 중복은 거부", missionProblem({...walletMission, params: {...walletMission.params, delegates: [DELEGATE.toUpperCase().replace("0X", "0x")]}}) !== null && missionProblem({...walletMission, params: {...walletMission.params, delegates: [DELEGATE, DELEGATE]}}) !== null);
ok("지갑 생성 미션은 1인 1회여야 한다", missionTermsProblem([{...sWallet.terms[0], perPerson: 2}] as any) !== null);
ok("지갑 생성 미션 delegates 에 0 주소가 있으면 거부", missionProblem({...walletMission, params: {...walletMission.params, delegates: [ZERO_ADDR]}}) !== null && missionProblem({...walletMission, params: {...walletMission.params, delegates: [DELEGATE, ZERO_ADDR]}}) !== null);
/* M2 — 근거 열쇠가 `delegated:<지갑>` 하나라 한 캠페인에 둘이면 뒤 항목은 받을 수 없다 */
{
  const second = {...sWallet.terms[0], mission: {...walletMission, params: {...walletMission.params, title: "Second wallet mission"}}};
  const two = missionTermsProblem([sWallet.terms[0], second] as any);
  ok("지갑 생성 미션 하나는 예치 전 검사를 통과한다", missionTermsProblem([sWallet.terms[0]] as any) === null);
  ok("지갑 생성 미션이 둘이면 예치 전에 거부한다", typeof two === "string" && two.includes("at most one delegated_account"), String(two));
  ok("둘째가 다른 위임 목록이어도 거부한다 (열쇠는 지갑만으로 정해진다)", String(missionTermsProblem([sWallet.terms[0], {...second, mission: {...second.mission, params: {...second.mission.params, delegates: [DELEGATE]}}}] as any)).includes("at most one delegated_account"));
  ok("지갑 생성 미션 하나 + emitter 미션 둘은 그대로 통과한다", missionTermsProblem([...sLev.terms, sWallet.terms[0]] as any) === null, String(missionTermsProblem([...sLev.terms, sWallet.terms[0]] as any)));
  ok("초안 두 개짜리 캠페인도 예치 검사에서 막힌다", seasonProblem(seasonCampaign({...base, drafts: [walletDrafts[0], {...walletDrafts[0], title: "Second"}]}), [walletDrafts[0], {...walletDrafts[0], title: "Second"}] as any) !== null);
}
ok("지갑 생성 미션 delegates 없는 초안은 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...walletDrafts[0], delegates: []}]}), [{...walletDrafts[0], delegates: []}] as any) === "delegates");
ok("지갑 생성 미션은 게시물 규칙을 받지 않는다", missionProblem({...walletMission, rules: [{id: "x", kind: "must", text: "x", check: "mentions_any", params: {handles: ["@a"], min: 1}}]}) !== null);
ok("지갑 생성 · emitter 미션은 서로 다른 해시", missionHash(walletMission) !== missionHash(sLev.terms[0].mission!));
/* H1 — 초안 검사도 던지지 않고 문제 코드를 돌려준다 */
ok("emitter 초안 + distinctTopic 은 문제 코드로 막는다 (던지지 않는다)", draftProblem({...levDrafts[0], distinctTopic: 1, distinctActor: 2} as any) === "tx_distinct_topic" && draftProblem({...levDrafts[0], distinctTopic: 1} as any) === "tx_distinct_topic" && draftProblem({...levDrafts[0], distinctActor: 2} as any) === "tx_distinct_topic");
ok("emitter 초안 + distinct 는 예치 검사에서도 막힌다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], distinctTopic: 1, distinctActor: 2}]}), [{...levDrafts[0], distinctTopic: 1, distinctActor: 2}] as any) !== null);
ok("값 단위 초안은 emitter 가 아니면 그대로 통과한다", draftProblem({template: "onchain_tx", reward: 10, slots: 10, perPerson: 3, to: ROUTER, since: 1_000, chain: 91342, event: "BetPlaced(uint256,address,uint256,uint256)", distinctTopic: 1, distinctActor: 2} as any) === null);
ok("emitter 초안의 다른 체인은 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...levDrafts[0], chain: 8453}]}), [{...levDrafts[0], chain: 8453}] as any) !== null);
ok("delegates 에 0 주소가 든 초안은 delegates 로 막는다 (emitter · 지갑 생성)", draftProblem({...levDrafts[0], delegates: [ZERO_ADDR]} as any) === "delegates" && draftProblem({...walletDrafts[0], delegates: [ZERO_ADDR]} as any) === "delegates");
/* 근거 열쇠 — 이미 적립된 열쇠와 한 글자라도 다르면 이중 지급이 열린다. 기존 모양을 그대로 쓴 값과 맞춰 본다 */
const {txEvidence} = await import("../lib/server/txMission.js");
const {delegatedEvidence} = await import("../lib/server/delegatedMission.js");
const H = "0x" + "AB".repeat(32);
const h = H.toLowerCase();
const W = "0x" + "Cd".repeat(20);
ok("열쇠: 일반 tx 미션은 tx:<해시> (소문자)", txEvidence(txMission, H, W) === `tx:${h}`);
ok("열쇠: 체인 칸이 없는 옛 미션도 tx:<해시>", txEvidence({params: {to: ROUTER, since: 1}} as any, H, W) === `tx:${h}`);
ok("열쇠: GIWA(91342) 는 체인 번호를 안 붙인다", txEvidence({params: {to: ROUTER, since: 1, chain: 91342}} as any, H, W) === `tx:${h}`);
ok("열쇠: 다른 체인은 tx:<체인>:<해시>", txEvidence({params: {to: ROUTER, since: 1, chain: 8453}} as any, H, W) === `tx:8453:${h}`);
ok("열쇠: actorTopic 은 뒤에 :<지갑> (소문자)", txEvidence(bounty, H, W) === `tx:${h}:${W.toLowerCase()}`);
ok("열쇠: actorTopic · 다른 체인은 tx:<체인>:<해시>:<지갑>", txEvidence({params: {...bounty.params, chain: 8453}} as any, H, W) === `tx:8453:${h}:${W.toLowerCase()}`);
ok("열쇠: actorEmitter 는 뒤에 :<지갑> (소문자)", txEvidence(lev, H, W) === `tx:${h}:${W.toLowerCase()}`);
ok("열쇠: actorCall(Numen 졸업) 은 지갑을 안 붙인다 — 기존 그대로", txEvidence(grad, H, W) === `tx:${h}`);
ok("열쇠: 위임 계정 미션은 delegated:<지갑>", delegatedEvidence(W) === `delegated:${W.toLowerCase()}`);
ok("delegates 가 배열이 아니어도 던지지 않고 delegates 로 막는다", ["x", 5, {}, null].every((v) => draftProblem({...levDrafts[0], delegates: v} as any) === "delegates" && draftProblem({...walletDrafts[0], delegates: v} as any) === "delegates"));
ok("delegates 안에 문자열이 아닌 칸이 있어도 던지지 않는다", draftProblem({...levDrafts[0], delegates: [5, null]} as any) === "delegates" && draftProblem({...walletDrafts[0], delegates: [5]} as any) === "delegates");
ok("delegates 칸이 아예 없는 지갑 생성 초안도 던지지 않는다 (예치 경로까지)", draftProblem({...walletDrafts[0], delegates: undefined} as any) === "delegates" && seasonProblem(seasonCampaign({...base, drafts: [{...walletDrafts[0], delegates: undefined}]}), [{...walletDrafts[0], delegates: undefined}] as any) === "delegates");
ok("지갑 생성 초안의 체인 오류는 delegates 로 안내하지 않고 예치 전 검사가 막는다", draftProblem({...walletDrafts[0], chain: 999} as any) !== "delegates" && seasonProblem(seasonCampaign({...base, drafts: [{...walletDrafts[0], chain: 999}]}), [{...walletDrafts[0], chain: 999}] as any) !== null);
ok("미션 검사의 이름 길이 오류도 delegates 로 안내하지 않는다", missionProblem({...walletMission, params: {...walletMission.params, label: "x".repeat(61)}}) !== null && draftProblem({...walletDrafts[0], title: "x".repeat(41)} as any) === "tx_title");
ok("올바른 emitter · 지갑 생성 초안은 draftProblem 통과", draftProblem(levDrafts[0] as any) === null && draftProblem(walletDrafts[0] as any) === null);

const holdDrafts = [{template: "hold", reward: 100, slots: 10, chain: 91342, token: USDT.toUpperCase().replace("0X", "0x"), minRaw: "1000000", label: "1 USDT"}];
const sHold = seasonCampaign({...base, drafts: holdDrafts});
ok("보유 미션 예치 통과 · 1인 1회 · 주소 소문자", seasonProblem(sHold, holdDrafts as any) === null && sHold.terms[0].perPerson === 1 && sHold.terms[0].mission!.params.token === USDT);
ok("보유 양이 0 이면 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...holdDrafts[0], minRaw: "0"}]}), [{...holdDrafts[0], minRaw: "0"}] as any) === "hold_token");

const {lockAnswers, matchAnswers} = await import("../lib/server/quiz.js");
const locked = lockAnswers(["GIWA", "에스크로"]);
ok("퀴즈 정답은 통과 (대소문자 · 공백 무시)", matchAnswers(locked.answerHash, ["  giwa ", "에스크로"]));
ok("퀴즈 오답은 탈락", !matchAnswers(locked.answerHash, ["giwa", "escrow"]));
ok("같은 답도 잠글 때마다 해시가 다르다 (소금을 서버가 고른다)", lockAnswers(["GIWA", "에스크로"]).answerHash !== locked.answerHash);
const quizDrafts = [{template: "quiz", reward: 50, slots: 10, questions: ["체인은?", "돈은 어디에?"], answerHash: locked.answerHash}];
const sQuiz = seasonCampaign({...base, drafts: quizDrafts});
ok("퀴즈 예치 통과 · 메타에 답이 없다", seasonProblem(sQuiz, quizDrafts as any) === null && !JSON.stringify(sQuiz.terms[0].mission).includes("GIWA"));
ok("답을 안 잠근 퀴즈는 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...quizDrafts[0], answerHash: undefined}]}), [{...quizDrafts[0], answerHash: undefined}] as any) === "quiz_unlocked");

const {repliedTo} = await import("../lib/server/farcasterMission.js");
const CAST = "0x" + "ab".repeat(20);
ok("Farcaster 답글: 부모가 맞으면 통과", repliedTo({messages: [{data: {castAddBody: {parentCastId: {fid: 3, hash: CAST.toUpperCase().replace("0X", "0x")}}}}]}, {fid: 3, hash: CAST}));
ok("Farcaster 답글: 다른 글이면 탈락", !repliedTo({messages: [{data: {castAddBody: {parentCastId: {fid: 4, hash: CAST}}}}]}, {fid: 3, hash: CAST}));
const fcDrafts = [{template: "farcaster", reward: 20, slots: 10, action: "recast", fid: 3, cast: CAST, label: "https://farcaster.xyz/dwr/0xabab"}];
ok("Farcaster 리캐스트 예치 통과", seasonProblem(seasonCampaign({...base, drafts: fcDrafts}), fcDrafts as any) === null);
ok("리캐스트인데 캐스트가 없으면 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...fcDrafts[0], cast: undefined}]}), [{...fcDrafts[0], cast: undefined}] as any) === "fc_target");
ok("팔로우는 캐스트 없이 통과", seasonProblem(seasonCampaign({...base, drafts: [{...fcDrafts[0], action: "follow", cast: undefined}]}), [{...fcDrafts[0], action: "follow", cast: undefined}] as any) === null);

process.env.DISCORD_CLIENT_ID ||= "123456789012345678";
const dc = await import("../lib/server/discord.js");
const st = dc.signState({address: USER, campaignId: 1000001, termId: 2, back: "/naru"});
ok("디스코드 state: 맞는 nonce 면 읽힌다", dc.readState(st.cookie, st.nonce)?.termId === 2);
ok("디스코드 state: nonce 가 다르면 거절", dc.readState(st.cookie, "other") === null);
ok("디스코드 state: 내용을 바꾸면 거절", dc.readState("x" + st.cookie, st.nonce) === null);
ok("디스코드 계정 값은 같은 사람이면 같다", dc.discordIdentityHandle("1", "s".repeat(32)) === dc.discordIdentityHandle("1", "s".repeat(32)));
const dcDrafts = [{template: "discord_join", reward: 100, slots: 10, guild: "123456789012345678", url: "https://discord.gg/naru"}];
const sDc = seasonCampaign({...base, drafts: dcDrafts});
ok("디스코드 미션 예치 통과 (평판 모집)", seasonProblem(sDc, dcDrafts as any) === null);
ok("디스코드 미션은 평판 모집이어야 한다", missionAccessProblem("open", sDc.terms) !== null);
ok("초대 링크 없는 디스코드 미션은 예치 전에 막는다", seasonProblem(seasonCampaign({...base, drafts: [{...dcDrafts[0], url: undefined}]}), [{...dcDrafts[0], url: undefined}] as any) === "discord_url");
const inst = new URL(dc.installUrl("https://narupay.com/api/discord/callback", "n1"));
ok("봇 설치 링크: bot 범위 · 권한 0 · 등록된 콜백 · state", inst.searchParams.get("scope") === "bot" && inst.searchParams.get("permissions") === "0" && inst.searchParams.get("redirect_uri") === "https://narupay.com/api/discord/callback" && inst.searchParams.get("state") === "n1");
ok("초대 링크가 디스코드가 아니면 거부", missionProblem({...sDc.terms[0].mission!, params: {guild: "123456789012345678", url: "https://evil.com/x"}}) !== null);

/* 한 번만 할 일 — 시즌이 바뀌어도 같은 그룹 · 서버 가입은 다시 주지 않는다 (2026-10-15) */
{
  const {onceTarget, siblingSeasons} = await import("../lib/core/mission.js");
  const tg = (chat: string) => ({template: "telegram_join" as const, params: {chat}, rules: []});
  const dcm = (guild: string) => ({template: "discord_join" as const, params: {guild}, rules: []});
  const tweet = {template: "tweet" as const, params: {}, rules: []};
  const B = "0xAbC0000000000000000000000000000000000001";
  const camps = [
    {onchainId: 1000000, brandAddress: B, terms: [{mission: tg("-100123")}, {mission: tweet}]},
    {onchainId: 1000005, brandAddress: B.toLowerCase(), terms: [{mission: tg("-100123")}]},
    {onchainId: 1000006, brandAddress: B, terms: [{mission: tg("-100999")}]},
    {onchainId: 1000007, brandAddress: "0x0000000000000000000000000000000000000002", terms: [{mission: tg("-100123")}]},
    {onchainId: 1000008, brandAddress: B, terms: [{mission: dcm("-100123")}]},
  ];
  ok("그룹 · 서버 가입만 한 번짜리다", onceTarget(tg("-1")) === "tg:-1" && onceTarget(dcm("9")) === "dc:9" && onceTarget(tweet) === null);
  const sib = siblingSeasons(camps, {id: 1000005, brand: B}, "tg:-100123");
  ok("같은 광고주 · 같은 그룹의 다른 시즌만 고른다 (주소 대소문자 무시)", JSON.stringify(sib) === JSON.stringify([1000000]));
  ok("다른 그룹 · 다른 광고주 · 다른 매체의 같은 id 는 안 고른다", !sib.includes(1000006) && !sib.includes(1000007) && !sib.includes(1000008));
  ok("자기 캠페인은 안 고른다", siblingSeasons(camps, {id: 1000000, brand: B}, "tg:-100123").join() === "1000005");
}

console.log("\n[매일 체크인 · 초대 상한 (MISSION-GAPS.md B1 · D1)]");
{
  const {dailyKey} = await import("../lib/core/mission.js");
  const {draftToTerm, seasonCampaign, seasonProblem} = await import("../lib/core/catalog.js");
  const {orderForVisitor} = await import("../components/project/missionState.js");
  const NO = {tags: () => "", code: () => "", disclosure: "", noPromise: "", reply: () => "", quote: () => ""};
  /* 한국 시간 0시에 날이 바뀐다 — UTC 14:59:59 는 그날, 15:00 은 다음 날 */
  ok("하루는 한국 시간으로 끊는다", dailyKey(Date.UTC(2026, 9, 28, 14, 59, 59)) === "20261028" && dailyKey(Date.UTC(2026, 9, 28, 15, 0, 0)) === "20261029");
  const daily = draftToTerm({template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: 300}, 0, NO);
  ok("체크인 1인 상한 = 일수", daily.perPerson === 30 && daily.maxUnits === 900);
  ok("하루 인원은 미션 값으로 싣는다(판정은 서버)", daily.mission?.params.dailyCap === 300 && missionProblem(daily.mission!) === null);
  const noCap = draftToTerm({template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: 0}, 0, NO);
  ok("하루 인원 0 은 칸을 비운다", !("dailyCap" in noCap.mission!.params));
  ok("체크인 1인 상한 0(무제한)은 막는다", missionTermsProblem([{...daily, perPerson: 0}]) !== null);
  ok("체크인 1인 상한 91 은 막는다", missionTermsProblem([{...daily, perPerson: 91}]) !== null);
  ok("체크인은 평판 모집이어야 한다", missionAccessProblem("open", [daily]) !== null && missionAccessProblem("reputation", [daily]) === null);
  const ref = draftToTerm({template: "referral", reward: 500, slots: 100, source: 1, perPerson: 20}, 2, NO);
  ok("초대 1인 상한 20 이 체인 상한으로 간다", ref.perPerson === 20);
  ok("옛 초대 초안(상한 없음)은 그대로 무제한", draftToTerm({template: "referral", reward: 500, slots: 100, source: 1}, 2, NO).perPerson === 0);
  const s = seasonCampaign({brand: "B", title: "T", token: {symbol: "NPT", address: "0x" + "ab".repeat(20), decimals: 18}, days: 30, minFollowers: 10, copy: NO,
    drafts: [{template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: 0}, {template: "join", reward: 100, slots: 100}]});
  ok("체크인이 든 새 캠페인이 예치 검사를 통과한다", seasonProblem(s, [{template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: 0}, {template: "join", reward: 100, slots: 100}]) === null, String(seasonProblem(s, [{template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: 0}])));
  {
    const tgd = {template: "telegram_join" as const, reward: 200, slots: 100, chat: "-100123"};
    ok("텔레그램: 봇이 관리자가 아니면 막는다 (C7)", draftProblem({...tgd, botAdmin: false}) === "tg_not_admin");
    ok("텔레그램: 관리자인지 모르면(안 불러옴) 막는다", draftProblem(tgd) === "tg_not_admin");
    ok("텔레그램: 관리자면 통과", draftProblem({...tgd, botAdmin: true}) === null);
    ok("텔레그램: botAdmin 은 미션에 안 실린다(해시 밖)", !("botAdmin" in draftToTerm({...tgd, botAdmin: true}, 0, NO).mission!.params));
  }
  ok("하루 인원 음수는 예치 전에 막는다", seasonProblem(s, [{template: "daily_checkin", reward: 100, slots: 900, days: 30, dailyCap: -1}]) === "daily_cap");

  /* 카드 순서 (§6 결정 4) — 처음 온 사람: 보상 큰 미션이 먼저, 체크인은 맨 앞이 아니다. 받은 적 있으면 체크인이 먼저 */
  const camp = {onchainId: 1000099, terms: [daily, {...ref, unitPrice: 500}, {...daily, unitPrice: 50, mission: {template: "join", params: {}, rules: []}}]} as any;
  const refs = [0, 1, 2].map((i) => ({campaign: camp, term: camp.terms[i], termId: i, group: [i]}));
  const first = orderForVisitor(refs as any, {session: {address: "0x1", xHandle: null}, campaigns: {1000099: {joined: true, claimed: {}, keepAvailableAt: {}}}} as any);
  ok("처음 온 사람은 보상이 가장 큰 미션이 먼저 · 체크인은 뒤", first[0].termId === 1 && first[first.length - 1].termId === 0);
  const back = orderForVisitor(refs as any, {session: {address: "0x1", xHandle: null}, campaigns: {1000099: {joined: true, claimed: {2: 1}, keepAvailableAt: {}}}} as any);
  ok("받은 적 있는 사람은 체크인이 먼저", back[0].termId === 0);
}

console.log("\n[연속 출석 보너스 daily_streak]");
{
  const {shiftDay, streakDue, streakLength, streakFromDays, streakProgress, trustToday} = await import("../lib/core/mission.js");
  const {draftToTerm, draftProblem, seasonCampaign, seasonProblem} = await import("../lib/core/catalog.js");
  const NO = {tags: () => "", code: () => "", disclosure: "", noPromise: "", reply: () => "", quote: () => ""};
  ok("날짜를 앞뒤로 민다 (달 · 해 넘김)", shiftDay("20261101", -1) === "20261031" && shiftDay("20261231", 1) === "20270101");

  const daysFrom = (end: string, n: number) => Array.from({length: n}, (_, i) => shiftDay(end, -i));
  const set = (xs: string[]) => async (d: string) => xs.includes(d);
  const T = "20261110";
  ok("연속 일수 — 끊긴 데서 멈춘다", (await streakLength(T, set([T, shiftDay(T, -1), shiftDay(T, -3)]), 30)) === 2);
  ok("연속 일수 — max 까지만 센다", (await streakLength(T, set(daysFrom(T, 20)), 7)) === 7);
  ok("7일 연속이면 오늘 준다", await streakDue(T, 7, set(daysFrom(T, 7)), set([])));
  ok("6일 연속이면 아직", !(await streakDue(T, 7, set(daysFrom(T, 6)), set([]))));
  ok("8일째는 안 준다 (어제 받았다)", !(await streakDue(T, 7, set(daysFrom(T, 8)), set([shiftDay(T, -1)]))));
  ok("14일째는 다시 준다 (7일 전 받았다)", await streakDue(T, 7, set(daysFrom(T, 14)), set([shiftDay(T, -7)])));
  ok("어제 보너스 적립이 실패했으면 오늘 준다 (8일 연속 · 보너스 없음)", await streakDue(T, 7, set(daysFrom(T, 8)), set([])));
  ok("보너스 읽기 실패는 던진다 (두 번 주지 않게)", await streakDue(T, 7, set(daysFrom(T, 7)), async () => { throw new Error("rpc"); }).then(() => false, () => true));
  ok("적립 직후 노드가 늦어 오늘이 안 보여도 7일째에 준다 (trustToday)", await streakDue(T, 7, trustToday(T, set(daysFrom(shiftDay(T, -1), 6))), set([])));
  ok("trustToday 없이 오늘이 안 보이면 못 준다 (11월 버그 재현)", !(await streakDue(T, 7, set(daysFrom(shiftDay(T, -1), 6)), set([]))));
  ok("trustToday — 지난날은 그대로 묻는다", !(await streakDue(T, 7, trustToday(T, set(daysFrom(shiftDay(T, -1), 5))), set([]))));
  ok("지난날 체크인 읽기 실패는 던진다 (조용히 안 주지 않게)", await streakDue(T, 7, trustToday(T, async () => { throw new Error("rpc"); }), set([])).then(() => false, () => true));

  ok("진척: 3일 연속 · 보너스 없음 → 3/7", JSON.stringify(streakProgress(3, null, 7)) === JSON.stringify({count: 3, left: 4}));
  ok("진척: 보너스 받은 날은 0 부터", streakProgress(7, 0, 7).count === 0);
  ok("진척: 9일 연속 · 2일 전 보너스 → 2", streakProgress(7, 2, 7).count === 2);
  const y = shiftDay(T, -1);
  const fromDays = streakFromDays(daysFrom(y, 3), [], 7, T);
  ok("날짜로 센 진척: 오늘 아직이면 어제까지 이어진 연속", fromDays.run === 3 && fromDays.count === 3 && !fromDays.checkedToday);
  ok("날짜로 센 진척: 이틀 거르면 0", streakFromDays([shiftDay(T, -2)], [], 7, T).run === 0);
  ok("날짜로 센 진척: 오늘 보너스 받았으면 0/7", streakFromDays(daysFrom(T, 7), [T], 7, T).count === 0);

  const daily = draftToTerm({template: "daily_checkin", reward: 100, slots: 900, days: 28, dailyCap: 0}, 0, NO);
  const streak = draftToTerm({template: "daily_streak", reward: 1000, slots: 400, days: 7, source: 0, perPerson: 4}, 1, NO);
  ok("보너스 항목 — 1인 상한 · 미션 값", streak.perPerson === 4 && streak.mission?.params.days === 7 && streak.mission?.params.source === 0);
  ok("보너스 미션 검사 통과", missionProblem(streak.mission!) === null && missionTermsProblem([daily, streak]) === null);
  ok("기준이 체크인이 아니면 막는다", missionTermsProblem([{...daily, mission: {template: "join", params: {}, rules: []}, perPerson: 1}, streak]) !== null);
  ok("기준이 자기 자신이면 막는다", missionTermsProblem([daily, {...streak, mission: {...streak.mission!, params: {source: 1, days: 7}}}]) !== null);
  ok("연속 일수 1 · 31 은 막는다", missionProblem({...streak.mission!, params: {source: 0, days: 1}}) !== null && missionProblem({...streak.mission!, params: {source: 0, days: 31}}) !== null);
  ok("1인 상한 0(무제한)은 막는다", missionTermsProblem([daily, {...streak, perPerson: 0}]) !== null);
  ok("보너스는 평판 모집이어야 한다", missionAccessProblem("open", [streak]) !== null);
  ok("초안 검사 — 연속 일수", draftProblem({template: "daily_streak", reward: 1000, slots: 400, days: 1, source: 0, perPerson: 4}) === "streak_days");
  const drafts = [
    {template: "daily_checkin" as const, reward: 100, slots: 900, days: 28, dailyCap: 0},
    {template: "daily_streak" as const, reward: 1000, slots: 400, days: 7, source: 0, perPerson: 4},
  ];
  const s = seasonCampaign({brand: "B", title: "T", token: {symbol: "NPT", address: "0x" + "ab".repeat(20), decimals: 18}, days: 28, minFollowers: 10, copy: NO, drafts});
  ok("체크인 + 보너스 캠페인이 예치 검사를 통과", seasonProblem(s, drafts) === null, String(seasonProblem(s, drafts)));
}

{
  console.log("\n공개 기간 · 주제 · 본문 후보 (2026-10-29)");
  const m = await import("../lib/core/mission.js");
  const {draftMission, draftProblem} = await import("../lib/core/catalog.js");
  const AD = {id: "m3", kind: "must" as const, text: "#ad", check: "ad_disclosure" as const};
  const weekly = (params: Record<string, unknown>) => ({...INTRO, params: {...INTRO.params, ...params}, rules: [...INTRO.rules, AD]}) as any;

  /* KST 주 경계 — 2026-11-04(수) 12:00 KST 의 이번 주는 11/02 00:00 ~ 11/08 23:59:59 KST */
  const wed = Date.UTC(2026, 10, 4, 3, 0, 0);
  const w0 = m.kstWeekWindow(wed, 0);
  ok("이번 주 시작 = 월 0시 KST", w0.opensAt === Date.UTC(2026, 10, 1, 15, 0, 0) / 1000, String(w0.opensAt));
  ok("이번 주 끝 = 일 23:59:59 KST", w0.closesAt === Date.UTC(2026, 10, 8, 14, 59, 59) / 1000);
  const w1 = m.kstWeekWindow(wed, 1);
  ok("다음 주는 7일 뒤", w1.opensAt - w0.opensAt === 7 * 86400);
  const sunLate = Date.UTC(2026, 10, 8, 14, 30, 0); // 일 23:30 KST
  ok("일요일 밤도 같은 주", m.kstWeekWindow(sunLate, 0).opensAt === w0.opensAt);
  const monEarly = Date.UTC(2026, 10, 8, 15, 0, 0); // 월 0:00 KST
  ok("월 0시는 새 주", m.kstWeekWindow(monEarly, 0).opensAt === w1.opensAt);

  const win = weekly({opensAt: w0.opensAt, closesAt: w0.closesAt});
  ok("기간 미션 검사 통과", m.missionProblem(win) === null, String(m.missionProblem(win)));
  ok("공개 전 = scheduled", m.missionPhase(win, w0.opensAt - 1) === "scheduled");
  ok("공개 순간 = open", m.missionPhase(win, w0.opensAt) === "open");
  ok("마감 순간까지 open", m.missionPhase(win, w0.closesAt) === "open");
  ok("마감 뒤 = ended", m.missionPhase(win, w0.closesAt + 1) === "ended");
  ok("기간 없는 미션은 언제나 open", m.missionPhase(INTRO as any, 1) === "open" && m.windowUnpayable(INTRO as any, 9e9) === null);
  ok("공개 전 지급 거절", m.windowUnpayable(win, w0.opensAt - 1) === "not_open");
  ok("마감 뒤 지급 거절", m.windowUnpayable(win, w0.closesAt + 1) === "mission_closed");
  ok("글 작성 시각 — 기간 안", m.postInWindow(win, w0.opensAt + 10) === "ok");
  ok("글 작성 시각 — 지난주 글", m.postInWindow(win, w0.opensAt - 10) === "too_early");
  ok("글 작성 시각 — 마감 뒤 글", m.postInWindow(win, w0.closesAt + 10) === "too_late");
  ok("글 작성 시각 — 모르면 거절", m.postInWindow(win, null) === "unknown");
  ok("기간 없는 미션은 작성 시각을 안 본다", m.postInWindow(INTRO as any, null) === "ok");
  ok("기간 순서가 거꾸로면 막는다", m.missionProblem(weekly({opensAt: 200, closesAt: 100})) !== null);
  ok("기간이 정수 초가 아니면 막는다", m.missionProblem(weekly({opensAt: 1.5})) !== null && m.missionProblem(weekly({closesAt: "x"})) !== null);
  ok("기간은 해시에 들어간다", m.missionHash(win) !== m.missionHash(weekly({})));

  /* 관측 장애 중에 닫힌 트윗 미션의 늦은 지급 (2026-12-19 ~ 21) */
  const out = m.POST_OUTAGES[0];
  const lateW = weekly({opensAt: out.from - 5 * 86_400, closesAt: out.to - 86_400});
  const closed = out.to - 86_400;
  ok("늦은 지급 — 장애 중에 쓴 글", m.latePostAllowed(lateW, out.from + 60, out.to + 60) === true);
  ok("늦은 지급 — 장애 전 글은 안 된다", m.latePostAllowed(lateW, out.from - 60, out.to + 60) === false);
  ok("늦은 지급 — 마감 뒤에 쓴 글은 안 된다", m.latePostAllowed(lateW, closed + 60, out.to + 60) === false);
  ok("늦은 지급 — 아직 열린 미션은 원래 입구로", m.latePostAllowed(lateW, out.from + 60, closed - 60) === false);
  ok("늦은 지급 — 지급 기한 뒤는 안 된다", m.latePostAllowed(lateW, out.from + 60, out.payUntil + 1) === false);
  ok("늦은 지급 — 작성 시각을 모르면 안 된다", m.latePostAllowed(lateW, null, out.to + 60) === false);
  ok("늦은 지급 — 장애와 무관하게 닫힌 미션은 안 된다", m.latePostAllowed(win, w0.opensAt + 10, w0.closesAt + 60) === false);
  ok("늦은 지급 — 기간 없는 미션 · 트윗 아닌 미션은 안 된다", m.latePostAllowed(INTRO as any, out.from + 60, out.to + 60) === false && m.latePostAllowed({...lateW, template: "quiz"} as any, out.from + 60, out.to + 60) === false);

  ok("주제 검사 통과", m.missionProblem(weekly({topic: "좋아하는 GIWA 프로젝트 / Your favorite GIWA project"})) === null);
  ok("주제 201자는 막는다", m.missionProblem(weekly({topic: "가".repeat(201)})) !== null);
  ok("주제는 트윗 미션만", m.missionProblem({template: "join", params: {topic: "x"}, rules: []} as any) !== null);

  /* 기간 미션은 다른 미션의 기준이 될 수 없다 — 기준이 닫히면 유지 · 초대가 영영 못 받는다 */
  const T = (mission: any, perPerson = 1) => ({mission, perPerson, requirePreApproval: false});
  const keepOnWeekly = [T(win), T({template: "keep_post", params: {source: 0, days: 7}, rules: []})];
  ok("기간 미션을 기준으로 한 유지 보너스는 막는다", (m.missionTermsProblem(keepOnWeekly as any) ?? "").includes("scheduled"));
  const keepOnIntro = [T(INTRO), T({template: "keep_post", params: {source: 0, days: 7}, rules: []})];
  ok("기간 없는 트윗 기준은 그대로", m.missionTermsProblem(keepOnIntro as any) === null, String(m.missionTermsProblem(keepOnIntro as any)));

  /* 본문 후보 */
  const texts = ["NARU 로 미션하고 바로 적립 받았다 🚢", "성과만큼 나가는 광고, NARU 써 봤어요", "GIWA 에서 NARU 미션 하는 중"];
  const withTexts = weekly({texts});
  ok("본문 후보 검사 통과", m.missionProblem(withTexts) === null, String(m.missionProblem(withTexts)));
  for (let i = 0; i < texts.length; i++) {
    const d = m.tweetDraft(withTexts, "inviter_handle", "me", i);
    const lines = d.split("\n");
    ok(`초안 ${i + 1} — 본문이 첫 줄`, lines[0] === texts[i]);
    ok(`초안 ${i + 1} — 코드가 앞 세 줄 안`, lines.slice(0, 3).includes("NARU-S1"));
    ok(`초안 ${i + 1} — 태그 · 초대자, #ad 없음`, d.includes("@narupay_com") && d.includes("@inviter_handle") && !d.includes("#ad"));
    ok(`초안 ${i + 1} — 280자 안`, [...d].length <= m.TWEET_MAX);
  }
  ok("후보 번호는 돌아간다", m.tweetDraft(withTexts, null, null, 4).startsWith(texts[1]));
  ok("후보 없는 소개 트윗은 기본 본문 다음 코드", m.DEFAULT_TWEET_TEXTS.includes(m.tweetDraft(INTRO as any, null, null).split("\n")[0]) && m.tweetDraft(INTRO as any, null, null).split("\n")[1] === "NARU-S1");
  const a = m.draftTextIndex(withTexts, "alice");
  ok("같은 사람은 같은 후보", a === m.draftTextIndex(withTexts, "ALICE") && a >= 0 && a < 3);
  const spread = new Set(["a", "b", "c", "d", "e", "f", "g", "h"].map((x) => m.draftTextIndex(withTexts, x)));
  ok("사람마다 후보가 갈린다", spread.size > 1);
  ok("후보 4개는 막는다", m.missionProblem(weekly({texts: [...texts, "넷"]})) !== null);
  ok("후보 221자는 막는다", m.missionProblem(weekly({texts: ["가".repeat(221)]})) !== null);
  ok("빈 후보는 막는다", m.missionProblem(weekly({texts: [" "]})) !== null);
  ok("세 줄 후보는 막는다 (코드가 앞 세 줄을 벗어난다)", m.missionProblem(weekly({texts: ["1\n2\n3"]})) !== null);
  /* 220자 본문 + 코드 + 태그 + 초대자 + #ad 가 280 을 넘는다 */
  /* 220자 본문 + 코드 + 태그 + 초대자(15자) + #ad = 262 — 아직 안 넘는다. 인용 링크(42자)가 붙으면 넘는다 */
  ok("220자 후보도 링크 없으면 통과", m.missionProblem(weekly({texts: ["가".repeat(220)]})) === null);
  const QUOTE = {id: "m5", kind: "must" as const, text: "인용", check: "quotes" as const, params: {post: "1234567890123456789"}};
  const quoted = {...weekly({texts: ["가".repeat(220)]}), rules: [...INTRO.rules, AD, QUOTE]};
  ok("초안이 280자를 넘으면 막는다", (m.missionProblem(quoted) ?? "").includes("280"), String(m.missionProblem(quoted)));
  ok("후보는 트윗 미션만", m.missionProblem({template: "join", params: {texts: ["x"]}, rules: []} as any) !== null);

  /* 관리 화면 초안 → 미션 */
  const NO = {tags: (h: string[]) => h.join(" "), code: (c: string) => c, disclosure: "#ad", noPromise: "", reply: () => "", quote: () => ""};
  const draft = {template: "tweet" as const, reward: 1500, slots: 3000, tags: ["@narupay_com"], minTags: 1, code: "NARU-W1", disclosure: true, noPromise: false, topic: " 주제 ", texts: [" 하나 ", "", "둘"], ...w0};
  const built = draftMission(draft, NO);
  ok("초안의 기간 · 주제 · 후보가 params 로", built.params.opensAt === w0.opensAt && built.params.closesAt === w0.closesAt && built.params.topic === "주제" && JSON.stringify(built.params.texts) === JSON.stringify(["하나", "둘"]));
  ok("기간 없는 초안은 params 가 그대로", !("opensAt" in draftMission({...draft, opensAt: undefined, closesAt: undefined, topic: "", texts: []}, NO).params));
  ok("초안 검사 — 기간 거꾸로", draftProblem({...draft, opensAt: 200, closesAt: 100}) === "window");
  ok("초안 검사 — 너무 긴 후보", draftProblem({...draft, texts: ["가".repeat(220)], quote: "https://x.com/a/status/1234567890123456789"}) === "texts");
  ok("초안 검사 — 정상", draftProblem(draft) === null, String(draftProblem(draft)));
}

{
  console.log("작성자 기준 인용 · 답글 (engages_author)");
  const {draftMission: dm, draftProblem: dp} = await import("../lib/core/catalog.js");
  const {resolveEngage} = await import("../lib/server/engage.js");
  const NARU = "1747592444491997184";
  const win = {opensAt: 1_000, closesAt: 2_000};
  const ENGAGE = {id: "t7", kind: "must" as const, text: "인용", check: "engages_author" as const, params: {authorId: NARU, handle: "@narupay_com", kinds: ["quote", "reply"] as Array<"quote" | "reply">}};
  const mission = {template: "tweet" as const, params: {code: "NARU-Q1", ...win}, rules: [{id: "t2", kind: "must" as const, text: "코드", check: "code_in_head" as const}, ENGAGE]};
  ok("기간 있는 engages_author 는 통과", missionProblem(mission) === null, String(missionProblem(mission)));
  ok("기간 없는 engages_author 는 막는다", (missionProblem({...mission, params: {code: "NARU-Q1"}}) ?? "").includes("opensAt"));
  ok("authorId 가 숫자가 아니면 막는다", missionProblem({...mission, rules: [{...ENGAGE, params: {...ENGAGE.params, authorId: "narupay"}}]}) !== null);
  ok("kinds 가 비면 막는다", missionProblem({...mission, rules: [{...ENGAGE, params: {...ENGAGE.params, kinds: []}}]}) !== null);
  ok("모르는 kind 는 막는다", missionProblem({...mission, rules: [{...ENGAGE, params: {...ENGAGE.params, kinds: ["retweet"] as any}}]}) !== null);
  ok("engages_author 만으로도 기계 판정 규칙이 된다", missionProblem({...mission, params: {...win}, rules: [ENGAGE]}) === null);

  const camp = {terms: [{mission}], rules: [], discountCode: ""} as any;
  const judge = (engage: any, window: any = win, platform = "x") => {
    const r = checkBrief("NARU-Q1\n#ad", camp, 0, {platform, engage, window: window ?? undefined});
    return r.find((c: any) => c.ruleId === "t7")?.state;
  };
  ok("기간 안 공식 글 인용 → 통과", judge({quote: {authorId: NARU, createdAt: 1_500}, reply: null}) === "pass");
  ok("기간 안 공식 글 답글 → 통과", judge({quote: null, reply: {authorId: NARU, createdAt: 1_999}}) === "pass");
  ok("다른 계정 글 → 탈락", judge({quote: {authorId: "42", createdAt: 1_500}, reply: null}) === "fail");
  ok("기간 전 공식 글 → 탈락", judge({quote: {authorId: NARU, createdAt: 999}, reply: null}) === "fail");
  ok("기간 뒤 공식 글 → 탈락", judge({quote: {authorId: NARU, createdAt: 2_001}, reply: null}) === "fail");
  ok("대상 시각을 모르면 탈락", judge({quote: {authorId: NARU, createdAt: null}, reply: null}) === "fail");
  ok("인용도 답글도 아니면 탈락", judge({quote: null, reply: null}) === "fail");
  ok("관측 정보가 없으면 탈락", judge(undefined) === "fail");
  ok("기간을 모르면 탈락", judge({quote: {authorId: NARU, createdAt: 1_500}}, null) === "fail");
  ok("X 가 아니면 탈락", judge({quote: {authorId: NARU, createdAt: 1_500}}, win, "telegram") === "fail");
  ok("초안 검수(관측 전)는 나중", checkBrief("NARU-Q1", camp, 0).find((c: any) => c.ruleId === "t7")?.state === "later");
  const quoteOnly = {...camp, terms: [{mission: {...mission, rules: [{...ENGAGE, params: {...ENGAGE.params, kinds: ["quote"]}}]}}]};
  ok("인용만 받는 미션에 답글 → 탈락", checkBrief("x", quoteOnly, 0, {platform: "x", window: win, engage: {quote: null, reply: {authorId: NARU, createdAt: 1_500}}})[0].state === "fail");

  /* 서버가 대상 글을 한 번 더 관측한다 */
  const obs = (map: Record<string, any>) => async (id: string) => map[id] ?? {status: "deleted", postId: id};
  const okObs = (authorId: string, createdAt: number) => ({status: "ok", observation: {authorId, createdAt}});
  const r1 = await resolveEngage([ENGAGE], {quoted: "11", replyTo: null}, obs({"11": okObs(NARU, 1_500)}) as any);
  ok("인용 대상의 작성자 · 시각을 채운다", r1.status === "ok" && (r1 as any).engage.quote?.authorId === NARU && (r1 as any).engage.reply === null);
  const r2 = await resolveEngage([ENGAGE], {quoted: "11"}, async () => ({status: "unavailable", reason: "429"}) as any);
  ok("관측이 안 되면 unavailable (미달 아님)", r2.status === "unavailable");
  const r3 = await resolveEngage([ENGAGE], {quoted: "11"}, obs({}) as any);
  ok("지워진 대상은 null", r3.status === "ok" && (r3 as any).engage.quote === null);
  const r4 = await resolveEngage([{id: "x", kind: "must", text: "x", check: "ad_disclosure"}], {quoted: "11"});
  ok("규칙이 없으면 관측하지 않는다", r4.status === "none");

  /* 관리 화면 초안 */
  const COPY = {tags: (h: string[]) => h.join(" "), code: (c: string) => c, disclosure: "#ad", noPromise: "", reply: () => "", quote: () => "", engage: (h: string, k: string[]) => `${h}:${k.join("+")}`};
  const d = {template: "tweet" as const, reward: 1000, slots: 100, tags: [], minTags: 1, code: "NARU-Q1", disclosure: true, noPromise: false, engage: {authorId: NARU, handle: "narupay_com", kinds: ["reply", "quote"] as Array<"quote" | "reply">}, ...win};
  const built = dm(d, COPY);
  const rule = built.rules.find((r: any) => r.check === "engages_author");
  ok("초안이 engages_author 규칙을 만든다(핸들 @ · kinds 순서 고정)", rule?.params?.handle === "@narupay_com" && JSON.stringify(rule?.params?.kinds) === JSON.stringify(["quote", "reply"]) && rule?.text === "@narupay_com:quote+reply");
  ok("초안 검사 — 기간 없으면 engage_window", dp({...d, opensAt: undefined, closesAt: undefined}) === "engage_window");
  ok("초안 검사 — 대상 id 가 이상하면 engage_target", dp({...d, engage: {...d.engage, authorId: "abc"}}) === "engage_target");
  ok("초안 검사 — 정상", dp(d) === null, String(dp(d)));
  ok("만든 미션이 검증을 통과", missionProblem(built) === null, String(missionProblem(built)));
  ok("초안엔 코드만 (대상 링크 · #ad 없음)", tweetDraft(built, null, null) === "NARU-Q1", JSON.stringify(tweetDraft(built, null, null)));
}

/* 참여 직후 체인 읽기가 뒤처져도 방금 참여시킨 지갑은 참여로 본다 (2026-11-02 #1000025) */
{
  const {markJoined, recentlyJoined} = await import("../lib/server/recentJoins.js");
  const T = 1_800_000_000_000;
  markJoined(1000025, "0xAbC0000000000000000000000000000000000001", T);
  ok("방금 참여 — 주소 대소문자와 상관없이 참여로 본다", recentlyJoined(1000025, "0xabc0000000000000000000000000000000000001", T + 5_000));
  ok("다른 캠페인은 아니다", !recentlyJoined(1000024, "0xabc0000000000000000000000000000000000001", T + 5_000));
  ok("10분이 지나면 잊는다 (그때는 체인 · 색인기가 안다)", !recentlyJoined(1000025, "0xabc0000000000000000000000000000000000001", T + 11 * 60_000));
}

{
  console.log("\n초안 칸 초기값 — 뷰티 예시는 비건 규칙이 있는 캠페인에서만 (2026-11-09)");
  const {draftSeed} = await import("../lib/core/draftSeed.js");
  const beauty = [{id: "r1", kind: "must" as const, text: "비건", check: "vegan_mention" as const},
    {id: "r2", kind: "must" as const, text: "코드", check: "code_in_head" as const}];
  ok("비건 규칙이 있으면 뷰티 예시", draftSeed(beauty, "MULGYEOL15").kind === "beauty");
  const web3 = draftSeed([{id: "r1", kind: "must", text: "코드", check: "code_in_head"},
    {id: "r3", kind: "must", text: "광고 표기", check: "ad_disclosure"}], "NARU-M1");
  ok("Web3 캠페인은 코드만 — 지어낸 후기 없음", web3.kind === "plain" && web3.text === "NARU-M1", JSON.stringify(web3));
  const mission = draftSeed(INTRO.rules, "NARU-S1");
  ok("코드 첫 줄 · 필요한 태그만", mission.kind === "plain" && mission.text === "NARU-S1\n@narupay_com", JSON.stringify(mission));
  const two = draftSeed([{id: "b", kind: "must", text: "x", check: "mentions_any", params: {handles: ["@a", "@b", "@c"], min: 2}},
    {id: "c", kind: "must", text: "y", check: "mentions_any", params: {handles: ["@A"], min: 1}}], "");
  ok("min 만큼 · 대소문자 무시 중복 제거 · 코드 없으면 안 넣음", two.kind === "plain" && two.text === "@a @b", JSON.stringify(two));
  ok("규칙이 없으면 빈 칸", JSON.stringify(draftSeed([], "X")) === JSON.stringify({kind: "plain", text: ""}));
  ok("코드 규칙이 있어도 코드가 비면 넣지 않음", (draftSeed(beauty.slice(1), "  ") as any).text === "");
}

{
  console.log("\n[Vorda × NARU 공동 미션 (2026-12-07 ~ 12-20)]");
  const m = await import("../lib/core/mission.js");
  const {seasonCampaign, seasonProblem} = await import("../lib/core/catalog.js");
  const {judgeTx} = await import("../lib/server/txMission.js");
  const {visibleMissionCampaigns, missionRefs} = await import("../components/project/missionState.js");
  const {postProof, postProofKey} = await import("../lib/server/postProof.js");
  const {keccak256, toHex} = await import("viem");
  const V = await import("../tools/vorda/campaign.mjs");
  const {ko} = await import("../lib/i18n/ko/index.js");
  const drafts = V.vordaDrafts("0x" + "ab".repeat(32));
  const NPT = "0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A";
  const c = {
    ...seasonCampaign({brand: "NARU", title: V.BRAND_INFO.title, token: {symbol: "NPT", address: NPT, decimals: 18}, days: 20, minFollowers: 10, drafts, copy: ko.project.admin.rule}),
    onchainId: 1000099,
    status: "active",
  } as any;
  ok("예치 검사 통과", seasonProblem(c, drafts, NPT) === null, String(seasonProblem(c, drafts, NPT)));
  ok("예산 490만 NPT · 미션 8개", c.funded === 4_900_000 && c.terms.length === 8, String(c.funded));
  ok("기본 미션은 5,000명 · 1인 1회", [0, 1, 2, 3, 5].every((i) => c.terms[i].maxUnits === 5_000 && c.terms[i].perPerson === 1));
  ok("액티브 트레이더는 1인 5회 · 1만 건", c.terms[4].perPerson === 5 && c.terms[4].maxUnits === 10_000);
  ok("크리에이터 수수료 500건 · 졸업 50건", c.terms[6].maxUnits === 500 && c.terms[7].maxUnits === 50);
  ok("퀴즈 답 해시가 없으면 예치 검사가 막는다", seasonProblem(c, V.vordaDrafts(), NPT) !== null);
  {
    /* 12/1 — 수수료 문구를 고쳐 항목 8 을 붙이고 6 을 내렸다 (`addVordaTerms.mts`) */
    const {isRetiredTerm} = await import("../lib/chain/index.js");
    const {draftToTerm} = await import("../lib/core/catalog.js");
    const fixes = V.vordaFixDrafts();
    const [t8, t9, t10] = fixes.map((d, i) => draftToTerm(d, 8 + i, ko.project.admin.rule));
    const all = [...c.terms, t8, t9, t10];
    ok("고친 수수료 항목: 0% 초과 안내가 들어간다", /above 0%/.test(String(t8.mission!.params.topic)), String(t8.mission!.params.topic));
    ok("고친 수수료 항목: 문구 말고는 6 과 같다", t8.unitPrice === c.terms[6].unitPrice && t8.maxUnits === c.terms[6].maxUnits && t8.mission!.params.event === c.terms[6].mission.params.event && t8.mission!.params.closesAt === c.terms[6].mission.params.closesAt);
    ok("고친 항목 3개를 붙여 11개로 미션 검사 통과", m.missionTermsProblem(all) === null && m.missionAccessProblem(c.access, all) === null, String(m.missionTermsProblem(all)));
    ok("#1000025 는 옛 Mergit 항목 3 을 내린다", isRetiredTerm(1_000_025, 3) && [0, 1, 2].every((i) => !isRetiredTerm(1_000_025, i)));
    {
      /* 12/30 — 「NARU 데일리」만 1/31 로 늘리고 Mergit 항목(4)은 12/31 23:59:59 KST 에 닫는다 */
      const {termClosesAt} = await import("../lib/chain/index.js");
      const {partnerPage, partnerPageEnd} = await import("../lib/core/partnerPages.js");
      const last = Date.parse("2026-12-31T23:59:59+09:00") / 1000;
      const jan31 = Date.parse("2027-01-31T23:59:59+09:00");
      ok("Mergit 항목은 12/31 23:59:59 KST 까지 열려 있다", termClosesAt(1_000_025, 4) === last && !isRetiredTerm(1_000_025, 4, last));
      ok("Mergit 항목은 그 뒤 닫히고 데일리 항목은 그대로다", isRetiredTerm(1_000_025, 4, last + 1) && [0, 1, 2].every((i) => !isRetiredTerm(1_000_025, i, last + 1)));
      const daily: any = {onchainId: 1_000_025, terms: Array.from({length: 5}, () => ({mission: {}})), createdAt: 0, deadlineDays: 59, deadlineAt: jan31};
      ok("Mergit 페이지의 마감은 12/31 이다", partnerPageEnd(partnerPage("mergit")!, daily) === last * 1000);
      ok("캠페인이 더 일찍 끝나면 캠페인 마감이다", partnerPageEnd(partnerPage("mergit")!, {...daily, deadlineAt: last * 1000 - 5}) === last * 1000 - 5);
      const {missionRefs, visibleMissionCampaigns} = await import("../components/project/missionState.js");
      const shown: any = {onchainId: 1_000_025, terms: [{}, {}, {}, {mission: {template: "onchain_tx", params: {}}}, {mission: {template: "onchain_tx", params: {}}}]};
      ok("Mergit 카드는 마감까지만 보인다", missionRefs(shown, last * 1000).map((r) => r.termId).join() === "4" && visibleMissionCampaigns([shown], (last + 1) * 1000).length === 0);
      ok("다른 파트너 페이지의 마감은 캠페인 그대로다", partnerPageEnd(partnerPage("hodlerstation")!, {...daily, onchainId: 1_000_026}) === jan31);
    }
    ok("#1000028 은 2 · 3 · 5 · 6 을 내린다", [2, 3, 5, 6].every((i) => isRetiredTerm(1_000_028, i)) && [0, 1, 4, 7, 8, 9, 10, 11].every((i) => !isRetiredTerm(1_000_028, i)));
    /* 12/1 — 퀴즈를 Vorda 가 보낸 문항으로 바꿔 11 을 붙이고 3 을 내렸다 (`addVordaQuiz.mts`) */
    const hash = "0x" + "ab".repeat(32);
    const t11 = draftToTerm(V.vordaQuizV2Draft(hash), 11, ko.project.admin.rule);
    const all12 = [...all, t11];
    ok("새 퀴즈: 12개로 미션 검사 통과", m.missionTermsProblem(all12) === null && m.missionAccessProblem(c.access, all12) === null, String(m.missionTermsProblem(all12)));
    ok("새 퀴즈: 보상 · 건수 · 1인 1회 · 기간이 옛 퀴즈와 같다", t11.unitPrice === c.terms[3].unitPrice && t11.maxUnits === c.terms[3].maxUnits && t11.perPerson === 1 && t11.mission!.params.opensAt === V.OPENS_AT && t11.mission!.params.closesAt === V.CLOSES_AT);
    ok("새 퀴즈: 5문항 · 200자 안 · 답 해시가 실린다", V.QUIZ_V2.length === 5 && V.QUIZ_V2.every((q: string) => q.length <= m.QUIZ_LIMITS.length) && t11.mission!.params.answerHash === hash);
    const keys = (q: string) => q.split(/\s(?=[A-D]\)\s)/).slice(1).map((o) => o[0]).join("");
    ok("새 퀴즈: 화면이 문항마다 보기 A~D 넷으로 가른다", V.QUIZ_V2.every((q: string) => keys(q) === "ABCD"), V.QUIZ_V2.map(keys).join(","));
    const proofRule = (t: any) => t.mission.rules.find((r: any) => r.check === "link_or_media");
    ok("고친 글 미션 9 · 10 은 토큰 링크 · 스크린샷 규칙이 있다", proofRule(t9)?.params?.links?.[0] === "vorda.io/token/" && proofRule(t10)?.kind === "must");
    ok("고친 글 미션은 단가 · 건수 · 태그가 옛것과 같다", t9.unitPrice === c.terms[2].unitPrice && t9.maxUnits === c.terms[2].maxUnits && t10.unitPrice === c.terms[5].unitPrice && t10.maxUnits === c.terms[5].maxUnits && t9.mission!.rules.some((r: any) => r.check === "mentions_any"));
    ok("옛 글 미션 2 · 5 엔 링크 규칙이 없다", !proofRule(c.terms[2]) && !proofRule(c.terms[5]));
    const {checkBrief, linksTo} = await import("../lib/core/brief.js");
    const camp = {...c, terms: all};
    const tags = "@narupay_com @VordaLaunch";
    const tok = "https://vorda.io/token/0x1234567890abcdef1234567890abcdef12345678";
    const judge = (body: string, media?: number) => checkBrief(body, camp, 9, {platform: "x", replyTo: null, quoted: null, media}).find((r: any) => r.ruleId === "t8")?.state;
    ok("글 판정: 태그만 단 글은 떨어진다", judge(`gm ${tags}`, 0) === "fail");
    ok("글 판정: 토큰 링크가 있으면 통과", judge(`my token ${tok} ${tags}`, 0) === "pass");
    ok("글 판정: 스크린샷이 붙으면 통과", judge(`traded on vorda ${tags}`, 1) === "pass");
    ok("글 판정: 사진 수를 모르면(관측 못 함) 링크 없이 통과 못 한다", judge(`traded ${tags}`, undefined) === "fail");
    ok("글 판정: vorda.io 첫 화면 · token/ 만 있는 링크는 안 된다", judge(`https://vorda.io ${tags}`, 0) === "fail" && judge(`vorda.io/token/ ${tags}`, 0) === "fail");
    ok("글 판정: 초안 화면(관측 전)은 링크 없으면 나중에", checkBrief(`gm ${tags}`, camp, 9).find((r: any) => r.ruleId === "t8")?.state === "later");
    ok("링크 대조: 스킴 · www 없이도 · 대소문자 무시", linksTo("see Vorda.io/token/0xABCDEF7890abcdef1234567890abcdef12345678", ["vorda.io/token/"]) && linksTo("www.vorda.io/token/0x1234567890abcdef1234567890abcdef12345678", ["vorda.io/token/"]));
    ok("링크 대조: 안내 문구 그대로 · 짧은 꼬리는 안 된다 (리뷰)", ["vorda.io/token/…", "vorda.io/token/.", "vorda.io/token/!", "vorda.io/token//", "vorda.io/token/x", "vorda.io/token/0x123"].every((b) => !linksTo(b, ["vorda.io/token/"])));
    ok("링크 대조: 주소 뒤 문장부호 · 쿼리는 된다", linksTo(`${tok}.`, ["vorda.io/token/"]) && linksTo(`(${tok})`, ["vorda.io/token/"]) && linksTo(`${tok}?ref=1`, ["vorda.io/token/"]));
    ok("내린 글 항목(2)은 첫 글 항목에서 건너뛴다", m.firstPostTermId(all, (i: number) => isRetiredTerm(1_000_028, i)) === 9 && m.firstPostTermId(all) === 2);
    ok("링크 대조: 다른 도메인 꼬리는 안 된다", !linksTo("notvorda.io/token/0xabc", ["vorda.io/token/"]) && !linksTo("https://evil.com/vorda.io/token/0xabc", ["vorda.io/token/"]));
    ok("링크 대조: 앞부분이 도메인뿐이면 그 사이트의 아무 주소나 된다", ["https://mulle.io", "https://mulle.io/", "see mulle.io.", "https://www.mulle.io/docs", "https://mulle.io?ref=1", "https://mulle.io/en/sandbox/products/mulle-giwa-sandbox"].every((b) => linksTo(b, ["mulle.io/"])) && linksTo("https://flizy.app/i/naru", ["flizy.app/"]));
    ok("링크 대조: 도메인뿐이어도 다른 사이트는 안 된다", ["notmulle.io", "https://notmulle.io/", "https://mulle.io.evil.com/", "https://evil.com/mulle.io/", "https://evil.com/?u=mulle.io", "https://app.mulle.io/", "hi@mulle.io", "gm mulle"].every((b) => !linksTo(b, ["mulle.io/"])));
    const FAKE = ["https://mulle.io@evil.com", "https://mulle.io:pw@evil.com/", "mulle.io@gmail.com", "https://mulle.io_evil.com", "https://mulle.io%2eevil.com", "https://x_mulle.io/", "https://émulle.io/", "https://evil.com:80/mulle.io"];
    ok("링크 대조: 그 도메인처럼 보이기만 하는 주소는 안 된다 (리뷰)", FAKE.every((b) => !linksTo(b, ["mulle.io/"])), FAKE.filter((b) => linksTo(b, ["mulle.io/"])).join(" "));
    ok("링크 대조: 조사 · 문장부호가 붙어도 된다", ["mulle.io에서 해 봤다", "링크:mulle.io", "mulle.io: nice", "(https://mulle.io/)", "https://mulle.io, gm"].every((b) => linksTo(b, ["mulle.io/"])));
    const bad = (links: unknown) => m.missionProblem({template: "tweet", params: {}, rules: [{id: "t8", kind: "must", text: "x", check: "link_or_media", params: {links}}]} as any);
    ok("링크 규칙 검사: 비었거나 스킴 · www 가 붙으면 막는다", bad([]) !== null && bad(["https://vorda.io/token/"]) !== null && bad(["www.vorda.io/token/"]) !== null && bad(["vorda.io/token/"]) === null, String(bad(["vorda.io/token/"])));
  }
  ok("참여 조건은 선례와 같다 (평판 · X · 팔로워 10+)", c.access === "reputation" && c.eligibility.minFollowers === 10 && c.eligibility.platform === "X");
  ok("기간은 12-07 0시 ~ 12-20 23:59:59 KST", V.OPENS_AT === Date.UTC(2026, 11, 6, 15) / 1000 && V.CLOSES_AT === Date.UTC(2026, 11, 20, 14, 59, 59) / 1000);
  ok("모든 미션의 기간이 체인 params 에 고정된다", c.terms.every((t: any) => t.mission.params.opensAt === V.OPENS_AT && t.mission.params.closesAt === V.CLOSES_AT));
  /* 익스플로러 실제 로그의 topic0 앞자리와 대조 (2026-11-30) */
  ok("Trade 이벤트 topic0 = 0xd5bfddbe72…", keccak256(toHex(V.VORDA.tradeEvent)).startsWith("0xd5bfddbe72"));
  ok("TokenCreated 이벤트 topic0 = 0x062b450ec4…", keccak256(toHex(V.VORDA.createdEvent)).startsWith("0x062b450ec4"));
  ok("Graduated · CreatorFeesClaimed topic0 = 0x1c858049e7… · 0xd046302bdc… (실제 로그 63 · 81건과 대조, 2026-11-30)", keccak256(toHex(V.VORDA.graduatedEvent)).startsWith("0x1c858049e7") && keccak256(toHex(V.VORDA.feesClaimedEvent)).startsWith("0xd046302bdc"));
  const [trade, launch, tweet, quiz, active, brag, fees, grad] = c.terms.map((t: any) => t.mission);
  ok("tx 미션: 런치패드 · GIWA · 기간 시작 뒤 tx 만", [trade, launch, active, fees, grad].every((x: any) => x.params.to === V.VORDA.launchpad && x.params.chain === 91342 && x.params.since === V.OPENS_AT));
  ok("tx 미션 이름 · 안내가 메타에 실린다", m.missionTitle(trade) === "First trade on Vorda" && m.missionTitle(launch) === "Launch a token on Vorda" && launch.params.topic === V.LAUNCH_NOTE);

  /* 판정 — 체인을 읽지 않는 judgeTx 로 */
  const ME = "0x" + "aa".repeat(20);
  const topic = (sig: string) => keccak256(toHex(sig));
  const log = (sig: string) => ({address: "0xb36ee0ACEAe9685c3fCe5e6cB9e05D385f7bd5fB", topics: [topic(sig), "0x" + "0".repeat(64)], data: "0x"});
  const facts = (logs: any[], time = V.OPENS_AT + 3600) => ({status: "success" as const, from: ME, to: "0xb36ee0ACEAe9685c3fCe5e6cB9e05D385f7bd5fB", logs, time});
  const buyTx = facts([log(V.VORDA.tradeEvent)]);
  const launchTx = facts([log(V.VORDA.tradeEvent), log(V.VORDA.createdEvent)]);
  ok("매수 tx → 첫 거래 통과", judgeTx(buyTx, trade, ME, V.CLOSES_AT).ok);
  ok("매수 tx → 토큰 발행은 tx_no_event", (judgeTx(buyTx, launch, ME, V.CLOSES_AT) as any).code === "tx_no_event");
  ok("발행 tx → 토큰 발행 통과", judgeTx(launchTx, launch, ME, V.CLOSES_AT).ok);
  /* 알려진 한계: 발행 tx 에도 첫 매수 Trade 가 남아 첫 거래로도 통과한다. 같은 tx 는 한 번만 쓰여(`tx:<해시>`) 둘 다는 못 받는다 */
  ok("(한계) 발행 tx 는 첫 거래로도 통과한다 — 안내문으로만 가른다", judgeTx(launchTx, trade, ME, V.CLOSES_AT).ok);
  ok("기간 전 tx → tx_too_early", (judgeTx(facts([log(V.VORDA.tradeEvent)], V.OPENS_AT - 1), trade, ME, V.CLOSES_AT) as any).code === "tx_too_early");
  ok("남이 보낸 tx → tx_not_sender", (judgeTx(buyTx, trade, "0x" + "bb".repeat(20), V.CLOSES_AT) as any).code === "tx_not_sender");
  ok("매수 tx → 액티브 트레이더 통과", judgeTx(buyTx, active, ME, V.CLOSES_AT).ok);
  const gradTx = facts([log(V.VORDA.tradeEvent), log(V.VORDA.graduatedEvent)]);
  ok("졸업 매수 tx → 졸업 통과 · 그냥 매수는 tx_no_event", judgeTx(gradTx, grad, ME, V.CLOSES_AT).ok && (judgeTx(buyTx, grad, ME, V.CLOSES_AT) as any).code === "tx_no_event");
  const claimTx = facts([log(V.VORDA.feesClaimedEvent)]);
  ok("수수료 수령 tx → 크리에이터 통과 · 남이 보낸 수령은 tx_not_sender", judgeTx(claimTx, fees, ME, V.CLOSES_AT).ok && (judgeTx(claimTx, fees, "0x" + "bb".repeat(20), V.CLOSES_AT) as any).code === "tx_not_sender");
  ok("미션 이름이 서로 다르다 (카드를 고를 수 있게)", new Set(c.terms.map((t: any) => m.missionTitle(t.mission))).size === 8);
  ok("퀴즈: 문항 셋 · 답은 메타에 없다", quiz.template === "quiz" && quiz.params.questions.length === 3 && !JSON.stringify(quiz.params).match(/"answers?"/));
  ok("퀴즈 문항 200자 안", V.QUIZ.every((q: string) => q.length <= 200));
  ok("공개 전 지급은 not_open, 마감 뒤는 mission_closed", m.windowUnpayable(trade, V.OPENS_AT - 1) === "not_open" && m.windowUnpayable(trade, V.CLOSES_AT + 1) === "mission_closed" && m.windowUnpayable(trade, V.OPENS_AT) === null);

  /* 트윗 — 두 계정 태그 · 코드 없음 · 기간 안 글만 */
  ok("트윗: 코드 규칙이 없고 두 계정 태그(min 2)", !tweet.rules.some((r: any) => r.check === "code_in_head") && tweet.rules.some((r: any) => r.check === "mentions_any" && r.params.min === 2 && r.params.handles.includes("@VordaLaunch")));
  for (const [mm, texts] of [[tweet, V.TWEETS], [brag, V.BRAG_TWEETS]] as const) {
    for (const [i] of texts.entries()) {
      const d = m.tweetDraft(mm, null, "alice", i, "https://narupay.com/naru?ref=abcdefghijklmno");
      ok(`트윗 후보 ${i + 1}: 두 계정 · 280자 안`, d.includes("@narupay_com") && d.includes("@VordaLaunch") && [...d].length <= 280, `${[...d].length}자`);
    }
  }
  ok("자랑 글도 두 계정 태그(min 2)", brag.rules.some((r: any) => r.check === "mentions_any" && r.params.min === 2 && r.params.handles.includes("@VordaLaunch")));
  ok("문구에 줄표가 없다", [...V.TWEETS, ...V.BRAG_TWEETS, ...V.QUIZ, V.TRADE_NOTE, V.LAUNCH_NOTE, V.ACTIVE_NOTE, V.CREATOR_NOTE, V.GRAD_NOTE, V.BRAG_NOTE].every((x: string) => !/[—–]/.test(x)));
  const camp1 = {terms: [{mission: tweet, kind: "post"}], rules: [], discountCode: ""} as any;
  const states = (body: string) => checkBrief(body, camp1, 0).map((r: any) => r.state);
  ok("두 계정 태그한 글은 통과", states("Made my first trade on Vorda @narupay_com @VordaLaunch").every((x: string) => x === "pass"));
  ok("Vorda 만 태그하면 떨어진다", states("Made my first trade on Vorda @VordaLaunch").includes("fail"));
  ok("기간 전에 쓴 글은 too_early", m.postInWindow(tweet, V.OPENS_AT - 60) === "too_early" && m.postInWindow(tweet, V.OPENS_AT + 60) === "ok");

  /* 화면 — 공개 전 캠페인은 /naru 에 섹션을 세우지 않는다 */
  const always = {onchainId: 1000024, terms: [{mission: {template: "join", params: {}, rules: []}, perPerson: 1}]} as any;
  const legacy = {onchainId: 6, terms: [{kind: "post"}]} as any;
  const before = (V.OPENS_AT - 60) * 1000, after = (V.OPENS_AT + 60) * 1000;
  ok("공개 전: Vorda 섹션 없음 · 기존 미션 캠페인은 그대로", JSON.stringify(visibleMissionCampaigns([always, c, legacy], before).map((x: any) => x.onchainId)) === "[1000024]");
  ok("공개 뒤: Vorda 섹션이 선다 · 미션 여덟", JSON.stringify(visibleMissionCampaigns([always, c, legacy], after).map((x: any) => x.onchainId)) === "[1000024,1000099]" && missionRefs(c, after).length === 8);
  ok("마감 뒤: 닫힌 미션으로 남는다(섹션은 선다)", visibleMissionCampaigns([c], (V.CLOSES_AT + 60) * 1000).length === 1);

  /* 미션 칸 검사 */
  ok("title 은 tx · X 글 · 퀴즈만", m.missionProblem({...tweet, params: {...tweet.params, title: "x"}}) === null && m.missionProblem({template: "join", params: {title: "x"}, rules: []} as any) !== null);
  ok("title 41자는 막는다", m.missionProblem({...trade, params: {...trade.params, title: "x".repeat(41)}}) !== null);
  ok("tx 미션 topic 201자는 막는다", m.missionProblem({...trade, params: {...trade.params, topic: "x".repeat(201)}}) !== null);
  ok("join 에 topic 은 막는다", m.missionProblem({template: "join", params: {topic: "x"}, rules: []} as any) !== null);

  /* 파트너 내보내기용 기록 — 지갑 · 글 주소 */
  const pp = postProof({campaignId: 1000099, termId: 2, wallet: "0xABCDEF0000000000000000000000000000000001", handle: "@Alice", postId: "1999"});
  ok("글 기록: 지갑 소문자 · 핸들 @ 없음 · 글 주소", pp.wallet === "0xabcdef0000000000000000000000000000000001" && pp.handle === "Alice" && pp.url === "https://x.com/Alice/status/1999");
  ok("글 기록 열쇠는 캠페인:항목:지갑", postProofKey(1000099, 2, "0xABC") === "1000099:2:0xabc");
}

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 미션 항목 전부 통과");

{
  console.log("\n미션은 #ad 를 요구하지 않는다 (2026-10-29)");
  const m = await import("../lib/core/mission.js");
  const {checkBrief} = await import("../lib/core/brief.js");
  const AD = {id: "m3", kind: "must" as const, text: "#ad", check: "ad_disclosure" as const};
  const withAd = {...INTRO, rules: [...INTRO.rules, AD]} as any;
  ok("enforcedRules 가 #ad 규칙을 뺀다", m.enforcedRules(withAd).every((r: any) => r.check !== "ad_disclosure") && m.enforcedRules(withAd).length === INTRO.rules.length);
  ok("작성 창 초안에 #ad 가 없다", !m.tweetDraft(withAd, null, null).includes("#ad"));
  const camp = {terms: [{mission: withAd, kind: "post"}], rules: [], discountCode: ""} as any;
  const body = m.tweetDraft(withAd, null, null);
  const failed = checkBrief(body, camp, 0).filter((r: any) => !r.pass && r.kind === "must");
  ok("#ad 없이 쓴 글이 판정을 통과한다", failed.length === 0, JSON.stringify(failed));
}

{
  console.log("\n본문 없는 소개 트윗도 문장째 채운다 · 초대 링크 (2026-10-29)");
  const m = await import("../lib/core/mission.js");
  const intro = {...INTRO, template: "tweet"} as any;
  const link = "https://narupay.com/naru?ref=alice";
  const d = m.tweetDraft(intro, null, "alice", 0, link);
  const lines = d.split("\n");
  ok("기본 본문이 첫 줄", m.DEFAULT_TWEET_TEXTS.includes(lines[0]), lines[0]);
  ok("코드가 앞 세 줄 안", lines.slice(0, 3).some((l: string) => l.includes(String(intro.params.code))), d);
  ok("초대 링크가 본문 바로 아래", lines[1] === link);
  ok("후보 셋 — 다른 문구로 바꿀 수 있다", m.draftTexts(intro).length === 3);
  ok("X 길이 280 안 (링크 23)", d.length - link.length + 23 <= 280, String(d.length));
  const engage = {...intro, rules: [...INTRO.rules, {id: "e", kind: "must", text: "x", check: "engages_author", params: {authorId: "1", handle: "narupay_com", kinds: ["quote"]}}]} as any;
  ok("인용 · 답글 미션엔 기본 본문 · 링크 없음", m.draftTexts(engage).length === 0 && !m.tweetDraft(engage, null, "alice", 0, link).includes(link));
}

{
  console.log("\n셀프 리뷰 반영 — 링크는 본문 바로 아래 · 영어 후보 먼저 (2026-10-29)");
  const m = await import("../lib/core/mission.js");
  const link = "https://narupay.com/naru?ref=alice";
  const lines = m.tweetDraft({...INTRO, template: "tweet"} as any, null, "alice", 0, link).split("\n");
  ok("본문 다음 줄이 초대 링크", lines[1] === link, lines.join(" | "));
  ok("코드는 세 번째 줄 — 앞 세 줄 안", lines[2] === "NARU-S1");
  const mixed = {...INTRO, template: "tweet", params: {...INTRO.params, texts: ["한국어 하나", "한국어 둘", "English one"]}} as any;
  ok("한국어 · 영어 섞이면 영어가 첫 후보", m.draftTextIndex(mixed, "anyone") === 2 && m.draftTextIndex(mixed, "someone-else") === 2);
}

{
  console.log("\nHodlerStation 공동 미션은 코드를 요구하지 않는다 (2026-11-13)");
  const m = await import("../lib/core/mission.js");
  const {checkBrief} = await import("../lib/core/brief.js");
  const TAGS = {id: "t1", kind: "must" as const, text: "두 계정 태그", check: "mentions_any" as const, params: {handles: ["@narupay_com", "@hodlerstation"], min: 2}};
  const CODE = {id: "t2", kind: "must" as const, text: "코드", check: "code_in_head" as const};
  const hod = {template: "tweet", params: {code: "NARU-H1"}, rules: [TAGS, CODE]} as any;
  const other = {template: "tweet", params: {code: "NARU-M1"}, rules: [TAGS, CODE]} as any;
  ok("H1 미션은 코드 규칙을 뺀다", m.enforcedRules(hod).every((r: any) => r.check !== "code_in_head"));
  ok("H1 미션도 태그 규칙은 남는다", m.enforcedRules(hod).some((r: any) => r.check === "mentions_any"));
  ok("다른 미션(NARU-M1)은 코드 규칙이 그대로다", m.enforcedRules(other).some((r: any) => r.check === "code_in_head"));
  const draft = m.tweetDraft(hod, null, "alice");
  ok("H1 초안에 코드가 없다", !draft.includes("NARU-H1"), draft);
  ok("H1 초안에 두 계정이 들어간다", draft.includes("@narupay_com") && draft.includes("@hodlerstation"), draft);
  ok("다른 미션 초안엔 코드가 그대로 들어간다", m.tweetDraft(other, null, "alice").includes("NARU-M1"));
  const camp = (mission: any) => ({terms: [{mission, kind: "post"}], rules: [], discountCode: ""}) as any;
  const states = (body: string, mission: any) => checkBrief(body, camp(mission), 0).map((r: any) => r.state);
  ok("두 계정 태그만으로 H1 판정을 통과한다", states("Joined the NaruPay x HodlerStation mission @narupay_com @hodlerstation", hod).every((s: string) => s === "pass"));
  ok("한 계정만 태그하면 H1 판정이 떨어진다", states("Joined the mission @narupay_com", hod).includes("fail"));
  ok("NARU-M1 은 코드 없이 쓰면 여전히 떨어진다", states("hello @narupay_com @hodlerstation", other).includes("fail"));
}

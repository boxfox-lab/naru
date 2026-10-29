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
ok("트윗 초안에 코드 · 필수 태그 · 초대자", draft.startsWith("NARU-S1") && draft.includes("@narupay_com") && draft.includes("@friend_a"));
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
    const {draftProblem} = await import("../lib/core/catalog.js");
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
  const {shiftDay, streakDue, streakLength, streakFromDays, streakProgress} = await import("../lib/core/mission.js");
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

if (fail > 0) {
  console.log(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ 미션 항목 전부 통과");

/**
 * 정산 흐름 회귀 테스트.
 *
 * 화면 없이 리듀서를 직접 태운다 — UI가 부르는 액션과 같은 경로다.
 *
 * ⚠️ 표본 시드를 쓰지 않는다 (2026-08-05). 예전에는 `SEED` 로 만들어진 캠페인 9건
 * 위에서 돌았는데, 그 시드를 지우면서 여기서 **캠페인을 직접 만들어** 태운다.
 * 실제 사용자가 걷는 길과 같아졌다 — 목표를 고르고, 예치하고, 참여하고, 올린다.
 *
 *   pnpm check
 */
/*
 * 리듀서만 들여온다 (`store.js` 배럴이 아니라).
 * 배럴을 거치면 Provider·셀렉터를 통해 React 와 사전이 딸려 온다 — 상태 전이를
 * 확인하는 데 필요 없는 것들이고, 사전이 깨지면 이 테스트까지 같이 죽는다.
 */
const {reducer} = await import("../lib/core/reducer.js");
const {initialState} = await import("../lib/core/initialState.js");
const {GOALS, draftFromGoal} = await import("../lib/core/presets.js");

type S = any;
let s: S = initialState();
const go = (a: any) => { s = reducer(s, a); };
let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

/** 광고주 계정 + 예치가 끝난 캠페인 1건. 각 절이 여기서 새로 시작한다 */
const CREATOR = {id: "inf_a1b2c3d4", address: "0xA1b2C3d4E5f60718293A4b5C6d7E8f9012345678"};
const OTHER = {id: "inf_9f8e7d6c", address: "0x9F8e7D6c5B4a39281706F5e4D3c2B1a098765432"};

function freshCampaign(): string {
  s = initialState();
  go({type: "SIGNUP", email: "", brandName: "테스트 광고주", method: "wallet", address: "0xB0b0"});
  /* 커머스 목표 — 게시·구매 전환·유지 세 항목이 한 캠페인에 함께 붙는다 */
  const goal = GOALS.find((g: any) => g.id === "launch") ?? GOALS[0];
  const draft = draftFromGoal(goal, "테스트 광고주", {});
  const campaign = {...draft, id: "cmp_test", title: "테스트 캠페인", status: "funding"};
  go({type: "CREATE_CAMPAIGN", campaign});
  go({type: "FUND", id: campaign.id, txHash: "0xdeadbeef", onchainId: 0});
  return campaign.id;
}

const C = freshCampaign();
const cam = () => s.campaigns.find((c: any) => c.id === C);
const bal = (id: string) => s.balances[id] ?? 0;

console.log("1) 예치 — 캠페인이 열린다");
ok("광고주 계정 있음", !!s.brand, s.brand?.brandName);
ok("캠페인 진행 중", cam().status === "active");
ok("예치액 = 항목 예산 합", cam().funded === cam().terms.reduce((a: number, t: any) => a + t.budget, 0),
  cam().funded.toLocaleString());
ok("아직 나간 돈 없음", cam().released === 0);

console.log("2) 크리에이터 — 지갑으로 로그인하고 참여");
go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
ok("세션이 지갑 주소로 열림", s.session === CREATOR.id);
ok("프로필에 주소가 붙음", s.influencers.find((i: any) => i.id === CREATOR.id)?.address === CREATOR.address);
go({type: "JOIN", campaignId: C});
ok("참여 기록", s.participations.some((p: any) => p.campaignId === C && p.influencerId === CREATOR.id));

console.log("3) 초안 제출 → 광고주 승인");
go({type: "SUBMIT_DRAFT", campaignId: C, body: "실제로 2주 써 보고 적은 후기입니다. #광고"});
const draftSub = () => s.submissions.find((x: any) => x.campaignId === C && x.influencerId === CREATOR.id);
ok("검토 대기 1건", draftSub()?.status === "draft_pending");
go({type: "APPROVE_DRAFT", submissionId: draftSub().id});
ok("승인됨", draftSub()?.status === "draft_approved");

console.log("4) 게시 → 광고주가 지급");
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/1"});
ok("게시됨", draftSub()?.status === "posted", draftSub()?.postUrl);
const postTerm = () => cam().terms.find((t: any) => t.kind === "post");
const before4 = bal(CREATOR.id);
go({type: "PAY", campaignId: C, termId: postTerm().id, units: 1, influencerId: CREATOR.id});
ok("입금", bal(CREATOR.id) === before4 + postTerm().unitPrice, `+${postTerm().unitPrice.toLocaleString()}원`);
ok("집행 증가", cam().released === postTerm().unitPrice);
ok("중복지급 차단(1인 1건)", (() => {
  const b = bal(CREATOR.id);
  go({type: "PAY", campaignId: C, termId: postTerm().id, units: 1, influencerId: CREATOR.id});
  return bal(CREATOR.id) === b;
})());

console.log("5) 전환 유입 → 정산");
const convTerm = () => cam().terms.find((t: any) => t.kind === "conversion");
ok("전환 항목 존재", !!convTerm());
const before5 = bal(CREATOR.id);
go({type: "PAY", campaignId: C, termId: convTerm().id, units: 8, influencerId: CREATOR.id});
ok("전환 8건 정산", bal(CREATOR.id) === before5 + 8 * convTerm().unitPrice,
  `+${(8 * convTerm().unitPrice).toLocaleString()}원`);

console.log("6) 회계 정합성");
const sumSpent = cam().terms.reduce((a: number, t: any) => a + t.spent, 0);
ok("Σterm.spent == released", sumSpent === cam().released, `${sumSpent.toLocaleString()}`);
ok("released <= funded", cam().released <= cam().funded,
  `${cam().released.toLocaleString()}/${cam().funded.toLocaleString()}`);
const payoutSum = s.payouts.filter((p: any) => p.campaignId === C).reduce((a: number, p: any) => a + p.amount, 0);
ok("payout 합 == released", payoutSum === cam().released);

console.log("7) 예산을 넘겨 지급할 수 없다");
const term7 = () => cam().terms.find((t: any) => t.kind === "conversion");
const room = term7().budget - term7().spent;
go({type: "LOGIN_WALLET", id: OTHER.id, address: OTHER.address});
go({type: "JOIN", campaignId: C});
go({type: "PAY", campaignId: C, termId: term7().id, units: 1_000_000, influencerId: OTHER.id});
ok("항목 예산을 넘지 않는다", term7().spent <= term7().budget, `${term7().spent.toLocaleString()}/${term7().budget.toLocaleString()}`);
ok("넘긴 만큼은 안 나간다", bal(OTHER.id) <= room);

/*
 * 게시물을 우리가 직접 읽은 경우. 광고주가 누르지 않아도 그 자리에서 정산돼야 한다.
 * 이게 깨지면 "성과가 확인되면 자동 지급"이 화면에서만 참인 말이 된다.
 */
console.log("8) 게시물 자동 확인 → 즉시 정산");
const seen = (verified: boolean) => ({
  postId: "1", authorHandle: "tester", text: "…", createdAt: null,
  metrics: {}, snapshotHash: "0xabc", fetchedAt: 0, checks: [], verified,
});

freshCampaignAsCreator();
const b8 = bal(CREATOR.id);
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/1", observation: seen(true)});
ok("확인되면 광고주 없이 지급", bal(CREATOR.id) === b8 + postTerm().unitPrice, `+${postTerm().unitPrice.toLocaleString()}원`);
ok("관측 기록 남음", !!draftSub()?.observation?.verified);

freshCampaignAsCreator();
const b9 = bal(CREATOR.id);
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/1"});
ok("관측이 없으면 지급도 없다", bal(CREATOR.id) === b9);
ok("그래도 게시는 접수된다", draftSub()?.status === "posted");

/*
 * 검수를 안 거는 광고. 컨트랙트가 `requirePreApproval` 을 안 켰으면 광고주 승인을
 * 기다릴 이유가 없다 — 참여 다음이 바로 게시다.
 *
 * ⚠️ 전에는 `SUBMIT_POST` 가 `draft_approved` 를 찾지 못해 아무 일도 하지 않았다.
 * 버튼을 눌러도 반응이 없는 화면이었다.
 */
console.log("9) 검수 없는 광고 — 참여하고 바로 게시");
freshCampaign();
/* 게시 항목의 검수 요구를 끈다. 그 밖에는 같은 캠페인이다 */
s = {
  ...s,
  campaigns: s.campaigns.map((c: any) => c.id !== C ? c : {
    ...c,
    terms: c.terms.map((t: any) => t.kind === "post" ? {...t, requirePreApproval: false} : t),
  }),
};
go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: C});
const b10 = bal(CREATOR.id);
ok("초안 없이 시작", !s.submissions.some((x: any) => x.campaignId === C && x.influencerId === CREATOR.id));
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/2", observation: seen(true)});
ok("초안 없이도 접수된다", draftSub()?.status === "posted", draftSub()?.postUrl);
ok("승인 없이 지급된다", bal(CREATOR.id) === b10 + postTerm().unitPrice, `+${postTerm().unitPrice.toLocaleString()}원`);

/* 반대쪽 — 검수를 거는 광고는 초안 없이 올릴 수 없어야 한다 */
freshCampaign();
go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: C});
const b11 = bal(CREATOR.id);
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/3", observation: seen(true)});
ok("검수를 거는 광고는 초안 없이 못 올린다",
  !s.submissions.some((x: any) => x.campaignId === C && x.status === "posted") && bal(CREATOR.id) === b11);

/** 캠페인을 새로 만들고, 승인까지 끝난 초안 하나를 세워 둔다 */
function freshCampaignAsCreator() {
  freshCampaign();
  go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
  go({type: "JOIN", campaignId: C});
  go({type: "SUBMIT_DRAFT", campaignId: C, body: "실제로 써 보고 적은 후기입니다. #광고"});
  go({type: "APPROVE_DRAFT", submissionId: draftSub().id});
}

/*
 * 10) 온체인 메타 왕복.
 *
 * 광고주 소개·배경은 EAS 어테스테이션 안의 JSON으로만 존재한다. `buildCampaignMeta`
 * 에서 키 하나를 빠뜨리면 예치는 그대로 되고 글만 조용히 사라진다 — 화면에서는
 * "광고주가 안 적었다"와 구분되지 않는다.
 *
 * 링크 검사도 같이 태운다. 이 값은 광고주가 발급한 문자열이라 `javascript:` 가
 * 올 수 있고, 통과하면 크리에이터 브라우저에서 그게 실행된다.
 */
console.log("\n10) 온체인 메타 — 배경이 왕복하나");
const {buildCampaignMeta, encodeCampaignMeta, decodeCampaignMeta} =
  await import("../lib/chain/campaignMeta.js");
const {safeHttpUrl} = await import("../lib/utils/url.js");

const withBackground = {
  ...cam(),
  about: "민감성 피부용 스킨케어를 만드는 브랜드예요",
  site: "naru.compounding.co.kr",
  why: "처음 해외로 나가는 제품이에요.\n판매보다 먼저 알리고 싶어요.",
  wanted: "화장품 리뷰를 꾸준히 올리시는 분",
};
const built = buildCampaignMeta(withBackground, 18);
const round = decodeCampaignMeta(encodeCampaignMeta(0, withBackground.briefHash, built));
ok("about 왕복", round?.meta.about === withBackground.about);
ok("site 왕복", round?.meta.site === withBackground.site);
/* 줄바꿈이 살아야 한다. 화면이 `whitespace-pre-line` 으로 그린다 */
ok("why 왕복 (줄바꿈 포함)", round?.meta.why === withBackground.why && !!round?.meta.why?.includes("\n"));
ok("wanted 왕복", round?.meta.wanted === withBackground.wanted);
/* 배경을 안 적은 캠페인도 읽혀야 한다 — 온체인 캠페인 대부분이 그렇다 */
const stripped = {...cam(), about: undefined, site: undefined, why: undefined, wanted: undefined};
const bare = decodeCampaignMeta(encodeCampaignMeta(0, stripped.briefHash, buildCampaignMeta(stripped, 18)));
ok("배경 없는 캠페인도 읽힌다",
  !!bare && bare.meta.why === undefined && bare.meta.about === undefined && bare.meta.site === undefined);

ok("스킴 없는 주소는 https로", safeHttpUrl("naru.compounding.co.kr") === "https://naru.compounding.co.kr/");
ok("javascript: 는 거절", safeHttpUrl("javascript:alert(1)") === null);
ok("주석 섞은 javascript: 도 거절", safeHttpUrl("javascript://x%0aalert(1)") === null);
ok("data: 는 거절", safeHttpUrl("data:text/html,<script>alert(1)</script>") === null);

console.log(fail === 0 ? "\n전부 통과" : `\n실패 ${fail}건`);
process.exit(fail === 0 ? 0 : 1);

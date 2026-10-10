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
/*
 * WalletConnect 는 프로젝트 ID 기본값이 있어 켜져 있다. 켜져 있으면 지갑이 없을 때 고르기 시트를 띄우고
 * 사람이 고를 때까지 기다린다 — 헤드리스에선 영영 안 끝난다. 빈 문자열이 "끈다" 이다 (`walletConnect.ts`)
 */
process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID = "";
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
/* 실서비스에서는 `/api/payout` 이 지급 tx 를 돌려주고 그게 그대로 실린다 */
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/1", observation: seen(true), payTx: "0xpaid"});
ok("확인되면 광고주 없이 지급", bal(CREATOR.id) === b8 + postTerm().unitPrice, `+${postTerm().unitPrice.toLocaleString()}원`);
ok("관측 기록 남음", !!draftSub()?.observation?.verified);

/*
 * ⚠️ 관측은 됐는데 체인에서 지급이 안 나간 경우. 서버가 거절한 상태
 * (`platform_mismatch` · `rules_failed` · `no_brief` · `cap_reached` …)가 전부 여기다 —
 * `runPostSubmission` 이 접수는 시키려고 `ok: true` 로 돌려주기 때문이다.
 * 여기서 정산되면 체인에 없는 돈이 화면에만 생긴다.
 */
freshCampaignAsCreator();
const b8b = bal(CREATOR.id);
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/1", observation: seen(true)});
ok("지급 tx 가 없으면 정산하지 않는다", bal(CREATOR.id) === b8b, `${bal(CREATOR.id) - b8b}원`);
ok("그래도 게시는 접수된다 (관측 성공)", draftSub()?.status === "posted");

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
go({type: "SUBMIT_POST", campaignId: C, url: "https://x.com/tester/status/2", observation: seen(true), payTx: "0xpaid"});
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

/*
 * 11) 게시물 제출 흐름.
 *
 * 관측 → 작성자 대조 → 규칙 재판정 → 지급까지가 한 함수다
 * (`lib/flows/postSubmission.ts`). 전에는 이게 `PostPanel` 컴포넌트 안의
 * `submit()` 이라 화면 없이는 한 줄도 못 돌렸다 — 돈이 나가는 경로인데.
 *
 * 서버는 `fetch` 를 가로채서 흉내 낸다. 여기서 확인하는 건 우리 판정이지
 * X 가 무엇을 돌려주는지가 아니다.
 */
console.log("\n11) 게시물 제출 — 화면 없이 관통");
const {runPostSubmission} = await import("../lib/flows/postSubmission.js");

/** 다음 `/api/observe` 응답. 각 절이 이걸 바꿔 놓고 부른다 */
let observeReply: any = null;
const realFetch = globalThis.fetch;
/** 다음 `/api/payout` 응답. 지급 절만 이걸 채운다 */
let payoutReply: any = null;
globalThis.fetch = (async (url: any) => {
  const path = String(url);
  if (path.startsWith("/api/observe")) {
    if (observeReply === "throw") throw new Error("서버에 못 닿음");
    return {ok: true, json: async () => observeReply} as any;
  }
  /* 지갑을 이미 묶어 둔 세션 — 그래야 `bindPayoutAddress` 가 서명을 안 받는다 */
  if (path.startsWith("/api/session")) {
    return {ok: true, json: async () => ({session: {id: CREATOR.id, address: CREATOR.address}})} as any;
  }
  if (path.startsWith("/api/payout")) {
    if (payoutReply === null) throw new Error("이 절은 지급을 부르면 안 된다");
    return {ok: true, json: async () => payoutReply} as any;
  }
  throw new Error(`이 테스트가 부르지 않아야 하는 주소: ${path}`);
}) as any;

const seenPost = (text: string, author = "tester") => ({
  status: "ok",
  observation: {
    postId: "1", authorHandle: author, text, restored: text,
    createdAt: null, metrics: {}, snapshotHash: "0xabc", fetchedAt: 0,
  },
});

/* 관측만 하고 끝나는 캠페인 — 지급은 다음 절에서 따로 본다 */
freshCampaign();
const offChain = {...cam(), onchainId: undefined};
const ME = {id: CREATOR.id, address: CREATOR.address, xHandle: "tester"};
const run = (reply: any, me: any = ME, c: any = offChain) => {
  observeReply = reply;
  return runPostSubmission({url: "https://x.com/tester/status/1", campaign: c, me});
};

/* 규칙을 다 지킨 글. `checkBrief` 가 초안 검수에 쓰는 그 함수다 */
const passing = await run(seenPost("#광고 비건 인증 받은 제품이라 편했어요"));
ok("규칙을 지키면 통과", passing.ok === true);
ok("관측 결과가 붙어 온다", passing.ok === true && passing.observation.verified === true);

/* 남의 글 주소를 넣었다. 규칙이 맞아도 통과하면 안 된다 */
const stolen = await run(seenPost("#광고 비건 인증 받은 제품이라 편했어요", "someone_else"));
ok("남의 글은 거절", stolen.ok === false && stolen.code === "authorMismatch");

/* 금지 표현이 들어갔다. 반려가 아니라 무엇이 깨졌는지 돌려줘야 한다 */
const broken = await run(seenPost("#광고 비건 인증 제품인데 트러블이 완치됐어요"));
ok("금지 표현은 미달", broken.ok === false && broken.code === "rulesFailed");
/* 판정 결과가 통째로 온다 — 무엇을 고쳐야 하는지 화면이 골라 보여준다 */
ok("깨진 규칙이 같이 온다",
  broken.ok === false && broken.code === "rulesFailed" &&
  broken.checks.some((c: any) => c.state === "fail"),
  broken.ok === false && broken.code === "rulesFailed"
    ? `${broken.checks.filter((c: any) => c.state === "fail").length}/${broken.checks.length}`
    : "");

/* 글이 없어졌다 */
ok("삭제된 글은 거절", (await run({status: "deleted"})).ok === false);

/*
 * 관측이 안 되는 것은 **미달성이 아니다** (RULES.md §3.2).
 * 우리 서버에 못 닿은 것과 X 가 안 읽히는 것을 나눠서 돌려줘야, 화면이
 * "손으로 접수" 를 열어 줄 수 있다.
 */
const unread = await run({status: "unavailable", reason: "rate limited"});
ok("못 읽으면 보류", unread.ok === false && unread.code === "unreadable");
const down = await run("throw");
ok("서버에 못 닿아도 보류", down.ok === false && down.code === "noServer");

/*
 * 온체인 캠페인인데 지갑이 없다.
 * 대금 받을 주소를 못 묶으면 **지급 전에 멈춰야 한다** — 화면 접수만 시켜 두면
 * 나중에 지급에서 막혀 헛일이 된다.
 */
const noWallet = await run(seenPost("#광고 비건 인증 받은 제품이라 편했어요"), ME, cam());
ok("지갑이 없으면 지급 전에 멈춘다", noWallet.ok === false && noWallet.code === "bindFailed");

/*
 * 게시료 항목이 없는 광고.
 *
 * 목표 여섯 중 셋이 그렇다 (`sales` · `onchain_users` · `trading_volume`).
 * 전에는 `findIndex` 의 -1 을 그대로 termId 로 보내서 체인 호출이 터졌다.
 */
console.log("\n12) 게시료 항목이 없는 광고 — 접수만 하고 지급을 안 부른다");
const salesGoal = GOALS.find((g: any) => g.id === "sales");
const salesCampaign = {
  ...draftFromGoal(salesGoal, "테스트 광고주", {}),
  id: "cmp_sales",
  onchainId: 3,
  status: "active",
};
ok("이 광고엔 게시료 항목이 없다",
  !salesCampaign.terms.some((t: any) => t.kind === "post"),
  salesCampaign.terms.map((t: any) => t.kind).join("·"));

const noPostTerm = await run(seenPost("#광고 비건 인증 받은 제품이라 편했어요"), ME, salesCampaign);
ok("접수는 된다", noPostTerm.ok === true, noPostTerm.ok ? "" : `code=${(noPostTerm as any).code}`);
ok("지급을 부르지 않는다",
  noPostTerm.ok === true && noPostTerm.payTx === undefined && noPostTerm.payNote === undefined);

/*
 * 서버가 지급을 거절했는데 화면이 아무 말도 안 하는 자리.
 *
 * 작성자 대조는 화면과 서버 두 군데서 돈다. 화면은 X 핸들 하나만 알아서 **X 글만**
 * 본다 — 다른 매체는 서버가 체인의 신원 기록으로 대조한다. 그래서 텔레그램·네이버·
 * TikTok·Farcaster 에서는 남의 글이 서버까지 가고, 거기서 온 `author_mismatch` 를
 * 받는 분기가 없으면 **돈은 안 나갔는데 접수는 됐다고** 화면에 남는다.
 */
console.log("\n13) 지급이 거절된 이유는 반드시 돌려준다");

/* 지갑 서명을 받지 않도록 주입 지갑을 흉내 낸다 (세션 주소가 이미 같다) */
(globalThis as any).window = {
  ethereum: {
    request: async ({method}: {method: string}) =>
      method === "eth_requestAccounts" ? [CREATOR.address] : "0xsig",
  },
};

const seenOn = (platform: string, author: string) => ({
  status: "ok",
  observation: {
    platform,
    postId: "42",
    authorHandle: author,
    authorId: "c1",
    text: "#광고 비건 인증 받은 제품이라 편했어요",
    restored: "#광고 비건 인증 받은 제품이라 편했어요",
    createdAt: null, metrics: {}, snapshotHash: "0xabc", fetchedAt: 0,
  },
});

const submitTelegram = async (paid: any) => {
  observeReply = seenOn("telegram", "othercorp");
  payoutReply = paid;
  return runPostSubmission({
    url: "https://t.me/othercorp/42",
    campaign: cam(),
    me: ME,
  });
};

/* 화면 대조는 X 글만 본다 — 텔레그램 글은 그대로 서버까지 간다 */
const foreign = await submitTelegram({status: "author_mismatch", author: "othercorp"});
ok("남의 채널 글은 접수되지 않는다",
  foreign.ok === false && foreign.code === "authorMismatch",
  foreign.ok === false ? foreign.code : "접수됨(ok:true)");
/* 화면은 내 계정 이름을 모른다. 모르는 값을 지어내지 않는다 */
ok("내 계정 이름은 비워서 온다",
  foreign.ok === false && foreign.code === "authorMismatch" && foreign.mine === undefined);

/* 서버가 규칙을 다시 판정해 떨어뜨렸다 — 접수는 받되 이유는 반드시 말한다 */
const serverFailed = await submitTelegram({status: "rules_failed", code: "rules_failed", checks: []});
ok("서버 규칙 판정 실패도 안내한다",
  serverFailed.ok === true && serverFailed.payNote?.code === "apiError",
  serverFailed.ok === true ? (serverFailed.payNote?.code ?? "없음") : "");

/* 요청사항을 체인에서 못 읽었다 */
const noBrief = await submitTelegram({status: "no_brief", code: "brief_missing"});
ok("요청사항을 못 읽은 것도 안내한다",
  noBrief.ok === true && noBrief.payNote?.code === "apiError");

delete (globalThis as any).window;
payoutReply = null;
globalThis.fetch = realFetch;

/*
 * 제출 id 가 겹치면 승인이 번진다.
 *
 * `submissions.length + 1` 로 만들던 시절, 초안을 다시 내면 앞의 것을 지우고
 * 넣기 때문에 길이가 늘지 않았다. 그래서 다음 캠페인의 초안이 같은 번호를 받고,
 * `APPROVE_DRAFT` 가 id 로 훑을 때 남의 캠페인 초안까지 승인됐다.
 */
console.log("\n14) 제출 id — 초안을 다시 내도 다음 캠페인과 겹치지 않는다");
const A = freshCampaign();
const goalB = GOALS.find((g: any) => g.id === "launch") ?? GOALS[0];
const campB = {
  ...draftFromGoal(goalB, "테스트 광고주", {}),
  id: "cmp_test_b",
  title: "두 번째 캠페인",
  status: "funding",
};
go({type: "CREATE_CAMPAIGN", campaign: campB});
go({type: "FUND", id: campB.id, txHash: "0xfeed", onchainId: 1});

go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: A});
go({type: "JOIN", campaignId: campB.id});

go({type: "SUBMIT_DRAFT", campaignId: A, body: "첫 초안입니다. #광고"});
/* 고쳐서 다시 낸다 — 앞의 것이 지워지고 길이가 그대로다 */
go({type: "SUBMIT_DRAFT", campaignId: A, body: "고쳐서 다시 냅니다. #광고"});
go({type: "SUBMIT_DRAFT", campaignId: campB.id, body: "두 번째 캠페인 초안입니다. #광고"});

const subIds = s.submissions.map((x: any) => x.id);
ok("제출 id 가 겹치지 않는다", new Set(subIds).size === subIds.length, subIds.join(" "));

const subA = s.submissions.find((x: any) => x.campaignId === A);
go({type: "APPROVE_DRAFT", submissionId: subA.id});
const subB = s.submissions.find((x: any) => x.campaignId === campB.id);
ok("승인이 남의 캠페인으로 번지지 않는다", subB?.status === "draft_pending", subB?.status);

/*
 * 저장본에는 체인 캠페인이 없다 (`provider.tsx` 가 저장 전에 걸러낸다).
 * 다른 탭이 저장할 때마다 `HYDRATE` 가 오는데, 통째로 앉히면 목록이 사라진다.
 */
console.log("\n15) 다른 탭이 저장해도 체인 목록이 남는다");
freshCampaign();
const fromChain = {
  ...s.campaigns[0],
  id: "cmp_chain",
  onchainId: 7,
  title: "체인에서 읽은 캠페인",
  fromChain: true,
};
go({type: "SET_CHAIN_CAMPAIGNS", campaigns: [fromChain]});
ok("체인 캠페인이 목록에 들어옴", s.campaigns.some((c: any) => c.id === "cmp_chain"));

/* 다른 탭이 쓴 저장본 — 체인 캠페인이 빠져 있다 */
const savedByOtherTab = {...s, campaigns: s.campaigns.filter((c: any) => !c.fromChain)};
go({type: "HYDRATE", state: savedByOtherTab});
ok("HYDRATE 뒤에도 체인 캠페인이 남는다", s.campaigns.some((c: any) => c.id === "cmp_chain"));
ok("로컬 캠페인도 그대로", s.campaigns.some((c: any) => c.id === "cmp_test"));
ok("겹쳐 들어오지 않는다", s.campaigns.filter((c: any) => c.id === "cmp_chain").length === 1);

/*
 * 남은 자리 — "못 셌다"와 "0명"은 다른 값이다.
 *
 * `readJoinedCounts` 가 실패해도 빈 Map 을 주던 시절, 참여자가 없는 캠페인은
 * 성공했을 때도 `undefined` 라 구분이 안 됐다. 그래서 아무도 참여하지 않은
 * 새 캠페인이 "남은 자리 0" — 다 찬 것처럼 보였다.
 */
console.log("\n16) 남은 자리 — 0명과 못 셌다를 가른다");
const {seatsLeft, totalSeats} = await import("../lib/landing/campaigns.js");
const seatCase = (joined: number | undefined) => ({seats: 20, joined}) as any;
ok("0명이면 자리가 다 남는다", seatsLeft(seatCase(0)) === 20, String(seatsLeft(seatCase(0))));
ok("3명이 들어왔으면 17자리", seatsLeft(seatCase(3)) === 17);
ok("못 셌으면 세지 않는다", seatsLeft(seatCase(undefined)) === 0);
ok("정원을 넘겨도 음수가 안 된다", seatsLeft({seats: 2, joined: 5} as any) === 0);
ok("합계는 아는 것만 더한다",
  totalSeats([seatCase(0), seatCase(3), seatCase(undefined)] as any) === 37,
  String(totalSeats([seatCase(0), seatCase(3), seatCase(undefined)] as any)));

/*
 * 자동 검수 — 광고주 승인이 안 걸린 광고는 기다리지 않는다.
 *
 * `requirePreApproval` 이 꺼진 광고에서 광고주를 기다리게 하면, 컨트랙트가 요구하지
 * 않는 관문을 앱이 새로 만드는 것이 된다. 반대로 초안 단계를 통째로 건너뛰면 규칙
 * 판정을 처음 마주치는 곳이 **이미 올린 트윗**이 된다 — 되돌릴 수 없는 자리다.
 * 그래서 초안은 쓰되, 규칙을 통과하면 그 자리에서 승인으로 넘어가야 한다.
 */
console.log("\n17) 자동 검수 — 승인이 안 걸린 광고는 기다리지 않는다");
const {hasDraftStage, brandApprovesDraft} = await import("../lib/core/review.js");

/*
 * 이 캠페인(`launch` 목표)의 규칙을 **실제로 통과하는** 본문.
 * 다른 절은 초안을 `APPROVE_DRAFT` 로 강제 승인해서 통과 여부가 상관없었지만,
 * 자동 검수는 판정 결과가 곧 승인이라 진짜 통과하는 글이어야 한다
 * (비건 표기 `r1` 이 빠지면 자동 검수는 반려가 맞다).
 */
const PASSING_DRAFT =
  "비건 인증 받은 제품이라 민감성 피부에도 편했어요. 직접 써 보고 적은 후기입니다. #광고";

/** 게시료 항목의 승인 요구만 끈다. 다른 조건은 그대로 둔다 */
function turnOffApproval() {
  const camp = s.campaigns.find((c: any) => c.id === C);
  camp.terms = camp.terms.map((t: any) =>
    t.kind === "post" ? {...t, requirePreApproval: false} : t,
  );
  return camp;
}

freshCampaign();
const autoCamp = turnOffApproval();
ok("원고를 쓰는 광고다 — 초안 단계가 있다", hasDraftStage(autoCamp) === true);
ok("광고주가 승인하지 않는다", brandApprovesDraft(autoCamp) === false);

go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: C});
go({type: "SUBMIT_DRAFT", campaignId: C, body: PASSING_DRAFT});
const autoSub = s.submissions.find((x: any) => x.campaignId === C);
ok("승인 대기 없이 바로 승인된다", autoSub?.status === "draft_approved", autoSub?.status);

/* 규칙이 깨진 채로는 승인하지 않는다 — 게시한 뒤 지급에서 똑같이 막힌다 */
freshCampaign();
turnOffApproval();
go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: C});
/* 광고 표기가 없다 */
go({type: "SUBMIT_DRAFT", campaignId: C, body: "그냥 좋아요"});
const badSub = s.submissions.find((x: any) => x.campaignId === C);
ok("규칙이 깨지면 승인하지 않는다", badSub?.status === "draft_rejected", badSub?.status);
ok("깨진 규칙을 들고 있다", (badSub?.checks ?? []).some((c: any) => c.state === "fail"));

/* 승인이 걸린 광고는 종전대로 기다린다 */
freshCampaign();
const brandCamp = s.campaigns.find((c: any) => c.id === C);
ok("승인이 걸린 광고는 그대로", brandApprovesDraft(brandCamp) === true);
go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
go({type: "JOIN", campaignId: C});
go({type: "SUBMIT_DRAFT", campaignId: C, body: PASSING_DRAFT});
ok(
  "규칙을 통과해도 승인을 기다린다",
  s.submissions.find((x: any) => x.campaignId === C)?.status === "draft_pending",
  s.submissions.find((x: any) => x.campaignId === C)?.status,
);

/* 전환·유지만 걸린 광고에는 쓸 원고가 없다 — 초안 단계를 만들지 않는다 */
ok(
  "원고가 없는 광고는 초안 단계가 없다",
  hasDraftStage({terms: [{kind: "conversion", requirePreApproval: false}]} as any) === false,
);

/*
 * 컨트랙트에 박히는 1인당 상한.
 *
 * `Term` 에는 뜻이 반대인 숫자가 둘 있다 — `perPerson`(1인당)과 `maxUnits`(캠페인 전체,
 * 예산 ÷ 단가). `fund.ts` 가 `maxUnitsPerInfluencer` 자리에 `maxUnits` 를 넣고 있어서,
 * 화면은 `1인 1건` 이라 말하는데 컨트랙트는 한 사람이 예산을 통째로 가져가도 막지
 * 않았다 (#3~#6 이 그렇게 예치됐고 되돌릴 수 없다).
 *
 * 예치 뒤에는 못 고치는 값이라 여기서 못 박는다.
 */
console.log("\n18) 온체인 항목 — 1인당 상한이 캠페인 전체 상한으로 새지 않는다");
{
  /*
   * 스키마 UID 는 모듈을 들여올 때 한 번 읽힌다. 비어 있으면 `hex()` 가 거절하므로
   * import 보다 먼저 채운다 — 값 자체는 이 테스트가 보는 대상이 아니다.
   */
  process.env.NEXT_PUBLIC_SOCIAL_SCHEMA_UID ||= "0x" + "ab".repeat(32);
  const {toChainTerms} = await import("../lib/chain/fund.js");
  const {presetToTerm, GOALS: G} = await import("../lib/core/presets.js");

  /* 게시 프리셋: 1인 1건, 예산 60만 / 단가 3만 → 캠페인 전체로는 20건 */
  const preset = (G as any[])
    .flatMap((g: any) => g.terms ?? [])
    .find((p: any) => p?.kind === "post");
  const term: any = preset
    ? presetToTerm(preset, 600_000)
    : {kind: "post", perPerson: 1, maxUnits: 20, unitPrice: 30_000, budget: 600_000,
       requirePreApproval: false, retentionDays: 0};

  ok("두 상한이 서로 다른 값이다", term.perPerson !== term.maxUnits,
    `1인 ${term.perPerson} · 전체 ${term.maxUnits}`);

  const campaign: any = {...cam(), terms: [term], briefHash: "0x" + "11".repeat(32)};
  const [chainTerm] = toChainTerms(campaign, [600_000n * 10n ** 18n], 1, 18);

  ok("1인당 상한 = perPerson", chainTerm.maxUnitsPerInfluencer === BigInt(term.perPerson),
    String(chainTerm.maxUnitsPerInfluencer));
  ok("캠페인 전체 상한이 새어 들어가지 않는다",
    chainTerm.maxUnitsPerInfluencer !== BigInt(term.maxUnits));
  /* 상한이 0이면 컨트랙트는 무제한으로 읽는다 (`maxUnitsPerInfluencer == 0`) */
  ok("상한이 0이 아니다 (0은 무제한이다)", chainTerm.maxUnitsPerInfluencer > 0n);
}

console.log("\n전달된 글 — 서버가 지급을 거절하면 화면도 정산하지 않는다");
{
  /*
   * ⚠️ **돈이 움직이는 경로다.** 텔레그램은 남의 채널 글을 한 번 전달하면 주소도
   * 작성자도 자기 채널 것이 되고 본문은 원본 그대로다. 서버는 그걸 `not_authored`
   * 로 거절하는데, 흐름이 `ok: true` 로 흘려보내면 리듀서가 `verified: true` 를 보고
   * 게시 항목을 그 자리에서 정산한다 — 체인에서는 한 푼도 안 나갔는데 화면에는
   * 잔고와 정산 내역이 늘어난다. 원본 하나를 여러 채널이 각자 전달하면 각자 그렇게 된다.
   */
  const {runPostSubmission} = await import("../lib/flows/postSubmission.js");

  s = initialState();
  go({type: "SIGNUP", email: "", brandName: "테스트 광고주", method: "wallet", address: "0xB0b0"});
  const goal = GOALS.find((g: any) => g.id === "launch") ?? GOALS[0];
  const draft = draftFromGoal(goal, "테스트 광고주", {});
  const c: any = {...draft, id: "cmp_fwd", title: "전달 글 테스트", status: "funding"};
  go({type: "CREATE_CAMPAIGN", campaign: c});
  go({type: "FUND", id: c.id, txHash: "0xdead", onchainId: 0});
  go({type: "LOGIN_WALLET", id: CREATOR.id, address: CREATOR.address});
  go({type: "JOIN", campaignId: c.id});

  const live = () => s.campaigns.find((x: any) => x.id === c.id);
  const text = `#광고 ${live().discountCode} 로 샀어요. 비건 인증 제품입니다.`;
  go({type: "SUBMIT_DRAFT", campaignId: c.id, body: text});
  go({type: "APPROVE_DRAFT", submissionId: s.submissions.find((x: any) => x.campaignId === c.id).id});

  /* 지갑·서버를 흉내 낸다. 관측은 성공하고 지급만 `not_authored` 로 거절된다 */
  const win = (globalThis as any).window;
  const fetched = (globalThis as any).fetch;
  (globalThis as any).window = {
    ethereum: {
      request: async ({method}: any) =>
        method === "eth_requestAccounts" ? [CREATOR.address] : "0xsig",
    },
  };
  (globalThis as any).fetch = async (path: string) => ({
    json: async () =>
      String(path).includes("/api/session") && !String(path).includes("link")
        ? {session: {id: CREATOR.id, email: "", address: CREATOR.address}}
        : String(path).includes("/api/observe")
          ? {status: "ok", observation: {
              platform: "telegram", postId: "ch/1", authorHandle: "ch", authorId: "-100S",
              text, restored: text, createdAt: null, metrics: {},
              snapshotHash: "0x1", fetchedAt: 1,
            }}
          : {status: "not_authored", code: "forwarded_post"},
  });

  let outcome: any;
  try {
    outcome = await runPostSubmission({
      url: "https://t.me/ch/1",
      campaign: live(),
      me: {id: CREATOR.id, address: CREATOR.address},
    });
  } finally {
    (globalThis as any).window = win;
    (globalThis as any).fetch = fetched;
  }

  ok("전달된 글은 접수되지 않는다", outcome.ok === false, outcome.code ?? "ok:true");
  ok("이유를 코드로 알린다", outcome.code === "notAuthored", String(outcome.code));

  /* 화면 배선과 같은 규칙: `ok` 일 때만 접수한다 (`usePostSubmission`) */
  if (outcome.ok) {
    go({type: "SUBMIT_POST", campaignId: c.id, url: "https://t.me/ch/1",
        payTx: outcome.payTx, observation: outcome.observation});
  }
  const postTerm = live().terms.find((t: any) => t.kind === "post");
  ok("잔고가 늘지 않는다", (s.balances[CREATOR.id] ?? 0) === 0, String(s.balances[CREATOR.id] ?? 0));
  ok("정산 내역이 안 생긴다", s.payouts.length === 0, String(s.payouts.length));
  ok("나간 돈이 0 이다", live().released === 0, String(live().released));
  ok("게시 항목이 안 쓰인다", postTerm.spent === 0, String(postTerm.spent));
}

console.log(fail === 0 ? "\n전부 통과" : `\n실패 ${fail}건`);
process.exit(fail === 0 ? 0 : 1);

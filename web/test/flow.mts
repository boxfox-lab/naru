/**
 * 시연 흐름 회귀 테스트.
 *
 * 화면 없이 리듀서를 직접 태운다 — UI가 부르는 액션과 같은 경로다.
 * 시드나 목표 순서가 바뀌면 여기서 먼저 깨진다. 실제로 GOALS 순서를 바꿨을 때
 * 화장품 캠페인에 "신규 지갑 유입" KPI가 붙은 걸 이 스크립트가 잡았다.
 *
 *   pnpm check
 */
const {reducer} = await import("../lib/core/store.js");
const {initialState} = await import("../lib/core/seed.js");
type S = any;
let s: S = initialState();
const go = (a: any) => { s = reducer(s, a); };
let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};

console.log("1) /tour — 시드");
go({type:"SEED"});
const C = "cmp_seed";
const cam = () => s.campaigns.find((c:any)=>c.id===C);
const bal = (id:string) => s.balances[id] ?? 0;
ok("브랜드 로그인됨", !!s.brand, s.brand?.brandName);
ok("캠페인 진행 중", cam().status==="active");
const pending = s.submissions.filter((x:any)=>x.campaignId===C && x.status==="draft_pending");
ok("검토 대기 1건", pending.length===1, pending[0]?.influencerId);
const anaStart = bal("inf_ana");
  ok("Ana 과거 이력 있음", anaStart>0, `${anaStart.toLocaleString()}원`);
const released0 = cam().released;

console.log("2) 광고주 — 초안 승인");
go({type:"APPROVE_DRAFT", submissionId: pending[0].id});
const sub = () => s.submissions.find((x:any)=>x.id===pending[0].id);
ok("승인됨", sub().status==="draft_approved");

console.log("3) 인플루언서 — 로그인 후 게시물 제출");
go({type:"LOGIN", email:"ana.luiza@example.com"});
ok("Ana 세션", s.session==="inf_ana");
go({type:"SUBMIT_POST", campaignId:C, url:"https://x.com/analuiza/status/1"});
ok("게시됨", sub().status==="posted", sub().postUrl);

console.log("4) 광고주 — 게시 확인하고 지급");
const postTerm = cam().terms.find((t:any)=>t.kind==="post");
go({type:"PAY", campaignId:C, termId:postTerm.id, units:1, influencerId:"inf_ana"});
ok("Ana 입금", bal("inf_ana")===anaStart+postTerm.unitPrice, `${anaStart.toLocaleString()} → ${bal("inf_ana").toLocaleString()}`);
ok("집행 증가", cam().released === released0 + postTerm.unitPrice);
ok("중복지급 차단(1인 1건)", (()=>{ const b=bal("inf_ana"); go({type:"PAY",campaignId:C,termId:postTerm.id,units:1,influencerId:"inf_ana"}); return bal("inf_ana")===b; })());

console.log("5) 전환 유입 → 정산");
const convTerm = cam().terms.find((t:any)=>t.kind==="conversion");
ok("전환 KPI 존재", !!convTerm);
const before = bal("inf_ana");
go({type:"ADD_CONVERSIONS", campaignId:C, influencerId:"inf_ana", count:8});
go({type:"PAY", campaignId:C, termId:convTerm.id, units:8, influencerId:"inf_ana"});
ok("전환 8건 정산", bal("inf_ana")===before+8*convTerm.unitPrice, `+${(8*convTerm.unitPrice).toLocaleString()}원`);

console.log("6) 회계 정합성");
const sumSpent = cam().terms.reduce((a:number,t:any)=>a+t.spent,0);
ok("Σterm.spent == released", sumSpent===cam().released, `${sumSpent.toLocaleString()}`);
ok("released <= funded", cam().released<=cam().funded, `${cam().released.toLocaleString()}/${cam().funded.toLocaleString()}`);
const payoutSum = s.payouts.filter((p:any)=>p.campaignId===C).reduce((a:number,p:any)=>a+p.amount,0);
ok("payout 합 == released", payoutSum===cam().released);

console.log("7) 둘러보기 데이터 리셋");
go({type:"SEED"});
ok("잔액 원복", bal("inf_ana")===anaStart);
ok("검토 대기 다시 1건", s.submissions.filter((x:any)=>x.campaignId===C&&x.status==="draft_pending").length===1);

/*
 * 게시물을 우리가 직접 읽은 경우. 광고주가 누르지 않아도 그 자리에서 정산돼야 한다.
 * 이게 깨지면 "성과가 확인되면 자동 지급"이 화면에서만 참인 말이 된다.
 */
console.log("8) 게시물 자동 확인 → 즉시 정산");
go({type:"LOGIN", email:"ana.luiza@example.com"});
const p8 = s.submissions.find((x:any)=>x.campaignId===C && x.status==="draft_pending");
go({type:"APPROVE_DRAFT", submissionId:p8.id});
const post8 = cam().terms.find((t:any)=>t.kind==="post");
const b8 = bal("inf_ana");
const seen = (verified: boolean) => ({
  postId:"1", authorHandle:"analuiza", text:"…", createdAt:null,
  metrics:{}, snapshotHash:"0xabc", fetchedAt:0, checks:[], verified,
});

go({type:"SUBMIT_POST", campaignId:C, url:"https://x.com/analuiza/status/1", observation: seen(true)});
ok("확인되면 광고주 없이 지급", bal("inf_ana")===b8+post8.unitPrice, `+${post8.unitPrice.toLocaleString()}원`);
ok("관측 기록 남음", !!s.submissions.find((x:any)=>x.id===p8.id)?.observation?.verified);

go({type:"SEED"});
go({type:"LOGIN", email:"ana.luiza@example.com"});
const p9 = s.submissions.find((x:any)=>x.campaignId===C && x.status==="draft_pending");
go({type:"APPROVE_DRAFT", submissionId:p9.id});
const b9 = bal("inf_ana");
go({type:"SUBMIT_POST", campaignId:C, url:"https://x.com/analuiza/status/1"});
ok("관측이 없으면 지급도 없다", bal("inf_ana")===b9);
ok("그래도 게시는 접수된다", s.submissions.find((x:any)=>x.id===p9.id)?.status==="posted");

/*
 * 검수를 안 거는 광고. 컨트랙트가 `requirePreApproval` 을 안 켰으면 광고주 승인을
 * 기다릴 이유가 없다 — 참여 다음이 바로 게시다.
 *
 * ⚠️ 전에는 `SUBMIT_POST` 가 `draft_approved` 를 찾지 못해 아무 일도 하지 않았다.
 * 버튼을 눌러도 반응이 없는 화면이었다.
 */
console.log("9) 검수 없는 광고 — 참여하고 바로 게시");
go({type:"SEED"});
go({type:"LOGIN", email:"dewi@example.com"});
/* 게시 항목의 검수 요구를 끈다. 그 밖에는 같은 캠페인이다 */
s = {
  ...s,
  campaigns: s.campaigns.map((c:any) => c.id!==C ? c : {
    ...c,
    terms: c.terms.map((t:any) => t.kind==="post" ? {...t, requirePreApproval:false} : t),
  }),
};
go({type:"JOIN", campaignId:C});
const post9 = cam().terms.find((t:any)=>t.kind==="post");
const bDewi = bal("inf_dewi");
ok("초안 없이 시작", !s.submissions.some((x:any)=>x.campaignId===C && x.influencerId==="inf_dewi"));
go({type:"SUBMIT_POST", campaignId:C, url:"https://x.com/dewi/status/2", observation: {
  postId:"2", authorHandle:"dewi", text:"…", createdAt:null,
  metrics:{}, snapshotHash:"0xdef", fetchedAt:0, checks:[], verified:true,
}});
const dewiSub = s.submissions.find((x:any)=>x.campaignId===C && x.influencerId==="inf_dewi");
ok("초안 없이도 접수된다", dewiSub?.status==="posted", dewiSub?.postUrl);
ok("승인 없이 지급된다", bal("inf_dewi")===bDewi+post9.unitPrice, `+${post9.unitPrice.toLocaleString()}원`);

/* 반대쪽 — 검수를 거는 광고는 초안 없이 올릴 수 없어야 한다 */
go({type:"SEED"});
go({type:"LOGIN", email:"dewi@example.com"});
go({type:"JOIN", campaignId:C});
const bDewi2 = bal("inf_dewi");
go({type:"SUBMIT_POST", campaignId:C, url:"https://x.com/dewi/status/3", observation: {
  postId:"3", authorHandle:"dewi", text:"…", createdAt:null,
  metrics:{}, snapshotHash:"0xdef", fetchedAt:0, checks:[], verified:true,
}});
ok("검수를 거는 광고는 초안 없이 못 올린다",
  !s.submissions.some((x:any)=>x.campaignId===C && x.influencerId==="inf_dewi" && x.status==="posted")
  && bal("inf_dewi")===bDewi2);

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
  await import("../lib/campaignMeta.js");
const {safeHttpUrl} = await import("../lib/core/url.js");

const withBackground = {
  ...cam(),
  about: "민감성 피부용 스킨케어를 만드는 브랜드예요",
  site: "naru.compounding.co.kr",
  why: "처음 해외로 나가는 제품이에요.\n판매보다 먼저 알리고 싶어요.",
  wanted: "화장품 리뷰를 꾸준히 올리시는 분",
};
const built = buildCampaignMeta(withBackground, 18);
const round = decodeCampaignMeta(encodeCampaignMeta(0, withBackground.briefHash, built));
ok("about 왕복", round?.meta.about===withBackground.about);
ok("site 왕복", round?.meta.site===withBackground.site);
/* 줄바꿈이 살아야 한다. 화면이 `whitespace-pre-line` 으로 그린다 */
ok("why 왕복 (줄바꿈 포함)", round?.meta.why===withBackground.why && !!round?.meta.why?.includes("\n"));
ok("wanted 왕복", round?.meta.wanted===withBackground.wanted);
/*
 * 배경을 안 적은 옛 캠페인도 읽혀야 한다 — 온체인 캠페인 대부분이 그렇다.
 *
 * 시드를 쓰지 않고 직접 비운다. `cmp_seed` 에 배경을 채워 넣은 순간 이 단언이
 * 아무것도 확인하지 않게 되는데, 통과하는 모양은 그대로라 알아채기 어렵다.
 * (실제로 시드를 채운 커밋에서 여기가 깨져서 잡았다)
 */
const stripped = {...cam(), about: undefined, site: undefined, why: undefined, wanted: undefined};
const bare = decodeCampaignMeta(encodeCampaignMeta(0, stripped.briefHash, buildCampaignMeta(stripped, 18)));
ok("배경 없는 캠페인도 읽힌다",
  !!bare && bare.meta.why===undefined && bare.meta.about===undefined && bare.meta.site===undefined);

ok("스킴 없는 주소는 https로", safeHttpUrl("naru.compounding.co.kr")==="https://naru.compounding.co.kr/");
ok("javascript: 는 거절", safeHttpUrl("javascript:alert(1)")===null);
ok("주석 섞은 javascript: 도 거절", safeHttpUrl("javascript://x%0aalert(1)")===null);
ok("data: 는 거절", safeHttpUrl("data:text/html,<script>alert(1)</script>")===null);

console.log(fail===0 ? "\n전부 통과" : `\n실패 ${fail}건`);
process.exit(fail===0?0:1);

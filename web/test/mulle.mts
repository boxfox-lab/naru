/**
 * Mulle 공동 미션 설정(`tools/partner/configs.mts` `mulle`) — 예치 전에 모양 · 예산 · 예치와 출금 판정이 서로 섞이지 않는지 본다.
 *
 * **네트워크를 타지 않는다.** 실제 GIWA 데이터로 돌려 보는 것은 `tools/mulle/checkLive.mts` 다.
 *
 *   pnpm check
 */
import {linksTo} from "../lib/core/brief.js";
import {seasonCampaign, seasonProblem} from "../lib/core/catalog.js";
import {missionAccessProblem, missionTermsProblem} from "../lib/core/mission.js";
import {ko} from "../lib/i18n/ko/index.js";
import {judgeTx, type TxFacts} from "../lib/server/txMission.js";

const {MULLE, PARTNER_CONFIGS, kstAt, kstEnd, mulle} = await import("../tools/partner/configs.mjs");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};
const code = (v: any) => (v.ok ? "ok" : v.code);

const OPENS = kstAt("2027-01-04T18:00");
const CLOSES = kstEnd("2027-01-17");
const HASHES = ["0x" + "11".repeat(32), "0x" + "22".repeat(32)];
const drafts = mulle.drafts({opensAt: OPENS, closesAt: CLOSES}, HASHES, {});
const NPT = "0x" + "ab".repeat(20);
const campaign = seasonCampaign({
  brand: "NARU",
  about: mulle.brand.about,
  site: "https://narupay.com",
  title: mulle.brand.title,
  token: {symbol: "NPT", address: NPT, decimals: 18},
  days: 14,
  minFollowers: 10,
  drafts,
  copy: ko.project.admin.rule,
});

/* 예치 도구(`newPartnerMission.mts`)와 같은 자리에서 판정 칸을 싣는다 */
campaign.terms = campaign.terms.map((t, i) => ({...t, mission: {...t.mission!, params: mulle.patch!(i, t.mission!.params) as any}}));

console.log("1) 설정 모양");
ok("PARTNER=mulle 로 고를 수 있다", PARTNER_CONFIGS.mulle === mulle);
ok("미션 검사를 통과한다", missionTermsProblem(campaign.terms) === null, String(missionTermsProblem(campaign.terms)));
ok("참여 조건 검사를 통과한다", missionAccessProblem(campaign.access, campaign.terms) === null);
ok("예치 전 검사를 통과한다", seasonProblem(campaign, drafts) === null, String(seasonProblem(campaign, drafts)));
ok("참여 조건: 평판(X 연결) · 팔로워 10+", campaign.access === "reputation" && campaign.eligibility.minFollowers === 10);
ok("퀴즈 두 묶음 · 5 · 4문항 · 200자 안", mulle.quizzes.map((q: string[]) => q.length).join() === "5,4" && mulle.quizzes.every((q: string[]) => q.every((s) => s.length <= 200)));

console.log("2) 보상 · 예산");
ok("순서: 예치 · 출금 요청 · 퀴즈 둘 · 글", campaign.terms.map((t) => t.mission!.template).join() === "onchain_tx,onchain_tx,quiz,quiz,tweet");
ok("35 · 25 · 10 · 10 · 20 NPT, 각 1인 1회 · 1,000건", campaign.terms.map((t) => t.unitPrice).join() === "35,25,10,10,20" && campaign.terms.every((t) => t.perPerson === 1 && t.maxUnits === 1_000));
ok("예치 100,000 NPT", campaign.funded === 100_000, `${campaign.funded}`);
ok("모든 항목이 같은 기간에 열리고 닫힌다", campaign.terms.every((t) => t.mission!.params.opensAt === OPENS && t.mission!.params.closesAt === CLOSES));

console.log("3) 예치 · 출금 판정");
const [deposit, redeem] = campaign.terms.map((t) => t.mission!);
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
/* 실체인 로그의 topic0 (GIWA Sepolia 시니어 볼트, 2026-12-30 읽음) */
const DEPOSIT0 = "0xbb58420bb8ce44e11b84e214cc0de10ce5e7c24d0355b2815c3d758b514cae72";
const REDEEM0 = "0x1fdc681a13d8c5da54e301c7ce6542dcde4581e4725043fdab2db12ddc574506";
const ALICE = "0x" + "a1".repeat(20);
const BOB = "0x" + "b2".repeat(20);
const tx = (topic0: string, over: Partial<TxFacts> = {}, vault: string = MULLE.seniorVault): TxFacts => ({
  status: "success", from: ALICE, to: vault, time: OPENS + 60,
  logs: [{address: vault, topics: [topic0, pad(ALICE), pad(ALICE), "0x" + "0".repeat(64)], data: "0x" + "00".repeat(64)}],
  ...over,
});
const judge = (f: TxFacts, m: typeof deposit) => code(judgeTx(f, m, ALICE, CLOSES));
ok("예치 요청 tx → 예치 미션 통과", judge(tx(DEPOSIT0), deposit) === "ok");
ok("출금 요청 tx → 출금 미션 통과", judge(tx(REDEEM0), redeem) === "ok");
ok("예치 tx 로 출금 미션을 못 받는다", judge(tx(DEPOSIT0), redeem) === "tx_no_event");
ok("출금 tx 로 예치 미션을 못 받는다", judge(tx(REDEEM0), deposit) === "tx_no_event");
ok("다른 볼트(주니어 등)는 tx_wrong_target", judge(tx(DEPOSIT0, {}, "0x4029f0820cf74ebfe2a343ebb28a592b335e2a22"), deposit) === "tx_wrong_target");
ok("시작 전 예치는 tx_too_early", judge(tx(DEPOSIT0, {time: OPENS - 1}), deposit) === "tx_too_early");
ok("마감 뒤 예치는 tx_too_late", judge(tx(DEPOSIT0, {time: CLOSES + 1}), deposit) === "tx_too_late");
const by = (topic0: string, controller: string, owner: string, from: string) => tx(topic0, {from, logs: [{address: MULLE.seniorVault, topics: [topic0, pad(controller), pad(owner), "0x" + "0".repeat(64)], data: "0x" + "00".repeat(64)}]});
ok("남의 예치 · 출금 tx 는 tx_not_actor", judge(by(DEPOSIT0, BOB, BOB, BOB), deposit) === "tx_not_actor" && judge(by(REDEEM0, BOB, BOB, BOB), redeem) === "tx_not_actor");
ok("위임받은 지갑이 남의 돈 · 지분으로 보낸 요청은 못 받는다", judge(by(DEPOSIT0, BOB, BOB, ALICE), deposit) === "tx_not_actor" && judge(by(REDEEM0, BOB, BOB, ALICE), redeem) === "tx_not_actor");
ok("래퍼 컨트랙트를 거친 예치(owner = 래퍼)는 못 받는다", judge(by(DEPOSIT0, ALICE, "0x338b2327c5bd11208fbde5ef24f23ee651a37430", ALICE), deposit) === "tx_not_actor");
const post = campaign.terms[4].mission!.rules.find((r: any) => r.check === "link_or_media") as any;
ok("소개 글: mulle.io 링크면 통과, 다른 사이트는 아니다", ["https://mulle.io", "https://mulle.io/docs", MULLE.app].every((u) => linksTo(`gm ${u}`, post.params.links)) && !linksTo("https://notmulle.io/docs", post.params.links));
ok("되돌려진 tx 는 tx_failed", judge(tx(DEPOSIT0, {status: "reverted"}), deposit) === "tx_failed");

console.log("4) 파트너 페이지 안내");
{
  const {missionGuide, partnerPage} = await import("../lib/core/partnerPages.js");
  const id = mulle.campaignId!;
  ok("페이지 · 설정이 같은 캠페인을 가리킨다", partnerPage("mulle")?.campaigns.map((c) => c.id).join() === String(id));
  ok("예치 · 출금 안내는 Mulle 상품 화면으로 간다", missionGuide(id, 0)?.action?.href === MULLE.app && missionGuide(id, 1)?.action?.href === MULLE.app);
  ok("퀴즈 · 글에는 안내가 없다", [2, 3, 4].every((i) => missionGuide(id, i) === undefined));
}

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ Mulle 설정 전부 통과");

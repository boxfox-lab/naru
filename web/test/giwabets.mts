/**
 * GiwaBets 공동 미션 설정(`tools/partner/configs.mts` `giwabets`) — 예치 전에 모양 · 예산 · 첫 베팅과 라운드 베팅이 나눠 쓰는 열쇠를 본다.
 *
 * **네트워크를 타지 않는다.** 실제 GIWA 데이터로 돌려 보는 것은 `tools/giwabets/checkLive.mts` 다.
 * 같은 라운드를 두 번 막는 것은 체인(에스크로 `workUsed` — 캠페인마다 열쇠 하나)이 한다. 열쇠가 같은지 다른지가 곧 그 결과라서
 * 아래 `ledger` 가 에스크로처럼 열쇠를 한 번만 받는다.
 *
 *   pnpm check
 */
import {seasonCampaign, seasonProblem} from "../lib/core/catalog.js";
import {missionAccessProblem, missionTermsProblem} from "../lib/core/mission.js";
import {ko} from "../lib/i18n/ko/index.js";
import {judgeTx, type TxFacts} from "../lib/server/txMission.js";

const {GIWABETS, PARTNER_CONFIGS, giwabets, kstAt, kstEnd} = await import("../tools/partner/configs.mjs");

let fail = 0;
const ok = (label: string, cond: boolean, extra = "") => {
  console.log(`  ${cond ? "✓" : "✗"} ${label}${extra ? "  " + extra : ""}`);
  if (!cond) fail++;
};
const code = (v: any) => (v.ok ? "ok" : v.code);

const OPENS = kstAt("2027-01-04T18:00");
const CLOSES = kstEnd("2027-01-17");
const drafts = giwabets.drafts({opensAt: OPENS, closesAt: CLOSES}, [], {});
const campaign = seasonCampaign({
  brand: "NARU",
  about: giwabets.brand.about,
  site: "https://narupay.com",
  title: giwabets.brand.title,
  token: {symbol: "NPT", address: "0x" + "ab".repeat(20), decimals: 18},
  days: 14,
  minFollowers: 10,
  drafts,
  copy: ko.project.admin.rule,
});

console.log("1) 설정 모양");
ok("PARTNER=giwabets 로 고를 수 있다", PARTNER_CONFIGS.giwabets === giwabets);
ok("예치했다(#1000031 — 예치 도구는 RESUME 만 받고 다시 예치하지 않는다)", giwabets.campaignId === 1_000_031);
ok("퀴즈가 없다(예치 · RESUME 에 QUIZ_HASHES 가 필요 없다)", giwabets.quizzes.length === 0);
ok("시각: 2027-01-04 18:00 KST ~ 01-17 23:59:59 KST", OPENS === Date.UTC(2027, 0, 4, 9) / 1000 && CLOSES === Date.UTC(2027, 0, 17, 14, 59, 59) / 1000);
ok("미션 검사(`missionTermsProblem`)를 통과한다", missionTermsProblem(campaign.terms) === null, String(missionTermsProblem(campaign.terms)));
ok("참여 조건 검사를 통과한다", missionAccessProblem(campaign.access, campaign.terms) === null);
ok("예치 전 검사(`seasonProblem`)를 통과한다", seasonProblem(campaign, drafts) === null, String(seasonProblem(campaign, drafts)));
ok("참여 조건: 평판(X 연결) · 팔로워 10+", campaign.access === "reputation" && campaign.eligibility.minFollowers === 10);

console.log("2) 보상 · 예산");
const [hold, first, rounds] = campaign.terms;
ok("항목 셋: 보유 · 첫 베팅 · 새 라운드 베팅", campaign.terms.length === 3 && hold.mission!.template === "hold" && first.mission!.template === "onchain_tx" && rounds.mission!.template === "onchain_tx");
ok("보유 25 NPT · 1인 1회", hold.unitPrice === 25 && hold.perPerson === 1);
ok("첫 베팅 30 NPT · 1인 1회", first.unitPrice === 30 && first.perPerson === 1);
ok("새 라운드 5 NPT · 1인 9회", rounds.unitPrice === 5 && rounds.perPerson === 9);
const perPerson = campaign.terms.reduce((n, t) => n + t.unitPrice * t.perPerson, 0);
ok("1인 최대 100 NPT", perPerson === 100, `${perPerson}`);
ok("1,000명분 — 보유 · 첫 베팅 1,000건, 라운드 9,000건", hold.maxUnits === 1_000 && first.maxUnits === 1_000 && rounds.maxUnits === 9_000);
ok("예치 100,000 NPT", campaign.funded === 100_000, `${campaign.funded}`);

console.log("3) 판정 칸");
const hp = hold.mission!.params;
ok("보유: GBETS · GIWA · 1 GBETS(18자리) 이상", hp.token === GIWABETS.token && hp.chain === 91342 && hp.minRaw === (10n ** 18n).toString());
ok("GBETS 주소는 소문자(미션 검사 모양)", GIWABETS.token === GIWABETS.token.toLowerCase() && GIWABETS.games === GIWABETS.games.toLowerCase());
for (const [name, t] of [["첫 베팅", first], ["라운드", rounds]] as const) {
  const p = t.mission!.params;
  ok(`${name}: GiwaBetsGames 의 BetPlaced · 값 칸 1(round) · 참여자 칸 2(player)`, p.to === GIWABETS.games && p.event === GIWABETS.betEvent && p.distinctTopic === 1 && p.distinctActor === 2);
  ok(`${name}: 캠페인 시작 뒤 tx 만(since = 공개 시각)`, p.since === OPENS && p.opensAt === OPENS && p.closesAt === CLOSES);
}
ok("두 베팅 미션은 이름이 달라 미션 해시가 다르다", first.mission!.params.title !== rounds.mission!.params.title);
ok("보유 미션도 기간이 있다(공개 전 화면에 안 선다)", hp.opensAt === OPENS && hp.closesAt === CLOSES);

console.log("4) 첫 베팅과 라운드 베팅 — 한 라운드는 한 번만");
const pad = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const num = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const TOPIC0 = "0x1b8a9031cb9351278d70a994f81536e9e08c91162e64f92b2fe4766fb7a891b4";
const ALICE = "0x" + "a1".repeat(20);
const BOB = "0x" + "b2".repeat(20);
const bet = (round: number, player: string) => ({address: GIWABETS.games, topics: [TOPIC0, num(round), pad(player)], data: "0x" + "00".repeat(64)});
const tx = (round: number, player = ALICE, over: Partial<TxFacts> = {}): TxFacts => ({status: "success", from: player, to: GIWABETS.games, logs: [bet(round, player)], time: OPENS + 60, ...over});

/* 에스크로 흉내 — 열쇠는 캠페인마다 한 번, 1인 상한은 항목마다 */
const usedKeys = new Set<string>();
const units = new Map<string, number>();
const claim = (term: typeof first, termId: number, facts: TxFacts, who: string) => {
  const v = judgeTx(facts, term.mission!, who, CLOSES) as any;
  if (!v.ok) return v.code as string;
  if (usedKeys.has(v.evidence)) return "work_used";
  const k = `${termId}:${who}`;
  if ((units.get(k) ?? 0) >= term.perPerson) return "unit_cap";
  usedKeys.add(v.evidence);
  units.set(k, (units.get(k) ?? 0) + 1);
  return "paid";
};
ok("첫 베팅(라운드 100) 지급", claim(first, 1, tx(100), ALICE) === "paid");
ok("같은 라운드를 라운드 미션에 다시 내면 막힌다(열쇠를 나눠 쓴다)", claim(rounds, 2, tx(100), ALICE) === "work_used");
ok("같은 라운드의 다른 tx(다른 게임에 건 것)도 막힌다", claim(rounds, 2, tx(100, ALICE, {logs: [{...bet(100, ALICE), data: "0x" + "01".repeat(64)}]}), ALICE) === "work_used");
ok("첫 베팅은 한 번뿐 — 다른 라운드로 또 내도 상한", claim(first, 1, tx(101), ALICE) === "unit_cap");
let paid = 0;
for (let r = 101; r <= 110; r++) if (claim(rounds, 2, tx(r), ALICE) === "paid") paid++;
ok("새 라운드는 9번까지(101~109), 10번째는 상한", paid === 9 && units.get(`2:${ALICE}`) === 9);
ok("다른 지갑은 같은 라운드로 따로 받는다", claim(first, 1, tx(100, BOB), BOB) === "paid");
ok("라운드 미션을 먼저 받아도 첫 베팅은 다른 라운드로 받는다", claim(rounds, 2, tx(200, "0x" + "c3".repeat(20)), "0x" + "c3".repeat(20)) === "paid" && claim(first, 1, tx(200, "0x" + "c3".repeat(20)), "0x" + "c3".repeat(20)) === "work_used" && claim(first, 1, tx(201, "0x" + "c3".repeat(20)), "0x" + "c3".repeat(20)) === "paid");

console.log("5) 막는 것");
ok("캠페인 시작 전 베팅은 tx_too_early", code(judgeTx(tx(300, ALICE, {time: OPENS - 1}), first.mission!, ALICE, CLOSES)) === "tx_too_early");
ok("마감 뒤 베팅은 tx_too_late", code(judgeTx(tx(300, ALICE, {time: CLOSES + 1}), first.mission!, ALICE, CLOSES)) === "tx_too_late");
ok("남의 베팅 tx 를 주워 오면 tx_not_sender", code(judgeTx(tx(300, BOB), first.mission!, ALICE, CLOSES)) === "tx_not_sender");
ok("다른 컨트랙트로 보낸 tx 는 tx_wrong_target", code(judgeTx(tx(300, ALICE, {to: "0x" + "dd".repeat(20), logs: []}), rounds.mission!, ALICE, CLOSES)) === "tx_wrong_target");
ok("되돌려진 tx 는 tx_failed", code(judgeTx(tx(300, ALICE, {status: "reverted"}), rounds.mission!, ALICE, CLOSES)) === "tx_failed");
const plain = campaign.terms.map((t, i) => (i === 1 ? {...t, mission: {...t.mission!, params: {...t.mission!.params, distinctTopic: undefined, distinctActor: undefined}}} : t));
ok("첫 베팅을 tx 해시 미션으로 두면 검사가 막는다 — 같은 tx 가 두 미션에서 나가는 모양", /cannot watch the same contract and event/.test(missionTermsProblem(plain) ?? ""));

console.log("6) 파트너 페이지 안내 · 링크 카드 · 메인 카드 인원");
{
  const {missionGuide, partnerPage, PARTNER_PAGES} = await import("../lib/core/partnerPages.js");
  const {partnerCampaigns} = await import("../lib/landing/partners.js");
  const mint = missionGuide(1_000_031, 0);
  ok("항목 0(GBETS 보유) 은 민팅 페이지로 간다", mint?.action?.href === "https://giwabets.fun/mint");
  ok("민팅 준비물(0.01 GIWA Sepolia ETH)과 faucet 링크", /0\.01 GIWA Sepolia ETH/.test(mint?.prereq?.text.en ?? "") && /0\.01/.test(mint?.prereq?.text.ko ?? "") && mint?.prereq?.link.href === "https://faucet.lambda256.io/giwa-sepolia");
  ok("항목 1 · 2(베팅) 는 giwabets.fun 으로 간다", missionGuide(1_000_031, 1)?.action?.href === "https://giwabets.fun" && missionGuide(1_000_031, 2)?.action?.href === "https://giwabets.fun");
  ok("없는 항목 · 다른 캠페인에는 안내가 없다", missionGuide(1_000_031, 3) === undefined && missionGuide(1_000_030, 0) === undefined);
  ok("링크 카드 설명은 NARU 가 보상을 낸다고 말한다", /NARU funds the NPT rewards/.test(partnerPage("giwabets")?.shareDescription ?? ""));
  ok("링크 카드 설명을 덮는 곳은 NARU 가 보상을 낸다고 적은 GiwaBets · Mulle(번호를 넣은 뒤에는 Cashback Bake) 뿐이다", PARTNER_PAGES.filter((p) => p.shareDescription !== undefined).map((p) => p.slug).filter((s) => s !== "cashbackbake").sort().join() === "giwabets,mulle" && /NARU funds the NPT rewards/.test(partnerPage("mulle")?.shareDescription ?? ""));
  /* 메인 카드 인원 — 체인 메타는 가장 큰 항목의 건수(9,000)다. 여기서 쓰는 건 seats 와 항목 모양뿐이라 최소 모양으로 만든다 */
  const fake = (onchainId: number, seats: number) => ({...campaign, onchainId, seats, terms: campaign.terms.map((t) => ({...t, spent: 0}))});
  const cards = partnerCampaigns([fake(1_000_031, 9_000), fake(1_000_030, 1_000)] as any, OPENS + 60);
  ok("GiwaBets 카드 인원은 1,000명", cards.find((c) => c.spec.key === "giwabets")?.seats === 1_000);
  ok("다른 파트너 카드 인원은 체인 메타 그대로", cards.find((c) => c.spec.key === "flizy")?.seats === 1_000 && partnerCampaigns([fake(1_000_030, 1_234)] as any, OPENS + 60)[0]?.seats === 1_234);
}

if (fail) {
  console.error(`\n✗ ${fail}건 실패`);
  process.exit(1);
}
console.log("\n✓ GiwaBets 설정 전부 통과");

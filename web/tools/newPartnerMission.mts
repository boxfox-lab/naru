/**
 * 파트너 공동 미션을 예치한다(설정은 `tools/partner/configs.mts` — Flizy · GiwaBets · Mulle · Cashback Bake. 다른 파트너는 설정을 추가한 뒤).
 * `tools/newVordaMission.mts` · `newNumenMission.mts` 와 같은 길이다.
 *
 *   cd web && export NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA
 *   PARTNER=flizy OPENS_KST=<시작 2026-12-28T18:00> CLOSES_KST=<마감일 2027-01-11> npx tsx tools/newPartnerMission.mts   # 기본은 읽기 전용 — 미션 · 예산 · 잔고만 찍는다 (키 없어도 된다)
 *
 *   # 실행(승인 뒤에만) — 광고주는 프로젝트 지갑 0x2736…Cd7d. 보내려면 EXEC=1 을 직접 적어야 한다
 *   eval "$(../script/env-keychain.sh project)"
 *   EXEC=1 PARTNER=<슬러그> QUIZ_<슬러그>_1=<답,쉼표> QUIZ_<슬러그>_2=<답> OPENS_KST=<시작> CLOSES_KST=<마감일> npx tsx tools/newPartnerMission.mts
 *   RESUME=<캠페인 번호> QUIZ_HASHES=<해시1,해시2> ... 로 메타 · 마감에서 멈췄을 때 다시 (이중 예치 방지). 보내려면 여기에도 EXEC=1
 *   (EXEC 없이) RESUME=<번호> QUIZ_HASHES=... 는 체인의 항목별 해시 · 메타 공개 여부 · 마감을 읽어 무엇을 할지(또는 건너뛸지) 찍고 끝난다(아무것도 보내지 않는다)
 *
 * 예치 → 메타 공개 → 마감을 CLOSES_KST 로 늘림. 예치 뒤에는 미션 · 단가 · 참여 조건을 못 바꾼다.
 * - 기본은 읽기 전용(DRY)이다. `EXEC=1` 일 때만 보낸다(`DRY=1` 이 같이 있으면 읽기 전용이 이긴다). 실행은 프로젝트 지갑 키가 있어야만 진행한다
 * - `OPENS_KST` · `CLOSES_KST` 는 기본값이 없다 — 둘 다 적어야 한다
 * - 설정에 `campaignId` 가 있는 파트너(Flizy #1000030 · GiwaBets #1000031 · Mulle #1000032 · Cashback Bake #1000033)는 이미 예치했다. 그 번호의 `RESUME` 만 받는다
 * - 퀴즈가 있는 파트너의 `RESUME` 은 `QUIZ_HASHES` 가 필수다(없으면 퀴즈 잠그기를 부르지 않고 멈춘다). 퀴즈가 없는 파트너(GiwaBets)는 적지 않는다. 메타를 게시하기 전에 체인의 항목별 briefHash 와
 *   계산한 미션 해시를 전부 대조하고, 하나라도 다르면 게시하지 않는다. 이미 한 단계는 건너뛴다 —
 *   메타가 체인과 맞게 이미 공개돼 있으면 다시 게시하지 않고(못 읽거나 체인과 다른 메타만 있으면 멈춘다), 마감이 이미 CLOSES_KST 이상이면 늘리지 않는다
 * - 새로 예치하기 전에 같은 지갑 · 같은 규칙의 캠페인이 최근 체인에 이미 있는지 읽어 보고, 있으면 거부한다
 * - 퀴즈 답은 환경 변수로만 넣는다(저장소에 두지 않는다)
 */
import {createPublicClient, createWalletClient, formatEther, http, parseAbi, parseUnits} from "viem";
import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, NPT_ADDRESS} from "../lib/chain";
import {campaignRulesHash, extendDeadline, fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {seasonCampaign, seasonProblem} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import {loginMessage} from "../lib/identity/signedMessages";
import {ko} from "../lib/i18n/ko";
import {metaVerified} from "../lib/chain/campaignMeta";
import {readCampaignIds, readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {PARTNER_CONFIGS, kstAt, kstEnd} from "./partner/configs.mjs";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
/** 기본은 읽기 전용 — 실제로 보내려면 `EXEC=1` 을 직접 적는다. `DRY=1` 이 같이 있으면 읽기 전용이 이긴다 */
const DRY = process.env.EXEC !== "1" || process.env.DRY === "1";
const NPT = NPT_ADDRESS as `0x${string}`;
const PROJECT_WALLET = "0x27369b9F11645107A656681B0e2Af0031541Cd7d";

const cfg = PARTNER_CONFIGS[process.env.PARTNER ?? ""];
if (!cfg) throw new Error(`PARTNER=${Object.keys(PARTNER_CONFIGS).join("|")}`);
if (!process.env.OPENS_KST || !process.env.CLOSES_KST) throw new Error("OPENS_KST · CLOSES_KST 를 둘 다 적는다 (예: OPENS_KST=2026-12-28T18:00 CLOSES_KST=2027-01-11) — 기본값이 없다");
const OPENS_AT = kstAt(process.env.OPENS_KST);
const CLOSES_AT = kstEnd(process.env.CLOSES_KST);
const NOW = Math.floor(Date.now() / 1000);
if (cfg.window && (OPENS_AT !== kstAt(cfg.window.opensKst) || CLOSES_AT !== kstEnd(cfg.window.closesKst))) throw new Error(`${cfg.name} 의 기간은 OPENS_KST=${cfg.window.opensKst} CLOSES_KST=${cfg.window.closesKst} 로 정해져 있다`);
if (CLOSES_AT <= OPENS_AT) throw new Error("마감이 시작보다 빠르다");
if (CLOSES_AT <= NOW) throw new Error("이미 마감이 지났다");
const DAYS_LEFT = Math.max(7, Math.floor((CLOSES_AT - NOW) / 86_400)); // 예치 최소 7일 — 예치 뒤 extendDeadline 으로 정확히 맞춘다(늘리기만 된다)

const RESUME_ID = process.env.RESUME ? Number(process.env.RESUME) : null;
if (RESUME_ID !== null && (!Number.isSafeInteger(RESUME_ID) || RESUME_ID < 1_000_000)) throw new Error("RESUME=<v2 캠페인 번호>");
if (RESUME_ID !== null && cfg.quizzes.length > 0 && !process.env.QUIZ_HASHES) throw new Error("RESUME 은 QUIZ_HASHES=<해시1,해시2> 가 필수다 — 없으면 퀴즈를 새로 잠가 다른 해시가 나온다(퀴즈 잠그기를 부르지 않고 멈춘다)");
if (cfg.campaignId && !DRY) {
  if (RESUME_ID === null) throw new Error(`${cfg.name} 는 이미 예치했다(#${cfg.campaignId}) — 다시 예치하면 돈이 두 번 묶인다. 이어서 할 일이면 RESUME=${cfg.campaignId}`);
  if (RESUME_ID !== cfg.campaignId) throw new Error(`${cfg.name} 의 캠페인은 #${cfg.campaignId} 다 — RESUME=${RESUME_ID} 는 받지 않는다`);
}
if (cfg.campaignId && DRY && RESUME_ID !== null && RESUME_ID !== cfg.campaignId) throw new Error(`${cfg.name} 의 캠페인은 #${cfg.campaignId} 다`);
if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다");
if (!DRY && !process.env.PRIVATE_KEY) throw new Error('PRIVATE_KEY 가 없다 — eval "$(../script/env-keychain.sh project)"');
const account = privateKeyToAccount((process.env.PRIVATE_KEY || generatePrivateKey()) as `0x${string}`);
if (!DRY && account.address.toLowerCase() !== PROJECT_WALLET.toLowerCase()) throw new Error(`프로젝트 지갑 키가 아니다: ${account.address}`);

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});
const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return (await pub.call({to: call.to, data: call.data})).data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      return wallet.sendTransaction({to: tx.to, data: tx.data});
    }
    if (method === "eth_getTransactionReceipt") {
      try {
        const r = await pub.getTransactionReceipt({hash: (params as [`0x${string}`])[0]});
        return {status: r.status === "success" ? "0x1" : "0x0"};
      } catch {
        return null;
      }
    }
    throw new Error(`지원하지 않는 메서드: ${method}`);
  },
};

/* ─── 퀴즈 답 잠그기 (newVordaMission.mts 와 같은 길 — 프로젝트 지갑으로 라이브 서버에 로그인해 해시만 받는다) ─── */
let cookie = "";
async function login(): Promise<void> {
  const keep = (r: Response) => {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((c) => [c.split("=")[0], c] as const));
    for (const c of r.headers.getSetCookie?.() ?? []) jar.set(c.split("=")[0], c.split(";")[0]);
    cookie = [...jar.values()].join("; ");
  };
  const n = await fetch(`${SITE}/api/session/nonce`);
  keep(n);
  const {nonce} = (await n.json()) as {nonce: string};
  const signature = await account.signMessage({message: loginMessage(nonce)});
  const r = await fetch(`${SITE}/api/session`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({address: account.address, signature, nonce})});
  keep(r);
  if (!r.ok) throw new Error(`로그인 실패 ${r.status}`);
}
async function lockQuizzes(): Promise<string[]> {
  const zero = "0x" + "0".repeat(64);
  if (process.env.QUIZ_HASHES) {
    const hs = process.env.QUIZ_HASHES.split(",").map((h) => h.trim());
    if (hs.length !== cfg.quizzes.length || hs.some((h) => !/^0x[0-9a-f]{64}$/.test(h) || /^0x0+$/.test(h))) throw new Error("QUIZ_HASHES 모양이 틀렸다");
    return hs;
  }
  const out: string[] = [];
  let loggedIn = false;
  for (const [i, qs] of cfg.quizzes.entries()) {
    const answers = (process.env[`QUIZ_${cfg.slug.toUpperCase()}_${i + 1}`] ?? "").split(",").map((a) => a.trim()).filter(Boolean);
    /* 보기가 있는 문항은 답이 그 보기 글자여야 한다 — 틀린 채로 잠그면 아무도 못 맞히고 예치한 몫이 묶인다. 고른 보기를 찍어 사람이 대조한다 */
    if (answers.length === qs.length) {
      for (const [j, q] of qs.entries()) {
        const options = q.split(/\s(?=[A-D]\)\s)/).slice(1);
        const picked = options.find((o) => o[0] === answers[j]);
        if (options.length > 0 && !picked) throw new Error(`퀴즈 ${i + 1} 의 ${j + 1}번 답은 보기 글자(${options.map((o) => o[0]).join(" · ")})여야 한다`);
        console.log(`퀴즈 ${i + 1}-${j + 1}  ${q.split(/\sA\)\s/)[0]} → ${picked ?? answers[j]}`);
      }
    }
    if (DRY || answers.length !== qs.length) {
      if (!DRY) throw new Error(`QUIZ_${cfg.slug.toUpperCase()}_${i + 1} 는 답 ${qs.length}개 (쉼표)`);
      out.push(zero);
      continue;
    }
    if (!loggedIn) {
      await login();
      loggedIn = true;
    }
    const r = await fetch(`${SITE}/api/mission/quiz-lock`, {method: "POST", headers: {"content-type": "application/json", cookie}, body: JSON.stringify({answers})});
    const body = (await r.json()) as {status: string; answerHash?: string};
    if (body.status !== "ok" || !body.answerHash) throw new Error(`퀴즈 잠그기 실패: ${JSON.stringify(body)}`);
    out.push(body.answerHash);
  }
  if (!DRY) console.log(`퀴즈 잠금 · 다시 돌릴 땐 QUIZ_HASHES=${out.join(",")}`);
  return out;
}

const hashes = await lockQuizzes();
const drafts = cfg.drafts({opensAt: OPENS_AT, closesAt: CLOSES_AT}, hashes, process.env);
const campaign = {
  ...seasonCampaign({
    brand: "NARU",
    about: cfg.brand.about,
    site: "https://narupay.com",
    title: cfg.brand.title,
    token: {symbol: "NPT", address: NPT, decimals: 18},
    days: DAYS_LEFT,
    minFollowers: 10,
    drafts,
    copy: ko.project.admin.rule,
  }),
  why: cfg.brand.why,
  status: "active" as const,
};
/* `MissionDraft` 에 없는 판정 칸(actorTopic 등) — 항목 params 에 싣는다. 해시는 params 로 다시 계산된다 */
if (cfg.patch) {
  campaign.terms = campaign.terms.map((t, i) => (t.mission ? {...t, mission: {...t.mission, params: cfg.patch!(i, t.mission.params) as typeof t.mission.params}} : t));
}
const problem = missionTermsProblem(campaign.terms) ?? missionAccessProblem(campaign.access, campaign.terms) ?? seasonProblem(campaign, drafts, NPT);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
console.log(`광고주   ${account.address}${process.env.PRIVATE_KEY ? "" : " (DRY 임시 키)"}`);
console.log(`캠페인   ${campaign.title} · 공개 ${kst(OPENS_AT)} ~ ${kst(CLOSES_AT)} KST · 예치 마감 ${DAYS_LEFT}일 뒤 → 예치 후 맞춤 · 팔로워 ${campaign.eligibility.minFollowers}+ X`);
let perPersonMax = 0;
for (const [i, t] of campaign.terms.entries()) {
  const m = t.mission!;
  perPersonMax += t.unitPrice * t.perPerson;
  console.log(`  ${i} ${m.template.padEnd(10)} ${t.unitPrice.toLocaleString()} NPT × ${t.maxUnits} (1인 ${t.perPerson}) = ${t.budget.toLocaleString()} · ${missionHash(m).slice(0, 10)} · ${JSON.stringify(m.params).slice(0, 170)}`);
}
console.log(`예치     ${campaign.funded.toLocaleString()} NPT · 1인 최대 ${perPersonMax} NPT · rulesHash ${campaignRulesHash(campaign)}`);

/** 체인의 항목별 briefHash 와 계산한 미션 해시를 전부 대조 — 다른 항목 번호를 돌려준다 */
function mismatchedTerms(onchain: {terms: {briefHash: string}[]}): number[] {
  const bad: number[] = [];
  for (const [i, t] of campaign.terms.entries()) {
    const want = t.mission ? missionHash(t.mission).toLowerCase() : "";
    if (onchain.terms[i]?.briefHash?.toLowerCase() !== want) bad.push(i);
  }
  return bad;
}

/** 같은 지갑이 같은 규칙으로 이미 연 캠페인 — 최근 몇 개만 읽는다(읽기 전용). 퀴즈 항목은 답 잠금이 다시 돌면 해시가 달라 빼고 비교한다 */
async function findExistingTwin(): Promise<number | null> {
  const ids = (await readCampaignIds()).filter((id) => id >= 1_000_000).sort((a, b) => b - a).slice(0, 6);
  const rules = campaignRulesHash(campaign).toLowerCase();
  const fixed = campaign.terms.flatMap((t, i) => (t.mission && t.mission.template !== "quiz" ? [i] : []));
  for (const id of ids) {
    const c = await readChainCampaign(id);
    if (!c || c.brand.toLowerCase() !== PROJECT_WALLET.toLowerCase() || c.terms.length !== campaign.terms.length) continue;
    const sameRules = c.rulesHash.toLowerCase() === rules;
    const sameFixed = fixed.length > 0 && fixed.every((i) => c.terms[i].briefHash.toLowerCase() === missionHash(campaign.terms[i].mission!).toLowerCase());
    if (sameRules || sameFixed) return id;
  }
  return null;
}

/**
 * RESUME 이 해야 할 일을 체인에서 읽어 정한다 — 이미 끝난 단계는 건너뛴다(메타를 또 올리거나 마감을 또 늘리지 않는다).
 * 메타: 그 캠페인에 돈을 넣은 주소가 낸 것 중 체인 해시와 맞는 것이 있으면 `done`. 하나도 없으면 `publish`.
 * 못 읽었거나(없음과 구분한다) 있는데 체인과 다른 것뿐이면 `stop` — 눈 감고 하나 더 올리지 않는다.
 * 마감: 지금 마감이 CLOSES_KST 보다 이르면 늘린다(줄이는 길은 없다).
 */
async function resumeSteps(prev: NonNullable<Awaited<ReturnType<typeof readChainCampaign>>>): Promise<{meta: "publish" | "done" | "stop"; why: string; extend: boolean}> {
  const metas = await readCampaignMetasFor(prev).catch(() => null);
  const extend = prev.deadline < CLOSES_AT;
  if (metas === null) return {meta: "stop", why: "메타를 읽지 못했다(RPC) — 있는지 모른 채 다시 올리지 않는다", extend};
  if (metas.length === 0) return {meta: "publish", why: "", extend};
  if (metas.some((m) => metaVerified(m, prev))) return {meta: "done", why: "", extend};
  return {meta: "stop", why: `메타 ${metas.length}건이 있지만 체인 해시와 다르다 — 하나 더 올려도 소용없다. 설정 · 퀴즈 해시를 다시 본다`, extend};
}

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const need = parseUnits(String(campaign.funded), 18);
const have = await pub.readContract({address: NPT, abi: erc20, functionName: "balanceOf", args: [PROJECT_WALLET as `0x${string}`]});
const eth = await pub.getBalance({address: PROJECT_WALLET as `0x${string}`});
console.log(`잔고     프로젝트 지갑 NPT ${(have / 10n ** 18n).toLocaleString()} · ETH ${formatEther(eth)} · 필요 ${(need / 10n ** 18n).toLocaleString()} NPT ${have >= need ? "✅" : "❌ 모자람"}`);
if (RESUME_ID === null) {
  const twin = await findExistingTwin().catch((e) => {
    if (DRY) return null;
    throw new Error(`중복 예치 확인을 못 읽었다(${e instanceof Error ? e.message : e}) — 읽지 못한 채 예치하지 않는다`);
  });
  if (twin !== null) {
    const msg = `같은 지갑 · 같은 규칙의 캠페인 #${twin} 이 이미 체인에 있다 — 다시 예치하면 돈이 두 번 묶인다. 이어서 할 일이면 RESUME=${twin} QUIZ_HASHES=...`;
    if (!DRY) throw new Error(msg);
    console.log(`⚠️ 중복  ${msg}`);
  } else console.log("중복     최근 캠페인 6개 안에 같은 지갑 · 같은 규칙은 없다");
}
if (DRY && RESUME_ID !== null) {
  const prev = await readChainCampaign(RESUME_ID);
  if (!prev) throw new Error(`#${RESUME_ID} 를 못 읽었다`);
  const bad = mismatchedTerms(prev);
  console.log(`대조     #${RESUME_ID} 항목 ${prev.terms.length}개 · 체인 해시와 다른 항목 ${bad.length === 0 ? "없음 ✅" : bad.join(", ") + " ❌ (메타를 게시하지 않는다)"}`);
  const step = await resumeSteps(prev);
  console.log(`이어서   메타: ${step.meta === "publish" ? "게시한다" : step.meta === "done" ? "이미 공개돼 있다 — 건너뜀" : "멈춘다 — " + step.why} · 마감: ${step.extend ? `늘린다(지금 ${kst(prev.deadline)} → ${kst(CLOSES_AT)} KST)` : `건너뜀(지금 ${kst(prev.deadline)} KST ≥ ${kst(CLOSES_AT)})`}`);
}
if (DRY) process.exit(0);
if (RESUME_ID === null && have < need) throw new Error("NPT 잔고 부족 — NPT 는 발행 함수가 없다(10억 고정)");

let funded: {onchainId: number; txHash?: string; decimals?: number};
/** 지금 체인의 마감(초) — 이미 CLOSES_KST 이상이면 늘리지 않는다. 읽지 못했으면 null(늘리기를 시도한다) */
let currentDeadline: number | null = null;
let publishMeta = true;
if (RESUME_ID !== null) {
  const prev = await readChainCampaign(RESUME_ID);
  if (!prev || prev.brand.toLowerCase() !== account.address.toLowerCase() || prev.terms.length !== campaign.terms.length) throw new Error(`#${RESUME_ID} 는 이 지갑 · 이 설정의 캠페인이 아니다`);
  const bad = mismatchedTerms(prev);
  if (bad.length > 0) throw new Error(`#${RESUME_ID} 의 항목 ${bad.join(", ")} 해시가 계산한 미션과 다르다 — 메타를 게시하지 않는다(퀴즈 해시 · 시작 · 마감 · 설정을 다시 본다)`);
  funded = {onchainId: RESUME_ID};
  console.log(`이어 하기 · #${RESUME_ID} (예치 건너뜀 · 항목 해시 ${prev.terms.length}개 일치)`);
  const step = await resumeSteps(prev);
  if (step.meta === "stop") throw new Error(`#${RESUME_ID} ${step.why}`);
  publishMeta = step.meta === "publish";
  currentDeadline = prev.deadline;
} else {
  const f = await fundCampaign(provider, account.address, campaign);
  if (!f.onChain || f.onchainId === undefined) {
    console.error("예치 실패:", f.error ?? "온체인으로 나가지 않았습니다");
    process.exit(1);
  }
  funded = {onchainId: f.onchainId, txHash: f.txHash, decimals: f.decimals};
  console.log(`예치 완료 · 캠페인 #${f.onchainId} · tx ${f.txHash}`);
  /* 새로 예치한 것도 메타 전에 체인 해시와 대조한다. 못 읽거나 다르면 게시하지 않고 RESUME 으로 이어 한다 */
  const fresh = await readChainCampaign(f.onchainId).catch(() => null);
  currentDeadline = fresh?.deadline ?? null;
  const bad = fresh ? mismatchedTerms(fresh) : [-1];
  if (bad.length > 0) {
    console.error(`예치 직후 체인 해시 대조 ${fresh ? `실패(항목 ${bad.join(", ")})` : "를 못 읽었다"} — 메타를 게시하지 않았다. RESUME=${f.onchainId} QUIZ_HASHES=... 로 다시`);
    process.exit(1);
  }
}
if (publishMeta) {
  const meta = await publishCampaignMeta(provider, account.address, campaign, funded.onchainId, funded.decimals ?? 18);
  if (meta.error) {
    console.error(`정보 공개 실패: ${meta.error} — RESUME=${funded.onchainId} 로 다시 (그냥 다시 돌리면 또 예치한다)`);
    process.exit(1);
  }
  console.log(`정보 공개 완료 · tx ${meta.txHash}`);
} else console.log("정보 공개 건너뜀 · 체인 해시와 맞는 메타가 이미 공개돼 있다");
if (currentDeadline !== null && currentDeadline >= CLOSES_AT) {
  console.log(`마감 건너뜀 · 지금 ${kst(currentDeadline)} KST ${currentDeadline > CLOSES_AT ? "(CLOSES_KST 보다 늦다 — 줄이는 길은 없다)" : "= CLOSES_KST"}`);
} else {
  const ext = await extendDeadline(provider, account.address, {...campaign, onchainId: funded.onchainId}, CLOSES_AT);
  console.log(ext.ok ? `마감 → ${kst(CLOSES_AT)} KST · tx ${ext.txHash}` : `⚠️ 마감 맞추기 실패: ${ext.error} — tools/extendDeadline.mts 로 다시`);
}
console.log(`\n#${funded.onchainId} 준비됐다. 다음: lib/core/partnerPages.ts 에 {slug: "${cfg.slug}", campaigns: [{id: ${funded.onchainId}}]} · lib/landing/partners.ts · 문구(i18n) · public/partners/${cfg.slug}.png`);

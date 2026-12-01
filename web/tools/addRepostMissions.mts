/**
 * 「NARU 미션」 #1000024 에 주간 **리포스트** 미션 9주 치를 붙인다 (2026-11-01 사용자 결정 — 답글 · 인용 대신 리트윗).
 *
 * 리트윗은 유저가 낼 글 주소가 없어서 서버가 혼자 판정할 수 없다. 그래서 수동 지급(`manual`) 항목으로 붙이고,
 * Mac Studio 의 @narupay_com 브라우저가 우리 글의 리포스트 목록을 읽어 참여자에게 `/api/mission/grant` 로 적립한다
 * (`~/x-watch/repost-watch.mjs`). 근거 열쇠는 `manual:<주소>:repost-W<n>` 이라 같은 주에 두 번 적립되지 않는다.
 *
 * 순서는 주간 미션과 같다 — **메타 먼저, 체인 나중**. 중간에 멈추면 다시 돌리면 남은 것만 붙인다.
 *
 *   cd web && eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   CAMPAIGN=1000024 DRY=1 npx tsx tools/addRepostMissions.mts
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA} from "../lib/chain";
import {campaignFromChain, metaVerified} from "../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {draftToTerm, type MissionDraft} from "../lib/core/catalog";
import {kstWeekWindow, missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import type {Campaign} from "../lib/core/types";
import {ko} from "../lib/i18n/ko";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
/* 붙일 캠페인 — 2026-10-29 #1000023(옛 NPT)에 처음 붙였고, 새 NPT 캠페인으로 다시 예치하면 그 번호를 준다 */
const CAMPAIGN = Number(process.env.CAMPAIGN ?? "");
if (!Number.isSafeInteger(CAMPAIGN) || CAMPAIGN < 1_000_000) throw new Error("CAMPAIGN=<v2 캠페인 번호> 가 필요하다");
/** 상시 9 + 주간 9 = 18. 다르면 이미 붙였거나 누가 손댄 것이다 */
const BASE_TERMS = 18;
const REWARD = 500;
const SLOTS = 2_000;
const WEEKS = 9;
/** 첫 주 월요일 2026-11-02 0시 KST */
const FIRST_MONDAY = Date.UTC(2026, 10, 1, 15, 0, 0);

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 — 사용법 참고");

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

const provider: EthereumProvider = {
  async request({method, params}) {
    if (method === "eth_call") {
      const [call] = params as [{to: `0x${string}`; data: `0x${string}`}];
      const {data} = await pub.call({to: call.to, data: call.data});
      return data ?? "0x";
    }
    if (method === "eth_sendTransaction") {
      const [tx] = params as [{to: `0x${string}`; data: `0x${string}`}];
      const hash = await wallet.sendTransaction({to: tx.to, data: tx.data});
      return hash;
    }
    if (method === "eth_getTransactionReceipt") {
      const [hash] = params as [`0x${string}`];
      try {
        const r = await pub.getTransactionReceipt({hash});
        return {status: r.status === "success" ? "0x1" : "0x0"};
      } catch {
        return null;
      }
    }
    throw new Error(`지원하지 않는 메서드: ${method}`);
  },
};

/* ─────────────────────────── 할 일 문구 ───────────────────────────
 * 화면에 그대로 뜬다(manual 의 task · 280자). 영어 · 한국어를 같이 쓴다 — 퀴즈 문항과 같은 방식
 */
const TASK =
  "Repost any @narupay_com post from this week (Mon–Sun KST). We check the repost list and credit you within about 15 minutes — your X account must be linked.\n" +
  "이번 주(월~일) @narupay_com 글을 리포스트하세요. 15분 안팎으로 자동 적립돼요(X 연결 필요).";
if (TASK.length > 280) throw new Error(`할 일 문구가 ${TASK.length}자다`);

/* ─────────────────────────── 캠페인 ─────────────────────────── */

const onchain = await readChainCampaign(CAMPAIGN);
if (!onchain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
const metas = await readCampaignMetasFor(onchain);
const meta = metas?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);
if (onchain.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주(${onchain.brand})의 키가 아니다`);
const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
const RESUME = base.terms.length > BASE_TERMS;
if (RESUME && meta.terms.length !== BASE_TERMS + WEEKS) throw new Error(`이어 붙이기인데 메타 항목이 ${meta.terms.length}개다`);
if (!RESUME && base.terms.length !== BASE_TERMS) throw new Error(`항목이 ${base.terms.length}개다 — ${BASE_TERMS}개일 때만 붙인다`);
const deadline = Math.floor(onchain.deadline);

const drafts: MissionDraft[] = [];
for (let i = 0; i < WEEKS; i++) {
  const win = kstWeekWindow(FIRST_MONDAY, i);
  drafts.push({template: "manual", reward: REWARD, slots: SLOTS, perPerson: 1, task: TASK, opensAt: win.opensAt, closesAt: Math.min(win.closesAt, deadline)} as MissionDraft);
}
const additions = drafts.map((d, i) => draftToTerm(d, BASE_TERMS + i, ko.project.admin.rule));
if (RESUME) {
  for (const [i, t] of additions.entries()) {
    const want = meta.terms[BASE_TERMS + i].mission;
    if (!want || missionHash(t.mission!) !== missionHash(want)) throw new Error(`R${i + 1}: 다시 만든 미션이 메타와 다르다`);
    const onchainTerm = onchain.terms[BASE_TERMS + i];
    if (onchainTerm && onchainTerm.briefHash.toLowerCase() !== missionHash(want).toLowerCase()) throw new Error(`R${i + 1}: 체인에 붙은 항목 해시가 메타와 다르다`);
  }
  console.log(`이어 붙이기 — 체인 ${base.terms.length}개 · 메타 ${meta.terms.length}개, 해시 일치 확인`);
}
const all = [...base.terms, ...additions];
const problem = missionTermsProblem(all) ?? missionAccessProblem(base.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(5, 16).replace("T", " ");
console.log(`캠페인  #${CAMPAIGN} ${base.title} · 마감 ${kst(deadline)} KST`);
for (const [i, t] of additions.entries()) {
  const m = t.mission!;
  console.log(`＋ ${BASE_TERMS + i} R${i + 1} ${m.template} ${kst(m.params.opensAt as number)} ~ ${kst(m.params.closesAt as number)} · ${t.unitPrice} × ${t.maxUnits} · 1인 ${t.perPerson} · ${missionHash(m).slice(0, 10)}`);
}
console.log(`할 일 (${TASK.length}자): ${TASK.replace(/\n/g, " ⏎ ")}`);
const need = additions.slice(base.terms.length - BASE_TERMS).reduce((s, t) => s + t.budget, 0);
console.log(`추가 예치 ${need.toLocaleString()} NPT`);
if (DRY) process.exit(0);

/* 새 NPT 는 10억 고정이라 발행할 수 없다 — 모자라면 멈춘다 */
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const token = base.tokenAddress as `0x${string}`;
const want = parseUnits(String(need), 18);
const have = await pub.readContract({address: token, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < want) throw new Error(`잔고 ${have / 10n ** 18n} < 필요 ${want / 10n ** 18n} — NPT 는 발행 함수가 없다(10억 고정)`);

if (process.env.SKIP_META || RESUME) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...base, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}

/* 이어 붙이기면 이미 붙은 것은 건너뛴다. 항목 수는 체인을 다시 읽어 맞춘다 — 직전 tx 가 RPC 에 늦게 보이면 STALE 로 멈춘다 */
let current: Campaign = RESUME ? {...base, terms: [...base.terms.slice(0, BASE_TERMS), ...additions.slice(0, base.terms.length - BASE_TERMS)]} : base;
for (const term of additions.slice(current.terms.length - BASE_TERMS)) {
  await new Promise((r) => setTimeout(r, 3_000));
  const r = await addMissionTerm(provider, account.address, current, term);
  if (!r.ok) throw new Error(`항목 ${current.terms.length} 추가 실패: ${r.error} — 메타는 이미 올라가 있다. 남은 항목은 SKIP_META=1 로 다시 (BASE_TERMS 를 맞춰서)`);
  console.log(`항목 ${current.terms.length} 추가 · tx ${r.txHash}`);
  current = {...current, terms: [...current.terms, term]};
}
console.log(`\n#${CAMPAIGN} 에 리포스트 미션 ${additions.length}개를 붙였다 → ${SITE}/naru`);

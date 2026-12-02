/**
 * #1000025 에 **Mergit 바운티** 미션을 붙인다 (2026-11-30 사용자 결정 — Mergit 연동 A안).
 *
 * 개발자가 Mergit(GIWA)에서 GitHub 이슈 바운티를 받으면, 그 지급 tx 해시를 내고 NPT 를 받는다.
 * 지급 tx 는 Mergit 검증자가 보내고 받은 개발자는 이벤트 topic 2 에 있다 → `actorTopic: 2`.
 * Mergit 은 바운티를 건 사람이 검증자를 고르므로 공식 검증자(topic 3)만 인정한다 → `topicIs`.
 * 판정은 `lib/server/txMission.ts`. 검증자 주소는 Mergit(Daniel, 텔레그램 @Simplif)이 11/28 보낸 값이다.
 *
 * #1000025 를 고른 까닭: 참여 조건이 없다(#1000024 는 X 팔로워 10+ — GitHub 개발자가 막힌다).
 * 1인 3회 상한 — 자기 저장소 이슈를 스스로 풀어 공식 검증자 승인을 받는 길은 코드로 못 막는다
 * (2026-12-01 체인 확인: 지급 21건 중 4건이 바운티를 건 지갑이 스스로 받은 것, 그래도 공식 검증자가 승인했다).
 * 그래서 전체 수량을 Mergit 실제 활동에 맞춰 작게 잡는다 — 7/31~11/30 지급 21건 · 받은 개발자 8명, 최근 2주 13건.
 * 차면 항목을 하나 더 붙인다.
 *
 * **2026-12-02 다시 올림(항목 4, 항목 3 은 `RETIRED_TERMS` 로 내림)** — Mergit(Daniel) 제안:
 * - 바운티를 건 지갑이 스스로 받은 지급은 뺀다 → `actorNotCall: "getBounty(uint256):1:0"` (에스크로의 getBounty 0번째 칸 = funder)
 * - 인정하는 검증자는 Mergit 에이전트 + 자체 검증자를 쓰는 팀(지금은 Vorda) → `topicIs: ["3:a|b"]`. 팀이 늘면 항목을 다시 올린다
 * 지급 0건일 때 바꿨다. SINCE 는 처음 값(1796111652)을 그대로 준다 — 그 뒤 지급은 새 항목으로 받을 수 있다.
 * 서버(RETIRED_TERMS · 판정 코드)를 먼저 배포하고 돌린다.
 *
 * 순서는 리포스트 미션과 같다 — **메타 먼저, 체인 나중**.
 *
 *   cd web && export PRIVATE_KEY=$(security find-generic-password -s naru:project-wallet-next -w)
 *   # #1000025 의 광고주는 0xaCAc…dCF2(키체인 naru:project-wallet-next)다 — 옛 광고주 0x0E26 이 아니다(2026-12-01 확인)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   EXPECT_TERMS=<지금 항목 수> DRY=1 npx tsx tools/addMergitMission.mts
 */
import {createPublicClient, createWalletClient, http, parseAbi, parseUnits} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {CHAIN_ENABLED, GIWA_SEPOLIA, isRetiredTerm} from "../lib/chain";
import {campaignFromChain, metaVerified} from "../lib/chain/campaignMeta";
import {addMissionTerm, publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {draftToTerm, type MissionDraft} from "../lib/core/catalog";
import {missionAccessProblem, missionHash, missionTermsProblem} from "../lib/core/mission";
import type {Campaign} from "../lib/core/types";
import {ko} from "../lib/i18n/ko";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const SITE = process.env.SITE || "https://narupay.com";
const DRY = !!process.env.DRY;
const CAMPAIGN = 1_000_025;
/** 지금 항목 수 — 다르면 누가 그 사이 붙였거나 이미 붙인 것이다. DRY 출력을 보고 넣는다 */
const EXPECT_TERMS = Number(process.env.EXPECT_TERMS ?? "");

/** 이 시각 뒤 지급만 인정한다. SKIP_META 로 다시 돌릴 땐 처음 값을 그대로 줘야 해시가 메타와 맞는다 */
const SINCE = Number(process.env.SINCE ?? Math.floor(Date.now() / 1000));
const MERGIT_ESCROW = "0xffcf206ce1474263aaa3336fb9c8bc3d632e5879";
/** 인정하는 검증자 — Mergit 에이전트 · Vorda 자체 검증자 (Daniel 12/2) */
const VERIFIERS = ["0x28df38871ef4beebd6b0d8cd6d4c99bf4fe3852b", "0x843e56f72f39ca0857f7c2b472319c97b7165a1f"];
/** 받은 사람이 바운티를 건 사람이면 탈락 — getBounty(bountyId) 의 0번째 칸이 funder 다 */
const NOT_FUNDER = "getBounty(uint256):1:0";
/** 이 항목들을 대신한다 — 서버에서 먼저 내려져 있어야 한다 */
const REPLACES = [3];
const SETTLED = "BountySettled(uint256,address,address,uint256,uint256,bytes32)";
const REWARD = 1_000;
const PER_PERSON = 3;
/** 50명 × 3회 — 위 활동 규모의 몇 배. 안 쓴 만큼은 마감 뒤 refundUnreleased 로 돌아온다 */
const SLOTS = 150;
const TITLE = "Mergit 바운티";
const TOPIC =
  "Solve a GitHub issue bounty on Mergit, get paid, then paste the payout tx hash. " +
  "Mergit 에서 GitHub 이슈 바운티를 해결해 지급받은 뒤 그 지급 tx 해시를 넣으세요.";

if (!CHAIN_ENABLED) throw new Error("NEXT_PUBLIC_ESCROW_ADDRESS 가 없다 — 사용법 참고");
for (const t of REPLACES) if (!isRetiredTerm(CAMPAIGN, t)) throw new Error(`항목 ${t} 이 RETIRED_TERMS 에 없다 — 서버부터 배포한다`);
if (!Number.isSafeInteger(EXPECT_TERMS) || EXPECT_TERMS < 1) throw new Error("EXPECT_TERMS=<지금 항목 수> 가 필요하다 (DRY 로 먼저 본다)");

const chain = {id: GIWA_SEPOLIA.id, name: GIWA_SEPOLIA.name, nativeCurrency: GIWA_SEPOLIA.currency, rpcUrls: {default: {http: [RPC]}}} as const;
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
      return wallet.sendTransaction({to: tx.to, data: tx.data});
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

const onchain = await readChainCampaign(CAMPAIGN);
if (!onchain) throw new Error(`#${CAMPAIGN} 를 못 읽었다`);
const metas = await readCampaignMetasFor(onchain);
const meta = metas?.filter((m) => metaVerified(m, onchain)).at(-1);
if (!meta) throw new Error(`#${CAMPAIGN} 의 맞는 메타가 없다`);
if (onchain.brand.toLowerCase() !== account.address.toLowerCase()) throw new Error(`광고주(${onchain.brand})의 키가 아니다`);
const base: Campaign = {...campaignFromChain(onchain, meta), tokenAddress: meta.tokenAddress};
if (base.terms.length !== EXPECT_TERMS || meta.terms.length !== EXPECT_TERMS)
  throw new Error(`항목이 체인 ${base.terms.length} · 메타 ${meta.terms.length}개다 — EXPECT_TERMS=${EXPECT_TERMS} 일 때만 붙인다`);

const draft = {
  template: "onchain_tx",
  reward: REWARD,
  slots: SLOTS,
  perPerson: PER_PERSON,
  to: MERGIT_ESCROW,
  since: SINCE,
  chain: GIWA_SEPOLIA.id,
  event: SETTLED,
  title: TITLE,
  topic: TOPIC,
} as MissionDraft;
const term = draftToTerm(draft, base.terms.length, ko.project.admin.rule);
/* 받는 쪽 판정 칸은 초안 화면에 없다 — 여기서 싣는다. briefHash 는 이 params 로 다시 계산된다 */
term.mission = {...term.mission!, params: {...term.mission!.params, actorTopic: 2, topicIs: [`3:${VERIFIERS.join("|")}`], actorNotCall: NOT_FUNDER}};
const fresh = draftToTerm(draft, base.terms.length, ko.project.admin.rule);
if (missionHash(fresh.mission!) === missionHash(term.mission)) throw new Error("판정 칸이 해시에 안 들어갔다");
const all = [...base.terms, term];
const problem = missionTermsProblem(all) ?? missionAccessProblem(base.access, all);
if (problem) throw new Error(`미션 검사 실패: ${problem}`);

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
console.log(`캠페인  #${CAMPAIGN} ${base.title} · 마감 ${kst(onchain.deadline)} KST · 지금 항목 ${base.terms.length}개`);
console.log(`＋ ${base.terms.length} ${term.mission.template} · ${term.unitPrice} × ${term.maxUnits} · 1인 ${term.perPerson} · 예산 ${term.budget.toLocaleString()} NPT · ${missionHash(term.mission).slice(0, 10)}`);
console.log(`  SINCE=${SINCE} (${kst(SINCE)} KST)`);
console.log(`  params ${JSON.stringify(term.mission.params)}`);
if (DRY) process.exit(0);

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const have = await pub.readContract({address: base.tokenAddress as `0x${string}`, abi: erc20, functionName: "balanceOf", args: [account.address]});
if (have < parseUnits(String(term.budget), 18)) throw new Error(`잔고 ${have / 10n ** 18n} < 필요 ${term.budget} — NPT 는 발행 함수가 없다(10억 고정)`);

if (process.env.SKIP_META) {
  console.log("메타    건너뜀 (SKIP_META)");
} else {
  const published = await publishCampaignMeta(provider, account.address, {...base, terms: all}, CAMPAIGN);
  if (published.error) throw new Error(`메타 발급 실패 (체인은 안 바뀌었다): ${published.error}`);
  console.log(`메타    tx ${published.txHash}`);
}
await new Promise((r) => setTimeout(r, 3_000));
const r = await addMissionTerm(provider, account.address, base, term);
if (!r.ok) throw new Error(`항목 추가 실패: ${r.error} — 메타는 이미 올라가 있다. SKIP_META=1 로 다시`);
console.log(`항목 ${base.terms.length} 추가 · tx ${r.txHash}\n→ ${SITE}/naru`);

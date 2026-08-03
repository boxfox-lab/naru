/**
 * 캠페인 하나를 온체인에 예치하고, 제목·규칙을 EAS에 공개한다.
 *
 * 앱의 `fundCampaign`·`publishCampaignMeta`를 그대로 쓴다. 여기서 트랜잭션을 따로
 * 조립하면 화면이 만드는 캠페인과 판정이 갈라진다 — 예치는 되는데 지급만 안 되는
 * 캠페인이 그렇게 생긴다.
 *
 * 광고주 서명이 필요하므로 브라우저 대신 키로 서명하는 provider 껍데기를 끼운다.
 * 필요한 메서드는 셋뿐이다: eth_call · eth_sendTransaction · eth_getTransactionReceipt.
 *
 * 실행 (루트 `.env` 의 `PRIVATE_KEY` 가 광고주다):
 *
 *   set -a && . ../.env && set +a
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_TOKEN_ADDRESS=0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f \
 *   NEXT_PUBLIC_GIWA_RPC=https://sepolia-rpc.giwa.io \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   NEXT_PUBLIC_SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df \
 *   npx tsx tools/newCampaign.mts
 *
 * ⚠️ 다섯 개를 다 줘야 한다.
 * - `ATTESTOR_ADDRESS` 가 없으면 광고주가 자기 캠페인의 어테스터가 되어 자동 지급이 안 된다
 * - `SOCIAL_SCHEMA_UID` 가 없으면 `hex()` 가 거절한다. **틀린 값을 넣으면 더 나쁘다** —
 *   예치는 되고 `pay()` 만 WrongSchema 로 영영 막힌다. 값은 온체인에서 확인할 수 있다:
 *   `cast call $ESCROW "terms(uint256,uint256)(bytes32,...)" 6 0` 의 첫 필드
 *
 * ⚠️ `tsconfig.json` 의 include 가 `**/*.ts` 라 `.mts` 는 타입 검사에서 빠진다.
 * 고치면 돈이 나가기 전에 확인할 것:
 *   printf '{"extends":"./tsconfig.json","include":["tools/**/*.mts"]}' > tsconfig.tools.json
 *   npx tsc -p tsconfig.tools.json && rm tsconfig.tools.json
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {computeBriefHash} from "../lib/core/brief";
import type {BriefRule, Campaign, Term} from "../lib/core/types";
import {fundCampaign, publishCampaignMeta} from "../lib/fund";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";

const chain = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain, transport: http(RPC)});
const wallet = createWalletClient({account, chain, transport: http(RPC)});

/** 브라우저 지갑 자리에 끼우는 껍데기. 서명은 키로 한다 */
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
        /* 아직 안 들어갔다. fund.ts 의 waitMined 가 null 을 기다린다 */
        return null;
      }
    }
    throw new Error(`지원하지 않는 메서드: ${method}`);
  },
};

/* ─────────────────────────── 캠페인 정의 ───────────────────────────
 * #5(`NARU 프로토콜 알리기`)와 같은 규칙·같은 단가를 쓴다. 다른 것은 하나다:
 * 팔로워 하한을 1,000 → 10 으로 내린다. 조건은 예치할 때 컨트랙트에 고정되고
 * 바꿀 방법이 없어서(`CampaignEscrow.sol` 에 setter 가 없다), 하한이 다른
 * 캠페인은 새로 예치해야 한다.
 * ──────────────────────────────────────────────────────────────── */

const rules: BriefRule[] = [
  {
    id: "r1",
    kind: "must",
    text: "naru.compounding.co.kr 링크를 본문 첫 3줄 안에 노출",
    check: "code_in_head",
  },
  {id: "r2", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수", check: "ad_disclosure"},
  {id: "r3", kind: "forbid", text: "수익률·가격 상승 보장 표현 금지", check: "no_return_promise"},
  {id: "r4", kind: "tone", text: "직접 써 보고 느낀 대로. 시세 선동 지양", check: "manual"},
  {id: "r5", kind: "retain", text: "게시물 30일 이상 유지", check: "retention"},
];

const terms: Term[] = [
  {
    id: "term_post",
    kind: "post",
    label: "콘텐츠 게시",
    unitLabel: "건",
    schema: "naru.post.v1",
    source: "X 게시물",
    trust: "top",
    live: true,
    perPerson: 1,
    unitPrice: 30_000,
    maxUnits: 20,
    /* 승인을 걸면 광고주가 체인에 승인을 적기 전까지 지급이 막힌다. 자동 정산을 보여야 한다 */
    requirePreApproval: false,
    retentionDays: 0,
    budget: 600_000,
    spent: 0,
  },
];

const campaign: Campaign = {
  id: "cmp_kol_open",
  goalId: "launch",
  brand: "NARU Protocol",
  title: "NARU 프로토콜 알리기 (팔로워 10+)",
  product: "NARU",
  token: "KRWx",
  tokenDecimals: 18,
  tokenRate: 1,
  seats: 20,
  deadlineDays: 30,
  claimGraceDays: 14,
  disputeWindowDays: 3,
  access: "reputation",
  eligibility: {
    minTemp: 0,
    /* 평판 온도·분야는 검증할 출처가 없다. 걸면 아무도 참여하지 못한다 */
    minFollowers: 10,
    category: "",
    platform: "X",
  },
  allowlist: [],
  terms,
  rules,
  briefHash: computeBriefHash(rules),
  discountCode: "naru.compounding.co.kr",
  status: "active",
  funded: 600_000,
  released: 0,
  createdAt: Date.now(),
};

/* ─────────────────────────── 실행 ─────────────────────────── */

console.log(`광고주   ${account.address}`);
console.log(`캠페인   ${campaign.title}`);
console.log(`조건     팔로워 ${campaign.eligibility.minFollowers} 이상 · ${campaign.eligibility.platform}`);
console.log(`단가     ${terms[0].unitPrice.toLocaleString()} KRWx × ${terms[0].maxUnits}건 = ${campaign.funded.toLocaleString()}`);
console.log(`briefHash ${campaign.briefHash}`);
console.log("");

const funded = await fundCampaign(provider, account.address, campaign);
if (!funded.onChain || funded.onchainId === undefined) {
  console.error("예치 실패:", funded.error ?? "온체인으로 나가지 않았습니다");
  process.exit(1);
}
console.log(`예치 완료 · 캠페인 #${funded.onchainId} · tx ${funded.txHash}`);

const meta = await publishCampaignMeta(
  provider,
  account.address,
  campaign,
  funded.onchainId,
  funded.decimals,
);
if (meta.error) {
  console.error(`정보 공개 실패: ${meta.error}`);
  console.error("→ 제목·규칙이 체인에 없으면 크리에이터 목록에서 걸러진다. 다시 시도할 것");
  process.exit(1);
}
console.log(`정보 공개 완료 · tx ${meta.txHash}`);
console.log(`\n#${funded.onchainId} 준비됐다.`);

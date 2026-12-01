/**
 * NARU 포인트(NPT) 캠페인 하나를 온체인에 예치하고, 제목·규칙을 EAS에 공개한다.
 *
 * `newCampaign.mts`와 같은 골격이다. 다른 것은 정산 토큰뿐이다 — KRWx 대신
 * NARU가 발행한 자체 토큰(NPT)을 쓴다. 컨트랙트는 캠페인마다 `address token`
 * 하나만 들고 IERC20으로 주고받으므로(`lib/core/tokens.ts`), 브랜드 자체 토큰을
 * 정산 수단으로 쓰는 것도 이미 지원되는 경로다 — 화면도 `resolveToken`이
 * 등록되지 않은 심볼을 "프로젝트 토큰"으로 받아 그대로 보여준다(한국어·영어
 * 사전 모두 `t.common.token.project`에 이미 있다).
 *
 * NPT는 KRWx와 달리 원화 환산을 보여주지 않는다(`tokenRate: 1`이면
 * `amountText`가 원화 병기를 생략한다) — 몇 원인지 정해진 게 없다는 뜻을
 * 그대로 화면에 반영한다. 그리고 `no_return_promise` 규칙으로 "포인트가
 * 나중에 뭔가 된다"는 확정적 표현을 금지한다 — 약속하지 않은 걸 약속처럼
 * 보이게 하지 않는다.
 *
 * 실행 (루트 `.env` 의 `PRIVATE_KEY` 가 광고주 겸 NPT 발행자다):
 *
 *   eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_GIWA_RPC=https://sepolia-rpc.giwa.io \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   NEXT_PUBLIC_SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df \
 *   npx tsx tools/newPointCampaign.mts
 *
 * ⚠️ 다섯 개를 다 줘야 한다. `newCampaign.mts` 머리말의 경고가 그대로 적용된다.
 * ⚠️ `.mts`는 `tsconfig.json` include에서 빠져 타입 검사 밖이다.
 *    돈이 나가기 전에 `pnpm check:tools`로 확인할 것.
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {computeBriefHash} from "../lib/core/brief";
import type {BriefRule, Campaign, Term} from "../lib/core/types";
import {fundCampaign, publishCampaignMeta} from "../lib/chain/fund";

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

/* ─────────────────────────── 캠페인 정의 ─────────────────────────── */

const rules: BriefRule[] = [
  {
    id: "r1",
    kind: "must",
    text: "GIWA 생태계 프로젝트 계정을 게시물에 1개 이상 태그 (예: @Baro_Quest, @giwadoteco, @GiwaEcosystem, @GIWA_CN 등)",
    check: "mentions_giwa_project",
  },
  {id: "r2", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수", check: "ad_disclosure"},
  {
    id: "r3",
    kind: "forbid",
    text: "포인트가 나중에 무엇으로 교환되거나 가치가 보장된다는 표현 금지",
    check: "no_return_promise",
  },
  {id: "r4", kind: "tone", text: "직접 태그해 본 소감을 자유롭게. 과장 지양", check: "manual"},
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
    unitPrice: 1_000,
    maxUnits: 100,
    /* 승인을 걸면 광고주가 체인에 승인을 적기 전까지 지급이 막힌다. 자동 정산을 보여야 한다 */
    requirePreApproval: false,
    retentionDays: 0,
    budget: 100_000,
    spent: 0,
  },
];

const campaign: Campaign = {
  id: "cmp_point_giwa",
  goalId: "launch",
  brand: "NARU Protocol",
  title: "GIWA 생태계 알리기 (NARU 포인트)",
  product: "NARU",
  token: "NPT",
  /* "NPT"는 KRWx처럼 미리 등록된 심볼이 아니다 — `tokenTarget`(lib/chain/index.ts)이
   * 아는 심볼 목록(KRWx·USDT·USDC·WBTC·WETH)에 없으면 `campaign.tokenAddress`를
   * 직접 봐서 자체 토큰 경로로 탄다. 이걸 빼먹으면 예치가 아무 에러 없이
   * "조용히 프로토타입으로" 떨어진다 — 실제로 한 번 그렇게 실패했다. */
  tokenAddress: "0x00B127084a80E4762037ACdc17ccC61F6E075b7B",
  tokenDecimals: 18,
  /* 등록된 정산 수단이 아니라 "프로젝트 토큰"으로 표시된다. 1로 두면 원화 병기를 생략한다
   * (`amountText` — `token.krw === 1`일 때 `· ₩…`을 안 붙인다). 몇 원인지 정하지 않았다는
   * 사실을 화면에 그대로 반영하는 것이지, 1 NPT = 1원이라는 뜻이 아니다. */
  tokenRate: 1,
  seats: 100,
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
  discountCode: "",
  status: "active",
  funded: 100_000,
  released: 0,
  createdAt: Date.now(),
};

/* ─────────────────────────── 실행 ─────────────────────────── */

console.log(`광고주   ${account.address}`);
console.log(`캠페인   ${campaign.title}`);
console.log(`조건     팔로워 ${campaign.eligibility.minFollowers} 이상 · ${campaign.eligibility.platform}`);
console.log(
  `단가     ${terms[0].unitPrice.toLocaleString()} ${campaign.token} × ${terms[0].maxUnits}건 = ${campaign.funded.toLocaleString()} ${campaign.token}`,
);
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

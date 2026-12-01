/**
 * 매체별 캠페인을 한 번에 예치하고 제목·규칙을 EAS 에 공개한다.
 *
 * `newCampaign.mts` 와 같은 경로(`fundCampaign` · `publishCampaignMeta`)를 쓴다.
 * **에스크로 v2** 로 예치된다 (`fundCampaign` · ESCROW-V2.md) — 증명이 들어오면 적립, 크리에이터가 받기.
 * v1 으로 만든 첫 판(#11~#14)은 `RETIRED_CAMPAIGN_IDS` 로 내렸다 (2026-10-08).
 * 여기서 트랜잭션을 따로 조립하면 화면이 만드는 캠페인과 판정이 갈라진다.
 *
 * 실행 (루트 `.env` 의 `PRIVATE_KEY` 가 광고주다):
 *
 *   eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 \
 *   NEXT_PUBLIC_TOKEN_ADDRESS=0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f \
 *   NEXT_PUBLIC_GIWA_RPC=https://sepolia-rpc.giwa.io \
 *   NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA \
 *   NEXT_PUBLIC_SOCIAL_SCHEMA_UID=0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df \
 *   npx tsx tools/kbwCampaigns.mts [매체…]
 *
 * 매체를 안 주면 켜져 있는 매체 전부를 만든다. `x` 하나만 줄 수도 있다.
 *
 * ⚠️ `eligibility` 는 예치할 때 컨트랙트에 고정되고 바꿀 수 없다
 * (`CampaignEscrow.sol` 에 setter 가 없다). 조건이 다르면 새로 예치해야 한다.
 *
 * ⚠️ **검증되는 조건은 매체와 팔로워 수뿐이다** (`lib/core/qualification.ts`).
 * 평판 온도·분야를 걸면 출처가 없어 참여가 `unverifiable` 로 거절된다.
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {computeBriefHash} from "../lib/core/brief";
import type {BriefRule, Campaign, Term} from "../lib/core/types";
import {fundCampaign, publishCampaignMeta} from "../lib/chain/fund";
import {LINKABLE_CHOICES} from "../lib/observe/catalog";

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
 * 매체마다 하나씩. 다른 것은 셋뿐이다 — 매체, 팔로워 하한, 단가.
 *
 * 마감은 60일로 잡는다. GASOK Phase 3 가 11월 말에 끝나므로 그 안에 참여·게시·
 * 정산이 다 끝나야 한다. 이전 캠페인들은 30일이라 KBW 전에 다 닫혔다.
 * ──────────────────────────────────────────────────────────────── */

const DEADLINE_DAYS = 60;
const META_TRIES = 3;

/** 매체가 달라도 규칙은 같다. `check` 로 판정하므로 매체를 안 탄다 */
function rulesFor(link: string): BriefRule[] {
  return [
    {id: "r1", kind: "must", text: `${link} 링크를 본문 첫 3줄 안에 노출`, check: "code_in_head"},
    {id: "r2", kind: "must", text: "광고 표기(#ad 또는 #광고) 필수", check: "ad_disclosure"},
    {id: "r3", kind: "forbid", text: "수익률·가격 상승 보장 표현 금지", check: "no_return_promise"},
    {id: "r4", kind: "tone", text: "직접 써 보고 느낀 대로", check: "manual"},
    {id: "r5", kind: "retain", text: "게시물 30일 이상 유지", check: "retention"},
  ];
}

interface Spec {
  key: string;
  /** 온체인 표기. `catalog.ts` 의 `onchain` 과 같아야 한다 */
  platform: string;
  title: string;
  minFollowers: number;
  unitPrice: number;
  maxUnits: number;
}

const SPECS: Spec[] = [
  {
    key: "x",
    platform: "X",
    title: "NARU 써 보고 X에 후기 올리기",
    minFollowers: 10,
    unitPrice: 30_000,
    maxUnits: 20,
  },
  {
    key: "telegram",
    platform: "Telegram",
    title: "NARU 써 보고 텔레그램 채널에 올리기",
    minFollowers: 50,
    unitPrice: 40_000,
    maxUnits: 10,
  },
  {
    key: "naver",
    platform: "NaverBlog",
    title: "NARU 써 보고 네이버 블로그에 올리기",
    minFollowers: 50,
    unitPrice: 50_000,
    maxUnits: 10,
  },
  {
    key: "farcaster",
    platform: "Farcaster",
    title: "NARU 써 보고 Farcaster에 올리기",
    minFollowers: 50,
    unitPrice: 35_000,
    maxUnits: 10,
  },
];

/* 본문에 넣을 주소. 옛 도메인(naru.compounding.co.kr)은 첫 판(#11~#14)에만 걸려 있다 */
const LINK = "narupay.com";

function build(spec: Spec): Campaign {
  const rules = rulesFor(LINK);
  const budget = spec.unitPrice * spec.maxUnits;
  const terms: Term[] = [
    {
      id: "term_post",
      kind: "post",
      label: "콘텐츠 게시",
      unitLabel: "건",
      schema: "naru.post.v1",
      source: "게시물 원문",
      trust: "top",
      live: true,
      perPerson: 1,
      unitPrice: spec.unitPrice,
      maxUnits: spec.maxUnits,
      /* 승인을 걸면 광고주가 체인에 승인을 적기 전까지 지급이 막힌다. 자동 정산을 보인다 */
      requirePreApproval: false,
      retentionDays: 0,
      budget,
      spent: 0,
    },
  ];
  return {
    id: `cmp_${spec.key}`,
    goalId: "launch",
    brand: "NARU Protocol",
    title: spec.title,
    product: "NARU",
    token: "KRWx",
    tokenDecimals: 18,
    tokenRate: 1,
    seats: spec.maxUnits,
    deadlineDays: DEADLINE_DAYS,
    claimGraceDays: 14,
    disputeWindowDays: 3,
    access: "reputation",
    eligibility: {
      /* 평판 온도·분야는 검증할 출처가 없다. 걸면 아무도 참여하지 못한다 */
      minTemp: 0,
      minFollowers: spec.minFollowers,
      category: "",
      platform: spec.platform,
    },
    allowlist: [],
    terms,
    rules,
    briefHash: computeBriefHash(rules),
    discountCode: LINK,
    status: "active",
    funded: budget,
    released: 0,
    createdAt: Date.now(),
  };
}

/* ─────────────────────────── 실행 ─────────────────────────── */

const want = process.argv.slice(2).map((s) => s.toLowerCase());
/* `platform` 이 매체 코드다 (`x`·`telegram`…). `onchain` 은 체인에 적히는 표기 */
const live = new Set(LINKABLE_CHOICES.map((c) => c.platform as string));
const picked = SPECS.filter((s) => (want.length ? want.includes(s.key) : true));

console.log(`광고주   ${account.address}`);
console.log(`마감     ${DEADLINE_DAYS}일 뒤`);
console.log("");

const made: Array<{id: number; title: string; block?: bigint}> = [];

for (const spec of picked) {
  if (!live.has(spec.key)) {
    console.log(`· ${spec.key} 는 꺼져 있다 (catalog.ts 의 enabled). 건너뛴다`);
    continue;
  }
  const campaign = build(spec);
  console.log(`▸ ${campaign.title}`);
  console.log(
    `  조건 팔로워 ${spec.minFollowers}+ · ${spec.platform} / ` +
      `단가 ${spec.unitPrice.toLocaleString()} × ${spec.maxUnits}건 = ${campaign.funded.toLocaleString()}`,
  );

  const funded = await fundCampaign(provider, account.address, campaign);
  if (!funded.onChain || funded.onchainId === undefined) {
    console.error(`  ✗ 예치 실패: ${funded.error ?? "온체인으로 나가지 않았습니다"}`);
    continue;
  }
  console.log(`  예치 완료 · #${funded.onchainId} · ${funded.txHash}`);

  /*
   * 예치는 됐는데 정보 공개가 실패하면 그 캠페인은 목록에서 걸러져 돈만 묶인다. 몇 번 다시 낸다 —
   * 같은 내용을 두 번 발급해도 무해하다 (나중에 낸 것이 이긴다).
   */
  let meta = await publishCampaignMeta(provider, account.address, campaign, funded.onchainId, funded.decimals);
  for (let attempt = 1; meta.error && attempt < META_TRIES; attempt++) {
    console.error(`  정보 공개 재시도 ${attempt}: ${meta.error.slice(0, 80)}`);
    await new Promise((r) => setTimeout(r, 5_000));
    meta = await publishCampaignMeta(provider, account.address, campaign, funded.onchainId, funded.decimals);
  }
  if (meta.error) {
    console.error(`  ✗ 정보 공개 실패: ${meta.error}`);
    console.error("  → 제목이 체인에 없으면 목록에서 걸러진다. 다시 돌릴 것");
    continue;
  }
  console.log(`  공개 완료 · ${meta.txHash}\n`);
  made.push({id: funded.onchainId, title: campaign.title});
}

console.log("─".repeat(60));
for (const m of made) console.log(`#${m.id}  ${m.title}`);
console.log(`\n${made.length}건 준비됐다.`);

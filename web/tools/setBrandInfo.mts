/**
 * 이미 예치된 캠페인의 광고주 소개·배경을 채워 메타를 다시 발급한다.
 *
 * 메타는 EAS 어테스테이션이고 읽는 쪽이 **나중에 낸 것을 택한다**
 * (`readCampaignMetaFor`: "나중에 낸 것이 이긴다"). 그래서 고치는 방법이 다시 내는
 * 것이다. 돈과 조건은 컨트랙트에 있고 여기서 건드리지 않는다.
 *
 * 채울 수 있는 네 칸 — 준 것만 바뀌고, 안 주면 지금 값이 그대로 간다:
 *
 *   ABOUT   어떤 곳인가 한 줄
 *   SITE    홈페이지
 *   WHY     이 광고를 왜 하는지
 *   WANTED  어떤 분을 찾는지
 *
 * 지우려면 빈 문자열이 아니라 `-` 를 준다 (`ABOUT=-`). 셸에서 빈 문자열은
 * "안 줬다"와 구분되지 않는다.
 *
 * 실행 — 환경변수는 `newCampaign.mts` 헤더와 같다:
 *
 *   eval "$(../script/env-keychain.sh)"   # 광고주 키(0xaCAc, 12-01 이관) — 키체인(DEPLOY.md 「키」)
 *   CAMPAIGN_ID=6 WHY='…' WANTED='…' NEXT_PUBLIC_ESCROW_ADDRESS=… … npx tsx tools/setBrandInfo.mts
 *
 * `DRY=1` 을 주면 보낼 내용만 찍고 끝낸다. 온체인 쓰기 전에 한 번 보는 편이 낫다.
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {campaignFromChain} from "../lib/chain/campaignMeta";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {safeHttpUrl} from "../lib/utils/url";
import {publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetaFor, readChainCampaign} from "../lib/chain/onchain";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const ID = Number(process.env.CAMPAIGN_ID ?? "");
const DRY = !!process.env.DRY;

if (!Number.isInteger(ID)) throw new Error("CAMPAIGN_ID 가 필요합니다");

/**
 * `Campaign` 의 키로 두는 게 핵심이다. 문자열 목록으로 두고 `Record<string, unknown>`
 * 으로 캐스팅하면 오타가 조용히 통과해서, 있지도 않은 칸을 채웠다고 찍고 끝난다.
 */
const FIELDS = ["about", "site", "why", "wanted"] as const;

/** 안 준 칸은 넣지 않는다(그대로 둔다). `-` 는 빈 문자열(지운다) */
const patch: Partial<Record<(typeof FIELDS)[number], string>> = {};
for (const key of FIELDS) {
  const raw = process.env[key.toUpperCase()];
  if (raw === undefined) continue;
  const trimmed = raw.trim();
  patch[key] = trimmed === "-" ? "" : trimmed;
}

if (Object.keys(patch).length === 0) {
  throw new Error("ABOUT · SITE · WHY · WANTED 중 하나는 줘야 합니다");
}

/*
 * 화면이 거절할 주소를 체인에 적어 두지 않는다. 크리에이터 화면은 `safeHttpUrl` 을
 * 통과한 것만 링크로 그리므로, 여기서 안 걸러 두면 조용히 링크가 안 뜬다.
 */
if (patch.site && !safeHttpUrl(patch.site)) {
  throw new Error(`SITE 를 주소로 읽을 수 없습니다: ${patch.site}`);
}

const chainDef = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain: chainDef, transport: http(RPC)});
const wallet = createWalletClient({account, chain: chainDef, transport: http(RPC)});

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

const chain = await readChainCampaign(ID);
if (!chain) throw new Error(`체인에 #${ID} 이 없습니다`);
if (chain.brand.toLowerCase() !== account.address.toLowerCase()) {
  /* 광고주 본인만 낼 수 있다. 남이 내면 읽는 쪽이 `attester == brand` 대조에서 버린다 */
  throw new Error(`#${ID} 의 광고주는 ${chain.brand} 입니다 (내 주소 ${account.address})`);
}

const found = await readCampaignMetaFor(chain);
if (!found) throw new Error(`#${ID} 의 메타를 못 읽었습니다`);

const current = campaignFromChain(chain, found.meta);
/* 준 칸만 덮는다 — `patch` 에는 준 것만 들어 있다 */
const campaign = {...current, ...patch};

console.log(`#${ID}  ${campaign.title}`);
console.log(`광고주   ${campaign.brand}`);
console.log(`해시 대조 ${found.verified ? "통과" : "⚠️ 불일치"}`);
console.log("");
for (const key of FIELDS) {
  const next = patch[key];
  if (next === undefined) continue;
  console.log(`${key.padEnd(7)} 전  ${current[key] || "(없음)"}`);
  console.log(`${key.padEnd(7)} 후  ${next || "(지움)"}`);
}

if (DRY) {
  console.log("\nDRY=1 — 보내지 않았다.");
  process.exit(0);
}

const r = await publishCampaignMeta(provider, account.address, campaign, ID, campaign.tokenDecimals);
if (r.error) {
  console.error(`실패: ${r.error}`);
  process.exit(1);
}
console.log(`\n다시 발급했다 · tx ${r.txHash}`);

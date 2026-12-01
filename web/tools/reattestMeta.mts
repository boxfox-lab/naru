/**
 * 광고주 이관(`migrateBrand`, 2026-12-01) 뒤 캠페인 메타를 새 광고주 이름으로 다시 발급한다.
 *
 * 화면은 `attester == campaigns(id).brand` 인 메타만 인정한다(`metasFromAll`). 광고주 자리를 옮기면 옛 광고주가 낸
 * 메타가 전부 무효가 돼 제목 · 규칙이 사라지고, 규칙 해시가 안 맞아 지급 판정도 막힌다. 그래서 옛 광고주가 낸 최신 메타를
 * 그대로 읽어 새 광고주가 같은 내용으로 다시 낸다. 돈 · 조건은 건드리지 않는다.
 *
 *   eval "$(../script/env-keychain.sh project)"   # 새 광고주 키
 *   FROM=0x0E26… IDS=1000024,1000025 npx tsx tools/reattestMeta.mts
 *
 * `DRY=1` 이면 읽기만 한다. `IDS` 를 안 주면 FROM → 내 주소로 옮겨진 캠페인 중 내 메타가 없는 것 전부.
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {campaignFromChain} from "../lib/chain/campaignMeta";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {publishCampaignMeta} from "../lib/chain/fund";
import {readCampaignMetaFor, readChainCampaign} from "../lib/chain/onchain";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const DRY = !!process.env.DRY;
const FROM = (process.env.FROM ?? "0x0E260345BAACF04437775dD407DD63e05772f4a1") as `0x${string}`;
const ESCROW_V2 = "0x431333FF1FacB1224b30d13155FAc87Adf468Aa0" as const;

const chainDef = {
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: GIWA_SEPOLIA.currency,
  rpcUrls: {default: {http: [RPC]}},
} as const;

const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const pub = createPublicClient({chain: chainDef, transport: http(RPC, {timeout: 180_000})});
const wallet = createWalletClient({account, chain: chainDef, transport: http(RPC, {timeout: 180_000})});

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
      await pub.waitForTransactionReceipt({hash});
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

async function migratedIds(): Promise<number[]> {
  if (process.env.IDS) return process.env.IDS.split(",").map((s) => Number(s.trim()));
  const next = (await pub.readContract({
    address: ESCROW_V2,
    abi: [{type: "function", name: "nextCampaignId", stateMutability: "view", inputs: [], outputs: [{type: "uint256"}]}],
    functionName: "nextCampaignId",
  })) as bigint;
  const out: number[] = [];
  for (let id = 1_000_000; id < Number(next); id++) {
    const c = await readChainCampaign(id);
    if (c && c.brand.toLowerCase() === account.address.toLowerCase()) out.push(id);
  }
  return out;
}

let failed = 0;
for (const id of await migratedIds()) {
  const chain = await readChainCampaign(id);
  if (!chain) throw new Error(`체인에 #${id} 이 없습니다`);
  if (chain.brand.toLowerCase() !== account.address.toLowerCase()) {
    console.log(`#${id}  건너뜀 — 광고주가 ${chain.brand} (내 주소 ${account.address})`);
    continue;
  }
  const mine = await readCampaignMetaFor(chain);
  if (mine?.verified) {
    console.log(`#${id}  이미 내 메타가 있다 — 건너뜀`);
    continue;
  }
  /* 옛 광고주가 낸 최신 메타. 광고주 자리만 옛 주소로 바꿔 읽는다 */
  const old = await readCampaignMetaFor({...chain, brand: FROM});
  if (!old) {
    console.log(`#${id}  옛 광고주 메타가 없다 — 건너뜀`);
    continue;
  }
  const campaign = campaignFromChain(chain, old.meta);
  console.log(`#${id}  ${campaign.title}  (옛 메타 해시 대조 ${old.verified ? "통과" : "⚠️ 불일치"})`);
  if (DRY) continue;
  const r = await publishCampaignMeta(provider, account.address, campaign, id, campaign.tokenDecimals);
  if (r.error) {
    console.error(`   실패: ${r.error}`);
    failed++;
    continue;
  }
  const after = await readCampaignMetaFor(chain);
  console.log(`   다시 발급 · tx ${r.txHash} · 새 메타 해시 대조 ${after?.verified ? "통과" : "⚠️ 불일치"}`);
  if (!after?.verified) failed++;
}
if (DRY) console.log("\nDRY=1 — 보내지 않았다.");
process.exit(failed ? 1 : 0);

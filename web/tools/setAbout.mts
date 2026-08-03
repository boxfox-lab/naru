/**
 * 이미 예치된 캠페인의 `about`(어떤 곳인가) 한 줄을 채워 다시 발급한다.
 *
 * 메타는 EAS 어테스테이션이고 읽는 쪽이 **나중에 낸 것을 택한다**
 * (`readCampaignMetaFor`: "나중에 낸 것이 이긴다"). 그래서 고치는 방법이 다시 내는
 * 것이다. 돈과 조건은 컨트랙트에 있고 여기서 건드리지 않는다.
 *
 * 실행 — 환경변수는 `newCampaign.mts` 헤더와 같다:
 *
 *   set -a && . ../.env && set +a
 *   CAMPAIGN_ID=6 ABOUT='…' NEXT_PUBLIC_ESCROW_ADDRESS=… … npx tsx tools/setAbout.mts
 *
 * `DRY=1` 을 주면 보낼 내용만 찍고 끝낸다. 온체인 쓰기 전에 한 번 보는 편이 낫다.
 */

import {createPublicClient, createWalletClient, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {campaignFromChain} from "../lib/campaignMeta";
import type {EthereumProvider} from "../lib/chain";
import {GIWA_SEPOLIA} from "../lib/chain";
import {publishCampaignMeta} from "../lib/fund";
import {readCampaignMetaFor, readChainCampaign} from "../lib/onchain";

const RPC = process.env.NEXT_PUBLIC_GIWA_RPC || "https://sepolia-rpc.giwa.io";
const ID = Number(process.env.CAMPAIGN_ID ?? "");
const ABOUT = (process.env.ABOUT ?? "").trim();
const DRY = !!process.env.DRY;

if (!Number.isInteger(ID)) throw new Error("CAMPAIGN_ID 가 필요합니다");
if (!ABOUT) throw new Error("ABOUT 이 필요합니다");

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

const campaign = {...campaignFromChain(chain, found.meta), about: ABOUT};

console.log(`#${ID}  ${campaign.title}`);
console.log(`광고주   ${campaign.brand}`);
console.log(`전 about  ${found.meta.about ?? "(없음)"}`);
console.log(`후 about  ${ABOUT}`);
console.log(`규칙     ${campaign.rules.length}개 · 항목 ${campaign.terms.length}개`);
console.log(`해시 대조 ${found.verified ? "통과" : "⚠️ 불일치"}`);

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

/**
 * 트윗 미션으로 적립된 지갑 · 글 주소를 CSV 로 뽑는다 — 파트너가 자기 보상(Vorda XP 등)을 따로 줄 때 넘긴다 (`lib/server/postProof.ts`).
 * 기록은 색인 서버 store 에 있다(127.0.0.1:3170 만 듣는다) — 82.82 에서 돌린다.
 *
 *   cd web && INDEXER_URL=http://127.0.0.1:3170 CAMPAIGN=<Vorda 2회차 번호> TERM=2 npx tsx tools/exportPostProofs.mts > vorda-posts.csv
 *   (TERM 은 소개 글 9 · 자랑 글 10 — 12/1 에 링크 · 스크린샷 조건을 넣어 다시 붙였다. 내린 2 · 5 엔 적립이 없다)
 *
 * 각 줄은 체인의 적립(`workUsed(keccak256("post:<id>"))`)과 대조해 `onchain` 칸에 적는다 — 기록만 있고 체인에 없으면 넘기지 않는다.
 * `xOnchain` 미션(Cashback Bake)은 열쇠가 글이 아니라 X 계정이라 이 대조가 맞지 않는다 — 쓰지 않는다.
 */
import {keccak256, toHex} from "viem";
import {readWorkUsed} from "../lib/chain/onchain";
import {listPostProofs} from "../lib/server/postProof";

const campaignId = Number(process.env.CAMPAIGN);
const termId = process.env.TERM === undefined ? undefined : Number(process.env.TERM);
if (!Number.isSafeInteger(campaignId)) throw new Error("CAMPAIGN=<캠페인 id>");
if (!process.env.INDEXER_URL) throw new Error("INDEXER_URL 이 없다 — 기록은 색인 서버에 있다");

const rows = await listPostProofs(campaignId, termId);
console.log("wallet,x_handle,post_url,term,accrued_at_kst,onchain");
for (const p of rows) {
  const onchain = await readWorkUsed(campaignId, keccak256(toHex(`post:${p.postId}`))).catch(() => null);
  const at = new Date(p.at + 9 * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
  console.log([p.wallet, `@${p.handle}`, p.url, p.termId, at, onchain === null ? "unknown" : String(onchain)].join(","));
}
console.error(`${rows.length}건`);

/**
 * [읽기 전용] 파트너 캠페인(Vorda #1000028 · Numen #1000029 · Flizy #1000030 …)이 체인에 어떻게 서 있는지 읽는다 — 항목, 마감, 메타 공개 여부(메타 해시가 체인과 맞는지)와 항목별 공개 · 마감 시각. 키 · 전송 없음.
 *   IDS=1000030 로 번호를 고른다(기본: 최근 파트너 캠페인 다섯).
 *   cd web && NEXT_PUBLIC_ESCROW_ADDRESS=0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251 NEXT_PUBLIC_ATTESTOR_ADDRESS=0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA npx tsx tools/readCampaigns.mts
 */
import {metaVerified} from "../lib/chain/campaignMeta";
import {readCampaignMetasFor, readChainCampaign} from "../lib/chain/onchain";
import {missionWindow} from "../lib/core/mission";

const kst = (s: number) => new Date(s * 1000 + 9 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
const ids = (process.env.IDS ?? "1000025,1000026,1000028,1000029,1000030").split(",").map(Number);
for (const id of ids) {
  const c = await readChainCampaign(id);
  if (!c) {
    console.log(`#${id}: 체인에 없음`);
    continue;
  }
  const n = (v: bigint) => Number(v / 10n ** 18n);
  console.log(`\n#${id} brand ${c.brand} token ${c.token} 마감 ${kst(c.deadline)} KST (원래 ${c.firstDeadline ? kst(c.firstDeadline) : "-"}) claimGrace ${c.claimGrace / 86400}d attestor ${c.attestor} access ${c.access} 팔로워≥${c.eligibility.minFollowers}`);
  console.log(`  예치 ${n(c.fundedRaw).toLocaleString()} NPT · 지급 ${n(c.releasedRaw).toLocaleString()} NPT · 항목 ${c.terms.length}`);
  /* 메타 — 그 캠페인에 돈을 넣은 주소가 낸 것만. 못 읽으면 null(없음과 구분) */
  const metas = await readCampaignMetasFor(c).catch(() => null);
  const verified = metas?.some((m) => metaVerified(m, c)) ?? false;
  console.log(`  메타 ${metas === null ? "못 읽었다(RPC)" : metas.length === 0 ? "없음 → metaMissing=true (메인 · /campaigns 에 안 뜬다)" : `${metas.length}건 · 체인 해시와 일치 ${verified ? "✅" : "❌"} → metaMissing=false`}`);
  const meta = metas?.find((m) => metaVerified(m, c)) ?? metas?.[0];
  for (const [i, t] of c.terms.entries()) {
    const m = meta?.terms[i]?.mission;
    const w = m ? missionWindow(m) : null;
    const win = w ? ` · 공개 ${w.opensAt ? kst(w.opensAt) : "-"} ~ 마감 ${w.closesAt ? kst(w.closesAt) : "(항목 마감 없음)"} KST · ${m!.template}` : "";
    console.log(`  ${i} 단가 ${n(t.unitPriceRaw)} × ${t.maxUnits} · 예산 ${n(t.budgetRaw).toLocaleString()} · 지급 ${n(t.spentRaw).toLocaleString()}${win}`);
  }
}

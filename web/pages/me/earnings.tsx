import MeShell from "@/components/me/MeShell";
import {EarningsList, EarningsTotals, useEarnings} from "@/components/project/EarningsSheet";
import {Card} from "@/components/ui";
import {useT} from "@/lib/i18n";

/**
 * 적립 내역 (MISSION-GAPS.md A11).
 *
 * ⚠️ **출금 화면이 아니다** (2026-08-05). 컨트랙트가 크리에이터 지갑으로 직접 보낸다(v1) · 받는 사람이 받기로 옮긴다(v2).
 * 전에는 브라우저 저장소(`state.payouts`)를 읽어 다른 기기에선 비었다 — 이제 체인 적립 이벤트(색인기)에서 읽는다.
 * 계정 전체 · 토큰별이다. 받기는 프로젝트 페이지의 받기 판에서 한다.
 */
export default function EarningsPage() {
  const E = useT().project.earnings;
  const data = useEarnings(true, 0);
  return (
    <MeShell title={E.title}>
      <Card className="p-6">
        <EarningsTotals data={data} />
        <EarningsList data={data} />
      </Card>
    </MeShell>
  );
}

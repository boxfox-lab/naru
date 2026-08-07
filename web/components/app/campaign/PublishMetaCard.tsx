import {useState} from "react";
import {Button, Card} from "@/components/ui";
import {getInjectedProvider} from "@/lib/chain";
import {publishCampaignMeta} from "@/lib/chain/fund";
import type {Campaign} from "@/lib/core/types";
import {useWallet} from "@/hooks/useWallet";
import {useT} from "@/lib/i18n";

/**
 * 캠페인 정보를 체인에 올린다 (다시 시도).
 *
 * 예치는 컨트랙트가 받고, 제목·규칙·항목 이름은 EAS 어테스테이션에 들어간다
 * (`lib/chain/campaignMeta.ts`). 예치 직후 그 서명을 거절하거나 실패했으면 캠페인이
 * 크리에이터 목록에 이름 없이 남는다 — 여기서 마무리한다.
 */
export default function PublishMetaCard({campaign}: {campaign: Campaign}) {
  const t = useT();
  const pm = t.app.campaign.publishMeta;
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const publish = async () => {
    setBusy(true);
    setNote(null);
    const r = await publishCampaignMeta(
      getInjectedProvider(),
      wallet.account,
      campaign,
      campaign.onchainId!,
    );
    setBusy(false);
    /* 성공하면 다음 목록 갱신(30초 주기)에서 이 카드가 사라진다 */
    setNote(r.error ?? pm.done);
  };

  return (
    <Card className="border border-lantern/30 bg-lantern/6 p-5">
      <p className="text-[14px] font-bold text-fg">{pm.title}</p>
      <p className="mt-1 text-[12px] leading-relaxed text-muted">{pm.body}</p>
      {note ? <p className="mt-3 text-[12px] leading-relaxed text-muted">{note}</p> : null}
      <div className="mt-4">
        {wallet.account ? (
          <Button onClick={publish} disabled={busy}>
            {busy ? pm.publishing : pm.publish}
          </Button>
        ) : (
          <Button variant="outline" onClick={wallet.connect} disabled={!wallet.available}>
            {wallet.available ? t.common.wallet.connect : pm.walletNotFound}
          </Button>
        )}
      </div>
    </Card>
  );
}

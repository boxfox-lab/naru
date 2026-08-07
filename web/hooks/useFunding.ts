import {useCallback, useState} from "react";
import {runFunding, type FundOutcome, type FundStep} from "@/lib/flows/funding";
import {getInjectedProvider} from "@/lib/chain";
import {useApp} from "@/lib/core/store";
import {useWallet} from "@/hooks/useWallet";
import type {Campaign} from "@/lib/core/types";

/**
 * 예치 버튼 하나가 부르는 것.
 *
 * 흐름은 `lib/flows/funding.ts` 에 있고 여기는 React 배선만 한다.
 * `step` 은 지갑 팝업이 몇 번째인지 화면에 적기 위한 값이다 — `처리 중…` 만
 * 뜨면 두 번째 팝업이 왜 또 오는지 알 수 없다.
 */
export function useFunding() {
  const {dispatch} = useApp();
  const wallet = useWallet();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<FundStep | null>(null);

  const fund = useCallback(
    async (campaign: Campaign): Promise<FundOutcome> => {
      setBusy(true);
      try {
        return await runFunding({
          provider: getInjectedProvider(),
          account: wallet.account,
          campaign,
          onStep: setStep,
          /*
           * 예치가 확정된 순간 상태에 반영한다.
           *
           * 정보 공개가 실패해도 이건 되돌리지 않는다 — 돈은 이미 잠겼고, 여기서
           * 되돌리면 목록에 "예치 대기" 로 남아 다시 예치하려 든다.
           */
          onFunded: (r) =>
            dispatch({
              type: "FUND",
              id: campaign.id,
              txHash: r.txHash,
              onchainId: r.onchainId,
            }),
        });
      } finally {
        setStep(null);
        setBusy(false);
      }
    },
    [wallet.account, dispatch],
  );

  return {busy, step, fund};
}

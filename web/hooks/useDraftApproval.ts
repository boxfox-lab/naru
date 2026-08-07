import {useCallback, useState} from "react";
import {runDraftApproval, type ApprovalNote, type DraftApprovalInput} from "@/lib/flows/draftApproval";
import {getInjectedProvider} from "@/lib/chain";
import {useWallet} from "@/hooks/useWallet";

/**
 * 초안 승인을 체인에 적는다.
 *
 * 흐름은 `lib/flows/draftApproval.ts` 에 있고 여기는 React 배선만 한다.
 *
 * ⚠️ **화면 승인(`APPROVE_DRAFT`)은 여기서 하지 않는다.** 체인에 못 적었을 때
 * 화면을 넘길지 말지는 부르는 쪽이 정한다 — 지금은 넘기고 이유만 적는데,
 * 그러면 크리에이터가 게시한 뒤 `awaiting_approval` 로 막힌다. 그 판단이
 * 이 훅 안에 숨어 있으면 고칠 자리를 못 찾는다.
 */
export function useDraftApproval() {
  const wallet = useWallet();
  const [approving, setApproving] = useState(false);

  const approve = useCallback(
    async (args: Omit<DraftApprovalInput, "provider" | "account">): Promise<ApprovalNote | null> => {
      setApproving(true);
      try {
        return await runDraftApproval({
          ...args,
          provider: getInjectedProvider(),
          account: wallet.account,
        });
      } finally {
        setApproving(false);
      }
    },
    [wallet.account],
  );

  return {approving, approve};
}

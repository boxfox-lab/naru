import {useCallback, useState} from "react";
import {runPostSubmission, type PostOutcome} from "@/lib/flows/postSubmission";
import {useApp, useMe} from "@/lib/core/store";
import type {Campaign} from "@/lib/core/types";

/**
 * 게시물 주소를 넣으면 관측·판정·지급까지 돌리고, 결과를 상태에 반영한다.
 *
 * 흐름 자체는 `lib/flows/postSubmission.ts` 에 있다 — 여기는 React 배선만 한다.
 * 그렇게 나눠 두면 화면 없이 흐름을 돌려 볼 수 있다.
 *
 * ⚠️ 통과했으면 **여기서 접수까지 한다.** 지급이 막혀도 접수는 그대로 간다
 * (`outcome.payNote`) — 온체인이 안 됐다고 화면 접수를 막으면 크리에이터는
 * 아무것도 못 한 채로 남는다.
 */
export function usePostSubmission(campaign: Campaign) {
  const {dispatch} = useApp();
  const {me} = useMe();
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (url: string): Promise<PostOutcome | null> => {
      if (!me) return null;
      setBusy(true);
      try {
        const outcome = await runPostSubmission({url: url.trim(), campaign, me});
        if (!outcome.ok) return outcome;

        /* 서명으로 묶은 주소가 프로필과 다르면 프로필을 따라가게 한다 */
        if (outcome.boundAddress && me.address !== outcome.boundAddress) {
          dispatch({type: "SET_CREATOR_ADDRESS", address: outcome.boundAddress});
        }
        dispatch({
          type: "SUBMIT_POST",
          campaignId: campaign.id,
          url: url.trim(),
          payTx: outcome.payTx,
          observation: outcome.observation,
        });
        return outcome;
      } finally {
        setBusy(false);
      }
    },
    [campaign, me, dispatch],
  );

  /** 관측 없이 접수만 한다. 관측 경로가 없는 플랫폼과, 관측이 실패했을 때 쓴다 */
  const submitUnobserved = useCallback(
    (url: string) => dispatch({type: "SUBMIT_POST", campaignId: campaign.id, url: url.trim()}),
    [campaign.id, dispatch],
  );

  return {busy, submit, submitUnobserved};
}

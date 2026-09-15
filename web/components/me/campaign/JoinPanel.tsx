import {useState} from "react";
import {Button, Card, cx} from "@/components/ui";
import {bindPayoutAddress, bindReason} from "@/lib/identity/creatorSession";
import {useApp, useMe} from "@/lib/core/store";
import type {MyCampaign} from "@/lib/core/store";
import {joinCampaign} from "@/remotes";
import {useT} from "@/lib/i18n";
import {apiErrorText, gateLabel, gateName, gateValueText, platformName} from "@/lib/i18n/format";

export default function JoinPanel({row}: {row: MyCampaign}) {
  const t = useT();
  const J = t.me.campaign.join;
  const {dispatch} = useApp();
  const {me} = useMe();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ok = row.eligibility.ok;
  const c = row.campaign;

  /*
   * 참여를 누르면 그 자리에서 체인에 올린다.
   *
   * 전에는 지급할 때가 되어서야 `joinCampaign`이 나갔다. 그래서 광고주가
   * "지금 몇 명이 잡았나"를 체인에서 볼 수 없었다 (TODO §2.3).
   *
   * 온체인 등록이 실패해도 화면 참여는 시킨다. 게시물을 낼 때 서버가 한 번 더
   * 시도하므로 막히지 않는다 — 대신 왜 안 됐는지는 적어 준다.
   */
  const join = async () => {
    if (!me) return;
    setBusy(true);
    setNote(null);

    if (c.onchainId != null) {
      /* 대금 받을 지갑이 없으면 참여를 체인에 기록할 수 없다. 이유를 적고 멈춘다 */
      const bound = await bindPayoutAddress(me.id);
      if (!bound.ok) {
        setBusy(false);
        setNote(bindReason(t, bound));
        return;
      }
      if (me.address !== bound.address) {
        dispatch({type: "SET_CREATOR_ADDRESS", address: bound.address});
      }
      try {
        /* 자격 값은 보내지 않는다 — 서버가 직접 읽는다 (`lib/server/qualification.ts`) */
        const body = await joinCampaign(c.onchainId);
        /*
         * 조건으로 걸린 값을 확인할 수단이 없으면 서버가 서명을 거절한다.
         * 확인하지 않은 값을 확인했다고 선언하지 않기 때문이다 — 참여도 여기서 멈춘다.
         * 화면 참여만 시켜 두면 나중에 지급에서 막혀 헛일이 된다.
         */
        /*
         * `mismatch` 도 같이 받는다. 전에는 이 상태를 아무 데서도 안 받아서,
         * 체인에는 참여가 안 올라갔는데 화면만 참여로 바뀌었다.
         */
        if (body.status === "unverifiable" || body.status === "mismatch") {
          setBusy(false);
          /* 항목 이름·매체 이름은 서버가 아니라 여기서 붙인다 — 서버는 읽는 언어를 모른다 */
          setNote(
            body.code === "unverifiable_other"
              ? t.errors.unverifiable_other(body.fields.map((f) => gateLabel(t, f)).join(" · "))
              : body.code === "verify_platform" && body.platform
                ? t.errors.verify_platform(platformName(t, body.platform))
                : apiErrorText(t, body),
          );
          return;
        }
        /*
         * 인증 기록을 못 읽었다. 조건 미달이 아니므로 화면 참여까지 밀어 넣지
         * 않는다 — 밀어 넣으면 체인에는 참여가 없는데 화면만 참여로 바뀌고,
         * 나중에 지급에서 막혀 헛일이 된다.
         */
        if (body.status === "unavailable") {
          setBusy(false);
          setNote(apiErrorText(t, body));
          return;
        }
        if (body.status === "failed") setNote(apiErrorText(t, body));
      } catch {
        /* 서버에 못 붙어도 화면 참여는 시킨다 */
      }
    }

    setBusy(false);
    dispatch({type: "JOIN", campaignId: c.id});
  };

  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{J.title}</div>
      <ul className="mt-3 space-y-2.5">
        {/* 판정은 값만 준다. 이름과 표기는 여기서 붙인다 (`lib/i18n/format.ts`) */}
        {row.eligibility.checks.map((x) => (
          <li key={x.kind} className="flex items-center justify-between gap-3 text-[12px]">
            <span className="text-muted">{gateName(t, x)}</span>
            <span className={cx("tnum flex items-center gap-1.5", x.ok ? "text-tide" : "text-alert")}>
              {gateValueText(t, x)} <span className="font-bold">{x.ok ? "✓" : "✕"}</span>
            </span>
          </li>
        ))}
      </ul>
      {note ? (
        <p className="mt-4 rounded-lg border border-lantern/30 bg-lantern/6 p-3 text-[11px] leading-relaxed text-muted">
          {note}
        </p>
      ) : null}
      <Button size="lg" className="mt-5 w-full" disabled={!ok || busy} onClick={join}>
        {!ok ? J.blocked : busy ? J.busy : J.cta}
      </Button>
    </Card>
  );
}

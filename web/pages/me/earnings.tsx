import {useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import {Button, Card, Field, Input, Tag, cx} from "@/components/ui";
import {useApp, useMe, won} from "@/lib/core/store";
import {BCP47, useLocale, useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

/**
 * 대금과 출금.
 *
 * 두 숫자를 헷갈리게 두면 안 된다: 지금까지 정산받은 총액과, 지금 뺄 수 있는 잔액.
 * 출금은 인라인으로 편다 — 인앱 브라우저에서 모달은 닫기가 어렵다.
 *
 * 처리에 며칠 걸린다는 문구는 쓰지 않는다. 아직 정해진 게 없고,
 * 지키지 못할 약속을 화면에 박아두면 그때부터 문의가 시작된다.
 */

function WithdrawForm({onClose}: {onClose: () => void}) {
  const E = useT().me.earnings;
  const BANKS = E.form.banks;
  const {dispatch} = useApp();
  const {me, balance} = useMe();
  const [amount, setAmount] = useState(String(balance));
  const [bank, setBank] = useState(me?.payout?.bank ?? BANKS[0]);
  const [holder, setHolder] = useState(me?.payout?.holder ?? "");
  const [number, setNumber] = useState("");

  const editing = !me?.payout;
  const value = Number(amount.replace(/[^0-9]/g, "")) || 0;
  const tooMuch = value > balance;
  const ready = value > 0 && !tooMuch && (!editing || (holder.trim() && number.trim().length >= 4));

  const submit = () => {
    if (editing) {
      dispatch({
        type: "SET_PAYOUT_ACCOUNT",
        account: {bank, holder: holder.trim(), last4: number.trim().slice(-4)},
      });
    }
    dispatch({type: "WITHDRAW", amount: value});
    onClose();
  };

  return (
    <Card className="mt-3 p-5">
      <div className="text-[14px] font-bold text-fg">{E.form.title}</div>

      <div className="mt-4 space-y-4">
        <Field label={E.form.amount} hint={E.form.max(won(balance))}>
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            className={cx("tnum", tooMuch && "border-alert/50")}
          />
        </Field>
        {tooMuch ? (
          <p className="-mt-2 text-[11px] text-alert">{E.form.tooMuch}</p>
        ) : null}

        {editing ? (
          <>
            <Field label={E.form.bank}>
              <div className="flex flex-wrap gap-1.5">
                {BANKS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBank(b)}
                    className={cx(
                      "rounded-full border px-3 py-1.5 text-[12px] transition-colors",
                      bank === b
                        ? "border-fg bg-fg text-ink"
                        : "border-line bg-surface text-muted hover:border-fg/30",
                    )}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={E.form.holder}>
              <Input value={holder} onChange={(e) => setHolder(e.target.value)} />
            </Field>
            <Field label={E.form.accountNumber}>
              <Input
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                inputMode="numeric"
                className="tnum"
              />
            </Field>
          </>
        ) : (
          <div className="pill-row flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <div className="text-[12px] font-medium text-fg">
                {me.payout!.bank} ···{me.payout!.last4}
              </div>
              <div className="text-[11px] text-dim">{me.payout!.holder}</div>
            </div>
            <button
              type="button"
              onClick={() => dispatch({type: "SET_PAYOUT_ACCOUNT", account: {bank: "", holder: "", last4: ""}})}
              className="text-[11px] text-dim hover:text-tide"
            >
              {E.form.change}
            </button>
          </div>
        )}
      </div>

      <div className="mt-5 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          {E.form.close}
        </Button>
        <Button className="flex-[2]" disabled={!ready} onClick={submit}>
          {E.form.submit(won(value))}
        </Button>
      </div>
    </Card>
  );
}

export default function EarningsPage() {
  const t = useT();
  const E = t.me.earnings;
  const locale = useLocale();
  const {state} = useApp();
  const {me, balance} = useMe();
  const [open, setOpen] = useState(false);

  const {payouts, withdrawals, total, withdrawn} = useMemo(() => {
    const id = me?.id;
    const p = state.payouts.filter((x) => x.influencerId === id).sort((a, b) => b.at - a.at);
    const w = state.withdrawals.filter((x) => x.influencerId === id).sort((a, b) => b.at - a.at);
    return {
      payouts: p,
      withdrawals: w,
      total: p.reduce((s, x) => s + x.amount, 0),
      withdrawn: w.reduce((s, x) => s + x.amount, 0),
    };
  }, [state, me]);

  const title = (campaignId: string) =>
    state.campaigns.find((c) => c.id === campaignId)?.title ?? E.pastCampaign;

  /** 항목 이름은 저장값이 아니라 `kind`로 옮긴다 — 저장값은 만든 사람의 언어다 */
  const termName = (campaignId: string, termId: string) => {
    const term = state.campaigns.find((c) => c.id === campaignId)?.terms.find((x) => x.id === termId);
    return term ? termCopy(t, term.kind).label : termId;
  };

  const day = (at: number) =>
    new Date(at).toLocaleDateString(BCP47[locale], {month: "long", day: "numeric"});

  return (
    <MeShell title={E.title}>
      <Card className="p-6">
        <div className="text-[12px] text-dim">{E.balance}</div>
        <div className="tnum display mt-1 text-[34px] text-fg">{won(balance)}</div>
        {/* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계는 원화 환산이다 */}
        <div className="mt-0.5 text-[11px] text-dim">{E.balanceHint}</div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
          <div>
            <dt className="text-[11px] text-dim">{E.totalEarned}</dt>
            <dd className="tnum mt-0.5 text-[15px] font-semibold text-fg">{won(total)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-dim">{E.totalWithdrawn}</dt>
            <dd className="tnum mt-0.5 text-[15px] font-semibold text-muted">{won(withdrawn)}</dd>
          </div>
        </dl>

        {/* 모바일에서는 꽉 채우고, 넓어지면 멈춘다. 안 막으면 폭 935px짜리 버튼이 된다 */}
        {!open ? (
          <Button
            size="lg"
            className="mt-5 w-full sm:w-auto sm:min-w-56"
            disabled={balance === 0}
            onClick={() => setOpen(true)}
          >
            {balance === 0 ? E.nothingToWithdraw : E.withdraw}
          </Button>
        ) : null}
      </Card>

      {open ? <WithdrawForm onClose={() => setOpen(false)} /> : null}

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">{E.payoutsTitle(payouts.length)}</h2>
        {payouts.length === 0 ? (
          <Card className="px-5 py-10 text-center text-[12px] text-dim">
            {E.payoutsEmpty}
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {payouts.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-fg">
                    {termName(p.campaignId, p.termId)}
                    <span className="ml-1.5 text-[11px] font-normal text-dim">
                      {E.units(p.units)}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-dim">
                    {day(p.at)} · {title(p.campaignId)}
                  </div>
                </div>
                <div className="tnum shrink-0 text-[14px] font-semibold text-tide">
                  +{won(p.amount)}
                </div>
              </div>
            ))}
          </Card>
        )}
      </section>

      {withdrawals.length > 0 ? (
        <section className="mt-8">
          <h2 className="mb-3 text-[13px] font-semibold text-fg">
            {E.withdrawalsTitle(withdrawals.length)}
          </h2>
          <Card className="divide-y divide-line">
            {withdrawals.map((w) => (
              <div key={w.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-fg">
                    {w.account.bank} ···{w.account.last4}
                  </div>
                  <div className="text-[11px] text-dim">{day(w.at)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {/* 태그는 상태 이름이다. 문장으로 쓰면 옆 금액과 한 줄에서 부딪힌다 */}
                  <Tag tone={w.status === "sent" ? "good" : "mock"}>
                    {w.status === "sent" ? E.sent : E.pending}
                  </Tag>
                  <span className="tnum text-[14px] font-semibold text-fg">−{won(w.amount)}</span>
                </div>
              </div>
            ))}
          </Card>
        </section>
      ) : null}
    </MeShell>
  );
}

import {useMemo, useState} from "react";
import MeShell from "@/components/me/MeShell";
import {Button, Card, Field, Input, Tag, cx} from "@/components/ui";
import {useApp, useMe, won} from "@/lib/core/store";
import {localAmount} from "@/lib/core/currency";

/**
 * 대금과 출금.
 *
 * 두 숫자를 헷갈리게 두면 안 된다: 지금까지 정산받은 총액과, 지금 뺄 수 있는 잔액.
 * 출금은 인라인으로 편다 — 인앱 브라우저에서 모달은 닫기가 어렵다.
 *
 * 처리에 며칠 걸린다는 문구는 쓰지 않는다. 아직 정해진 게 없고,
 * 지키지 못할 약속을 화면에 박아두면 그때부터 문의가 시작된다.
 */

const BANKS = ["국민", "신한", "하나", "우리", "농협", "카카오뱅크", "토스뱅크", "Nubank", "Wise"];

function WithdrawForm({onClose}: {onClose: () => void}) {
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
      <div className="text-[14px] font-bold text-fg">출금하기</div>

      <div className="mt-4 space-y-4">
        <Field label="금액" hint={`최대 ${won(balance)}`}>
          <Input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            className={cx("tnum", tooMuch && "border-alert/50")}
          />
        </Field>
        {tooMuch ? (
          <p className="-mt-2 text-[11px] text-alert">잔액보다 많이 뺄 수 없어요.</p>
        ) : null}

        {editing ? (
          <>
            <Field label="은행">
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
            <Field label="예금주">
              <Input value={holder} onChange={(e) => setHolder(e.target.value)} />
            </Field>
            <Field label="계좌번호">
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
              바꾸기
            </button>
          </div>
        )}
      </div>

      <div className="mt-5 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          닫기
        </Button>
        <Button className="flex-[2]" disabled={!ready} onClick={submit}>
          {won(value)} 출금
        </Button>
      </div>
    </Card>
  );
}

export default function EarningsPage() {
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
    state.campaigns.find((c) => c.id === campaignId)?.title ?? "지난 광고";

  const day = (at: number) => new Date(at).toLocaleDateString("ko-KR", {month: "long", day: "numeric"});

  return (
    <MeShell title="대금">
      <Card className="p-6">
        <div className="text-[12px] text-dim">지금 뺄 수 있는 대금</div>
        <div className="tnum display mt-1 text-[34px] text-fg">{won(balance)}</div>
        {/* 광고마다 정산 토큰이 달라서 수량을 더할 수 없다. 합계는 원화 환산이다 */}
        <div className="mt-0.5 text-[11px] text-dim">여러 광고를 합친 원화 환산 금액이에요</div>
        {/* 출금은 현지 계좌로 간다. 얼마가 들어오는지는 현지 통화로 봐야 안다 (UX.md §6) */}
        {localAmount(me, balance) ? (
          <div className="tnum mt-1 text-[13px] text-muted">≈ {localAmount(me, balance)}</div>
        ) : null}

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
          <div>
            <dt className="text-[11px] text-dim">지금까지 정산받은 대금</dt>
            <dd className="tnum mt-0.5 text-[15px] font-semibold text-fg">{won(total)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-dim">이미 출금한 대금</dt>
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
            {balance === 0 ? "뺄 수 있는 대금이 없어요" : "출금하기"}
          </Button>
        ) : null}
      </Card>

      {open ? <WithdrawForm onClose={() => setOpen(false)} /> : null}

      <section className="mt-8">
        <h2 className="mb-3 text-[13px] font-semibold text-fg">정산 내역 {payouts.length}건</h2>
        {payouts.length === 0 ? (
          <Card className="px-5 py-10 text-center text-[12px] text-dim">
            성과가 확인될 때마다 여기에 한 줄씩 쌓여요
          </Card>
        ) : (
          <Card className="divide-y divide-line">
            {payouts.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-fg">
                    {p.termLabel}
                    <span className="ml-1.5 text-[11px] font-normal text-dim">{p.units}건</span>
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
          <h2 className="mb-3 text-[13px] font-semibold text-fg">출금 내역 {withdrawals.length}건</h2>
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
                    {w.status === "sent" ? "보냄" : "처리 중"}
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

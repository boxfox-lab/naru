import {useEffect, useState} from "react";
import {Card, Tag} from "../ui";
import {CHAIN_ENABLED, addressUrl, shortHash, txUrl} from "@/lib/chain";
import {readCampaign, readMembership, readPayouts, readTerms} from "@/lib/onchain";
import type {OnchainCampaign, OnchainPayout, OnchainTerm} from "@/lib/onchain";
import {formatAmount, resolveToken, won} from "@/lib/core/tokens";
import type {Campaign, Influencer} from "@/lib/core/types";

/**
 * 이 광고의 지금 상태를 컨트랙트에서 직접 읽어 보여준다.
 *
 * 화면 다른 곳의 숫자는 앱이 들고 있는 값이다. 여기 숫자는 체인에서 온 것이고,
 * 둘이 어긋나면 체인이 맞다 — 돈이 실제로 있는 곳이 거기다.
 *
 * 다리(`campaign.onchainId`)가 없으면 아예 그리지 않는다. 온체인인 척하지 않는다.
 */

interface Row {
  campaign: OnchainCampaign;
  terms: OnchainTerm[];
  membership: {joined: boolean; frozen: boolean} | null;
  payouts: OnchainPayout[];
}

export default function OnchainPanel({
  campaign,
  me,
}: {
  campaign: Campaign;
  me: Influencer | null;
}) {
  const id = campaign.onchainId;
  const address = me?.address;
  const [row, setRow] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!CHAIN_ENABLED || id === undefined) return;
    let alive = true;
    setLoading(true);

    (async () => {
      /* 토큰 소수 자리를 넘긴다. 18로 단정하면 6자리 토큰에서 백만 배가 어긋난다 */
      const dec = campaign.tokenDecimals ?? 18;
      const c = await readCampaign(id, dec);
      if (!c) {
        if (alive) {
          setRow(null);
          setLoading(false);
        }
        return;
      }
      const [terms, membership, payouts] = await Promise.all([
        readTerms(id, c.termCount, dec),
        address ? readMembership(id, address as `0x${string}`) : Promise.resolve(null),
        address ? readPayouts(id, address as `0x${string}`, dec) : Promise.resolve([]),
      ]);
      if (alive) {
        setRow({campaign: c, terms, membership, payouts});
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [id, address]);

  /* 배포 전이거나 다리가 없으면 이 카드는 존재하지 않는다 */
  if (!CHAIN_ENABLED || id === undefined) return null;

  if (loading && !row) {
    return (
      <Card className="mt-4 p-5 text-[12px] text-dim">체인에서 읽어오는 중…</Card>
    );
  }
  if (!row) return null;

  const {campaign: c, terms, membership, payouts} = row;
  const mine = payouts.reduce((s, p) => s + p.amount, 0);

  /* 컨트랙트가 세는 단위. 원화는 예치 시점 기준값으로 환산한 표시일 뿐이다 */
  const token = resolveToken(campaign.token, campaign.tokenRate);
  /** 1원 고정 토큰이면 같은 숫자를 두 번 적지 않는다 */
  const hint = (units: number) =>
    token.krw === 1 ? null : (
      <dd className="tnum text-[11px] text-dim">≈ {won(units * token.krw)}</dd>
    );

  return (
    <Card className="mt-4 border border-tide/25 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] font-bold text-fg">체인에서 읽은 숫자</span>
        <Tag tone="chain">캠페인 #{id}</Tag>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
        앱이 아니라 컨트랙트에서 바로 읽은 값이에요. 누구나 같은 숫자를 볼 수 있어요.
        금액은 컨트랙트가 세는 <strong className="text-muted">{token.symbol} 수량</strong> 그대로예요.
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4">
        <div>
          <dt className="text-[11px] text-dim">보관 중인 대금</dt>
          <dd className="tnum mt-0.5 text-[16px] font-bold text-fg">
            {formatAmount(c.funded, token)}
          </dd>
          {hint(c.funded)}
        </div>
        <div>
          <dt className="text-[11px] text-dim">지금까지 나간 대금</dt>
          <dd className="tnum mt-0.5 text-[16px] font-bold text-tide">
            {formatAmount(c.released, token)}
          </dd>
          {hint(c.released)}
        </div>
      </dl>

      {membership ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="text-[12px] text-muted">내 참여</span>
          <Tag tone={membership.joined ? "good" : "neutral"}>
            {membership.joined ? "체인에 기록됨" : "아직 참여 전"}
          </Tag>
          {membership.frozen ? <Tag tone="bad">지급 보류 중</Tag> : null}
        </div>
      ) : null}

      {/* 항목별 남은 예산 — 여기서 더 받을 수 있는지가 정해진다 */}
      {terms.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          {/* 줄마다 `남음`을 붙이면 같은 단어가 항목 수만큼 반복된다. 한 번만 말한다 */}
          <div className="text-[12px] text-muted">항목별 남은 대금</div>
          <ul className="mt-2 space-y-1.5">
            {terms.map((t) => (
              <li key={t.index} className="flex items-baseline justify-between gap-3 text-[12px]">
                <span className="text-dim">
                  {campaign.terms[t.index]?.label ?? `항목 ${t.index}`}
                </span>
                <span className="tnum text-fg">{formatAmount(t.budget - t.spent, token)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* 내가 실제로 받아간 것. Paid 이벤트에는 건수가 없다(브랜드 매출 역산 방지) */}
      <div className="mt-4 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[12px] text-muted">내가 받은 대금</span>
          <span className="tnum text-[14px] font-semibold text-tide">
            {formatAmount(mine, token)}
          </span>
        </div>
        {payouts.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {payouts.map((p) => (
              <li key={p.txHash} className="flex items-center justify-between gap-3 text-[11px]">
                <a
                  href={txUrl(p.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-dim hover:text-tide"
                >
                  {shortHash(p.txHash)} ↗
                </a>
                <span className="tnum text-muted">{formatAmount(p.amount, token)}</span>
              </li>
            ))}
          </ul>
        ) : (
          /* 옆에 이미 0이 떠 있다. "없어요"를 또 쓰지 않고, 이 자리가 뭘 하는 곳인지 말한다 */
          <p className="mt-1 text-[11px] text-dim">정산될 때마다 여기에 기록이 하나씩 쌓여요</p>
        )}
      </div>

      <a
        href={addressUrl(c.brand)}
        target="_blank"
        rel="noreferrer"
        className="mt-4 block border-t border-line pt-3 text-[11px] text-dim hover:text-tide"
      >
        대금을 예치한 광고주 지갑 {shortHash(c.brand)} ↗
      </a>
    </Card>
  );
}

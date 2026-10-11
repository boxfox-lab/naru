import {useEffect, useState} from "react";
import {Card, Tag} from "../ui";
import {CHAIN_ENABLED, addressUrl, shortHash, txUrl} from "@/lib/chain";
import {rawToTokenUnits, readCampaign, readMembership, readPayouts, readTerms} from "@/lib/chain/onchain";
import type {OnchainCampaign, OnchainPayout, OnchainTerm} from "@/lib/chain/onchain";
import {formatAmount, resolveToken, won} from "@/lib/core/tokens";
import type {Campaign, Influencer} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {termCopy} from "@/lib/i18n/format";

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

/**
 * 받은 내역 — 색인기(`/api/onchain/payouts`) 먼저. 전에는 브라우저가 에스크로 로그를 처음부터 훑었다
 * (덩이 수백 개 · 참여자 IP 로 GIWA 쿼터를 친다). 색인기가 없거나 실패하면 전처럼 체인을 읽는다.
 */
async function payoutsFor(id: number, who: string, dec: number): Promise<OnchainPayout[]> {
  try {
    const r = await fetch(`/api/onchain/payouts?c=${id}&who=${who}`);
    const body = (await r.json()) as {indexer: boolean; rows?: {termId: number; amountRaw: string; txHash: string; blockNumber: string}[]};
    if (body.indexer && body.rows) {
      return body.rows.map((p) => ({termId: p.termId, amount: rawToTokenUnits(BigInt(p.amountRaw), dec), txHash: p.txHash as `0x${string}`, blockNumber: BigInt(p.blockNumber)}));
    }
  } catch {
    /* 아래 체인 경로 */
  }
  return readPayouts(id, who as `0x${string}`, dec);
}

export default function OnchainPanel({
  campaign,
  me,
}: {
  campaign: Campaign;
  me: Influencer | null;
}) {
  const t = useT();
  const O = t.me.onchain;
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
        address ? payoutsFor(id, address, dec) : Promise.resolve([]),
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
      <Card className="mt-4 p-5 text-[12px] text-dim">{O.loading}</Card>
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

  /*
   * 접어 둔다.
   *
   * 크리에이터가 이 화면에서 결정하는 건 "참여할까 / 지금 뭘 할까"다. 예치 총액·
   * 항목별 잔량·광고주 지갑은 그 결정에 쓰이지 않는데, 펼쳐 두면 화면에서 가장 큰
   * 카드가 되어 할 일을 밀어낸다. 접은 줄에는 **결정에 쓰이는 것만** 남긴다 —
   * 내 참여가 체인에 있나, 내가 받은 게 얼마인가.
   *
   * 지우지는 않는다. 남이 검증할 수 있다는 게 이 서비스의 주장이고, 그 근거는
   * 크리에이터에게도 열려 있어야 한다.
   */
  return (
    <details className="group mt-4 rounded-2xl border border-line bg-surface open:border-tide/25">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-5 py-3.5 text-[12px] marker:content-none [&::-webkit-details-marker]:hidden">
        <span className="text-dim transition-transform group-open:rotate-90" aria-hidden>
          ▸
        </span>
        <span className="font-medium text-muted">{O.summary}</span>
        {membership ? (
          <Tag tone={membership.joined ? "good" : "neutral"}>
            {membership.joined ? O.joined : O.notJoined}
          </Tag>
        ) : null}
        {membership?.frozen ? <Tag tone="bad">{O.frozen}</Tag> : null}
        <span className="ml-auto tnum text-tide">{O.myTotal(formatAmount(mine, token))}</span>
      </summary>

      <div className="border-t border-line px-5 pt-4 pb-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-fg">{O.title}</span>
        <Tag tone="chain">{O.campaignNo(id)}</Tag>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-dim">
        {O.lead1}
        <strong className="text-muted">{O.leadStrong(token.symbol)}</strong>
        {O.lead2}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4">
        <div>
          <dt className="text-[11px] text-dim">{O.held}</dt>
          <dd className="tnum mt-0.5 text-[16px] font-bold text-fg">
            {formatAmount(c.funded, token)}
          </dd>
          {hint(c.funded)}
        </div>
        <div>
          <dt className="text-[11px] text-dim">{O.released}</dt>
          <dd className="tnum mt-0.5 text-[16px] font-bold text-tide">
            {formatAmount(c.released, token)}
          </dd>
          {hint(c.released)}
        </div>
      </dl>

      {/* 참여 상태는 접은 줄에 이미 있다. 펼쳤을 때 또 쓰지 않는다 */}

      {/* 항목별 남은 예산 — 여기서 더 받을 수 있는지가 정해진다 */}
      {terms.length > 0 ? (
        <div className="mt-4 border-t border-line pt-4">
          {/* 줄마다 `남음`을 붙이면 같은 단어가 항목 수만큼 반복된다. 한 번만 말한다 */}
          <div className="text-[12px] text-muted">{O.termsLeft}</div>
          <ul className="mt-2 space-y-1.5">
            {terms.map((term) => {
              const local = campaign.terms[term.index];
              return (
                <li
                  key={term.index}
                  className="flex items-baseline justify-between gap-3 text-[12px]"
                >
                  <span className="text-dim">
                    {local ? termCopy(t, local.kind).label : O.termFallback(term.index)}
                  </span>
                  <span className="tnum text-fg">{formatAmount(term.budget - term.spent, token)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {/* 내가 받아간 것의 근거. 총액은 접은 줄에 있으니 여기는 tx 목록이 본문이다 */}
      <div className="mt-4 border-t border-line pt-4">
        <div className="text-[12px] text-muted">{O.myPayouts}</div>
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
          /* 접은 줄에 이미 0이 떠 있다. "없어요"를 또 쓰지 않고, 이 자리가 뭘 하는 곳인지 말한다 */
          <p className="mt-1 text-[11px] text-dim">{O.myPayoutsEmpty}</p>
        )}
      </div>

      <a
        href={addressUrl(c.brand)}
        target="_blank"
        rel="noreferrer"
        className="mt-4 block border-t border-line pt-3 text-[11px] text-dim hover:text-tide"
      >
        {O.brandWallet(shortHash(c.brand))}
      </a>
      </div>
    </details>
  );
}

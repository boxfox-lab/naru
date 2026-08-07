import Link from "next/link";
import {Card} from "@/components/ui";
import {safeHttpUrl, urlLabel} from "@/lib/utils/url";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";

/**
 * 이 **캠페인**에 대한 설명 — 왜 이 광고를 하고, 어떤 분을 찾나.
 *
 * ⚠️ 광고주 소개(`BrandCard`)와 한 카드에 담지 않는다. 뭐 하는 회사인지와 이번
 * 광고로 뭘 하려는지는 다른 이야기다. 섞어 놓으면 회사 소개를 캠페인 설명으로
 * 읽고, 이번에만 해당하는 요구를 회사 성격으로 읽는다.
 *
 * ⚠️ **판정 기준이 아니라고 못 박는다.** 대금은 `rules`로만 판정되는데(§8.1),
 * 이 글이 조건처럼 읽히면 지킬 수 없는 것을 지키라는 광고가 된다.
 *
 * 적지 않은 광고주도 많다(온체인 캠페인 대부분이 그렇다). 그때는 카드를 그리지
 * 않는다 — "배경 없음" 카드로 자리를 채우지 않는다.
 */
export function CampaignAboutCard({campaign: c}: {campaign: Campaign}) {
  const A = useT().me.campaign.about;
  const why = c.why?.trim();
  const wanted = c.wanted?.trim();
  if (!why && !wanted) return null;

  return (
    <Card className="p-5">
      <div className="text-[14px] font-bold text-fg">{A.title}</div>
      <p className="mt-1 text-[11px] leading-relaxed text-dim">
        {A.lead}
      </p>
      <dl className="mt-4 space-y-4">
        {why ? (
          <div>
            <dt className="text-[12px] font-semibold text-muted">{A.why}</dt>
            {/* 줄바꿈을 그대로 살린다. 광고주는 여러 줄로 적는다 */}
            <dd className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-fg">{why}</dd>
          </div>
        ) : null}
        {wanted ? (
          <div>
            <dt className="text-[12px] font-semibold text-muted">{A.wanted}</dt>
            <dd className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-fg">
              {wanted}
            </dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );
}

/**
 * **광고주**가 어떤 곳인지 — 캠페인이 아니라 회사 이야기다.
 *
 * 전에는 이 한 줄이 캠페인 제목 바로 위에 얹혀 있어서 캠페인 설명으로 읽혔다.
 * 회사 소개는 이번 광고와 상관없이 계속 같은 값이라, 캠페인 이야기와 섞이면
 * 둘 다 흐려진다.
 *
 * 이름은 여기 다시 적는다 — 머리글에도 있지만, 카드만 떼어 봐도 누구 이야기인지
 * 알 수 있어야 한다.
 */
export function BrandCard({campaign: c}: {campaign: Campaign}) {
  const B = useT().me.campaign.brand;
  const about = c.about?.trim();
  /* 광고주가 적은 주소다. 검사를 통과한 것만 링크가 된다 (`lib/utils/url.ts`) */
  const site = safeHttpUrl(c.site);

  return (
    <Card className="p-5">
      <div className="text-[11px] text-dim">{B.label}</div>
      <div className="mt-0.5 text-[15px] font-bold text-fg">{c.brand}</div>
      {about ? (
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line text-muted">{about}</p>
      ) : (
        /* 소개를 안 적은 광고주도 많다. 빈 카드로 두지 않고 그 사실을 적는다 */
        <p className="mt-2 text-[12px] leading-relaxed text-dim">
          {B.noAbout}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-3.5 text-[12px]">
        {site ? (
          <a
            href={site}
            target="_blank"
            rel="noreferrer noopener"
            className="text-tide underline-offset-2 hover:underline"
          >
            {urlLabel(site)} ↗
          </a>
        ) : null}
        <Link
          href={`/me/find?brand=${encodeURIComponent(c.brand)}`}
          className="text-muted hover:text-tide"
        >
          {B.others}
        </Link>
      </div>
    </Card>
  );
}

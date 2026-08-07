import {Card, Field, Input, Textarea} from "@/components/ui";
import type {Campaign} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {StepHead} from "./Chrome";

/* ─────────────────────────── 2. 캠페인 정보 ─────────────────────────── */

export default function BasicsStep({draft, setDraft}: {draft: Campaign; setDraft: (c: Campaign) => void}) {
  const B = useT().app.newCampaign.basics;
  return (
    <>
      <StepHead title={B.title} guide={B.guide} />

      {/*
        광고주 소개와 캠페인 설명을 따로 받는다.

        한 칸에 섞어 받으면 크리에이터 화면에서도 섞여 나온다 — 회사가 뭐 하는
        곳인지와 이번 광고로 뭘 하려는지는 다른 이야기라, 따로 받아야 따로 보여줄 수
        있다 (`/me/c/[id]`의 `BrandCard` · `CampaignAboutCard`).

        ⚠️ 소개는 캠페인마다 다시 적게 된다. 어테스테이션이 캠페인 단위라 그렇다.
      */}
      <Card className="p-6">
        <div className="text-[13px] font-semibold text-fg">{B.brandSection}</div>
        <p className="mt-1 text-[12px] text-dim">{B.brandSectionHint}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label={B.aboutLabel} hint={B.aboutHint}>
              <Input
                value={draft.about ?? ""}
                onChange={(e) => setDraft({...draft, about: e.target.value})}
                placeholder={B.aboutPlaceholder}
                className="h-11"
              />
            </Field>
          </div>
          <Field label={B.siteLabel} hint={B.siteHint}>
            <Input
              value={draft.site ?? ""}
              onChange={(e) => setDraft({...draft, site: e.target.value})}
              placeholder={B.sitePlaceholder}
              className="h-11"
              inputMode="url"
            />
          </Field>
        </div>
      </Card>

      <Card className="mt-4 p-6">
        <div className="text-[13px] font-semibold text-fg">{B.campaignSection}</div>
        <p className="mt-1 text-[12px] text-dim">{B.campaignSectionHint}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {/* 필수 표시와 문제 안내를 이 칸에 붙인다. 폼 맨 아래에 있던 것을 옮겼다 */}
          <Field
            label={B.titleLabel}
            hint={B.titleHint}
            required
            error={draft.title.trim() ? null : B.titleError}
          >
            <Input
              value={draft.title}
              onChange={(e) => setDraft({...draft, title: e.target.value})}
              placeholder={B.titlePlaceholder}
              className="h-11"
            />
          </Field>
          <Field label={B.productLabel}>
            <Input
              value={draft.product}
              onChange={(e) => setDraft({...draft, product: e.target.value})}
              placeholder={B.productPlaceholder}
              className="h-11"
            />
          </Field>

          {/*
            배경 두 칸.

            규칙만 주면 규칙은 맞는데 원하지 않은 글이 올라온다 — 크리에이터가
            "이걸 왜 하는지"를 모른 채로 쓰기 때문이다.

            ⚠️ 판정 기준이 아니라고 힌트에 밝힌다. 여기 적은 걸 지켜야 대금이
            나가는 것처럼 읽히면, 지킬 수 없는 것을 지키라는 광고가 된다.
            대금은 다음 단계의 요청사항으로만 판정된다.

            길이를 400자로 막는다. 이 글은 온체인 어테스테이션 calldata로 나가서
            길이가 곧 가스다.
          */}
          <div className="sm:col-span-2">
            <Field label={B.whyLabel} hint={B.whyHint}>
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.why ?? ""}
                onChange={(e) => setDraft({...draft, why: e.target.value})}
                placeholder={B.whyPlaceholder}
                className="text-[13px]"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={B.wantedLabel} hint={B.wantedHint}>
              <Textarea
                rows={3}
                maxLength={400}
                value={draft.wanted ?? ""}
                onChange={(e) => setDraft({...draft, wanted: e.target.value})}
                placeholder={B.wantedPlaceholder}
                className="text-[13px]"
              />
            </Field>
          </div>

          <Field label={B.codeLabel} hint={B.codeHint}>
            <Input
              value={draft.discountCode}
              onChange={(e) => setDraft({...draft, discountCode: e.target.value.toUpperCase()})}
              placeholder="MULGYEOL15"
              className="h-11"
            />
          </Field>
          <Field label={B.deadlineLabel} hint={B.deadlineHint}>
            <Input
              type="number"
              value={draft.deadlineDays}
              onChange={(e) => setDraft({...draft, deadlineDays: +e.target.value})}
              className="h-11"
            />
          </Field>
          <Field label={B.seatsLabel} hint={B.seatsHint}>
            <Input
              type="number"
              min={1}
              value={draft.seats}
              onChange={(e) => setDraft({...draft, seats: Math.max(1, +e.target.value)})}
              className="tnum h-11"
            />
          </Field>
        </div>
      </Card>

      {/* 안내는 해당 칸 밑으로 옮겼다 — 폼 끝까지 내려와야 알던 것을 그 자리에서 본다 */}
    </>
  );
}

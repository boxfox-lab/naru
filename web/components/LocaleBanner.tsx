import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {dictOf, useLocale, type Locale} from "@/lib/i18n";
import {browserLocale, readLocalePref, writeLocalePref} from "@/lib/i18n/pref";
import {cx} from "./ui";

/**
 * 브라우저 언어가 지금 화면과 다를 때 뜨는 안내.
 *
 * **자동으로 옮기지 않는다.** 서버가 `Accept-Language` 로 판을 갈아 주면 덱·QR로
 * 뿌린 주소가 그대로 안 열리고, Googlebot 은 헤더 없이 긁어 가므로 다른 판으로
 * 튕겨 canonical·hreflang 과 어긋난다. 그래서 서버 렌더는 손대지 않고
 * (`localeDetection: false`), 브라우저에서 누를 것만 하나 띄운다.
 *
 * 문구는 **권하는 쪽 언어**로 낸다 — 영어 화면의 한국어 사용자에게 영어로
 * "한국어판이 있습니다" 라고 적으면 정작 읽어야 할 사람이 못 읽는다.
 *
 * 첫 렌더에서는 아무것도 그리지 않는다. 쿠키·`navigator` 는 서버에 없어서
 * 렌더에 섞으면 하이드레이션이 어긋난다.
 */
export default function LocaleBanner() {
  const router = useRouter();
  const active = useLocale();
  const [suggest, setSuggest] = useState<Locale | null>(null);

  useEffect(() => {
    /* 한 번이라도 고르거나 닫았으면 다시 묻지 않는다 */
    if (readLocalePref()) return;
    const want = browserLocale();
    setSuggest(want && want !== active ? want : null);
  }, [active]);

  if (!suggest) return null;
  /* 미션 모달(`?m=`)이 떠 있으면 숨긴다 — 바닥 띠가 모달의 실행 버튼을 덮었다 (2026-11-02 점검) */
  if (router.query.m) return null;
  const onMeTabs = /^\/me(\/|$)/.test(router.pathname);

  const t = dictOf(suggest).common.localeHint;

  const accept = () => {
    writeLocalePref(suggest);
    setSuggest(null);
    /* 언어만 바꾸고 보던 화면에 남는다. `scroll: false` 가 없으면 맨 위로 튄다 */
    void router.push(router.asPath, router.asPath, {locale: suggest, scroll: false});
  };

  /* 닫은 것도 선택이다 — 지금 언어를 남겨야 재방문에 또 뜨지 않는다 */
  const dismiss = () => {
    writeLocalePref(active);
    setSuggest(null);
  };

  return (
    <div
      lang={suggest}
      role="region"
      aria-label={t.cta}
      className={cx(
        /*
         * 화면 아래 가운데 띠 한 줄 (MISSION-GAPS.md A3 · 피그마 N1). 전에는 카드 모양으로 떠서 모바일에선
         * 프로젝트 페이지의 `지갑 연결` 버튼을, 데스크톱에선 오른쪽 열 순위표를 덮었다. 띠는 높이가 한 줄이라
         * 덮는 것이 거의 없고, 페이지들이 바닥에 여백을 둔다.
         * `/me/…` 는 좁은 화면 하단 탭(`components/me/MeShell.tsx`, `sm:hidden`)이 바닥을 차지해 그 위로 띄운다.
         */
        "fixed left-1/2 z-50 -translate-x-1/2",
        onMeTabs ? "bottom-[calc(4.25rem+env(safe-area-inset-bottom))] sm:bottom-4" : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:bottom-6",
        "flex w-max max-w-[calc(100vw-24px)] items-center gap-3 rounded-full bg-fg py-2 pr-2 pl-5 text-white",
        "shadow-[0_16px_40px_-16px_rgba(13,40,24,0.55)]",
      )}
    >
      <p className="min-w-0 truncate text-[13px] leading-snug text-white/85">{t.body}</p>
      <button type="button" onClick={accept} className="shrink-0 text-[13px] font-bold whitespace-nowrap text-white hover:underline">
        {t.cta}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t.dismiss}
        title={t.dismiss}
        className="shrink-0 rounded-full p-1.5 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
      >
        <svg viewBox="0 0 12 12" className="size-3" fill="none" aria-hidden>
          <path d="m3 3 6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

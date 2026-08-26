import {useRouter} from "next/router";
import {useEffect, useState} from "react";
import {dictOf, useLocale, type Locale} from "@/lib/i18n";
import {browserLocale, readLocalePref, writeLocalePref} from "@/lib/i18n/pref";
import {cx} from "./ui";

/**
 * 브라우저 언어가 지금 화면과 다를 때 뜨는 안내.
 *
 * **자동으로 옮기지 않는다.** 서버가 `Accept-Language` 로 판을 갈아 주면 덱·QR로
 * 뿌린 주소가 그대로 안 열리고, Googlebot 은 헤더 없이 긁어 가므로 `/en` 으로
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
         * 좁은 화면에서는 바닥에서 한 뼘 띄운다 — `/me/…` 의 하단 탭
         * (`components/me/MeShell.tsx`, `sm:hidden`)이 바닥을 차지하고 있어서
         * 붙여 두면 탭을 덮는다. 넓은 화면에는 그 탭이 없어 오른쪽 아래에 붙인다.
         */
        "fixed inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50",
        "sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm",
        "flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3",
        "shadow-[0_16px_40px_-16px_rgba(13,40,24,0.45)]",
      )}
    >
      <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted">{t.body}</p>
      <button
        type="button"
        onClick={accept}
        className="shrink-0 rounded-full bg-fg px-3.5 py-1.5 text-[13px] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-fg/90"
      >
        {t.cta}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t.dismiss}
        title={t.dismiss}
        className="-mr-1 shrink-0 rounded-full p-1.5 text-dim transition-colors hover:bg-fg/5 hover:text-fg"
      >
        <svg viewBox="0 0 12 12" className="size-3" fill="none" aria-hidden>
          <path d="m3 3 6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

import {useRouter} from "next/router";
import {LOCALES, useLocale} from "@/lib/i18n";
import {writeLocalePref} from "@/lib/i18n/pref";
import {cx} from "./ui";

/**
 * 언어 전환.
 *
 * 드롭다운이 아니라 두 칸짜리 토글이다. 언어가 둘뿐인데 메뉴를 열게 하면
 * 지금 무슨 언어인지 보려고도 눌러야 한다.
 *
 * `router.push` 에 지금 경로를 그대로 준다 — 언어만 바꾸고 보던 화면에 남는다.
 * `scroll: false` 가 없으면 긴 랜딩에서 언어를 바꿀 때마다 맨 위로 튄다.
 *
 * 고른 값을 `NEXT_LOCALE` 쿠키에 남긴다. Next 는 `localeDetection` 이 꺼져 있어
 * 이 쿠키를 보지 않지만, 우리 안내 배너(`LocaleBanner`)가 본다 — 손으로 고른
 * 사람에게 "다른 언어가 있습니다" 를 띄우면 이미 답한 걸 또 묻는 셈이다.
 */
export default function LocaleSwitch({className}: {className?: string}) {
  const router = useRouter();
  const active = useLocale();

  return (
    <div
      className={cx("flex items-center rounded-full border border-line p-0.5", className)}
      role="group"
      aria-label="Language"
    >
      {LOCALES.map((loc) => (
        <button
          key={loc}
          type="button"
          lang={loc}
          aria-current={loc === active}
          onClick={() => {
            if (loc === active) return;
            writeLocalePref(loc);
            void router.push(router.asPath, router.asPath, {locale: loc, scroll: false});
          }}
          className={cx(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase transition-colors",
            loc === active ? "bg-fg/8 text-fg" : "text-dim hover:text-muted",
          )}
        >
          {loc}
        </button>
      ))}
    </div>
  );
}

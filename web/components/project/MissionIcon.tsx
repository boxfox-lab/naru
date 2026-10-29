import type {MissionTemplateId} from "@/lib/core/types";
import {cx} from "@/components/ui";

/**
 * 템플릿 아이콘 — 피그마 `MissionIcon`(템플릿 11 × L/S). 참여자 화면과 관리 화면이 같은 그림을 쓴다.
 * 매체 미션(X · 텔레그램 · 디스코드 · Farcaster)은 그 매체 색, 나머지는 팔레트 안의 옅은 바탕이다.
 */

const TONE: Record<MissionTemplateId, string> = {
  join: "bg-lime text-fg",
  tweet: "bg-fg text-white",
  referral: "bg-[#fdeedd] text-lantern",
  keep_post: "bg-tide/10 text-tide",
  telegram_join: "bg-[#2aabee] text-white",
  onchain_tx: "bg-fg text-lime",
  manual: "bg-surface-2 text-muted",
  hold: "bg-lime/40 text-tide",
  quiz: "bg-[#f6e7d4] text-lantern",
  farcaster: "bg-[#855dcd] text-white",
  discord_join: "bg-[#5865f2] text-white",
  daily_checkin: "bg-lime/40 text-tide",
  daily_streak: "bg-[#fdeedd] text-lantern",
};

/* 선 1.75 · 24 격자 (DESIGN-SYSTEM.md 아이콘 규칙) */
const PATH: Record<MissionTemplateId, React.ReactNode> = {
  /* 도는 화살표 둘 — 매일 돌아온다 (피그마 N1 · N2) */
  daily_checkin: <path d="M5 9a7 7 0 0112.2-3.3L19 8M19 4v4h-4M19 15a7 7 0 01-12.2 3.3L5 16M5 20v-4h4" />,
  /* 불꽃 — 연속 출석 */
  daily_streak: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.5-5.4 3.6-8.3.4 1.9 1.4 3 2.6 3.5C11.4 7 12.6 4.6 14.6 3c.2 3.3 3.9 5.6 3.9 11.2 0 3.9-2.6 6.8-6.5 6.8zM12 21c-1.6 0-2.7-1.2-2.7-2.8 0-1.9 1.6-2.8 2.2-4.5 1.3 1.2 3.2 2.4 3.2 4.6 0 1.6-1.1 2.7-2.7 2.7z" />,
  join: <path d="M6 21V4m0 0h10l-2 4 2 4H6" />,
  tweet: <path d="M5 4l14 16M19 4L5 20" />,
  referral: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5M18 8v6m-3-3h6" />
    </>
  ),
  keep_post: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  telegram_join: <path d="M21 4L3 11l6.5 2.2M21 4l-3.5 16-8-6.8M21 4L9.5 13.2V19l3-3" />,
  onchain_tx: <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />,
  manual: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4.5h6M9 10h6M9 14h6M9 18h3" />
    </>
  ),
  hold: (
    <>
      <circle cx="9" cy="9" r="5" />
      <circle cx="15" cy="15" r="5" />
    </>
  ),
  quiz: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 014.8.8c0 1.7-2.4 2.2-2.4 3.7M12 16.8v.2" />
    </>
  ),
  farcaster: <path d="M6 5h12M7 5v14m10-14v14M5 19h4m6 0h4M7 11a5 5 0 0110 0" />,
  discord_join: (
    <>
      <path d="M7 5h10a2 2 0 012 2v8a2 2 0 01-2 2h-6l-4 3v-3a2 2 0 01-2-2V7a2 2 0 012-2z" />
    </>
  ),
};

export function MissionIcon({template, size = "md"}: {template: MissionTemplateId; size?: "sm" | "md" | "lg"}) {
  const box = size === "lg" ? "size-12 rounded-[14px]" : size === "sm" ? "size-8 rounded-[10px]" : "size-9 rounded-[10px]";
  const icon = size === "lg" ? "size-6" : "size-[18px]";
  return (
    <span aria-hidden className={cx("inline-flex shrink-0 items-center justify-center", box, TONE[template])}>
      <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        {PATH[template]}
      </svg>
    </span>
  );
}

/** 화면 곳곳의 작은 선 아이콘 — 같은 선 굵기 */
export function Glyph({name, className}: {name: "chevron" | "close" | "check" | "x" | "alert" | "external" | "copy" | "info" | "lock"; className?: string}) {
  const d: Record<typeof name, React.ReactNode> = {
    chevron: <path d="M9 6l6 6-6 6" />,
    lock: (
      <>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 018 0v3" />
      </>
    ),
    close: <path d="M6 6l12 12M18 6L6 18" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    x: <path d="M7 7l10 10M17 7L7 17" />,
    alert: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5v5.5M12 16.5v.1" />
      </>
    ),
    external: <path d="M8 16L16 8m-6 0h6v6" />,
    copy: (
      <>
        <rect x="8" y="8" width="11" height="11" rx="2.5" />
        <path d="M5 15V7a2 2 0 012-2h8" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 11v5.5M12 7.6v.1" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" className={cx("size-4 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d[name]}
    </svg>
  );
}

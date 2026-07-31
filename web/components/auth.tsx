/**
 * 로그인 화면 공용 조각.
 *
 * 아직 붙일 provider가 없다. 비활성 상태로 자리만 잡아 둔다 —
 * 눌리는데 아무 일도 안 일어나는 버튼보다 낫다 (UX.md §8.1).
 * provider를 고르면 `lib/auth.ts`의 AuthResult.address만 채우면 된다.
 */

export type SsoId = "telegram" | "google" | "apple" | "email";

const ICON: Record<SsoId, React.ReactNode> = {
  telegram: (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path
        fill="currentColor"
        d="M21.9 4.3 2.9 11.6c-1.1.4-1.1 1.1-.2 1.4l4.8 1.5 1.8 5.6c.2.6.4.8 1 .8.5 0 .7-.2 1-.5l2.4-2.3 4.9 3.6c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.2-.5-1.8-1.5-1.4zM8.6 14.6l9.3-5.8-7.6 6.9-.3 3.4z"
      />
    </svg>
  ),
  google: (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path
        fill="currentColor"
        d="M21.35 11.1H12v3.24h5.35c-.23 1.4-1.68 4.1-5.35 4.1a5.94 5.94 0 0 1 0-11.88c1.7 0 2.84.72 3.5 1.34l2.38-2.3A9.2 9.2 0 0 0 12 2.9a9.1 9.1 0 1 0 0 18.2c5.26 0 8.73-3.7 8.73-8.9 0-.6-.06-1.05-.14-1.5z"
      />
    </svg>
  ),
  apple: (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path
        fill="currentColor"
        d="M16.36 12.72c-.02-2.13 1.74-3.15 1.82-3.2-1-1.45-2.54-1.65-3.09-1.68-1.32-.13-2.57.77-3.24.77-.67 0-1.7-.75-2.79-.73-1.44.02-2.76.83-3.5 2.11-1.49 2.59-.38 6.42 1.07 8.52.71 1.03 1.56 2.19 2.67 2.15 1.07-.04 1.48-.69 2.77-.69 1.3 0 1.66.69 2.79.67 1.15-.02 1.88-1.05 2.59-2.09.81-1.2 1.15-2.36 1.17-2.42-.03-.01-2.24-.86-2.26-3.4zM14.3 6.4c.59-.71.99-1.7.88-2.69-.85.04-1.88.57-2.49 1.28-.55.63-1.03 1.64-.9 2.6.95.08 1.92-.48 2.51-1.19z"
      />
    </svg>
  ),
  email: (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="m4 7.5 8 5.5 8-5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  ),
};

/** 아직 못 쓰는 로그인 방법. 살아 있는 척하지 않는다 */
export function SsoPending({items}: {items: {id: SsoId; label: string}[]}) {
  return (
    <div className="space-y-2">
      {items.map((s) => (
        <button
          key={s.id}
          type="button"
          disabled
          className="flex h-11 w-full cursor-not-allowed items-center justify-center gap-2.5 rounded-full border border-line bg-surface text-[14px] font-semibold text-dim opacity-60"
        >
          {ICON[s.id]}
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function Divider({children}: {children: React.ReactNode}) {
  return (
    <div className="my-5 flex items-center gap-3">
      <span className="h-px flex-1 bg-line" />
      <span className="text-[11px] whitespace-nowrap text-dim">{children}</span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

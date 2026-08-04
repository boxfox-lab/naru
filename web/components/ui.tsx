import React from "react";
import {CHAIN_ENABLED, shortHash, txUrl} from "@/lib/chain";
import type {Trust} from "@/lib/core/types";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/* ───────────────────────────── 라벨 (UX.md §8) ───────────────────────────── */

type Tone = "chain" | "proto" | "mock" | "neutral" | "good" | "bad";

const TONE: Record<Tone, string> = {
  chain: "bg-tide/8 text-tide border-tide/25",
  proto: "bg-fg/4 text-dim border-line",
  mock: "bg-lantern/8 text-lantern border-lantern/25",
  neutral: "bg-fg/4 text-muted border-line",
  good: "bg-tide/8 text-tide border-tide/25",
  bad: "bg-alert/8 text-alert border-alert/25",
};

export function Tag({tone = "neutral", children, className}: {tone?: Tone; children: React.ReactNode; className?: string}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * tx 뱃지 — 실제 해시가 있을 때만 Explorer 링크를 만든다.
 * UX.md §8.1: 존재하지 않는 해시를 절대 띄우지 않는다.
 * 해시가 없으면 아무것도 그리지 않는다 ("프로토타입" 같은 라벨을 대신 띄우지 않는다).
 */
export function TxBadge({hash}: {hash?: string}) {
  if (!hash || !CHAIN_ENABLED) return null;
  return (
    <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="group">
      <Tag tone="chain" className="group-hover:bg-tide/20 transition-colors">
        <span className="size-1.5 rounded-full bg-tide" />
        ON-CHAIN {shortHash(hash)}
        <span className="opacity-50">↗</span>
      </Tag>
    </a>
  );
}

/*
 * 등급이 아니라 출처를 적는다.
 *
 * `신뢰도 최상 / 상 / 하`는 우리가 매긴 점수처럼 읽히는데, 정작 왜 그 등급인지는
 * 화면에 없었다. 실제로 갈리는 건 무엇으로 세느냐다 — 체인에서 직접 읽는가,
 * 남의 API를 믿는가, 우리 서버가 재는가. 그걸 그대로 적으면 광고주가 스스로
 * 판단한다. `100%` 같은 수치는 붙이지 않는다 — 근거 없는 숫자다.
 */
const TRUST_LABEL: Record<Trust, {text: string; tone: Tone}> = {
  top: {text: "온체인 검증", tone: "good"},
  high: {text: "외부 API 검증", tone: "neutral"},
  low: {text: "참고 지표", tone: "bad"},
};

export function TrustBadge({trust}: {trust: Trust}) {
  const t = TRUST_LABEL[trust];
  return <Tag tone={t.tone}>{t.text}</Tag>;
}

/* ───────────────────────────── 기본 요소 ───────────────────────────── */

export function Card({className, children}: {className?: string; children: React.ReactNode}) {
  return <div className={cx("card", className)}>{children}</div>;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger";
  size?: "sm" | "md" | "lg";
};

const VARIANT = {
  primary: "bg-fg text-ink hover:bg-fg/90 disabled:bg-fg/25",
  outline: "border border-line bg-surface text-fg hover:border-fg/30 disabled:opacity-40",
  ghost: "text-muted hover:text-fg hover:bg-fg/5 disabled:opacity-40",
  danger: "border border-alert/40 text-alert hover:bg-alert/10 disabled:opacity-40",
};

/* 좁은 화면에서는 손가락이 닿아야 한다. sm 36px는 44px 권장에 못 미친다 */
const SIZE = {
  sm: "h-11 px-4 text-[13px] sm:h-9",
  md: "h-11 px-5 text-sm",
  lg: "h-13 px-7 text-[15px]",
};

export function Button({variant = "primary", size = "md", className, ...props}: ButtonProps) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors",
        "disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tide",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
    />
  );
}

export function Eyebrow({children}: {children: React.ReactNode}) {
  return (
    <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-[0.16em] text-tide uppercase">
      <span className="h-px w-6 bg-tide/50" />
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  required,
  error,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  /** 라벨 옆에 * 를 붙인다. 채우기 전에 필수인 걸 알아야 에러를 안 만난다 */
  required?: boolean;
  /**
   * 이 칸의 문제. 폼 맨 아래가 아니라 칸 바로 밑에 붙인다 —
   * 긴 폼에서는 아래에 몰아 두면 어느 칸 얘기인지 찾아 올라와야 한다.
   */
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-muted">
          {label}
          {required ? <span className="ml-0.5 text-alert">*</span> : null}
        </span>
        {hint ? <span className="text-[11px] text-dim">{hint}</span> : null}
      </div>
      {children}
      {error ? <p className="mt-1.5 text-[12px] leading-relaxed text-alert">{error}</p> : null}
    </label>
  );
}

/**
 * iOS Safari는 16px 미만 입력창을 탭하면 페이지를 확대한다. 확대된 뒤에는
 * 스스로 돌아오지 않아서 레이아웃이 깨진 채로 남는다.
 * 좁은 화면에서만 16px로 올리고, 넓어지면 원래 크기로 되돌린다.
 */
const INPUT =
  "w-full rounded-xl border border-line bg-surface px-4 py-3 text-base text-fg outline-none transition-colors focus:border-fg/40 sm:text-sm";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(INPUT, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(INPUT, "resize-none leading-relaxed", props.className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(INPUT, "appearance-none pr-8", props.className)} />;
}

/** 진행 바 — 예치 / 집행 / 잔여 */
export function Meter({value, max, tone = "tide"}: {value: number; max: number; tone?: "tide" | "lantern"}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-fg/6">
      <div
        className={cx("h-full rounded-full transition-[width] duration-700", tone === "tide" ? "bg-tide" : "bg-lantern")}
        style={{width: `${pct}%`}}
      />
    </div>
  );
}

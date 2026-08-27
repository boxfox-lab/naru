import {useState} from "react";
import {addressUrl, shortHash} from "@/lib/chain";
import {TERM_PRESETS} from "@/lib/core/presets";
import type {Block, Status} from "@/lib/docs/model";
import {Figure} from "@/components/docs/Figures";
import {useT} from "@/lib/i18n";
import {cx} from "@/components/ui";

/**
 * 문서 블록 렌더러.
 *
 * 생김새를 여기 한 곳에만 둔다. 문서가 길어질수록 표·주석이 절마다 조금씩
 * 달라지는데, 그 차이는 정보가 아니라 잡음이다.
 */

const STATUS_STYLE: Record<Status, string> = {
  next: "bg-lantern/12 text-lantern",
  planned: "bg-fg/8 text-muted",
};

/** 아직 안 되는 것에만 붙는 배지. 되는 것에는 아무것도 붙이지 않는다 */
export function StatusChip({status, className}: {status: Status; className?: string}) {
  const t = useT();
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap",
        STATUS_STYLE[status],
        className,
      )}
    >
      {t.docs.status[status]}
    </span>
  );
}

/** 주소 한 줄. 클릭 한 번에 복사되고, 익스플로러로 나갈 수 있다 */
function AddressRow({label, address, note}: {label: string; address: string; note?: React.ReactNode}) {
  const t = useT();
  const [done, setDone] = useState(false);
  /* 주소가 비어 있으면(=빌드에 주입되지 않음) 줄을 그리지 않는다. 빈 칸이 배포된 척한다 */
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-4 last:border-0">
      <div className="min-w-[150px]">
        <div className="text-[15px] font-semibold text-fg">{label}</div>
        {note ? <div className="mt-0.5 text-[13px] text-muted">{note}</div> : null}
      </div>
      <code className="tnum rounded-lg bg-surface-2 px-3 py-1.5 font-mono text-[13px] text-fg">
        <span className="hidden sm:inline">{address}</span>
        <span className="sm:hidden">{shortHash(address)}</span>
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(address);
          setDone(true);
          window.setTimeout(() => setDone(false), 1400);
        }}
        className="rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-semibold text-muted transition-colors hover:text-fg"
      >
        {done ? t.docs.copied : t.docs.copy}
      </button>
      <a
        href={addressUrl(address)}
        target="_blank"
        rel="noreferrer"
        className="text-[12px] font-semibold text-tide hover:underline"
      >
        {t.docs.explorer} ↗
      </a>
    </div>
  );
}

/**
 * 검증 가능한 항목 표.
 *
 * 목록의 출처는 제품 설정(`TERM_PRESETS`)이고, 이름·설명·출처는 사전에서 꺼낸다.
 * 구분은 `현재 가능` / `추후 지원` 둘뿐이다 — 읽는 사람이 알고 싶은 건 "내 지표를
 * 지금 검증할 수 있나" 하나이고, 그 답은 예/아니오다.
 */
function TermTable() {
  const t = useT();
  const rows = [...TERM_PRESETS].sort((a, b) => Number(b.live) - Number(a.live));
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[620px] border-collapse text-left">
        <thead>
          <tr className="bg-surface-2">
            {[t.docs.terms.item, t.docs.terms.unit, t.docs.terms.source, t.docs.terms.availability].map((h) => (
              <th key={h} className="px-4 py-3 text-[12px] font-semibold tracking-wide text-dim uppercase">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const c = t.common.term[p.kind];
            return (
              <tr key={p.kind} className="border-t border-line">
                <td className="px-4 py-3.5">
                  <div className="text-[14px] font-semibold text-fg">{c.label}</div>
                  <div className="mt-0.5 text-[13px] leading-relaxed text-muted">{c.desc}</div>
                </td>
                <td className="px-4 py-3.5 text-[14px] whitespace-nowrap text-muted">{c.unitLabel}</td>
                <td className="px-4 py-3.5 text-[14px] text-muted">{c.source}</td>
                <td className="px-4 py-3.5">
                  <span
                    className={cx(
                      "inline-flex rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap",
                      p.live ? "bg-tide/12 text-tide" : "bg-fg/8 text-muted",
                    )}
                  >
                    {p.live ? t.docs.terms.now : t.docs.terms.later}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Blocks({blocks}: {blocks: Block[]}) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.k) {
          case "p":
            return (
              <p key={i} className="mt-5 text-[16px] leading-[1.8] text-muted">
                {b.t}
              </p>
            );
          case "h":
            return (
              <h3 key={i} className="mt-10 text-[18px] font-bold tracking-tight text-fg">
                {b.t}
              </h3>
            );
          case "list":
            return b.ordered ? (
              <ol key={i} className="mt-5 space-y-2.5">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-3 text-[15px] leading-[1.75] text-muted">
                    <span className="tnum mt-0.5 w-5 shrink-0 font-mono text-[13px] text-dim">
                      {String(j + 1).padStart(2, "0")}
                    </span>
                    <span>{it}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <ul key={i} className="mt-5 space-y-2.5">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-3 text-[15px] leading-[1.75] text-muted">
                    <span className="mt-[10px] size-1.5 shrink-0 rounded-full bg-lime-deep" />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            );
          case "table":
            /* 표는 좁은 화면에서 가로로만 스크롤한다 — 페이지 전체가 흔들리면 안 된다 */
            return (
              <div key={i} className="mt-6 overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[520px] border-collapse text-left">
                  <thead>
                    <tr className="bg-surface-2">
                      {b.head.map((h, j) => (
                        <th key={j} className="px-4 py-3 text-[12px] font-semibold tracking-wide text-dim uppercase">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-t border-line">
                        {r.map((c, k) => (
                          <td
                            key={k}
                            className={cx(
                              "px-4 py-3.5 text-[14px] leading-relaxed",
                              k === 0 ? "font-semibold text-fg" : "text-muted",
                            )}
                          >
                            {c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "kv":
            return (
              <div key={i} className="mt-6 rounded-xl border border-line px-5">
                {b.rows.map((r, j) => (
                  <div
                    key={j}
                    className="flex flex-col gap-1.5 border-b border-line py-4 last:border-0 sm:flex-row sm:gap-6"
                  >
                    <div className="flex min-w-[190px] shrink-0 items-center gap-2">
                      <span className="text-[15px] font-semibold text-fg">{r.k}</span>
                      {r.status ? <StatusChip status={r.status} /> : null}
                    </div>
                    <div className="text-[15px] leading-[1.75] text-muted">{r.v}</div>
                  </div>
                ))}
              </div>
            );
          case "code":
            return (
              <pre
                key={i}
                className="mt-6 overflow-x-auto rounded-xl bg-fg px-5 py-4 font-mono text-[13px] leading-[1.85] text-ink"
              >
                {b.t}
              </pre>
            );
          case "note":
            return (
              <div
                key={i}
                className={cx(
                  "mt-6 rounded-xl border-l-[3px] py-4 pr-5 pl-4 text-[15px] leading-[1.75]",
                  b.tone === "warn"
                    ? "border-lantern bg-lantern/6 text-fg"
                    : "border-tide-dim bg-tide/5 text-muted",
                )}
              >
                {b.t}
              </div>
            );
          case "steps":
            return (
              <ol key={i} className="mt-6 space-y-0">
                {b.items.map((s, j) => (
                  <li key={j} className="flex gap-4 border-b border-line py-5 last:border-0">
                    <span className="tnum mt-0.5 w-7 shrink-0 font-mono text-[13px] font-semibold text-lime-deep">
                      {String(j + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-fg">{s.t}</div>
                      <div className="mt-1 text-[14px] leading-[1.75] text-muted">{s.d}</div>
                    </div>
                  </li>
                ))}
              </ol>
            );
          case "terms":
            return <TermTable key={i} />;
          case "figure":
            return <Figure key={i} name={b.name} />;
          case "addresses":
            return (
              <div key={i} className="mt-6 rounded-xl border border-line px-5">
                {b.rows.map((r, j) => (
                  <AddressRow key={j} {...r} />
                ))}
              </div>
            );
        }
      })}
    </>
  );
}

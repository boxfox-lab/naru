import {cx} from "@/components/ui";
import type {FigureName} from "@/lib/docs/model";
import {useT} from "@/lib/i18n";

/**
 * 문서 그림.
 *
 * 이미지가 아니라 컴포넌트다. 이미지로 두면 (1) 번역이 안 따라오고 (2) 값이 바뀌어도
 * 그림은 그대로 남아 본문과 어긋난다. 여기 있는 그림은 전부 글자를 사전에서 꺼낸다.
 *
 * ⚠️ **구조는 여기, 문구는 사전이다.** 누가 몇 번째 단계에 나오는지·신뢰가 몇 칸인지는
 *    번역할 것이 아니라서 이 파일이 쥔다. 대신 배열 차례가 사전과 맞아야 한다 —
 *    어긋나면 라벨이 옆 칸으로 밀린다. 그래서 개수를 타입으로 못 박지 않고
 *    `zip` 하지 않는다. 사전 배열을 인덱스로 직접 읽는다.
 *
 * SVG 를 거의 쓰지 않는다. 글자가 든 상자는 HTML 로 그려야 언어마다 다른 길이에
 * 맞춰 알아서 줄바꿈한다 — SVG `<text>` 는 넘쳐도 잘리기만 한다.
 */

/* ---------------------------------------------------------------- 공통 */

/** 그림 한 장. 본문 블록과 같은 리듬으로 띄운다 */
function Frame({children, caption}: {children: React.ReactNode; caption?: string}) {
  return (
    <figure className="mt-6">
      <div className="rounded-xl border border-line bg-surface px-5 py-6 sm:px-7 sm:py-8">{children}</div>
      {caption ? (
        <figcaption className="mt-3 text-[13px] leading-[1.7] text-dim">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

/** 아래를 가리키는 화살촉 */
function ArrowDown({className}: {className?: string}) {
  return (
    <svg viewBox="0 0 12 16" aria-hidden className={cx("h-4 w-3 shrink-0", className)}>
      <path d="M6 0v11" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M6 15 2.5 9.5h7z" fill="currentColor" />
    </svg>
  );
}

/** 오른쪽을 가리키는 화살촉. 세로로 쌓이는 폭에서는 아래를 가리킨다 */
function ArrowRight({className}: {className?: string}) {
  return (
    <svg viewBox="0 0 16 12" aria-hidden className={cx("h-3 w-4 shrink-0", className)}>
      <path d="M0 6h11" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path d="M15 6 9.5 9.5v-7z" fill="currentColor" />
    </svg>
  );
}

/** 번호 칩 */
function Num({n}: {n: number}) {
  return (
    <span className="tnum mt-0.5 w-6 shrink-0 font-mono text-[12px] font-semibold text-lime-deep">
      {String(n).padStart(2, "0")}
    </span>
  );
}

/* ------------------------------------------------------------ 악순환 고리 */

/**
 * 배경 — 보증이 없어서 도는 고리.
 *
 * 화살표 한 줄로 그리면 네 칸짜리 나열로 읽힌다. 끝이 처음으로 돌아온다는 것이
 * 이 절의 전부라, **되돌아오는 선을 실제로 그린다.** NARU 가 끊는 자리도 여기 찍는다.
 */
function Cycle() {
  const f = useT().docs.figures.cycle;
  return (
    <Frame caption={f.caption}>
      <div className="relative pl-9 sm:pl-12">
        {/* 되돌아오는 레일 — 마지막 칸 아래에서 첫 칸 위로 감아 올린다 */}
        <div
          aria-hidden
          className="absolute top-3 bottom-3 left-0 w-5 rounded-l-2xl border-y border-l border-dashed border-tide-dim sm:w-7"
        />
        <svg viewBox="0 0 12 10" aria-hidden className="absolute top-[6px] left-[19px] h-2.5 w-3 text-tide-dim sm:left-[27px]">
          <path d="M11 5 5 8.5v-7z" fill="currentColor" />
        </svg>

        {f.nodes.map((node, i) => (
          <div key={i}>
            <div className="flex gap-3">
              <Num n={i + 1} />
              <div className="min-w-0 pb-1">
                <div className="text-[15px] leading-[1.6] font-semibold text-fg">{node.t}</div>
                <div className="mt-1 text-[14px] leading-[1.7] text-muted">{node.d}</div>
              </div>
            </div>

            {i < f.nodes.length - 1 ? (
              <div className="flex items-center gap-3 py-2.5 pl-1.5">
                <ArrowDown className="text-line" />
                {/* NARU 가 끊는 자리는 첫 고리다 — 예치가 이행 보증을 대신한다 */}
                {i === 0 ? (
                  <span className="rounded-full bg-lime px-3 py-1 text-[12px] font-semibold text-fg">
                    {f.cut}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}

        <div className="mt-3 border-t border-dashed border-line pt-3 text-[13px] leading-[1.7] text-dim">
          {f.loop}
        </div>
      </div>
    </Frame>
  );
}

/* -------------------------------------------------------------- 주체별 흐름 */

/**
 * 전체 흐름 — 여섯 단계에 누가 나오는지.
 *
 * 0 = 나오지 않음 · 1 = 관여 · 2 = 이 단계를 실행. 차례는 사전의 `actors` × `steps` 와 같다.
 * 목록(`steps` 블록)은 "무슨 일이 일어나는가"를, 이 표는 "누구의 차례인가"를 답한다.
 */
const LANES: number[][] = [
  /*        예치 공개 참여 검수 관측 지급 */
  /* 광고주 */ [2, 2, 0, 1, 0, 0],
  /* 크리에이터 */ [0, 0, 2, 2, 0, 1],
  /* 오라클 */ [0, 0, 1, 1, 2, 2],
  /* 온체인 */ [1, 1, 1, 0, 0, 2],
];

function Lanes() {
  const f = useT().docs.figures.lanes;
  return (
    <Frame caption={f.caption}>
      {/* 표라서 좁은 화면에서는 가로로 민다. 줄바꿈하면 격자가 무너진다 */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="min-w-[540px]">
          <div className="flex">
            <div className="w-[92px] shrink-0" />
            {f.steps.map((s, i) => (
              <div key={i} className="flex-1 pb-3 text-center">
                <div className="tnum font-mono text-[11px] text-dim">{String(i + 1).padStart(2, "0")}</div>
                <div className="mt-0.5 text-[12px] leading-[1.4] font-semibold text-fg">{s}</div>
              </div>
            ))}
          </div>

          {f.actors.map((actor, r) => {
            const row = LANES[r];
            /*
             * 선은 **양쪽이 다 나오는 칸 사이에만** 긋는다. 첫 등장부터 마지막 등장까지
             * 한 줄로 그으면 중간에 빠진 단계 위로도 선이 지나가, 내내 관여한 것처럼 보인다
             * (온체인은 검수·관측에 나오지 않는다).
             */
            const links = row
              .map((v, c) => (v > 0 && row[c + 1] > 0 ? ([c, c + 1] as const) : null))
              .filter((x): x is readonly [number, number] => x !== null);
            return (
              <div key={r} className="flex items-center border-t border-line py-3">
                <div className="w-[92px] shrink-0 pr-3 text-[13px] font-semibold text-fg">{actor}</div>
                <div className="relative flex flex-1">
                  {links.map(([a, b]) => (
                    <div
                      key={a}
                      aria-hidden
                      className="absolute top-1/2 h-px bg-line"
                      style={{
                        left: `${((a + 0.5) / row.length) * 100}%`,
                        right: `${((row.length - b - 0.5) / row.length) * 100}%`,
                      }}
                    />
                  ))}
                  {row.map((v, c) => (
                    <div key={c} className="relative flex flex-1 justify-center">
                      <span
                        className={cx(
                          "h-3 w-3 rounded-full",
                          v === 2
                            ? "bg-lime-deep ring-4 ring-lime/40"
                            : v === 1
                              ? "border-2 border-tide-dim bg-surface"
                              : "bg-line",
                        )}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 text-[13px] text-muted">
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-lime-deep ring-4 ring-lime/40" />
          {f.legend.act}
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full border-2 border-tide-dim bg-surface" />
          {f.legend.involved}
        </span>
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------- 검증자 슬롯 */

/** 남는 신뢰의 양. 3 = 한 곳을 통째로 믿어야 한다 · 0 = 믿을 곳이 없다 */
const TRUST: number[] = [3, 2, 1, 0];

function TrustMeter({level, label}: {level: number; label: string}) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cx("h-1.5 w-4 rounded-full", i < level ? "bg-lantern" : "bg-line")}
          />
        ))}
      </span>
      <span className="text-[12px] text-dim">{label}</span>
    </span>
  );
}

/**
 * 신뢰 구조 — 검증자를 갈아 끼우는 자리.
 *
 * 표로 두면 네 방식이 동급 목록으로 보인다. 실제로는 **신뢰가 줄어드는 축**이라
 * 위에서 아래로 세우고 눈금을 붙인다. 슬롯이 하나라는 것도 그림이라야 보인다.
 */
function Slot() {
  const f = useT().docs.figures.slot;
  return (
    <Frame caption={f.caption}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:gap-6">
        <div className="shrink-0 rounded-xl bg-surface-2 px-5 py-4 lg:w-[190px]">
          <div className="text-[15px] font-semibold text-fg">{f.item}</div>
          <div className="mt-1 text-[13px] leading-[1.6] text-muted">{f.itemNote}</div>
          <div className="mt-3 rounded-lg border border-dashed border-tide-dim px-3 py-2 text-center text-[12px] font-semibold text-tide">
            {f.socket}
          </div>
        </div>

        <ArrowRight className="hidden shrink-0 text-dim lg:block" />
        <ArrowDown className="text-dim lg:hidden" />

        <div className="min-w-0 flex-1 rounded-xl border border-line">
          {f.options.map((o, i) => (
            <div
              key={i}
              className={cx(
                "flex flex-col gap-x-4 gap-y-2.5 border-b border-line px-4 py-3.5 last:border-0 sm:flex-row sm:items-center",
                i === 0 && "bg-lime/10",
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[14px] font-semibold text-fg">{o.name}</span>
                  {/* 지원 여부를 그림 안에 둔다 — 옆에 같은 표를 또 놓으면 같은 말이 두 번이다 */}
                  <span
                    className={cx(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
                      i === 0 ? "bg-lime-deep/25 text-fg" : "bg-fg/8 text-muted",
                    )}
                  >
                    {o.support}
                  </span>
                </div>
                <div className="mt-0.5 text-[13px] leading-[1.6] text-muted">{o.need}</div>
              </div>
              <TrustMeter level={TRUST[i]} label={o.level} />
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

/* ---------------------------------------------------------------- 판정 분기 */

/**
 * 지급 계산 — 두 번째 단계가 갈린다.
 *
 * 아홉 단계를 번호 목록으로 세우면 일직선으로 읽힌다. 분기는 목록이 표현할 수 없다.
 */
function Branch() {
  const f = useT().docs.figures.branch;
  return (
    <Frame caption={f.caption}>
      <div className="flex flex-col items-stretch gap-0">
        <div className="self-start rounded-lg bg-surface-2 px-4 py-2 text-[14px] font-semibold text-fg">
          {f.input}
        </div>
        {/*
          * 갈래마다 화살표를 하나씩 둔다. 입구에 화살표를 하나만 그리면 왼쪽 상자로만
          * 내려가는 것처럼 보인다 — 갈라진다는 것이 이 그림의 전부다.
          */}
        <div className="grid gap-x-3 sm:grid-cols-2">
          {f.paths.map((p, i) => (
            <div key={i}>
              <ArrowDown className="my-2 ml-6 text-line" />
              <div
                className={cx(
                  "rounded-xl border px-4 py-3.5",
                  i === 0 ? "border-line" : "border-lime-deep bg-lime/10",
                )}
              >
                <div className="font-mono text-[11px] tracking-[0.1em] text-dim uppercase">{p.when}</div>
                <div className="mt-1.5 text-[14px] font-semibold text-fg">{p.t}</div>
                <div className="mt-1 text-[13px] leading-[1.65] text-muted">{p.d}</div>
              </div>
            </div>
          ))}
        </div>

        <ArrowDown className="my-2 ml-6 text-line" />
        <div className="rounded-lg border border-dashed border-line px-4 py-3 text-[14px] leading-[1.65] text-muted">
          {f.merge}
        </div>
      </div>
    </Frame>
  );
}

/* ----------------------------------------------------------------- 두 번 자름 */

/** 관문 하나 — 두 값 중 작은 쪽만 통과한다 */
function Gate({
  inputs,
  out,
  note,
}: {
  inputs: string[];
  out: string;
  note: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {inputs.map((s, i) => (
          <div key={i} className="rounded-lg bg-surface-2 px-3.5 py-2 text-[13px] leading-[1.5] text-fg">
            {s}
          </div>
        ))}
      </div>
      <ArrowRight className="hidden shrink-0 text-dim sm:block" />
      <ArrowDown className="ml-3 text-dim sm:hidden" />
      <div className="shrink-0 self-start rounded-full bg-fg px-3.5 py-1.5 font-mono text-[12px] font-semibold text-ink sm:self-auto">
        min
      </div>
      <ArrowRight className="hidden shrink-0 text-dim sm:block" />
      <ArrowDown className="ml-3 text-dim sm:hidden" />
      <div className="min-w-0 flex-1">
        <div className="rounded-lg border border-lime-deep bg-lime/10 px-3.5 py-2 text-[13px] font-semibold text-fg">
          {out}
        </div>
        <div className="mt-1.5 text-[12px] leading-[1.6] text-dim">{note}</div>
      </div>
    </div>
  );
}

/**
 * 지급 계산 — 수량에서 한 번, 금액에서 한 번.
 *
 * `min(units, 잔여) × 단가` 한 줄에는 **두 번째 자름**이 안 보인다. 곱한 뒤에
 * 항목 예산으로 또 자르는데, 그 두 번이 판정 순서 5번과 7번으로 떨어져 있다.
 */
function Clamp() {
  const f = useT().docs.figures.clamp;
  return (
    <Frame caption={f.caption}>
      <div className="space-y-6">
        {f.gates.map((g, i) => (
          <div key={i}>
            <div className="mb-3 font-mono text-[11px] tracking-[0.1em] text-dim uppercase">{g.step}</div>
            <Gate inputs={g.inputs} out={g.out} note={g.note} />
          </div>
        ))}
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ 구간 */

/** 구간마다 되는 일. 차례는 사전의 `phases` × `rows` 와 같다 */
const PHASES: boolean[][] = [
  /*              성과 인정 · 지급 · 회수 */
  /* 캠페인 진행 */ [true, true, false],
  /* 정산 유예기간 */ [false, true, false],
  /* 종료 */ [false, false, true],
];

/** 되는지 안 되는지. 글자 대신 표식으로 둔다 — 세로로 훑을 때 O/X 는 글자에 묻힌다 */
function Mark({on}: {on: boolean}) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
        on ? "bg-lime text-fg" : "bg-surface-2 text-dim",
      )}
    >
      {on ? "✓" : "✕"}
    </span>
  );
}

/**
 * 캠페인 생성 — 마감 뒤에도 한동안은 지급만 되고 회수는 안 된다.
 *
 * 앞서 등폭 문자로 칸을 맞춰 그렸었다. 폭이 고정이라 좁은 화면에서 가로로 밀렸고,
 * O/X 가 세 줄로 붙어 있어 어느 구간의 값인지 눈으로 따라가야 했다.
 */
function Timeline() {
  const f = useT().docs.figures.timeline;
  /* 폭을 구간 길이에 맞춰 다르게 준다 — 셋이 같은 폭이면 유예기간이 진행 기간만큼 길어 보인다 */
  const cols = "sm:grid-cols-[1.5fr_1fr_0.7fr]";
  return (
    <Frame caption={f.caption}>
      <div className={cx("grid gap-3", cols)}>
        {f.phases.map((p, i) => (
          <div
            key={i}
            className={cx(
              "rounded-xl border px-4 py-4",
              i === 1 ? "border-lantern/40 bg-lantern/6" : "border-line",
            )}
          >
            <div className="text-[14px] font-semibold text-fg">{p.t}</div>
            <div className="mt-0.5 font-mono text-[11px] text-dim">{p.when}</div>
            <div className="mt-3.5 space-y-2">
              {f.rows.map((r, j) => (
                <div key={j} className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-muted">{r}</span>
                  <Mark on={PHASES[i][j]} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* 유예기간 칸 아래에만 걸치는 괄호. 왜 그 칸이 있어야 하는지가 여기서 나온다 */}
      <div className={cx("mt-3 grid", cols)}>
        <div className="hidden sm:block" />
        <div className="sm:col-span-2">
          {/* 유예기간보다 짧게 그린다 — 길게 둬야 한다는 말이 그림에서 먼저 보여야 한다 */}
          <div className="hidden h-2 rounded-b-md border-r border-b border-l border-lantern/40 sm:mr-[58%] sm:block" />
          <div className="mt-2 text-[13px] leading-[1.7] text-muted sm:mr-[20%]">{f.window}</div>
        </div>
      </div>
    </Frame>
  );
}

/* ------------------------------------------------------------------ 입구 */

const FIGURES: Record<FigureName, () => React.ReactElement> = {
  cycle: Cycle,
  lanes: Lanes,
  slot: Slot,
  branch: Branch,
  clamp: Clamp,
  timeline: Timeline,
};

export function Figure({name}: {name: FigureName}) {
  const C = FIGURES[name];
  return <C />;
}

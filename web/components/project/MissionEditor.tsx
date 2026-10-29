import {useEffect, useState} from "react";
import {Button, Field, Input, Select} from "@/components/ui";
import type {MissionDraft} from "@/lib/core/catalog";
import {kstWeekWindow, MANUAL_TASK_MAX, QUIZ_LIMITS} from "@/lib/core/mission";
import {DEFAULT_MISSION_CHAIN, EVM_CHAINS} from "@/lib/chain/evmChains";
import {readTokenInfo, toRawAmount, type TokenInfo} from "@/lib/chain/tokenInfo";
import type {MissionTemplateId} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {DISCORD_INSTALLED_KEY} from "@/lib/utils/discordInstall";
import {lockQuizAnswers, readDiscordGuild, readTelegramGroups, resolveFarcasterTarget} from "@/remotes";
import {FARCASTER_ACTIONS} from "@/lib/core/mission";
import {TelegramLogin, telegramLoginReady} from "./TelegramLogin";

/**
 * 미션 하나의 입력 칸 — 카탈로그 템플릿마다 정해진 칸만 보인다 (PROJECT-PAGES.md §3.4).
 *
 * 규칙 문장은 여기서 쓰지 않는다. 칸에서 판정 기준(태그 명단 · 코드 · 금지)을 받고, 문장은
 * `lib/core/catalog.ts` 가 만든다 — 문장과 판정 기준이 갈라지지 않게.
 */

export function emptyDraft(template: MissionTemplateId, source = 0): MissionDraft {
  switch (template) {
    case "tweet":
      return {template, reward: 500, slots: 100, tags: [], minTags: 1, code: "", disclosure: true, noPromise: true};
    case "join":
      return {template, reward: 100, slots: 100};
    case "referral":
      /* 초대 1인 상한 기본 20 (MISSION-GAPS.md D1) — 0 으로 두면 제한 없음 */
      return {template, reward: 500, slots: 100, source, perPerson: 20};
    case "keep_post":
      return {template, reward: 300, slots: 100, days: 7, source};
    case "telegram_join":
      return {template, reward: 200, slots: 100, chat: ""};
    case "onchain_tx":
      /* 미션을 넣은 시각부터의 tx 만 — 예치보다 조금 앞서지만 시즌 전에 쓴 tx 는 못 들어온다 */
      return {template, reward: 500, slots: 100, perPerson: 1, to: "", since: Math.floor(Date.now() / 1000), chain: DEFAULT_MISSION_CHAIN};
    case "hold":
      return {template, reward: 300, slots: 100, chain: DEFAULT_MISSION_CHAIN, token: "", minRaw: ""};
    case "quiz":
      return {template, reward: 100, slots: 100, questions: [""]};
    case "farcaster":
      return {template, reward: 200, slots: 100, action: "follow"};
    case "discord_join":
      return {template, reward: 200, slots: 100, guild: ""};
    case "manual":
      return {template, reward: 1000, slots: 20, perPerson: 1, task: ""};
    case "daily_checkin":
      /* 일수는 부르는 쪽이 캠페인 기간으로 덮는다 (새 캠페인 ③ · 진행 중이면 남은 날) */
      return {template, reward: 100, slots: 1000, days: 30, dailyCap: 0};
    case "daily_streak":
      /* 기준(체크인 항목)과 1인 상한은 부르는 쪽이 덮는다 — 체크인 번호 · 기간 ÷ 연속 일수 */
      return {template, reward: 1000, slots: 1000, days: 7, source, perPerson: 4};
  }
}

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function MissionEditor({
  draft,
  onChange,
  onRemove,
  /** 이 시즌의 트윗 미션 — 초대 · 유지의 기준으로 고른다. [항목 번호, 이름] */
  tweetSources,
  /** 이 캠페인의 매일 체크인 — 연속 보너스의 기준. [항목 번호, 이름] */
  dailySources = [],
  /** 프로젝트 공식 X — 작성자 기준 인용 · 답글(`engages_author`)의 대상. 없으면 그 칸을 안 보인다 */
  officialX = null,
}: {
  draft: MissionDraft;
  onChange: (d: MissionDraft) => void;
  onRemove?: () => void;
  tweetSources: [number, string][];
  dailySources?: [number, string][];
  officialX?: {authorId: string; handle: string} | null;
}) {
  const t = useT();
  const P = t.project;
  const F = P.admin.field;
  const set = (patch: Partial<MissionDraft>) => onChange({...draft, ...patch} as MissionDraft);

  return (
    <div className="rounded-xl border border-line-soft p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] font-bold text-fg">{P.template[draft.template]}</p>
        {onRemove ? (
          <button type="button" className="text-[12px] text-dim hover:text-alert" onClick={onRemove}>
            {P.admin.remove}
          </button>
        ) : null}
      </div>
      <p className="mt-1 text-[12px] text-dim">{P.grade[draft.template]}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label={F.reward}>
          <Input type="number" min={0} value={draft.reward} onChange={(e) => set({reward: num(e.target.value)})} />
        </Field>
        <Field label={F.slots}>
          <Input type="number" min={1} value={draft.slots} onChange={(e) => set({slots: Math.floor(num(e.target.value))})} />
        </Field>
      </div>

      {draft.template === "tweet" ? (
        <div className="mt-3 space-y-3">
          <Field label={F.tags}>
            <Input
              value={draft.tags.join(", ")}
              placeholder="@narupay_com"
              onChange={(e) => set({tags: e.target.value.split(/[,\s]+/).filter(Boolean)})}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={F.minTags}>
              <Input type="number" min={1} value={draft.minTags} onChange={(e) => set({minTags: Math.floor(num(e.target.value))})} />
            </Field>
            <Field label={F.code}>
              <Input value={draft.code} maxLength={24} onChange={(e) => set({code: e.target.value})} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={draft.disclosure} onChange={(e) => set({disclosure: e.target.checked})} />
            {F.disclosure}
          </label>
          <label className="flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={draft.noPromise} onChange={(e) => set({noPromise: e.target.checked})} />
            {F.noPromise}
          </label>
          <Field label={F.reply}>
            <Input value={draft.reply ?? ""} placeholder="https://x.com/…/status/…" onChange={(e) => set({reply: e.target.value})} />
          </Field>
          <Field label={F.quote}>
            <Input value={draft.quote ?? ""} placeholder="https://x.com/…/status/…" onChange={(e) => set({quote: e.target.value})} />
          </Field>
          {officialX ? <EngageField draft={draft} officialX={officialX} onChange={(engage) => set({engage})} /> : null}
        </div>
      ) : null}

      {draft.template === "onchain_tx" || draft.template === "manual" ? (
        <div className="mt-3 space-y-3">
          <Field label={F.perPerson}>
            <Input type="number" min={1} max={100} value={draft.perPerson} onChange={(e) => set({perPerson: Math.floor(num(e.target.value))})} />
          </Field>
          {draft.template === "onchain_tx" ? (
            <>
              <ChainSelect value={draft.chain} onChange={(chain) => set({chain})} />
              <Field label={F.txTarget}>
                <Input value={draft.to} placeholder="0x…" onChange={(e) => set({to: e.target.value.trim()})} />
              </Field>
              <p className="text-[12px] text-dim">{F.txHow}</p>
              <Field label={F.txEvent}>
                <Input value={draft.event ?? ""} placeholder="Swap(address,uint256)" onChange={(e) => set({event: e.target.value})} />
              </Field>
              <TokenAmount
                chain={draft.chain}
                tokenLabel={F.spendToken}
                amountLabel={F.spendAmount}
                token={draft.spendToken ?? ""}
                onChange={(token, raw, label) => set({spendToken: token, spendRaw: raw, spendLabel: label})}
              />
            </>
          ) : (
            <>
              <Field label={F.task}>
                <Input value={draft.task} maxLength={MANUAL_TASK_MAX} onChange={(e) => set({task: e.target.value})} />
              </Field>
              <p className="text-[12px] text-dim">{F.taskHow}</p>
            </>
          )}
        </div>
      ) : null}

      {draft.template === "referral" || draft.template === "keep_post" ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label={F.source}>
            {tweetSources.length === 0 ? (
              <p className="text-[12px] text-alert">{F.noSource}</p>
            ) : (
              <Select value={draft.source} onChange={(e) => set({source: Number(e.target.value)})}>
                {tweetSources.map(([i, name]) => (
                  <option key={i} value={i}>
                    #{i + 1} {name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {/* 초대 1인 상한 (MISSION-GAPS.md D1). 0 = 제한 없음. 예치하면 체인에 고정된다 */}
          {draft.template === "referral" ? (
            <Field label={F.referralCap}>
              <Input type="number" min={0} value={draft.perPerson ?? 0} onChange={(e) => set({perPerson: Math.max(0, Math.floor(num(e.target.value)))})} />
            </Field>
          ) : null}
          {draft.template === "keep_post" ? (
            <Field label={F.keepDays}>
              <Input type="number" min={1} max={30} value={draft.days} onChange={(e) => set({days: Math.floor(num(e.target.value))})} />
            </Field>
          ) : null}
        </div>
      ) : null}

      {draft.template === "referral" ? <p className="mt-2 text-[12px] text-dim">{F.referralCapHow(draft.perPerson ?? 0, draft.reward)}</p> : null}

      {draft.template === "daily_checkin" ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={F.dailyDays}>
              <Input type="number" min={1} max={90} value={draft.days} onChange={(e) => set({days: Math.floor(num(e.target.value))})} />
            </Field>
            {/* 하루 최대 인원은 서버가 지킨다 — 체인 값처럼 보이지 않게 점선 칸 (피그마 N9) */}
            <Field label={F.dailyCap}>
              <Input type="number" min={0} value={draft.dailyCap} className="border-dashed" onChange={(e) => set({dailyCap: Math.max(0, Math.floor(num(e.target.value)))})} />
            </Field>
          </div>
          <p className="text-[12px] text-dim">{F.dailyHow(draft.slots, draft.days, draft.dailyCap)}</p>
        </div>
      ) : null}

      {draft.template === "daily_streak" ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={F.source}>
              {dailySources.length === 0 ? (
                <p className="text-[12px] text-alert">{F.streak.noSource}</p>
              ) : (
                <Select value={draft.source} onChange={(e) => set({source: Number(e.target.value)})}>
                  {dailySources.map(([i, name]) => (
                    <option key={i} value={i}>
                      #{i + 1} {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={F.streak.days}>
              <Input type="number" min={2} max={30} value={draft.days} onChange={(e) => set({days: Math.floor(num(e.target.value))})} />
            </Field>
          </div>
          <Field label={F.streak.perPerson}>
            <Input type="number" min={1} max={90} value={draft.perPerson} onChange={(e) => set({perPerson: Math.max(1, Math.floor(num(e.target.value)))})} />
          </Field>
          <p className="text-[12px] text-dim">{F.streak.how(draft.days, draft.perPerson)}</p>
        </div>
      ) : null}

      {draft.template === "telegram_join" ? <TelegramGroupPicker draft={draft} set={set} /> : null}

      {draft.template === "hold" ? (
        <div className="mt-3 space-y-3">
          <ChainSelect value={draft.chain} onChange={(chain) => set({chain})} />
          <TokenAmount chain={draft.chain} tokenLabel={F.holdToken} amountLabel={F.holdAmount} token={draft.token} onChange={(token, raw, label) => set({token, minRaw: raw, label})} />
          <p className="text-[12px] text-dim">{F.holdHow}</p>
        </div>
      ) : null}

      {draft.template === "quiz" ? <QuizFields draft={draft} set={set} /> : null}
      {draft.template === "farcaster" ? <FarcasterFields draft={draft} set={set} /> : null}
      {draft.template === "discord_join" ? <DiscordFields draft={draft} set={set} /> : null}

      <WindowFields draft={draft} set={set} />
    </div>
  );
}

/* `datetime-local` 은 시간대가 없다 — 한국 시간으로 읽고 쓴다. 주간 미션이 한국 시간 월~일이라서다 */
const KST_MS = 9 * 3_600_000;
function toKstInput(sec?: number): string {
  return sec ? new Date(sec * 1000 + KST_MS).toISOString().slice(0, 16) : "";
}
function fromKstInput(v: string): number | undefined {
  if (!v) return undefined;
  const ms = Date.parse(`${v}:00Z`);
  return Number.isFinite(ms) ? Math.floor((ms - KST_MS) / 1000) : undefined;
}

/** 공개 기간 — 비우면 바로 열리고 캠페인 마감까지. 이번 주 · 다음 주 단추는 한국 시간 월 0시 ~ 일 23:59:59 */
function WindowFields({draft, set}: {draft: MissionDraft; set: (p: Partial<MissionDraft>) => void}) {
  const F = useT().project.admin.field;
  const W = F.window;
  const week = (offset: number) => set(kstWeekWindow(Date.now(), offset));
  return (
    <div className="mt-4 space-y-3 border-t border-line-soft pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold text-fg">{W.title}</p>
        <span className="flex gap-1.5">
          <button type="button" className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-bold text-muted hover:text-fg" onClick={() => week(0)}>
            {W.thisWeek}
          </button>
          <button type="button" className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-bold text-muted hover:text-fg" onClick={() => week(1)}>
            {W.nextWeek}
          </button>
          {draft.opensAt || draft.closesAt ? (
            <button type="button" className="px-1.5 text-[12px] text-dim hover:text-alert" onClick={() => set({opensAt: undefined, closesAt: undefined})}>
              {W.clear}
            </button>
          ) : null}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={W.opens}>
          <Input type="datetime-local" value={toKstInput(draft.opensAt)} onChange={(e) => set({opensAt: fromKstInput(e.target.value)})} />
        </Field>
        <Field label={W.closes}>
          <Input type="datetime-local" value={toKstInput(draft.closesAt)} onChange={(e) => set({closesAt: fromKstInput(e.target.value)})} />
        </Field>
      </div>
      {draft.template === "tweet" ? (
        <>
          <Field label={F.topic}>
            <Input value={draft.topic ?? ""} maxLength={200} onChange={(e) => set({topic: e.target.value} as Partial<MissionDraft>)} />
          </Field>
          <Field label={F.texts}>
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <textarea
                  key={i}
                  rows={2}
                  maxLength={220}
                  value={draft.texts?.[i] ?? ""}
                  onChange={(e) => {
                    const next = [...(draft.texts ?? []), "", "", ""].slice(0, 3);
                    next[i] = e.target.value;
                    set({texts: next} as Partial<MissionDraft>);
                  }}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-[14px] text-fg"
                />
              ))}
            </div>
          </Field>
          <p className="text-[12px] text-dim">{F.textsHint}</p>
        </>
      ) : null}
      <p className="text-[12px] text-dim">{W.hint}</p>
    </div>
  );
}

/**
 * 텔레그램 그룹 고르기 — 봇을 넣은 그룹 중 내가 관리하는 것 (PROJECT-PAGES.md §6.4.1).
 * 프로젝트가 숫자 chat id 를 몰라도 된다.
 */
function TelegramGroupPicker({draft, set}: {draft: Extract<MissionDraft, {template: "telegram_join"}>; set: (p: Partial<MissionDraft>) => void}) {
  const t = useT();
  const F = t.project.admin.field;
  const [groups, setGroups] = useState<{chat: string; title: string; botAdmin?: boolean}[] | null>(null);
  const picked = groups?.find((g) => g.chat === draft.chat);
  const [error, setError] = useState("");
  return (
    <div className="mt-3 space-y-3">
      <p className="text-[12px] text-dim">{F.tgHow}</p>
      {telegramLoginReady() ? (
        <TelegramLogin
          onAuth={async (auth) => {
            setError("");
            const r = await readTelegramGroups(auth);
            if (r.status !== "ok") return setError(apiErrorText(t, r, r.status));
            setGroups(r.groups ?? []);
            if (r.groups?.length === 1) set({chat: r.groups[0].chat, botAdmin: r.groups[0].botAdmin === true});
          }}
        />
      ) : (
        <p className="text-[12px] text-dim">{t.project.act.tgNotReady}</p>
      )}
      {groups && groups.length === 0 ? <p className="text-[12px] text-alert">{F.tgNone}</p> : null}
      {groups && groups.length > 0 ? (
        <Field label={F.tgGroup}>
          <Select value={draft.chat} onChange={(e) => set({chat: e.target.value, botAdmin: groups.find((g) => g.chat === e.target.value)?.botAdmin === true})}>
            <option value="">—</option>
            {groups.map((g) => (
              <option key={g.chat} value={g.chat}>
                {g.title}
                {g.botAdmin === false ? ` · ${F.tgNeedAdminShort}` : ""}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {/*
        관리자가 아니면 만들 수 없다 (MISSION-GAPS.md C7) — 들어가는 순간 적립이 조용히 안 된다. 봇을 관리자로 올린 뒤
        텔레그램으로 다시 불러오면 풀린다
      */}
      {picked?.botAdmin === false ? <p className="text-[12px] font-bold text-alert">{F.tgNeedAdmin}</p> : null}
      <Field label={F.tgUrl}>
        <Input value={draft.url ?? ""} placeholder="https://t.me/+" onChange={(e) => set({url: e.target.value.trim() || undefined})} />
      </Field>
      {error ? <p className="text-[12px] text-alert">{error}</p> : null}
    </div>
  );
}

/** 템플릿을 고르는 버튼 줄 */
export function TemplatePicker({onPick}: {onPick: (template: MissionTemplateId) => void}) {
  const P = useT().project;
  const list: MissionTemplateId[] = ["join", "daily_checkin", "daily_streak", "tweet", "referral", "keep_post", "telegram_join", "discord_join", "farcaster", "onchain_tx", "hold", "quiz", "manual"];
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((tpl) => (
        <Button key={tpl} type="button" size="sm" variant="outline" onClick={() => onPick(tpl)}>
          + {P.template[tpl]}
        </Button>
      ))}
    </div>
  );
}

function ChainSelect({value, onChange}: {value: number; onChange: (chain: number) => void}) {
  const F = useT().project.admin.field;
  return (
    <Field label={F.chain}>
      <Select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {EVM_CHAINS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/**
 * 토큰 주소 + 사람이 읽는 양 → 최소 단위. 소수 자릿수는 그 체인에서 읽는다 (NFT 는 0).
 * 양은 화면에만 두고 체인에 실리는 건 최소 단위 정수다 — 소수 자릿수를 다시 묻지 않고 대조하려고.
 */
function TokenAmount({
  chain,
  tokenLabel,
  amountLabel,
  token,
  onChange,
}: {
  chain: number;
  tokenLabel: string;
  amountLabel: string;
  token: string;
  onChange: (token: string, raw: string, label: string) => void;
}) {
  const F = useT().project.admin.field;
  const [amount, setAmount] = useState("");
  const [info, setInfo] = useState<TokenInfo | null | "loading">(null);
  useEffect(() => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(token)) return setInfo(null);
    let live = true;
    setInfo("loading");
    readTokenInfo(chain, token).then((i) => live && setInfo(i));
    return () => {
      live = false;
    };
  }, [chain, token]);
  const decimals = info && info !== "loading" ? info.decimals : null;
  useEffect(() => {
    const raw = decimals === null || !amount.trim() ? "" : toRawAmount(amount, decimals);
    onChange(token, raw, raw && info && info !== "loading" ? `${amount.trim()} ${info.symbol}` : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, decimals]);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={tokenLabel}>
        <Input value={token} placeholder="0x…" onChange={(e) => onChange(e.target.value.trim(), "", "")} />
      </Field>
      <Field label={amountLabel}>
        <Input value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} />
      </Field>
      {info === null && /^0x[0-9a-fA-F]{40}$/.test(token) ? <p className="col-span-2 text-[12px] text-alert">{F.tokenUnreadable}</p> : null}
      {info && info !== "loading" ? <p className="col-span-2 text-[12px] text-dim">{F.tokenFound(info.symbol, info.decimals)}</p> : null}
    </div>
  );
}

/** 퀴즈 — 문항은 체인 메타에, 답은 서버가 잠근 해시로만. 답을 고치면 잠금이 풀린다 */
function QuizFields({draft, set}: {draft: Extract<MissionDraft, {template: "quiz"}>; set: (p: Partial<MissionDraft>) => void}) {
  const t = useT();
  const F = t.project.admin.field;
  const [answers, setAnswers] = useState<string[]>(draft.questions.map(() => ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const edit = (questions: string[], next: string[]) => {
    setAnswers(next);
    set({questions, answerHash: undefined});
  };
  return (
    <div className="mt-3 space-y-3">
      <p className="text-[12px] text-dim">{F.quizHow}</p>
      {draft.questions.map((q, i) => (
        <div key={i} className="grid grid-cols-2 gap-3">
          <Field label={F.quizQuestion(i + 1)}>
            <Input value={q} maxLength={QUIZ_LIMITS.length} onChange={(e) => edit(draft.questions.map((x, j) => (j === i ? e.target.value : x)), answers)} />
          </Field>
          <Field label={F.quizAnswer}>
            <Input value={answers[i] ?? ""} maxLength={QUIZ_LIMITS.length} onChange={(e) => edit(draft.questions, answers.map((x, j) => (j === i ? e.target.value : x)))} />
          </Field>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {draft.questions.length < QUIZ_LIMITS.questions ? (
          <Button type="button" size="sm" variant="outline" onClick={() => edit([...draft.questions, ""], [...answers, ""])}>
            {F.quizAdd}
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          disabled={busy || answers.some((a) => !a.trim()) || draft.questions.some((q) => !q.trim())}
          onClick={async () => {
            setBusy(true);
            setError("");
            const r = await lockQuizAnswers(answers);
            setBusy(false);
            if (r.status === "ok" && r.answerHash) set({answerHash: r.answerHash});
            else setError(apiErrorText(t, r, r.status));
          }}
        >
          {F.quizLock}
        </Button>
      </div>
      {draft.answerHash ? <p className="text-[12px] text-tide">{F.quizLocked}</p> : null}
      {error ? <p className="text-[12px] text-alert">{error}</p> : null}
    </div>
  );
}

/** Farcaster 대상 — 이름 · 캐스트 주소를 서버가 fid · 전체 해시로 풀어 미션에 싣는다 */
function FarcasterFields({draft, set}: {draft: Extract<MissionDraft, {template: "farcaster"}>; set: (p: Partial<MissionDraft>) => void}) {
  const t = useT();
  const F = t.project.admin.field;
  const [input, setInput] = useState(draft.label ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const follow = draft.action === "follow";
  return (
    <div className="mt-3 space-y-3">
      <Field label={F.fcAction}>
        <Select value={draft.action} onChange={(e) => set({action: e.target.value as typeof draft.action, fid: undefined, cast: undefined, label: undefined})}>
          {FARCASTER_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {t.project.fcAction[a]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={follow ? F.fcUser : F.fcCast}>
        <div className="flex gap-2">
          <Input
            value={input}
            placeholder={follow ? "@naru" : "https://farcaster.xyz/…/0x…"}
            onChange={(e) => {
              setInput(e.target.value);
              set({fid: undefined, cast: undefined, label: undefined});
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !input.trim()}
            onClick={async () => {
              setBusy(true);
              setError("");
              const r = await resolveFarcasterTarget(follow ? {user: input} : {cast: input});
              setBusy(false);
              if (r.status === "ok" && r.fid) set({fid: r.fid, cast: r.cast, label: input.trim()});
              else setError(apiErrorText(t, r, r.status));
            }}
          >
            {F.fcResolve}
          </Button>
        </div>
      </Field>
      {draft.fid ? <p className="text-[12px] text-tide">{F.fcResolved(draft.fid)}</p> : null}
      {error ? <p className="text-[12px] text-alert">{error}</p> : null}
    </div>
  );
}

/**
 * 디스코드 서버 — 봇 설치(새 탭)가 서버 id 를 넘겨준다 (`/app/discord-installed` → 저장소 → `storage` 이벤트).
 * 디스코드는 서버 관리 권한이 있어야 봇을 넣게 하므로, 설치로 채운 id 는 그 서버를 관리하는 사람이 고른 것이다.
 * 손으로 넣는 칸은 저장소가 막힌 브라우저를 위한 길로만 남긴다.
 */
function DiscordFields({draft, set}: {draft: Extract<MissionDraft, {template: "discord_join"}>; set: (p: Partial<MissionDraft>) => void}) {
  const t = useT();
  const F = t.project.admin.field;
  const [found, setFound] = useState<{ok: boolean; text: string} | null>(null);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const take = (raw: string | null) => {
      try {
        const v = raw ? (JSON.parse(raw) as {guild?: string; at?: number}) : null;
        /* 10분 안에 넣은 것만 — 예전에 다른 서버에 넣은 기록으로 채우지 않는다 */
        if (v?.guild && v.at && Date.now() - v.at < 10 * 60_000) set({guild: v.guild});
      } catch {
        /* 모양이 틀린 값 — 무시한다 */
      }
    };
    const onStorage = (e: StorageEvent) => e.key === DISCORD_INSTALLED_KEY && take(e.newValue);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!/^\d{15,25}$/.test(draft.guild)) return setFound(null);
    let live = true;
    readDiscordGuild(draft.guild).then((r) => live && setFound(r.name ? {ok: true, text: F.dcFound(r.name)} : {ok: false, text: apiErrorText(t, r, r.status)}));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.guild]);
  return (
    <div className="mt-3 space-y-3">
      <p className="text-[12px] text-dim">{F.dcHow}</p>
      <a href="/api/discord/install" target="_blank" rel="noopener" className="inline-block text-[13px] font-bold text-tide">
        {F.dcInvite} ↗
      </a>
      {found ? <p className={`text-[12px] ${found.ok ? "text-tide" : "text-alert"}`}>{found.text}</p> : null}
      {manual ? (
        <Field label={F.dcGuild}>
          <Input value={draft.guild} inputMode="numeric" onChange={(e) => set({guild: e.target.value.trim()})} />
        </Field>
      ) : (
        <button type="button" className="block text-[12px] text-dim underline" onClick={() => setManual(true)}>
          {F.dcManual}
        </button>
      )}
      <Field label={F.dcUrl}>
        <Input value={draft.url ?? ""} placeholder="https://discord.gg/" onChange={(e) => set({url: e.target.value.trim() || undefined})} />
      </Field>
    </div>
  );
}

/**
 * 공식 X 의 **기간 안 글**을 인용 · 답글 (`engages_author`). 글 id 를 몰라도 미리 붙일 수 있다 — 예약해 둔 공지 글용.
 * 기간(공개 시작 · 마감)을 같이 정해야 저장된다 (`draftProblem` 의 `engage_window`)
 */
function EngageField({
  draft,
  officialX,
  onChange,
}: {
  draft: Extract<MissionDraft, {template: "tweet"}>;
  officialX: {authorId: string; handle: string};
  onChange: (engage: Extract<MissionDraft, {template: "tweet"}>["engage"]) => void;
}) {
  const F = useT().project.admin.field;
  const kinds = draft.engage?.kinds ?? [];
  const toggle = (k: "quote" | "reply", on: boolean) => {
    const next = (["quote", "reply"] as const).filter((x) => (x === k ? on : kinds.includes(x)));
    onChange(next.length > 0 ? {authorId: officialX.authorId, handle: officialX.handle, kinds: next} : undefined);
  };
  return (
    <div className="rounded-lg bg-surface-2 p-3">
      <p className="text-[13px] font-bold text-fg">{F.engage(`@${officialX.handle.replace(/^@/, "")}`)}</p>
      <p className="mt-1 text-[12px] text-dim">{F.engageHint}</p>
      <div className="mt-2 flex gap-4">
        {(["quote", "reply"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => toggle(k, e.target.checked)} />
            {F.engageKind[k]}
          </label>
        ))}
      </div>
    </div>
  );
}

import {useState} from "react";
import {Button, Field, Input, Select} from "@/components/ui";
import type {MissionDraft} from "@/lib/core/catalog";
import {MANUAL_TASK_MAX} from "@/lib/core/mission";
import type {MissionTemplateId} from "@/lib/core/types";
import {useT} from "@/lib/i18n";
import {apiErrorText} from "@/lib/i18n/format";
import {readTelegramGroups} from "@/remotes";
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
      return {template, reward: 500, slots: 100, source};
    case "keep_post":
      return {template, reward: 300, slots: 100, days: 7, source};
    case "telegram_join":
      return {template, reward: 200, slots: 100, chat: ""};
    case "onchain_tx":
      /* 미션을 넣은 시각부터의 tx 만 — 예치보다 조금 앞서지만 시즌 전에 쓴 tx 는 못 들어온다 */
      return {template, reward: 500, slots: 100, perPerson: 1, to: "", since: Math.floor(Date.now() / 1000)};
    case "manual":
      return {template, reward: 1000, slots: 20, perPerson: 1, task: ""};
  }
}

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

export function MissionEditor({
  draft,
  onChange,
  onRemove,
  /** 이 시즌의 트윗 미션 — 초대 · 유지의 기준으로 고른다. [항목 번호, 이름] */
  tweetSources,
}: {
  draft: MissionDraft;
  onChange: (d: MissionDraft) => void;
  onRemove?: () => void;
  tweetSources: [number, string][];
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
        </div>
      ) : null}

      {draft.template === "onchain_tx" || draft.template === "manual" ? (
        <div className="mt-3 space-y-3">
          <Field label={F.perPerson}>
            <Input type="number" min={1} max={100} value={draft.perPerson} onChange={(e) => set({perPerson: Math.floor(num(e.target.value))})} />
          </Field>
          {draft.template === "onchain_tx" ? (
            <>
              <Field label={F.txTarget}>
                <Input value={draft.to} placeholder="0x…" onChange={(e) => set({to: e.target.value.trim()})} />
              </Field>
              <p className="text-[12px] text-dim">{F.txHow}</p>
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
          {/* 초대는 1인 상한을 받지 않는다 — 초대할 수 있는 친구 수를 막지 않는다 (MISSIONS.md M5) */}
          {draft.template === "keep_post" ? (
            <Field label={F.keepDays}>
              <Input type="number" min={1} max={30} value={draft.days} onChange={(e) => set({days: Math.floor(num(e.target.value))})} />
            </Field>
          ) : null}
        </div>
      ) : null}

      {draft.template === "telegram_join" ? <TelegramGroupPicker draft={draft} set={set} /> : null}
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
  const [groups, setGroups] = useState<{chat: string; title: string}[] | null>(null);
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
            if (r.groups?.length === 1) set({chat: r.groups[0].chat});
          }}
        />
      ) : (
        <p className="text-[12px] text-dim">{t.project.act.tgNotReady}</p>
      )}
      {groups && groups.length === 0 ? <p className="text-[12px] text-alert">{F.tgNone}</p> : null}
      {groups && groups.length > 0 ? (
        <Field label={F.tgGroup}>
          <Select value={draft.chat} onChange={(e) => set({chat: e.target.value})}>
            <option value="">—</option>
            {groups.map((g) => (
              <option key={g.chat} value={g.chat}>
                {g.title}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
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
  const list: MissionTemplateId[] = ["join", "tweet", "referral", "keep_post", "telegram_join", "onchain_tx", "manual"];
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

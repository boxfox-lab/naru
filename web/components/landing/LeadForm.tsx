import {useState} from "react";
import {Button, Card, Field, Input, Select, Textarea} from "@/components/ui";
import {submitLead} from "@/remotes";
import {useT} from "@/lib/i18n";

/**
 * 리드 폼 — 랜딩의 마지막 전환 지점.
 *
 * 지금은 아직 셀프서브로 캠페인을 열 수 없는 구간(브랜드 온보딩·정산 계좌 등)이 있으므로,
 * "지금 당장 못 하는 사람"을 그냥 돌려보내지 않고 연락 수단을 남기게 한다.
 *
 * UX.md §8: 저장 위치가 서버 로그일 뿐이라는 사실을 숨기지 않는다.
 */

/** 이름·설명은 사전에 있다 (`t.landing.parts.lead`) */
type Role = "influencer" | "brand" | "agency";

const ROLES: Role[] = ["influencer", "brand", "agency"];

export default function LeadForm({defaultRole = "influencer"}: {defaultRole?: Role}) {
  const t = useT();
  const L = t.landing.parts.lead;
  const [role, setRole] = useState<Role>(defaultRole);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  const canSubmit = name.trim().length > 0 && contact.trim().length > 0 && state !== "sending";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setState("sending");
    try {
      const r = await submitLead({role, name, contact, note});
      if (!r.ok) throw new Error(r.message);
      setState("done");
    } catch {
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <Card className="border-tide/25 p-8 text-center">
        <p className="text-[19px] font-bold text-fg">{L.doneTitle}</p>
        <p className="mx-auto mt-3 max-w-md text-[14px] leading-relaxed text-muted">
          {L.doneBody(L.hint[role], contact.includes("@") ? L.viaEmail : L.viaOther)}
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-6 md:p-7">
      <div className="mb-5">
        <span className="text-[15px] font-bold text-fg">{L.title}</span>
        {/* 무엇이 돌아오는지 미리 보여야 연락처를 남긴다 — 제출 후에만 띄우면 늦다 */}
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{L.hint[role]}</p>
      </div>

      <form onSubmit={submit} className="grid gap-4">
        <Field label={L.fieldRole} hint={L.required}>
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {L.role[r]}
              </option>
            ))}
          </Select>
        </Field>

        <p className="-mt-2 text-[12px] leading-relaxed text-dim">{L.hint[role]}</p>

        <Field
          label={role === "influencer" ? L.fieldNameCreator : L.fieldNameBrand}
          hint={L.required}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={role === "influencer" ? "@handle" : L.placeholderNameBrand}
          />
        </Field>

        <Field label={L.fieldContact} hint={L.contactHint}>
          <Input
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder={L.contactPlaceholder}
          />
        </Field>

        <Field label={L.fieldNote} hint={L.optional}>
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              role === "influencer" ? L.notePlaceholderCreator : L.notePlaceholderBrand
            }
          />
        </Field>

        {state === "error" ? (
          <p className="text-[13px] text-alert">{L.error}</p>
        ) : null}

        <Button type="submit" size="lg" disabled={!canSubmit}>
          {state === "sending" ? L.sending : L.submit}
        </Button>

        <p className="text-[12px] leading-relaxed text-dim">
          {L.privacy}
        </p>
      </form>
    </Card>
  );
}

import {useState} from "react";
import {Button, Card, Field, Input, Select, Textarea} from "@/components/ui";

/**
 * 리드 폼 — 랜딩의 마지막 전환 지점.
 *
 * 지금은 아직 셀프서브로 캠페인을 열 수 없는 구간(브랜드 온보딩·정산 계좌 등)이 있으므로,
 * "지금 당장 못 하는 사람"을 그냥 돌려보내지 않고 연락 수단을 남기게 한다.
 *
 * UX.md §8: 저장 위치가 서버 로그일 뿐이라는 사실을 숨기지 않는다.
 */

type Role = "influencer" | "brand" | "agency";

const ROLE_LABEL: Record<Role, string> = {
  influencer: "인플루언서 · KOL",
  brand: "광고주 · 브랜드",
  agency: "에이전시",
};

const ROLE_HINT: Record<Role, string> = {
  influencer: "수락 가능한 광고가 열릴 때 먼저 알려드립니다.",
  brand: "캠페인 설계와 예치 구조를 함께 잡아드립니다.",
  agency: "여러 브랜드 캠페인을 한 대시보드에서 운영하는 구성을 논의합니다.",
};

export default function LeadForm({defaultRole = "influencer"}: {defaultRole?: Role}) {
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
      const res = await fetch("/api/lead", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({role, name, contact, note}),
      });
      if (!res.ok) throw new Error(await res.text());
      setState("done");
    } catch {
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <Card className="border-tide/25 p-8 text-center">
        <p className="text-[19px] font-bold text-fg">연락처를 받았습니다.</p>
        <p className="mx-auto mt-3 max-w-md text-[14px] leading-relaxed text-muted">
          {ROLE_HINT[role]} 남겨주신 {contact.includes("@") ? "이메일" : "연락처"}로 회신합니다.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-6 md:p-7">
      <div className="mb-5">
        <span className="text-[15px] font-bold text-fg">먼저 연락받기</span>
        {/* 무엇이 돌아오는지 미리 보여야 연락처를 남긴다 — 제출 후에만 띄우면 늦다 */}
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{ROLE_HINT[role]}</p>
      </div>

      <form onSubmit={submit} className="grid gap-4">
        <Field label="어느 쪽인가요" hint="필수">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>

        <p className="-mt-2 text-[12px] leading-relaxed text-dim">{ROLE_HINT[role]}</p>

        <Field label={role === "influencer" ? "핸들 또는 채널명" : "회사명"} hint="필수">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={role === "influencer" ? "@handle" : "브랜드 · 회사명"}
          />
        </Field>

        <Field label="연락 수단" hint="이메일 · 텔레그램 · X DM">
          <Input
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="you@example.com 또는 @telegram"
          />
        </Field>

        <Field label="하고 싶은 말" hint="선택">
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              role === "influencer"
                ? "주로 다루는 주제, 팔로워 규모, 받고 싶은 광고 유형"
                : "제품, 목표, 예상 예산"
            }
          />
        </Field>

        {state === "error" ? (
          <p className="text-[13px] text-alert">전송에 실패했습니다. 잠시 후 다시 시도해주세요.</p>
        ) : null}

        <Button type="submit" size="lg" disabled={!canSubmit}>
          {state === "sending" ? "보내는 중…" : "연락처 남기기"}
        </Button>

        <p className="text-[12px] leading-relaxed text-dim">
          연락 목적으로만 사용하고, 그 외 어디에도 넘기지 않습니다. 신분증·계좌 같은 서류는 이 단계에서
          받지 않습니다.
        </p>
      </form>
    </Card>
  );
}

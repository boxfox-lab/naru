import type {NextApiRequest, NextApiResponse} from "next";

/**
 * 리드 수신 — 랜딩 폼의 수신부.
 *
 * DB가 아직 없으므로 서버 로그로만 남긴다. 이메일 발송·DB 저장은 M1 과제다.
 * PII를 파일로 쌓아두지 않는 쪽이 지금 단계에서는 안전하다 (PLANNING §10.2).
 */

const ROLES = ["influencer", "brand", "agency"] as const;
type Role = (typeof ROLES)[number];

interface LeadBody {
  role?: unknown;
  name?: unknown;
  contact?: unknown;
  note?: unknown;
}

function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

/** 로그에 통째로 남기지 않는다 — 식별자는 뒤를 가린다 */
function mask(value: string) {
  if (value.length <= 4) return "***";
  return `${value.slice(0, 4)}***`;
}

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST only"});
  }

  const {role, name, contact, note} = (req.body ?? {}) as LeadBody;

  if (!isRole(role)) return res.status(400).json({error: "invalid role"});
  if (typeof name !== "string" || name.trim().length === 0) {
    return res.status(400).json({error: "name is required"});
  }
  if (typeof contact !== "string" || contact.trim().length === 0) {
    return res.status(400).json({error: "contact is required"});
  }
  if (name.length > 100 || contact.length > 200) {
    return res.status(400).json({error: "input is too long"});
  }
  if (typeof note !== "undefined" && (typeof note !== "string" || note.length > 2000)) {
    return res.status(400).json({error: "invalid note"});
  }

  console.log(
    `[lead] role=${role} name=${mask(name.trim())} contact=${mask(contact.trim())} note=${
      typeof note === "string" ? note.trim().length : 0
    }자`,
  );

  return res.status(200).json({ok: true});
}

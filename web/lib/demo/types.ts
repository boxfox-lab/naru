/** 데모 데이터 모델 — CampaignEscrow.sol의 구조를 그대로 따른다 */

/** 데이터 소스 신뢰도 (PLANNING.md §3.2) — 낮은 소스에 돈을 적게 건다 */
export type Trust = "top" | "high" | "low";

export type TermKind =
  | "post"
  | "install"
  | "conversion"
  | "retention"
  | "visitors"
  | "referral"
  | "tvl"
  | "volume"
  | "engagement";

export interface TermPreset {
  kind: TermKind;
  label: string;
  desc: string;
  /** EAS 스키마 이름 — 컨트랙트 재배포 없이 이것만 등록하면 유형이 늘어난다 */
  schema: string;
  unitLabel: string;
  source: string;
  trust: Trust;
  unitPrice: number;
  maxUnits: number;
  requirePreApproval: boolean;
  retentionDays: number;
}

export interface Term extends Omit<TermPreset, "desc"> {
  id: string;
  budget: number;
  spent: number;
}

export type Access = "open" | "allowlist" | "reputation";

export interface Eligibility {
  minTemp: number;
  minFollowers: number;
  category: string;
  platform: string;
}

export interface BriefRule {
  id: string;
  kind: "must" | "forbid" | "tone" | "retain";
  text: string;
}

export interface Campaign {
  id: string;
  brand: string;
  title: string;
  token: string;
  deadlineDays: number;
  claimGraceDays: number;
  disputeWindowDays: number;
  access: Access;
  eligibility: Eligibility;
  terms: Term[];
  rules: BriefRule[];
  briefHash: string;
  funded: number;
  released: number;
  /** 실제 온체인 예치 tx (없으면 프로토타입) */
  txHash?: string;
}

export interface Influencer {
  id: string;
  handle: string;
  name: string;
  country: string;
  countryFlag: string;
  city: string;
  followers: number;
  /** 평판 온도 — 36.5 기준 (PLANNING.md, 당근 온도 모티프) */
  temp: number;
  categories: string[];
  completed: number;
  retentionRate: number;
  hue: number;
}

export type SubmissionStatus = "draft_pending" | "draft_approved" | "draft_rejected" | "posted";

/**
 * 규칙 판정 3상태.
 * `later`가 필요한 이유: 톤·유지의무는 초안 단계에서 판정할 수 없다.
 * 이걸 억지로 통과시키면 사전승인이 거짓 보증이 된다.
 */
export type CheckState = "pass" | "fail" | "later";

export interface RuleCheck {
  ruleId: string;
  text: string;
  state: CheckState;
  note?: string;
}

export interface Submission {
  id: string;
  influencerId: string;
  body: string;
  status: SubmissionStatus;
  checks: RuleCheck[];
  postUrl?: string;
  rejectReason?: string;
}

export interface Payout {
  id: string;
  influencerId: string;
  termId: string;
  termLabel: string;
  units: number;
  amount: number;
  at: number;
}

export interface Participation {
  influencerId: string;
  joinedAt: number;
}

/** 데모 진행 단계 — URL ?step= 으로 특정 장면 점프 (UX.md §3.4) */
export type DemoStep =
  | "idle"
  | "funded"
  | "logged_in"
  | "joined"
  | "draft_submitted"
  | "draft_approved"
  | "posted"
  | "paid_post"
  | "paid_conversion"
  | "done";

export interface DemoState {
  step: DemoStep;
  campaign: Campaign;
  influencers: Influencer[];
  /** 로그인한 인플루언서 id (null이면 미로그인) */
  session: string | null;
  sessionEmail: string | null;
  participations: Participation[];
  submissions: Submission[];
  payouts: Payout[];
  conversions: number;
  balances: Record<string, number>;
}

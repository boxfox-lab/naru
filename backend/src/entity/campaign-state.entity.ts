import {Column, Entity, PrimaryColumn} from "typeorm";

/** 항목 한 줄. 금액은 최소 단위 10진 문자열이다 (jsonb 에 bigint 를 못 넣는다) */
export interface TermState {
  briefHash: string;
  unitPriceRaw: string;
  maxUnits: number;
  requirePreApproval: boolean;
  budgetRaw: string;
  spentRaw: string;
  retentionPeriod: number;
}

/**
 * 캠페인 한 건의 **현재 상태** — v1 · v2 에스크로의 `campaigns` · `eligibility` · `terms`.
 *
 * 이벤트가 아니라 컨트랙트 상태라 로그로 만들 수 없다. 색인기가 틱마다 Multicall3 로 전부 찍어
 * 덮어쓴다 (`CampaignStateService`). 전에는 web 이 요청마다 RPC 로 읽었다 — 캠페인 한 건에 8번,
 * 참여 · 지급 · 진행 조회가 매번 (CLAUDE.md §알려진 함정 · 캠페인 본문).
 *
 * 모양은 web 의 `ChainCampaign` 과 같다. **v2 도 v1 번호로 맞춰 둔다** — `access` 는 v1 번호
 * (Open 0 · Allowlist 1 · Reputation 2), `releasedRaw` 는 v1 `released` · v2 `accrued`.
 */
@Entity("campaign_state")
export class CampaignState {
  @PrimaryColumn({name: "campaign_id", type: "integer"})
  campaignId: number;

  /** 1 = v1 에스크로 · 2 = v2 */
  @Column({type: "smallint"})
  version: number;

  @Column({type: "varchar", length: 42})
  brand: string;

  /** 초 */
  @Column({type: "bigint"})
  deadline: string;

  @Column({type: "smallint"})
  access: number;

  @Column({type: "boolean"})
  cancelled: boolean;

  @Column({type: "varchar", length: 42})
  token: string;

  @Column({name: "claim_grace", type: "integer"})
  claimGrace: number;

  @Column({name: "dispute_window", type: "integer"})
  disputeWindow: number;

  @Column({type: "varchar", length: 42})
  attestor: string;

  @Column({name: "rules_hash", type: "varchar", length: 66})
  rulesHash: string;

  @Column({name: "funded_raw", type: "numeric", precision: 78, scale: 0})
  fundedRaw: string;

  @Column({name: "released_raw", type: "numeric", precision: 78, scale: 0})
  releasedRaw: string;

  @Column({name: "min_score", type: "integer"})
  minScore: number;

  @Column({name: "min_followers", type: "bigint"})
  minFollowers: string;

  @Column({type: "varchar", length: 66})
  category: string;

  @Column({type: "varchar", length: 66})
  platform: string;

  @Column({type: "jsonb"})
  terms: TermState[];

  /** 이 상태를 읽은 블록 */
  @Column({name: "block_number", type: "bigint"})
  blockNumber: string;

  @Column({name: "updated_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  updatedAt: Date;
}

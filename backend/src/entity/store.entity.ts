import {Column, Entity, Index, PrimaryColumn} from "typeorm";

/**
 * web 서버가 재시작해도 잊으면 안 되는 작은 상태 (MISSION-GAPS.md D2).
 *
 * 전에는 web 프로세스 메모리 · 파일에 있었다 — 초대 재시도 대기열 · 캠페인 참여 전 가입 · 텔레그램 그룹 목록.
 * 배포(=재시작)마다 사라지니 운영 중 재배포가 위험했다. 체인에서 다시 만들 수 없는 값이라 색인기 DB 에 둔다.
 *
 * 이름공간(`ns`)마다 열쇠 하나에 JSON 하나. 만료가 있으면 그 뒤에는 없는 것으로 본다(정리는 시간마다).
 */
@Entity("kv_store")
export class KvEntry {
  @PrimaryColumn({type: "varchar", length: 40})
  ns: string;

  @PrimaryColumn({type: "varchar", length: 200})
  key: string;

  @Column({type: "jsonb"})
  value: unknown;

  @Column({name: "expires_at", type: "timestamptz", nullable: true})
  expiresAt: Date | null;

  @Column({name: "updated_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  updatedAt: Date;
}

/**
 * 묶음(`ns` · `key`) 안의 구성원 — 개수를 세는 상태. 매일 체크인의 하루 인원(`daily`) · 퀴즈 오답 시각(`quiz`).
 * 상한이 있는 넣기는 묶음마다 잠그고 센 뒤 넣는다 — 동시에 들어와도 상한을 넘지 않는다 (`StoreService.addMember`).
 */
@Entity("store_member")
@Index("IDX_store_member_at", ["ns", "key", "at"])
export class StoreMember {
  @PrimaryColumn({type: "varchar", length: 40})
  ns: string;

  @PrimaryColumn({type: "varchar", length: 200})
  key: string;

  @PrimaryColumn({type: "varchar", length: 120})
  member: string;

  @Column({type: "timestamptz", default: () => "CURRENT_TIMESTAMP"})
  at: Date;
}

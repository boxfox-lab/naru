import {Injectable, Logger} from "@nestjs/common";
import {InjectRepository} from "@nestjs/typeorm";
import {In, Repository} from "typeorm";
import type {Address, Hex} from "viem";
import {EAS_ADDRESS} from "@config/env";
import {Attestation} from "@entity";
import {ATTESTED_EVENT, EAS_ABI, REVOKED_EVENT} from "@module/chain/abi";
import {RpcService} from "@module/chain/rpc.service";

export interface EasResult {
  attested: number;
  revoked: number;
}

/**
 * EAS 어테스테이션을 `attestation` 으로 옮긴다.
 *
 * EAS 는 체인 전체가 쓰는 시스템 컨트랙트라 로그 양이 우리 에스크로와 비교가
 * 안 된다. 그래서 **스키마로 거른다** — 우리가 쓰는 스키마만. viem 이 indexed
 * 인자에 배열을 받으면 토픽 OR 하나로 만들어 주므로, 스키마가 여섯이어도
 * **덩이당 요청은 1건**이다. 스키마마다 따로 물으면 6배가 된다.
 *
 * 본문(`data`)은 로그에 없고 `getAttestation` 으로 한 번 더 읽어야 한다. 그
 * 비용은 **uid 마다 평생 한 번**이다 — 어테스테이션은 바뀌지 않는다 (철회
 * 표시만 빼고, 그건 아래 `applyRevocations`).
 */
@Injectable()
export class EasIndexerService {
  private readonly logger = new Logger(EasIndexerService.name);

  /** 본문을 한 번에 몇 건씩 읽을지. web 에서 다섯씩 읽다 쿼터에 닿았다 */
  private static readonly BODY_CONCURRENCY = 5;

  constructor(
    private readonly rpc: RpcService,
    @InjectRepository(Attestation) private readonly attestations: Repository<Attestation>,
  ) {}

  /**
   * 이 스키마 묶음을 읽는 줄기가 무엇을 읽는지 — 커서가 이걸로 "같은 것을 읽던
   * 커서인지" 를 판단한다.
   *
   * 정렬해서 적는다. 설정 파일의 키 순서가 바뀌었다고 전체를 다시 읽으면 안 된다.
   *
   * 줄기가 둘이다 — `eas`(`SCHEMA_UIDS`) 와 `eas-v2`(`SCHEMA_UIDS_V2`). 한 묶음에
   * 섞으면 `eas` 의 scope 가 바뀌어 처음부터 다시 읽는다 (`SCHEMA_UIDS_V2` 머리말).
   */
  static scopeOf(schemaUids: Record<string, string>): string {
    return Object.values(schemaUids)
      .map((u) => u.toLowerCase())
      .sort()
      .join(",");
  }

  async index(schemaUids: Record<string, string>, from: bigint, to: bigint): Promise<EasResult> {
    const schemaUID = Object.values(schemaUids) as Hex[];
    if (schemaUID.length === 0) return {attested: 0, revoked: 0};

    const attested = await this.rpc.getLogsChunked(from, to, (fromBlock, toBlock) =>
      this.rpc.client.getLogs({
        address: EAS_ADDRESS as Address,
        event: ATTESTED_EVENT,
        args: {schemaUID},
        fromBlock,
        toBlock,
      }),
    );
    const revoked = await this.rpc.getLogsChunked(from, to, (fromBlock, toBlock) =>
      this.rpc.client.getLogs({
        address: EAS_ADDRESS as Address,
        event: REVOKED_EVENT,
        args: {schemaUID},
        fromBlock,
        toBlock,
      }),
    );

    const stored = await this.storeNew(attested);
    const marked = await this.applyRevocations(revoked);
    return {attested: stored, revoked: marked};
  }

  /**
   * 아직 없는 uid 의 본문을 읽어 저장한다.
   *
   * ⚠️ **읽기 실패를 건너뛰지 않는다.** 전에 web 이 `.catch(() => null)` 뒤에
   * `continue` 였다. 그러면 RPC 가 한 건에만 흔들려도 그 어테스테이션이 조용히
   * 빠지는데 함수는 정상 반환한다 — 받는 쪽에서는 "안 묶여 있음" 과 구분되지
   * 않는다. 색인기에서는 더 나쁘다: 커서가 전진해 **영구히** 빠진다.
   */
  private async storeNew(
    logs: Array<{
      args: {uid?: Hex; schemaUID?: Hex};
      blockNumber?: bigint | null;
      logIndex?: number | null;
      transactionHash?: Hex | null;
    }>,
  ): Promise<number> {
    /* 겹쳐 읽은 꼬리와, 앞선 틱에 이미 넣은 것을 걸러낸다 */
    const uids = [...new Set(logs.map((l) => l.args.uid).filter(Boolean))] as Hex[];
    if (uids.length === 0) return 0;

    const known = new Set(
      (
        await this.attestations.find({where: {uid: In(uids)}, select: {uid: true}})
      ).map((a) => a.uid.toLowerCase()),
    );
    const fresh = logs.filter((l) => l.args.uid && !known.has(l.args.uid.toLowerCase()));
    if (fresh.length === 0) return 0;

    this.logger.log(`어테스테이션 본문 ${fresh.length}건 읽는다`);

    const rows: Attestation[] = [];
    for (let i = 0; i < fresh.length; i += EasIndexerService.BODY_CONCURRENCY) {
      const batch = fresh.slice(i, i + EasIndexerService.BODY_CONCURRENCY);
      const bodies = await Promise.all(batch.map((l) => this.readBody(l.args.uid as Hex)));
      batch.forEach((log, n) => {
        const a = bodies[n];
        rows.push(
          this.attestations.create({
            uid: a.uid.toLowerCase(),
            schemaUid: a.schema.toLowerCase(),
            attester: a.attester.toLowerCase(),
            recipient: a.recipient.toLowerCase(),
            refUid: a.refUID.toLowerCase(),
            attestedAt: a.time.toString(),
            expirationTime: a.expirationTime.toString(),
            revocationTime: a.revocationTime.toString(),
            revocable: a.revocable,
            data: a.data,
            blockNumber: (log.blockNumber ?? 0n).toString(),
            logIndex: log.logIndex ?? 0,
            txHash: log.transactionHash ?? "",
          }),
        );
      });
    }

    /* uid 가 기본키다. 겹쳐 읽어 같은 것이 와도 조용히 버린다 */
    const result = await this.attestations
      .createQueryBuilder()
      .insert()
      .values(rows)
      .orIgnore()
      .execute();
    return Array.isArray(result.raw) ? result.raw.length : rows.length;
  }

  /** 한 번 더 묻고, 그래도 안 되면 던진다 */
  private async readBody(uid: Hex) {
    let last: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await this.rpc.client.readContract({
          address: EAS_ADDRESS as Address,
          abi: EAS_ABI,
          functionName: "getAttestation",
          args: [uid],
        });
      } catch (err) {
        last = err;
      }
    }
    throw new Error(
      `어테스테이션 ${uid} 본문을 못 읽었다: ${(last as Error)?.message ?? "unknown"}`,
    );
  }

  /**
   * 철회 표시를 갱신한다.
   *
   * 철회된 행을 **지우지 않는다.** 철회 사실 자체가 그 소유자의 앞선 레코드까지
   * 놓게 하는 근거다 (`web/lib/server/project.ts` 의 `resolveProjects`).
   * 지우면 "철회됐다" 와 "애초에 없었다" 가 같은 값이 된다.
   */
  private async applyRevocations(
    logs: Array<{args: {uid?: Hex}; blockNumber?: bigint | null}>,
  ): Promise<number> {
    let marked = 0;
    for (const log of logs) {
      if (!log.args.uid) continue;
      const uid = log.args.uid.toLowerCase();
      /* 아직 본문을 안 읽은 uid 면 아무것도 안 한다 — 다음 틱에 Attested 로 들어온다 */
      const a = await this.attestations.findOne({where: {uid}});
      if (!a || a.revocationTime !== "0") continue;
      const fresh = await this.readBody(log.args.uid);
      await this.attestations.update({uid}, {revocationTime: fresh.revocationTime.toString()});
      marked += 1;
    }
    return marked;
  }
}

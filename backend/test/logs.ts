import {readFileSync} from "node:fs";
import {join} from "node:path";
import {encodeAbiParameters, encodeEventTopics, parseAbiItem, type AbiEvent, type Address, type Hex, type Log} from "viem";

let logIndex = 0;

/**
 * 컨트랙트가 내는 것과 같은 모양의 로그를 만든다 — indexed 인자는 토픽, 나머지는 data.
 * 손으로 토픽을 적으면 시그니처가 어긋나도 테스트가 통과한다. ABI 에서 인코딩한다.
 */
export function makeLog(
  event: AbiEvent,
  args: Record<string, unknown>,
  at: {address: Address; blockNumber?: bigint; txHash?: Hex; logIndex?: number},
): Log {
  const topics = encodeEventTopics({abi: [event], eventName: event.name, args} as never) as Hex[];
  const plain = event.inputs.filter((i) => !i.indexed);
  const data = encodeAbiParameters(
    plain,
    plain.map((i) => args[i.name!]),
  );
  return {
    address: at.address,
    topics: topics as [Hex, ...Hex[]],
    data,
    blockNumber: at.blockNumber ?? 1n,
    blockHash: `0x${"ab".repeat(32)}`,
    logIndex: at.logIndex ?? logIndex++,
    transactionHash: at.txHash ?? `0x${"cd".repeat(32)}`,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

/** `createQueryBuilder().insert().values().orIgnore().execute()` 만 흉내 낸다. 넣은 행을 모은다 */
export function fakeInsertRepo(opts: {conflict?: (row: any) => boolean} = {}) {
  const inserted: any[][] = [];
  const repo = {
    createQueryBuilder: () => {
      let rows: any[] = [];
      const qb = {
        insert: () => qb,
        values: (v: any[]) => ((rows = v), qb),
        orIgnore: () => qb,
        execute: async () => {
          inserted.push(rows);
          const fresh = rows.filter((r) => !opts.conflict?.(r));
          return {raw: fresh.map(() => ({})), identifiers: []};
        },
      };
      return qb;
    },
  };
  return {repo: repo as any, inserted};
}

/**
 * 컨트랙트 **소스**에서 이벤트 선언을 읽는다 (`contracts/*.sol`).
 *
 * 테스트 로그를 색인기의 ABI(`@module/chain/abi`)로 만들면 그 ABI 가 틀려도 테스트가 통과한다 —
 * 같은 틀로 만들고 같은 틀로 읽기 때문이다 (실제로 indexed 하나를 지워도 초록이었다). 로그는 체인이
 * 내는 쪽, 즉 컨트랙트 선언으로 만든다.
 */
export function contractEvent(file: string, name: string): AbiEvent {
  const src = readFileSync(join(__dirname, "../../contracts", file), "utf8");
  const m = src.match(new RegExp(`event\\s+${name}\\s*\\(([^)]*)\\)\\s*;`));
  if (!m) throw new Error(`${file} 에 event ${name} 이 없다`);
  return parseAbiItem(`event ${name}(${m[1].replace(/\s+/g, " ").trim()})`) as AbiEvent;
}

import "dotenv/config";
import {type Address, type Hex, isAddress, isHex} from "viem";
import type {ObserveAdapter} from "./observe/types.js";
import {XSyndicationAdapter} from "./observe/x/syndication.js";
import {XOfficialApiAdapter} from "./observe/x/officialApi.js";

/** GIWA Sepolia — OP Stack 프리디플로이 (GIWA-INFRA.md §7.1에서 실측 검증) */
export const GIWA_SEPOLIA = {
  id: 91342,
  name: "GIWA Sepolia",
  rpc: "https://sepolia-rpc.giwa.io",
  explorer: "https://sepolia-explorer.giwa.io",
} as const;

export const EAS_ADDRESS = "0x4200000000000000000000000000000000000021" as const;
export const SCHEMA_REGISTRY_ADDRESS = "0x4200000000000000000000000000000000000020" as const;

/**
 * script/DeployDemo.s.sol의 SOCIAL_SCHEMA_DEF와 **문자 단위로 동일해야 한다.**
 * 다르면 스키마 UID가 달라져 pay()가 WrongSchema로 revert한다.
 */
export const SOCIAL_SCHEMA_DEF =
  "uint256 campaignId,uint256 termId,uint256 units,bytes32 snapshotHash," +
  "bytes32 conditionHash,uint256 observedValue,uint8 sourceKind,bytes32 postIdHash,uint64 observedAt";

function required(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(`환경변수 ${key}가 필요합니다. attestor/.env.example을 참고하세요.`);
  return value;
}

function requiredAddress(key: string): Address {
  const value = required(key);
  if (!isAddress(value)) throw new Error(`${key}가 주소 형식이 아닙니다: ${value}`);
  return value;
}

function requiredHex32(key: string): Hex {
  const value = required(key);
  if (!isHex(value) || value.length !== 66) throw new Error(`${key}가 bytes32 형식이 아닙니다: ${value}`);
  return value;
}

export function loadChainConfig() {
  return {
    rpcUrl: process.env.RPC_URL?.trim() || GIWA_SEPOLIA.rpc,
    attestorKey: requiredHex32("ATTESTOR_PRIVATE_KEY"),
    escrow: requiredAddress("ESCROW_ADDRESS"),
    schemaUid: requiredHex32("SOCIAL_SCHEMA_UID"),
  };
}

export function loadTokenAddress(): Address {
  return requiredAddress("TOKEN_ADDRESS");
}

/**
 * 관측 어댑터 선택 — 이 함수가 MVP↔프로덕션 전환의 유일한 지점이다 (RULES.md §3.4).
 */
export function loadObserveAdapter(): ObserveAdapter {
  const source = (process.env.X_SOURCE?.trim() || "syndication").toLowerCase();
  switch (source) {
    case "syndication":
      return new XSyndicationAdapter();
    case "official":
      return new XOfficialApiAdapter(required("X_BEARER_TOKEN"));
    default:
      throw new Error(`X_SOURCE는 syndication 또는 official 이어야 합니다: ${source}`);
  }
}

export function txUrl(hash: string) {
  return `${GIWA_SEPOLIA.explorer}/tx/${hash}`;
}

export function addressUrl(address: string) {
  return `${GIWA_SEPOLIA.explorer}/address/${address}`;
}

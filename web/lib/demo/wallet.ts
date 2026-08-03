import {generatePrivateKey, privateKeyToAccount} from "viem/accounts";

/**
 * 크리에이터 지갑 — 데모 커스터디.
 *
 * §6 철칙: 지갑·가스·서명·시드 단어가 크리에이터 화면에 등장하지 않는다.
 * 그런데 온체인 지급은 받을 주소가 있어야 한다. 그래서 브라우저에서 키를 한 번
 * 만들어 두고, 크리에이터에게는 "받는 주소"로만 보인다. 서명은 시키지 않는다 —
 * `pay()`가 permissionless라 서버가 대신 부르고 돈은 recipient에게 간다.
 *
 * ⚠️ 진짜 커스터디가 아니다. 브라우저 저장소를 비우면 키가 사라진다.
 * 테스트넷 자산만 오가는 동안의 임시 방편이고, 임베디드 지갑(M2)이 이걸 대체한다.
 */

const KEY = "naru.wallet.v1";

type Vault = Record<string, `0x${string}`>;

function read(): Vault {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Vault;
  } catch {
    return {};
  }
}

/** 이 크리에이터의 키. 없으면 만들어서 저장한다 */
function ensureKey(influencerId: string): `0x${string}` {
  const vault = read();
  let pk = vault[influencerId];
  if (!pk) {
    pk = generatePrivateKey();
    vault[influencerId] = pk;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(vault));
    } catch {
      /* 저장이 안 되면 이번 세션에서만 쓰는 주소가 된다 */
    }
  }
  return pk;
}

/** 이 크리에이터의 주소. 없으면 만들어서 저장한다 */
export function ensureWallet(influencerId: string): string {
  return privateKeyToAccount(ensureKey(influencerId)).address;
}

/**
 * 이 주소가 내 것임을 서버에 증명한다.
 *
 * 주소만 보내면 서버는 남의 주소인지 알 수 없다 — 그러면 남의 성과를 자기
 * 지갑으로 돌릴 수 있다. 키로 서명해서 보내면 서버가 복구해 대조한다
 * (`/api/session/address`).
 *
 * 크리에이터에게는 이 서명이 보이지 않는다. §6대로 지갑·서명을 화면에 올리지
 * 않고, 브라우저가 들고 있는 키로 조용히 서명한다.
 */
export async function signOwnership(influencerId: string, message: string): Promise<string> {
  return privateKeyToAccount(ensureKey(influencerId)).signMessage({message});
}

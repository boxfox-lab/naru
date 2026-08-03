/**
 * 서명해서 보내는 요청의 메시지 문자열.
 *
 * 클라이언트가 서명하고 서버가 복구해서 대조한다. 한 글자만 달라도 서명이 안 맞고,
 * 그때 나오는 건 "서명이 그 주소의 것이 아닙니다" 라서 원인을 짚기 어렵다.
 * 그래서 양쪽이 이 파일 하나를 같이 쓴다 — 서버 전용 코드가 없어서 둘 다 가져올 수 있다.
 */

/**
 * 지갑으로 로그인한다 (`/api/session`).
 *
 * ⚠️ **nonce 가 반드시 들어간다.** 주소만 넣으면 서명 한 번이 영구 입장권이 된다 —
 * 그 서명을 어디서든 주워 오면 그 사람 세션을 만들 수 있다. 서버가 발급한 1회용
 * nonce 를 서명하게 하고, 쓰면 버린다.
 */
export function loginMessage(nonce: string): string {
  return `naru:login:${nonce}`;
}

/** 수취 주소가 내 것임을 증명한다 (`/api/session/address`) */
export function bindMessage(influencerId: string): string {
  return `naru:bind-payout-address:${influencerId}`;
}

/**
 * 초안 승인이 이 캠페인 광고주의 것임을 증명한다 (`/api/approve`).
 * 승인 대상(누구의·어떤 초안)을 메시지에 넣어서, 서명을 다른 승인에 재사용할 수 없게 한다.
 */
export function approveMessage(campaignId: number, recipient: string, draftHash: string): string {
  return `naru:approve-draft:${campaignId}:${recipient.toLowerCase()}:${draftHash}`;
}

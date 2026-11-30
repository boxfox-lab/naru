import {kvList, kvPut} from "./store";

/**
 * 트윗 미션으로 적립된 글의 기록 — 지갑 · X 핸들 · 글 주소 (파트너 공동 미션 · Vorda 2026-12).
 *
 * 체인에는 글 id 가 해시(`workId` = keccak256(`post:<id>`))로만 남는다. 파트너가 자기 보상(XP 등)을
 * 따로 주려면 "누가 어느 글로 받았나" 를 글 주소로 넘겨야 하는데, 해시로는 되돌릴 수 없다.
 * 그래서 적립 직후 색인 서버 store 에 평문을 남긴다. 돈의 근거는 여전히 체인이다 — 이 기록은 내보내기용이고,
 * 넘기기 전에 `workId` 로 체인과 대조할 수 있다(`postProofWorkKey`).
 */
export interface PostProof {
  campaignId: number;
  termId: number;
  wallet: string;
  handle: string;
  postId: string;
  url: string;
  /** 적립 시각 (ms) */
  at: number;
}

export const postProofKey = (campaignId: number, termId: number, wallet: string) => `${campaignId}:${termId}:${wallet.toLowerCase()}`;

export function postProof(input: Omit<PostProof, "url" | "wallet" | "at"> & {wallet: string; at?: number}): PostProof {
  const handle = input.handle.replace(/^@/, "");
  return {
    ...input,
    wallet: input.wallet.toLowerCase(),
    handle,
    url: `https://x.com/${handle}/status/${input.postId}`,
    at: input.at ?? Date.now(),
  };
}

/** 적립이 끝난 뒤 부른다. 실패해도 적립은 끝났다 — 로그만 남긴다(내보낼 때 빠진 지갑은 체인 적립 목록과 대조해 찾는다) */
export async function recordPostProof(proof: PostProof): Promise<void> {
  await kvPut("post-proof", postProofKey(proof.campaignId, proof.termId, proof.wallet), proof).catch((err: Error) =>
    console.error(`[post-proof] 기록 실패 #${proof.campaignId}/${proof.termId} ${proof.wallet}: ${err.message}`),
  );
}

export async function listPostProofs(campaignId: number, termId?: number): Promise<PostProof[]> {
  const prefix = termId === undefined ? `${campaignId}:` : `${campaignId}:${termId}:`;
  return (await kvList<PostProof>("post-proof", prefix)).map((r) => r.value);
}

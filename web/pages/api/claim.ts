import type {NextApiRequest, NextApiResponse} from "next";
import type {Address, Hex} from "viem";
import {isAddress} from "@/lib/chain";
import {attestorReady, claimableOf, claimTypedData, relayClaim} from "@/lib/server/attestor";
import {withLock} from "@/lib/server/locks";
import {requireSession} from "@/lib/server/session";

/**
 * 받기 — 적립된 잔고를 지갑으로 (ESCROW-V2.md §3.6 · D1 "가스 0 · 서명 한 번").
 *
 * `GET  /api/claim?token=0x…&to=0x…` → 서명할 EIP-712 내용과 받을 양
 * `POST /api/claim {token, to, deadline, signature}` → 우리가 `claimBySig` 를 낸다
 *
 * 누구의 잔고인지는 **세션 주소**다. 본문에서 받지 않는다 — 서명이 그 주소 것이 아니면 컨트랙트가 되돌리지만,
 * 남의 주소로 대납 요청을 보내 우리 가스를 태우는 것까지 막으려면 앞에서 거른다.
 */

const DEADLINE_SECONDS = 15 * 60;
const BAD_CODES = ["NothingToClaim", "BadSignature", "SignatureExpired", "BadRecipient", "Paused"];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({error: "GET, POST only"});
  }
  const session = requireSession(req, res);
  if (!session) return;
  const who = session.address;
  if (!who || !isAddress(who)) return res.status(400).json({error: "no wallet in session", code: "no_session_address"});
  if (!attestorReady()) return res.status(200).json({status: "disabled", code: "attestor_disabled"});

  const src = req.method === "GET" ? req.query : (req.body ?? {});
  const token = typeof src.token === "string" ? src.token : "";
  const to = typeof src.to === "string" && src.to ? src.to : who;
  if (!isAddress(token) || !isAddress(to)) return res.status(400).json({error: "token and to must be addresses"});

  if (req.method === "GET") {
    const amount = await claimableOf(who as Address, token as Address).catch(() => null);
    if (amount === null) return res.status(200).json({status: "unreadable", code: "claim_unreadable"});
    if (amount === 0n) return res.status(200).json({status: "nothing", code: "nothing_to_claim"});
    const deadline = Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;
    const typedData = await claimTypedData(who as Address, token as Address, to as Address, deadline);
    return res.status(200).json({status: "ready", amountRaw: amount.toString(), deadline, typedData});
  }

  const deadline = Number(req.body?.deadline);
  const signature = req.body?.signature;
  if (!Number.isSafeInteger(deadline) || typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    return res.status(400).json({error: "deadline and signature are required"});
  }
  /* 한 사람의 받기는 한 번에 하나 — 같은 서명으로 두 번 대납하면 두 번째는 가스만 쓰고 되돌려진다 */
  const out = await withLock(`claim:${who.toLowerCase()}`, async () => {
    const amount = await claimableOf(who as Address, token as Address).catch(() => null);
    if (amount === null) return {status: "unreadable", code: "claim_unreadable"};
    if (amount === 0n) return {status: "nothing", code: "nothing_to_claim"};
    try {
      const txHash = await relayClaim({who: who as Address, token: token as Address, to: to as Address, deadline, signature: signature as Hex});
      return {status: "claimed", txHash, amountRaw: amount.toString()};
    } catch (err) {
      const message = (err as Error).message ?? "";
      console.error("[api/claim] relay failed:", message.slice(0, 300));
      return {status: "failed", code: BAD_CODES.find((c) => message.includes(c)) ?? "claim_failed"};
    }
  });
  return res.status(200).json(out);
}

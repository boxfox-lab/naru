import type {NextApiRequest, NextApiResponse} from "next";
import {issueNonce} from "@/lib/server/session";

/**
 * 로그인 서명에 쓸 1회용 nonce.
 *
 * 서버가 값을 기억하지 않는다 — nonce 를 HMAC 으로 서명해 쿠키에 넣고, 돌아온 걸
 * 검증한다. 저장소 없이도 1회용이 성립한다 (`lib/server/session.ts`).
 */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({error: "GET만 허용됩니다"});
  }
  return res.status(200).json({nonce: issueNonce(res)});
}

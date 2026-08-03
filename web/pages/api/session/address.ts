import type {NextApiRequest, NextApiResponse} from "next";
import {recoverMessageAddress, type Hex} from "viem";
import {isAddress} from "@/lib/chain";
import {requireSession, writeSession} from "@/lib/server/session";

/**
 * 수취 주소를 세션에 묶는다.
 *
 * 주소만 받아서 믿으면 남의 성과를 자기 지갑으로 돌릴 수 있다. 그 주소의 키로
 * 서명한 걸 받아서 서버가 복구해 대조한다 — 키를 가진 사람만 묶을 수 있다.
 *
 * nonce를 쓰지 않는다. 이 서명이 하는 일은 "이 주소는 이 크리에이터 것"을 한 번
 * 적는 것뿐이라, 같은 서명을 다시 보내도 같은 결과가 된다. 대신 메시지에
 * 크리에이터 id를 넣어서 다른 사람 세션에는 못 쓰게 한다.
 */

export function bindMessage(influencerId: string): string {
  return `naru:bind-payout-address:${influencerId}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({error: "POST만 허용됩니다"});
  }
  const session = requireSession(req, res);
  if (!session) return;

  const {address, signature} = (req.body ?? {}) as {address?: unknown; signature?: unknown};
  if (typeof address !== "string" || !isAddress(address)) {
    return res.status(400).json({error: "주소(0x…)가 필요합니다"});
  }
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    return res.status(400).json({error: "서명이 필요합니다"});
  }

  let recovered: string;
  try {
    recovered = await recoverMessageAddress({
      message: bindMessage(session.id),
      signature: signature as Hex,
    });
  } catch {
    return res.status(400).json({error: "서명을 확인할 수 없습니다"});
  }

  if (recovered.toLowerCase() !== address.toLowerCase()) {
    return res.status(400).json({error: "서명이 그 주소의 것이 아닙니다"});
  }

  writeSession(res, {...session, address: recovered});
  return res.status(200).json({status: "bound", address: recovered});
}

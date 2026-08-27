import React from "react";
import {EAS_ADDRESS, ESCROW_ADDRESS, GIWA_SEPOLIA, MOCK_KRW_ADDRESS} from "@/lib/chain";
import type {DocGroup} from "@/lib/docs/model";

/**
 * Technical docs (English). Mirrors `../../ko/docs`.
 * ⚠️ `id` values must match the Korean file — anchors and the sidebar depend on them.
 */
const B = ({children}: {children: React.ReactNode}) => (
  <strong className="font-semibold text-fg">{children}</strong>
);

export const groups: DocGroup[] = [
  {
    label: "Overview",
    sections: [
      {
        id: "what",
        nav: "What NARU is",
        title: "A settlement layer that only releases what has been verified",
        status: "live",
        lead: (
          <>
            The advertiser deposits the budget into the contract <B>before</B> the campaign starts.
            The rules that decide payout are hashed on-chain at the same moment and cannot be changed
            afterwards. When a result is verified, the contract executes the payout — nobody waits for
            the advertiser to press a button.
          </>
        ),
        blocks: [
          {
            k: "kv",
            rows: [
              {k: "Escrow", v: "The full budget moves into the contract the moment a campaign opens", status: "live"},
              {k: "Fixed rules", v: "Payout criteria are hashed at creation time", status: "live"},
              {k: "Automatic payout", v: "Once the condition is met, funds leave without human approval", status: "live"},
              {k: "Gas", v: "Creators never send a transaction", status: "live"},
              {k: "Refund", v: "The advertiser can only reclaim after the deadline plus the claim grace period", status: "live"},
            ],
          },
          {
            k: "note",
            tone: "info",
            t: (
              <>
                This runs on <B>{GIWA_SEPOLIA.name}</B> today. It is a testnet, and the token is a test
                ERC-20. Mainnet is not deployed yet.
              </>
            ),
          },
        ],
      },
      {
        id: "problem",
        nav: "Why it exists",
        title: "The problem is enforcement, not measurement",
        lead: (
          <>
            Performance-based deals never took hold in influencer marketing because there was no way to
            <B> enforce delivery</B> — not because nobody could measure it.
          </>
        ),
        blocks: [
          {k: "code", t: "no enforcement → no performance deals → price set by follower count → fake followers pay"},
          {
            k: "table",
            head: ["Link", "What actually happens"],
            rows: [
              ["Advertiser → creator", "Pay up front and the post may never go up. So they insist on paying later"],
              ["Creator → advertiser", "The work ships, then payment is refused because “it isn't our tone”"],
              ["Across borders", "A contract exists but suing is impractical. Recovery costs more than the deal"],
            ],
          },
          {
            k: "p",
            t: (
              <>
                A contract solves none of the three. <B>It only starts working after a dispute has already
                happened.</B> So the approach is narrow: lock the money first, and let it leave without
                anyone's approval once the condition is met.
              </>
            ),
          },
        ],
      },
      {
        id: "flow",
        nav: "How it runs",
        title: "From deposit to payout",
        status: "live",
        lead: <>What actually happens over one campaign. Every step leaves a record on-chain.</>,
        blocks: [
          {
            k: "steps",
            items: [
              {t: "Deposit", d: <>The advertiser opens a campaign and moves the full budget into the contract. Without the deposit the campaign does not open.</>},
              {t: "Publish", d: <>Title, rules and payout terms go on-chain as a signed record (an attestation) from the advertiser's own wallet, so readers can verify them without trusting our server.</>},
              {t: "Join", d: <>A creator is checked against the eligibility rules and joins. Those rules were fixed at deposit time and cannot change.</>},
              {t: "Review", d: <>The draft is checked against the rules before it goes up. A draft that passes is not reversed after publication.</>},
              {t: "Observe", d: <>The server reads the published post itself and re-runs the same rules that are pinned on-chain.</>},
              {t: "Payout", d: <>The oracle posts the verdict on-chain and the contract computes and sends the amount. The creator pays no gas.</>},
            ],
          },
        ],
      },
    ],
  },
  {
    label: "Protocol",
    sections: [
      {
        id: "money",
        nav: "How payout is computed",
        title: "The contract counts “how much”, never “what”",
        status: "live",
        lead: (
          <>
            The contract has no idea what <B>an app install</B> or <B>500 reposts</B> means. Whether the
            condition was met is decided outside; the contract only turns that result into an amount.
          </>
        ),
        blocks: [
          {k: "code", t: "amount = min(verified units, remaining cap) × unit price"},
          {
            k: "p",
            t: (
              <>
                That is why a new campaign type does not require <B>redeploying the contract.</B> Register
                an attestation schema and it works.
              </>
            ),
          },
          {k: "h", t: "Order of checks on payout"},
          {
            k: "list",
            ordered: true,
            items: [
              <>Campaign validity — not cancelled, within deadline plus grace, term exists</>,
              <>Verification path — a verifier plugin if one is attached, otherwise attestation checks</>,
              <>Eligibility — only when the campaign has joining rules</>,
              <>Frozen or not</>,
              <>Clamp units — up to the per-creator remaining cap</>,
              <>Compute the amount</>,
              <>Clamp budget — up to the term's remaining budget</>,
              <>Write state — units claimed, spent, attestation marked used</>,
              <>Transfer</>,
            ],
          },
          {
            k: "note",
            tone: "warn",
            t: <>Step 8 (state) runs before step 9 (transfer). That ordering blocks reentrancy, and a guard is applied on top.</>,
          },
        ],
      },
      {
        id: "sealed",
        nav: "What gets sealed",
        title: "Fixed at creation, unchangeable after",
        status: "live",
        lead: (
          <>
            This is what structurally stops an advertiser from rewriting the terms in their own favour
            later. The originals live off-chain and only the hash goes up, so either party can take the
            original, recompute the hash and compare.
          </>
        ),
        blocks: [
          {
            k: "table",
            head: ["Fixed", "When", "Changeable"],
            rows: [
              ["Payout rules", "Campaign creation", "No"],
              ["Per-term draft criteria", "Term added", "No"],
              ["Eligibility rules", "Campaign creation", "No — there is no setter at all"],
              ["Budget", "Campaign creation", "Increase only"],
            ],
          },
          {k: "h", t: "The claim grace period"},
          {
            k: "p",
            t: (
              <>
                The deadline passing does not let the advertiser reclaim immediately. If the attribution
                window is 30 days, results near the deadline are verified late — without a grace period the
                advertiser could sweep the unspent budget right after the deadline and
                <B> the creator would have worked for nothing.</B> The contract must not recreate the very
                risk we say we removed.
              </>
            ),
          },
          {k: "code", t: "──── campaign running ────┼──── claim grace ────┼──── closed ────\n   results count            results do not       no payout\n   payout yes               payout yes           refund yes\n   refund no                refund no"},
        ],
      },
      {
        id: "trust",
        nav: "Trust model",
        title: "What you don't have to trust, and what you still do",
        lead: (
          <>
            We do not hide the trust points. Exactly <B>one</B> remains — the oracle — and we are the ones
            running it today. That is why we do not call this trustless.
          </>
        ),
        blocks: [
          {k: "h", t: "Enforced by code"},
          {
            k: "list",
            items: [
              <>A campaign cannot open without the deposit</>,
              <>Rules cannot change after creation</>,
              <>The advertiser cannot reclaim before the grace period ends</>,
              <>The same verdict cannot be spent twice</>,
            ],
          },
          {k: "h", t: "Still trusted"},
          {
            k: "kv",
            rows: [
              {
                k: "Oracle",
                v: (
                  <>
                    Today we are the ones who judge that a condition was met. Two things soften it: the rules
                    and the source are hashed, so the judgement can be reproduced and checked, and a verdict
                    can be revoked if fraud surfaces later.
                    <br />
                    <span className="text-dim">
                      In the implementation this role is called the <B>attestor</B>. It issues each verdict as an
                      EAS attestation, and the contract runs nine checks on that attestation before paying.
                    </span>
                  </>
                ),
              },
              {
                k: "Protocol owner",
                v: <>Upgrade rights are effectively withdrawal rights. A multisig and timelock are required before mainnet.</>,
                status: "planned",
              },
            ],
          },
          {
            k: "note",
            tone: "info",
            t: (
              <>
                Worth holding this against the alternative — sign a contract, send emails, and discover you
                cannot sue across a border. The trust surface is down to one point, and that point is
                checkable.
              </>
            ),
          },
        ],
      },
    ],
  },
  {
    label: "Reference",
    sections: [
      {
        id: "contracts",
        nav: "Deployed",
        title: "Contracts and network",
        status: "live",
        lead: <>Source is verified for all of them. You can read them on the explorer.</>,
        blocks: [
          {
            k: "kv",
            rows: [
              {k: "Network", v: GIWA_SEPOLIA.name},
              {k: "Chain ID", v: String(GIWA_SEPOLIA.id)},
              {k: "RPC", v: GIWA_SEPOLIA.rpc},
              {k: "Explorer", v: GIWA_SEPOLIA.explorer},
            ],
          },
          {
            k: "addresses",
            rows: [
              {label: "CampaignEscrow", address: ESCROW_ADDRESS, note: <>Holds the budget and executes payouts</>},
              {label: "Test token", address: MOCK_KRW_ADDRESS, note: <>Testnet ERC-20</>},
              {label: "EAS", address: EAS_ADDRESS, note: <>Attestation registry (chain-native deployment)</>},
            ],
          },
        ],
      },
      {
        id: "status",
        nav: "What works today",
        title: "What works and what does not yet",
        lead: <>We don't present what isn't there as if it were. This table is where that promise is kept.</>,
        blocks: [
          {
            k: "kv",
            rows: [
              {k: "Deposit · payout", v: "Real transactions go out", status: "live"},
              {k: "Rule hashing", v: "Fixed at creation", status: "live"},
              {k: "Campaign publishing", v: "Title and rules published as attestations", status: "live"},
              {k: "X account ownership", v: "Verified by posting a code from that account", status: "live"},
              {k: "Follower-count eligibility", v: "Read from the platform directly", status: "live"},
              {k: "Reputation · category eligibility", v: "No verifiable source yet, so it cannot be judged", status: "planned"},
              {k: "Portable join · review history", v: "Kept in the browser today; it does not follow you to another device", status: "next"},
              {k: "Oracle decentralisation", v: "Splitting the verification role so one bad party cannot flip a result", status: "planned"},
              {k: "Mainnet", v: "After multisig and timelock", status: "planned"},
            ],
          },
        ],
      },
    ],
  },
];

export const docs = {
  pageTitle: "Docs — NARU",
  pageDescription:
    "How NARU works. The budget is deposited first, the payout rules are hashed on-chain, and the contract releases funds once a result is verified. Deployed on GIWA Sepolia.",
  title: "Docs",
  version: "v0.1",
  updated: "2026-08-27",
  lead: "The budget goes in first, the rules are hashed on-chain, and the contract pays out once a result is verified.",
  onThisPage: "On this page",
  copy: "Copy",
  copied: "Copied",
  explorer: "Explorer",
  backToSite: "Back to site",
  status: {live: "Live", next: "Next", planned: "Planned"},
  statusHint: "The badges say whether something runs today. What is planned is labelled as planned.",
  groups,
};

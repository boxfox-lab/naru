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
        nav: "Introduction",
        title: "A settlement layer that only releases what has been verified",
        lead: (
          <>
            The advertiser deposits the budget into the contract <B>before</B> the campaign starts. The rules
            that decide payout are hashed on-chain at the same moment and cannot be changed afterwards. When a
            result is verified, the contract executes the payout; there is no separate approval step for the
            advertiser.
          </>
        ),
        blocks: [
          {
            k: "kv",
            rows: [
              {k: "Escrow", v: "The full budget moves into the contract the moment a campaign opens"},
              {k: "Fixed rules", v: "Payout criteria are hashed at creation time"},
              {k: "Automatic credit", v: "Once the condition is met, the reward is credited without human approval. The recipient claims it whenever they like"},
              {k: "Gas", v: "Creators never send a transaction"},
              {k: "Refund", v: "The advertiser can only reclaim after the deadline plus the claim grace period"},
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
        nav: "Background",
        title: "Why performance-based deals never took hold",
        lead: (
          <>
            Performance-based deals never took hold in influencer marketing because of enforcement, not
            measurement. The conditions were measurable; what was missing was a way to
            <B> force payment to follow them</B>.
          </>
        ),
        blocks: [
          {k: "figure", name: "cycle"},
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
                A contract <B>only starts working after a dispute has happened</B>, so it does not address any
                of the three. NARU deposits the funds in advance and pays out with no separate approval once
                the condition is met.
              </>
            ),
          },
        ],
      },
      {
        id: "flow",
        nav: "Flow",
        title: "From deposit to payout",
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
          {k: "h", t: "Whose turn it is"},
          {k: "figure", name: "lanes"},
        ],
      },
    ],
  },
  {
    label: "Protocol",
    sections: [
      {
        id: "money",
        nav: "Payout calculation",
        title: "How the payout amount is computed",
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
              <>Verification path</>,
              <>Eligibility — only when the campaign has joining rules</>,
              <>Frozen or not</>,
              <>Clamp units — up to the per-creator remaining cap</>,
              <>Compute the amount</>,
              <>Clamp budget — up to the term's remaining budget</>,
              <>Write state — units claimed, spent, attestation marked used</>,
              <>Transfer</>,
            ],
          },
          {k: "h", t: "Step 2 — the verification path forks"},
          {k: "figure", name: "branch"},
          {k: "h", t: "Steps 5 and 7 — it is clamped twice"},
          {k: "figure", name: "clamp"},
          {
            k: "note",
            tone: "warn",
            t: <>Step 8 (state) runs before step 9 (transfer). That ordering blocks reentrancy, and a guard is applied on top.</>,
          },
        ],
      },
      {
        id: "creation",
        nav: "Campaign creation",
        title: "Creating a campaign",
        lead: (
          <>
            What an advertiser decides when creating a campaign, and which of those
            <B> cannot change afterwards</B>. The last step takes two signatures; the deposit lands and the
            payout criteria are fixed at that moment.
          </>
        ),
        blocks: [
          {k: "h", t: "Seven steps"},
          {
            k: "steps",
            items: [
              {t: "Goal", d: <>Pick what you want out of the campaign first. That choice pre-fills the payout items, unit prices and verification paths in the later steps.</>},
              {t: "Campaign details", d: <>Name, product, run dates, number of seats. The name and description go on-chain so creators can verify them.</>},
              {t: "Targeting", d: <>Open to everyone, or gated on eligibility rules. This is the only step where those rules can be set.</>},
              {t: "Settlement token", d: <>Which token pays out. For tokens whose price moves, the amount is locked at the moment of deposit.</>},
              {t: "Payout items", d: <>What you are buying and at what price. The sum of the item budgets is the amount you deposit.</>},
              {t: "Brief", d: <>Required lines, banned phrasing, tone, retention obligations. Both the draft review and the payout verdict run against this text.</>},
              {t: "Review and deposit", d: <>Two signatures — a token approval and the campaign creation. After the second, the full budget sits in the contract.</>},
            ],
          },
          {k: "h", t: "Fixed at the moment of deposit"},
          {
            k: "p",
            t: (
              <>
                The path for an advertiser to rewrite terms after the fact is structurally closed. The originals
                live off-chain and only the hash goes on-chain, so either party can take the original, recompute
                the hash and compare.
              </>
            ),
          },
          {
            k: "table",
            head: ["Value", "Fixed at", "Changeable after"],
            rows: [
              ["Payout rules", "When the campaign opens", "No"],
              ["Eligibility rules", "When the campaign opens", "No — there is no setter at all"],
              ["Budget", "When the campaign opens", "Increase only"],
              ["Per-item draft criteria", "When the item is added", "No"],
            ],
          },
          {k: "h", t: "The claim grace period"},
          {
            k: "p",
            t: (
              <>
                The deadline passing does not let the advertiser reclaim immediately. With a 30-day attribution
                window, results near the deadline are verified late. Without a grace period the advertiser could
                sweep the unspent budget right after the deadline, leaving
                <B>a creator who delivered but was not paid</B>. The grace period is therefore set longer than
                the attribution window (30 days or more recommended).
              </>
            ),
          },
          {k: "figure", name: "timeline"},
        ],
      },
      {
        id: "trust",
        nav: "Trust model",
        title: "Verification paths and the trust model",
        lead: (
          <>
            Bringing an off-chain fact on-chain means somebody has to look and assert it. So the question
            is not <B>whether trust can be removed</B> but <B>how far it can be reduced per item</B>.
            NARU is designed so the verification path is swappable per payout item.
          </>
        ),
        blocks: [
          {k: "h", t: "Guaranteed by the contract"},
          {
            k: "list",
            items: [
              <>A campaign cannot open without the deposit</>,
              <>Rules cannot change after creation</>,
              <>The advertiser cannot reclaim before the grace period ends</>,
              <>The same verdict cannot be spent twice</>,
            ],
          },
          {k: "h", t: "The verification path is swappable per item"},
          {
            k: "p",
            t: (
              <>
                Each payout item names a verifier. If none is named, the default path is used.
                <B> Swapping the verifier does not require redeploying the contract</B> — it is one field on
                the item.
              </>
            ),
          },
          {k: "figure", name: "slot"},
          {
            k: "note",
            tone: "info",
            t: (
              <>
                Starting with Web3 KOLs helps here. The results they produce — wallets created, deposits,
                trading volume — are mostly already on-chain. Attaching the direct on-chain read means
                <B> the oracle is no longer trusted for those items at all.</B> What is left for the oracle is
                web data (commerce orders, app installs), and that path moves to M-of-N.
              </>
            ),
          },
          {k: "h", t: "How a verdict on the default path can be checked"},
          {
            k: "kv",
            rows: [
              {k: "Rules hash", v: "Proves the rules were not changed after the fact"},
              {k: "Source hash", v: "Pins the source used for the verdict, so a third party can re-fetch it and compare"},
              {k: "Source kind", v: "Records whether it came from an official API or was scraped"},
              {k: "Revocation", v: "A verdict can be revoked if fraud surfaces later, and the revocation is itself on the record"},
            ],
          },
          {k: "h", t: "What still needs trust"},
          {
            k: "kv",
            rows: [
              {
                k: "Oracle",
                v: (
                  <>
                    For items on the default path, it judges that a condition was met. NARU operates it today.
                    The four devices above let a verdict be reproduced and checked, but they do not make the
                    verdict for you.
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
        ],
      },
    ],
  },
  {
    label: "Reference",
    sections: [
      {
        id: "contracts",
        nav: "Contract addresses",
        title: "Contracts and network",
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
        id: "items",
        nav: "Verifiable items",
        title: "Verifiable items",
        lead: <>The payout items a campaign can use, and where NARU reads each result from. Items with no verification path yet are marked as planned.</>,
        blocks: [{k: "terms"}],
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
  status: {next: "Next", planned: "Planned"},
  terms: {
    item: "Item",
    unit: "Unit",
    source: "Verified from",
    availability: "Support",
    now: "Available",
    later: "Planned",
  },
  statusHint: "Anything without a badge works today. Only what does not yet is marked.",
  /** ⚠️ Array order must match the structure arrays in `components/docs/Figures.tsx` */
  figures: {
    cycle: {
      caption: "Each box feeds the next. Fixing any one of them alone does not stop the loop.",
      nodes: [
        {t: "Nothing enforces the deal", d: "No guarantee the money arrives, and none that the post goes up"},
        {t: "Performance deals are unusable", d: "With no way to bind a condition, the only choice left is pay-first or pay-later"},
        {t: "Price is set by follower count", d: "With results unpriceable, the visible number becomes the price"},
        {t: "Follower counts get inflated", d: "Once money attaches to a number, whoever manufactures the number wins"},
      ],
      cut: "Where NARU cuts the loop — the deposit is the enforcement",
      loop: "And back to the start. Inflated numbers make results untrustworthy, and untrusted results mean nobody pays up front.",
    },
    lanes: {
      caption: "Four parties split the same six steps. There is no cell where the creator sends a transaction.",
      steps: ["Deposit", "Publish", "Join", "Review", "Observe", "Payout"],
      actors: ["Advertiser", "Creator", "Oracle", "On-chain"],
      legend: {act: "Acts in this step", involved: "Involved"},
    },
    slot: {
      caption: "One socket per payout item. Trust shrinks going down the list.",
      item: "Payout item",
      itemNote: "One priced unit — an app install, trading volume, a post",
      socket: "Verifier",
      options: [
        {
          name: "Oracle verdict",
          support: "Available",
          need: "One oracle's verdict has to be trusted — the default path today",
          level: "One party",
        },
        {
          name: "M-of-N signatures",
          support: "Planned",
          need: "M of N parties would have to collude to flip a verdict",
          level: "Several",
        },
        {
          name: "Zero-knowledge proof",
          support: "Planned",
          need: "Proves the condition was met without revealing the source",
          level: "A proof",
        },
        {
          name: "Direct on-chain read",
          support: "Planned",
          need: "The contract reads the chain itself — nothing is left to trust",
          level: "None",
        },
      ],
    },
    branch: {
      caption: "Of the nine checks, this is the only one that forks.",
      input: "Payout request",
      paths: [
        {
          when: "If a verifier is named",
          t: "That verifier decides",
          d: "Handed off to whatever path the item names, such as a direct on-chain read",
        },
        {
          when: "If none is named",
          t: "The attestation is checked",
          d: "The default path. The contract clears nine checks before it lets anything through",
        },
      ],
      merge: "From here the two paths are identical — eligibility, frozen state, unit clamp, amount, budget clamp, state write, transfer.",
    },
    timeline: {
      caption: "Payouts keep running past the deadline. What the deadline stops is counting new results; refunds open later still.",
      phases: [
        {t: "Campaign running", when: "start → deadline"},
        {t: "Claim grace", when: "deadline → grace ends"},
        {t: "Closed", when: "after the grace period"},
      ],
      rows: ["Results count", "Payout", "Advertiser refund"],
      window: "A conversion just before the deadline is judged this far out. The grace period is set longer than that.",
    },
    clamp: {
      caption: "The one-line formula hides the second clamp. After the multiplication it is cut again by the term's budget.",
      gates: [
        {
          step: "Check 5 — clamp the units",
          inputs: ["Verified units", "Cap left for this creator"],
          out: "Units paid",
          note: "Verify more than the cap and only what is left goes through",
        },
        {
          step: "Check 7 — clamp the amount",
          inputs: ["Units paid × unit price", "Budget left on the term"],
          out: "Amount transferred",
          note: "Once the budget runs dry, less goes out than the formula computed",
        },
      ],
    },
  },
  groups,
};

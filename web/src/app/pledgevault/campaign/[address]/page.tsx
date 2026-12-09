"use client";

import { addressUrl, erc20Abi, TUSD8_ADDRESS, txUrl, getLogsChunked } from "@aevum-kit/aevum";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { getAbiItem, isAddress, type Address, type Hash } from "viem";
import { useConfig } from "wagmi";
import { getPublicClient, readContract, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { coverStyle, ProgressBar, StatusBadge, useCampaignMeta } from "@/components/pledgevault/parts";
import { useVault, type CampaignStatus } from "@/components/pledgevault/useVault";
import { useNetwork } from "@/lib/network";
import { pledgeVaultAbi } from "@/lib/pledgevault/abi";
import { configuredVaults, formatDeadline, formatToken, parseTokenAmount, shortAddress, timeLeft } from "@/lib/pledgevault/config";
import { explainVault } from "@/lib/pledgevault/errors";

type Phase = "idle" | "approving" | "sending" | "confirming" | "done" | "error";

interface Supporter {
  address: Address;
  pledged: bigint;
  refunded: boolean;
}

const STATUS_TEXT: Record<CampaignStatus, string> = {
  active: "Open for contributions until the deadline. If the target is reached by then, the creator can claim the funds after it. If not, supporters can refund.",
  funded: "Target reached. Contributions stay open until the deadline and the creator can claim after it. Refunds are not available for this campaign.",
  successful: "Target reached. Contributions are closed and the creator can claim the funds. Refunds are not available for this campaign.",
  failed: "The target wasn't reached by the deadline. Contributions are closed and each supporter can refund their own contribution.",
  withdrawn: "The creator has claimed the funds. This campaign is complete.",
};

const QUICK_AMOUNTS = ["10", "50", "100"];

export default function CampaignPage() {
  const params = useParams<{ address: string }>();
  const raw = params?.address;
  if (!raw || !isAddress(raw)) {
    return (
      <main className="shell">
        <div className="pv-empty" role="alert">
          <h2>That campaign address isn&apos;t valid</h2>
          <p>Campaign addresses start with 0x and are 42 characters long.</p>
          <Link className="btn secondary" href="/pledgevault">
            Back to Explore
          </Link>
        </div>
      </main>
    );
  }
  return <CampaignView vault={raw as Address} />;
}

function CampaignView({ vault }: { vault: Address }) {
  const { net } = useNetwork();
  const config = useConfig();
  const v = useVault(vault);
  const meta = useCampaignMeta(vault);

  // contribute form + transaction state
  const [amountInput, setAmountInput] = useState("");
  const [cPhase, setCPhase] = useState<Phase>("idle");
  const [cError, setCError] = useState<string | null>(null);
  const [approveHash, setApproveHash] = useState<Hash | null>(null);
  const [cHash, setCHash] = useState<Hash | null>(null);
  const [cBlock, setCBlock] = useState<bigint | null>(null);
  const [cDoneAmount, setCDoneAmount] = useState<string | null>(null);

  // refund transaction state
  const [rPhase, setRPhase] = useState<Phase>("idle");
  const [rError, setRError] = useState<string | null>(null);
  const [rHash, setRHash] = useState<Hash | null>(null);
  const [rBlock, setRBlock] = useState<bigint | null>(null);
  const [rDoneAmount, setRDoneAmount] = useState<string | null>(null);

  // Supporters, rebuilt from events (the contract has no list function, only contributions(address)).
  const supporters = useQuery({
    queryKey: ["pv-supporters", v.chainId, vault, v.totalRaised?.toString() ?? "", v.myContribution.toString()],
    enabled: v.loaded,
    retry: false,
    queryFn: async (): Promise<Supporter[]> => {
      const client = getPublicClient(config, { chainId: v.chainId });
      if (!client) throw new Error("No RPC client available.");

const fromBlock = net.deployBlock ?? 5_235_351n;
const toBlock = await client.getBlockNumber();

const [contributed, refunded] = await Promise.all([
  getLogsChunked(client, {
    address: vault,
    event: getAbiItem({ abi: pledgeVaultAbi, name: "Contributed" }),
    fromBlock,
    toBlock,
  }),
  getLogsChunked(client, {
    address: vault,
    event: getAbiItem({ abi: pledgeVaultAbi, name: "Refunded" }),
    fromBlock,
    toBlock,
  }),
]);

      const map = new Map<string, Supporter>();
      for (const log of contributed) {
        const who = log.args.contributor;
        const amt = log.args.amount;
        if (!who || amt === undefined) continue;
        const key = who.toLowerCase();
        const cur = map.get(key) ?? { address: who, pledged: 0n, refunded: false };
        cur.pledged += amt;
        map.set(key, cur);
      }
      for (const log of refunded) {
        const who = log.args.contributor;
        if (!who) continue;
        const cur = map.get(who.toLowerCase());
        if (cur) cur.refunded = true;
      }
      return [...map.values()].sort((a, b) => (a.pledged > b.pledged ? -1 : a.pledged < b.pledged ? 1 : 0));
    },
  });

  /* ------------------------------ loading / missing ------------------------------ */
  if (v.isLoading || (!v.loaded && !v.notFound)) {
    return (
      <main className="shell">
        <p className="pv-muted" role="status">Loading campaign…</p>
      </main>
    );
  }

  const { target, deadline, totalRaised, creator, token } = v;
  if (v.notFound || target === undefined || deadline === undefined || totalRaised === undefined || !creator) {
    return (
      <main className="shell">
        <div className="pv-empty" role="alert">
          <h2>Couldn&apos;t read this campaign</h2>
          <p>
            No PledgeVault answered at <span className="mono">{shortAddress(vault)}</span> on {net.chain.name}. Check the address and that the app is on the same network the
            campaign was deployed to.
          </p>
          <Link className="btn secondary" href="/pledgevault">
            Back to Explore
          </Link>
        </div>
      </main>
    );
  }

  /* ------------------------------ derived values ------------------------------ */
  const status = v.status;
  const decimals = v.decimals;
  const symbol = v.symbol;
  const explorer = net.hasExplorer;

  const notListed = !configuredVaults.some((a) => a.toLowerCase() === vault.toLowerCase());
  const wrongToken = net.key !== "local" && token !== undefined && token.toLowerCase() !== TUSD8_ADDRESS.toLowerCase();

  const typed = amountInput.trim();
  const parsed = typed === "" ? undefined : parseTokenAmount(typed, decimals);
  let amountError: string | undefined;
  if (parsed === null) amountError = `Enter a number with at most ${decimals} decimal places.`;
  else if (parsed === 0n) amountError = "The amount must be more than zero.";
  else if (typeof parsed === "bigint" && v.balance !== undefined && parsed > v.balance) amountError = `That is more than your balance (${formatToken(v.balance, decimals)} ${symbol}).`;
  const amount = typeof parsed === "bigint" && !amountError ? parsed : undefined;
  const needsApproval = amount !== undefined && v.allowance !== undefined && v.allowance < amount;

  const cBusy = cPhase === "approving" || cPhase === "sending" || cPhase === "confirming";
  const rBusy = rPhase === "sending" || rPhase === "confirming";
  const contributionsOpen = !v.ended && status !== "withdrawn";

  const txLink = (h: Hash) =>
    explorer ? (
      <a href={txUrl(h)} target="_blank" rel="noreferrer">
        {shortAddress(h)}
      </a>
    ) : (
      <span className="mono">{shortAddress(h)}</span>
    );

  /* ------------------------------ actions ------------------------------ */
  async function onContribute() {
    setCError(null);
    setCHash(null);
    setApproveHash(null);
    setCBlock(null);
    setCDoneAmount(null);
    if (!v.account || !token || amount === undefined) return;
    try {
      // 1. Approve exactly this amount if the current allowance is lower. Never unlimited.
      const allowance = await readContract(config, { address: token, abi: erc20Abi, functionName: "allowance", args: [v.account, vault], chainId: v.chainId });
      if (allowance < amount) {
        setCPhase("approving");
        const ah = await writeContract(config, { address: token, abi: erc20Abi, functionName: "approve", args: [vault, amount], chainId: v.chainId });
        setApproveHash(ah);
        const ar = await waitForTransactionReceipt(config, { hash: ah, chainId: v.chainId });
        if (ar.status !== "success") throw new Error("The approval transaction reverted on chain. Nothing was contributed.");
      }

      // 2. Contribute. Simulate first so a revert shows its reason before the wallet asks for gas.
      setCPhase("sending");
      const { request } = await simulateContract(config, {
        account: v.account,
        address: vault,
        abi: pledgeVaultAbi,
        functionName: "contribute",
        args: [amount],
        chainId: v.chainId,
      });
      const hash = await writeContract(config, request);
      setCHash(hash);
      setCPhase("confirming");
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: v.chainId });
      if (receipt.status !== "success") throw new Error("The contribution reverted on chain. Nothing was contributed.");

      setCBlock(receipt.blockNumber);
      setCDoneAmount(typed);
      setAmountInput("");
      setCPhase("done");
      await v.refetch();
      void supporters.refetch();
    } catch (e) {
      setCError(explainVault(e));
      setCPhase("error");
    }
  }

  async function onRefund() {
    setRError(null);
    setRHash(null);
    setRBlock(null);
    setRDoneAmount(null);
    if (!v.account) return;
    const refundAmount = v.myContribution;
    try {
      setRPhase("sending");
      const { request } = await simulateContract(config, {
        account: v.account,
        address: vault,
        abi: pledgeVaultAbi,
        functionName: "refund",
        chainId: v.chainId,
      });
      const hash = await writeContract(config, request);
      setRHash(hash);
      setRPhase("confirming");
      const receipt = await waitForTransactionReceipt(config, { hash, chainId: v.chainId });
      if (receipt.status !== "success") throw new Error("The refund reverted on chain. Nothing was returned.");
      setRBlock(receipt.blockNumber);
      setRDoneAmount(formatToken(refundAmount, decimals));
      setRPhase("done");
      await v.refetch();
      void supporters.refetch();
    } catch (e) {
      setRError(explainVault(e));
      setRPhase("error");
    }
  }

  const contributeLabel = (() => {
    if (cPhase === "approving") return "Approve in your wallet…";
    if (cPhase === "sending") return "Confirm contribution in your wallet…";
    if (cPhase === "confirming") return "Waiting for confirmation…";
    if (!v.onChain) return "Switch network to contribute";
    return amount !== undefined ? `Contribute ${typed} ${symbol}` : "Contribute";
  })();

  /* ------------------------------ render ------------------------------ */
  return (
    <main className="shell">
      <p>
        <Link href="/pledgevault">← All campaigns</Link>
      </p>

      <div className="pv-detail">
        {/* ------------------------- left: information ------------------------- */}
        <div className="stack">
          <div className="pv-detail-cover" style={coverStyle(meta.image)} />

          <section className="card stack">
            <div className="pv-title-row">
              <span className="pv-category">{meta.category}</span>
              <StatusBadge status={status} />
            </div>
            <h1 style={{ fontSize: "clamp(26px, 4vw, 36px)" }}>{meta.title}</h1>
            <p className="pv-muted" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {meta.description}
            </p>

            <div className="pv-big-number">
              {formatToken(totalRaised, decimals)}
              <small>
                {symbol} raised of {formatToken(target, decimals)}
              </small>
            </div>
            <ProgressBar raised={totalRaised} target={target} decimals={decimals} symbol={symbol} status={status} />

            {status && <p className="pv-fine">{STATUS_TEXT[status]}</p>}

            <div className="pv-stat-grid">
              <div className="pv-stat">
                <span className="pv-stat-label">Deadline</span>
                <span className="pv-stat-value">{formatDeadline(deadline)}</span>
              </div>
              <div className="pv-stat">
                <span className="pv-stat-label">Time left</span>
                <span className="pv-stat-value">{timeLeft(deadline)}</span>
              </div>
              <div className="pv-stat">
                <span className="pv-stat-label">Creator</span>
                <span className="pv-stat-value mono">
                  {explorer ? (
                    <a href={addressUrl(creator)} target="_blank" rel="noreferrer">
                      {shortAddress(creator)}
                    </a>
                  ) : (
                    shortAddress(creator)
                  )}
                  {v.isCreator ? " (you)" : ""}
                </span>
              </div>
              {v.isConnected && (
                <div className="pv-stat">
                  <span className="pv-stat-label">Your contribution</span>
                  <span className="pv-stat-value">
                    {formatToken(v.myContribution, decimals)} {symbol}
                  </span>
                </div>
              )}
            </div>

            <dl className="kv" style={{ fontSize: 13 }}>
              <dt>Contract</dt>
              <dd>
                {explorer ? (
                  <a href={addressUrl(vault)} target="_blank" rel="noreferrer">
                    {vault}
                  </a>
                ) : (
                  vault
                )}
              </dd>
              <dt>Token</dt>
              <dd>{token ?? "—"}</dd>
              <dt>Network</dt>
              <dd>
                {net.chain.name} ({net.chain.id})
              </dd>
            </dl>
          </section>

          <section className="card stack" aria-label="Supporters">
            <div className="pv-section-head">
              <h2>Supporters</h2>
              {supporters.data && <span className="pv-muted">{supporters.data.length} total</span>}
            </div>
            {supporters.isLoading && <p className="pv-muted">Loading supporters…</p>}
            {supporters.isError && (
              <div className="pv-notice warn" role="status">
                <strong>Supporter list unavailable</strong>
                <span>
                  The network didn&apos;t return the event history. Your own contribution above is read straight from the contract and is always accurate.
                </span>
              </div>
            )}
            {supporters.data && supporters.data.length === 0 && <p className="pv-muted">No contributions yet. Be the first to back this campaign.</p>}
            {supporters.data && supporters.data.length > 0 && (
              <div>
                {supporters.data.slice(0, 20).map((s, i) => {
                  const me = v.account && s.address.toLowerCase() === v.account.toLowerCase();
                  return (
                    <div
                      key={s.address}
                      style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderTop: i === 0 ? "none" : "1px solid var(--line)", fontSize: 14 }}
                    >
                      <span className="mono">
                        {explorer ? (
                          <a href={addressUrl(s.address)} target="_blank" rel="noreferrer">
                            {shortAddress(s.address)}
                          </a>
                        ) : (
                          shortAddress(s.address)
                        )}
                        {me ? " (you)" : ""}
                      </span>
                      <span className="num">
                        {formatToken(s.pledged, decimals)} {symbol}
                        {s.refunded ? <span className="pv-muted"> · refunded</span> : null}
                      </span>
                    </div>
                  );
                })}
                {supporters.data.length > 20 && <p className="pv-fine">Showing the 20 largest supporters.</p>}
              </div>
            )}
            <p className="pv-fine">Built from the contract&apos;s Contributed and Refunded events. The contract itself only stores each address&apos;s balance.</p>
          </section>
        </div>

        {/* ------------------------- right: actions ------------------------- */}
        <div className="stack">
          {notListed && (
            <div className="pv-notice warn" role="status">
              <strong>Not a configured campaign</strong>
              <span>This address isn&apos;t listed in NEXT_PUBLIC_PLEDGEVAULT_ADDRESS. Only contribute if you trust the creator and the link you followed.</span>
            </div>
          )}
          {wrongToken && (
            <div className="pv-notice bad" role="alert">
              <strong>Unexpected token</strong>
              <span>This campaign doesn&apos;t use tUSD8, so contributing is disabled here.</span>
            </div>
          )}

          {/* ---- contribute ---- */}
          <section className="card stack" aria-label="Contribute">
            <h2>Contribute</h2>

            {!contributionsOpen ? (
              <div className="pv-notice">
                <strong>Contributions are closed</strong>
                <span>{status === "withdrawn" ? "The creator has claimed the funds." : "The deadline has passed."}</span>
              </div>
            ) : (
              <>
                <div className="pv-field">
                  <label className="pv-label" htmlFor="pv-amount">
                    Amount
                  </label>
                  <div className="pv-input-wrap">
                    <input
                      id="pv-amount"
                      className="pv-input"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={amountInput}
                      disabled={cBusy}
                      aria-invalid={Boolean(typed && amountError)}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        if (cPhase === "done" || cPhase === "error") setCPhase("idle");
                      }}
                    />
                    <span className="pv-suffix">{symbol}</span>
                  </div>
                  {typed && amountError && <span className="pv-field-error">{amountError}</span>}
                  <div className="pv-actions">
                    {QUICK_AMOUNTS.map((q) => (
                      <button key={q} type="button" className="btn ghost small" disabled={cBusy} onClick={() => setAmountInput(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                  {v.isConnected && (
                    <span className="pv-hint">Your balance: {v.balance !== undefined ? `${formatToken(v.balance, decimals)} ${symbol}` : "—"}</span>
                  )}
                </div>

                {amount !== undefined && !cBusy && (
                  <p className="pv-hint">
                    {needsApproval
                      ? `You'll confirm two wallet prompts: an approval for exactly ${typed} ${symbol}, then the contribution.`
                      : "You'll confirm one wallet prompt: the contribution."}
                  </p>
                )}

                {cPhase === "approving" && (
                  <div className="pv-notice info" role="status">
                    <strong>Step 1 of 2: approving {symbol}</strong>
                    <span>{approveHash ? <>Waiting for confirmation: {txLink(approveHash)}</> : "Confirm the approval in your wallet."}</span>
                  </div>
                )}
                {(cPhase === "sending" || cPhase === "confirming") && (
                  <div className="pv-notice info" role="status">
                    <strong>{cPhase === "sending" ? "Confirm the contribution in your wallet" : "Contribution sent, waiting for confirmation"}</strong>
                    <span>{cHash ? <>{txLink(cHash)}. Nothing counts until it confirms.</> : "Nothing is sent until you confirm."}</span>
                  </div>
                )}
                {cPhase === "done" && cHash && (
                  <div className="pv-notice good" role="status">
                    <strong>
                      Contributed {cDoneAmount} {symbol}
                      {cBlock !== null ? ` · confirmed in block ${cBlock.toLocaleString("en-US")}` : ""}
                    </strong>
                    <span>Transaction {txLink(cHash)}</span>
                  </div>
                )}
                {cError && (
                  <div className="pv-notice bad" role="alert">
                    <strong>Contribution didn&apos;t go through</strong>
                    <span>{cError}</span>
                  </div>
                )}

                {!v.isConnected ? (
                  <ConnectButton />
                ) : (
                  <button type="button" className="btn big block" disabled={!v.onChain || cBusy || amount === undefined || wrongToken} onClick={() => void onContribute()}>
                    {contributeLabel}
                  </button>
                )}
                <p className="fine">
                  Contributions are held by the contract. If the target isn&apos;t reached by the deadline you can refund them. Approvals are for the exact amount, never unlimited.
                </p>
              </>
            )}
          </section>

          {/* ---- creator note ---- */}
          {v.isCreator && (status === "funded" || status === "successful") && (
            <div className="pv-notice info" role="status">
              <strong>You created this campaign</strong>
              <span>
                {status === "successful" ? "The target was reached and the deadline has passed, so you can claim the funds." : "The target is reached. You can claim after the deadline."}{" "}
                <Link href="/pledgevault/dashboard">Go to your dashboard</Link>
              </span>
            </div>
          )}

          {/* ---- refunds ---- */}
          {status === "failed" && (
            <section className="card stack" aria-label="Refund">
              <h2>Refund</h2>
              {!v.isConnected ? (
                <>
                  <p className="pv-muted">This campaign missed its target. Connect the wallet you contributed with to see your refund.</p>
                  <ConnectButton />
                </>
              ) : v.myContribution === 0n && rPhase !== "done" ? (
                <div className="pv-notice">
                  <strong>Nothing to refund</strong>
                  <span>This wallet has no recorded contribution in this campaign.</span>
                </div>
              ) : (
                <>
                  {rPhase !== "done" && (
                    <p className="pv-muted">
                      The target wasn&apos;t reached, so you can take back your{" "}
                      <strong>
                        {formatToken(v.myContribution, decimals)} {symbol}
                      </strong>
                      . A refund can only be claimed once.
                    </p>
                  )}
                  {(rPhase === "sending" || rPhase === "confirming") && (
                    <div className="pv-notice info" role="status">
                      <strong>{rPhase === "sending" ? "Confirm the refund in your wallet" : "Refund sent, waiting for confirmation"}</strong>
                      <span>{rHash ? <>{txLink(rHash)}. Nothing is returned until it confirms.</> : "Nothing is sent until you confirm."}</span>
                    </div>
                  )}
                  {rPhase === "done" && rHash && (
                    <div className="pv-notice good" role="status">
                      <strong>
                        Refunded {rDoneAmount} {symbol}
                        {rBlock !== null ? ` · confirmed in block ${rBlock.toLocaleString("en-US")}` : ""}
                      </strong>
                      <span>Transaction {txLink(rHash)}</span>
                    </div>
                  )}
                  {rError && (
                    <div className="pv-notice bad" role="alert">
                      <strong>Refund didn&apos;t go through</strong>
                      <span>{rError}</span>
                    </div>
                  )}
                  {rPhase !== "done" && (
                    <button type="button" className="btn big block" disabled={!v.onChain || rBusy || v.myContribution === 0n} onClick={() => void onRefund()}>
                      {!v.onChain ? "Switch network to refund" : rBusy ? "Working…" : `Refund ${formatToken(v.myContribution, decimals)} ${symbol}`}
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {(status === "successful" || status === "withdrawn") && v.myContribution > 0n && (
            <div className="pv-notice info" role="status">
              <strong>Thank you for backing this campaign</strong>
              <span>
                It reached its target, so contributions go to the creator and refunds are not available. You contributed {formatToken(v.myContribution, decimals)} {symbol}.
              </span>
            </div>
          )}
          {status === "funded" && v.myContribution > 0n && (
            <div className="pv-notice info" role="status">
              <strong>Target reached</strong>
              <span>
                You contributed {formatToken(v.myContribution, decimals)} {symbol}. Since the target is met, refunds are not available.
              </span>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
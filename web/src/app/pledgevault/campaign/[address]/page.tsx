"use client";

import { addressUrl, erc20Abi, TUSD8_ADDRESS, txUrl, getLogsChunked } from "@aevum-kit/aevum";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getAbiItem, isAddress, type Address, type Hash } from "viem";
import { useConfig } from "wagmi";
import { getPublicClient, readContract, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { CountAmount } from "@/components/pledgevault/motion";
import { Cover, ProgressBar, StatusBadge, useCampaignMeta } from "@/components/pledgevault/parts";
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
      <main className="pv-page pv-wrap">
        <div className="pv-empty" role="alert">
          <h2>That campaign address isn&apos;t valid</h2>
          <p>Campaign addresses start with 0x and are 42 characters long.</p>
          <Link className="pv-button ghost" href="/pledgevault">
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
      <main className="pv-page pv-wrap" aria-busy="true">
        <p className="pv-muted" role="status">Loading campaign…</p>
        <div className="pv-detail">
          <div className="pv-skel pv-area-cover" />
          <div className="pv-skel pv-area-side" />
        </div>
      </main>
    );
  }

  const { target, deadline, totalRaised, creator, token } = v;
  if (v.notFound || target === undefined || deadline === undefined || totalRaised === undefined || !creator) {
    return (
      <main className="pv-page pv-wrap">
        <div className="pv-empty" role="alert">
          <h2>Couldn&apos;t read this campaign</h2>
          <p>
            No PledgeVault answered at <span className="mono">{shortAddress(vault)}</span> on {net.chain.name}. Check the address and that the app is on the same network the
            campaign was deployed to.
          </p>
          <Link className="pv-button ghost" href="/pledgevault">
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
  const timeline = [
    {
      title: "Pledging",
      text: `Supporters contribute ${symbol} until ${formatDeadline(deadline)}.`,
      state: v.ended ? "done" : "now",
    },
    {
      title: "Deadline",
      text: `The contract compares the amount pledged with the ${formatToken(target, decimals)} ${symbol} target.`,
      state: v.ended ? "done" : "next",
    },
    status === "failed"
      ? { title: "Refunds open", text: "Each supporter can take back their own pledge. It is not automatic.", state: "now" }
      : status === "successful" || status === "withdrawn"
        ? { title: status === "withdrawn" ? "Funds claimed" : "Claim open", text: "The target was met, so the funds go to the creator.", state: status === "withdrawn" ? "done" : "now" }
        : { title: "Claim or refund", text: "Target met: the creator can claim. Target missed: supporters can refund.", state: "next" },
  ];

  return (
    <main className="pv-page pv-wrap">
      <Link href="/pledgevault#campaigns" className="pv-link">
        ← All campaigns
      </Link>

      <header className="pv-detail-head">
        <div className="pv-title-row">
          <span className="pv-category">{meta.category}</span>
          <StatusBadge status={status} />
        </div>
        <h1>{meta.title}</h1>
        <p className="pv-creator">
          Created by{" "}
          {explorer ? (
            <a className="mono" href={addressUrl(creator)} target="_blank" rel="noreferrer">
              {shortAddress(creator)}
            </a>
          ) : (
            <span className="mono">{shortAddress(creator)}</span>
          )}
          {v.isCreator ? " (you)" : ""}
        </p>
      </header>

      <div className="pv-detail">
        <Cover vault={vault} image={meta.image} className="pv-detail-cover pv-area-cover" />

        {/* ------------------------- funding and actions ------------------------- */}
        <div className="pv-side pv-area-side">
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

          <section className="pv-panel pv-funding" aria-label="Funding">
            <div className="pv-big-number">
              <CountAmount amount={totalRaised} decimals={decimals} /> <small>{symbol} pledged</small>
            </div>
            <ProgressBar raised={totalRaised} target={target} decimals={decimals} symbol={symbol} status={status} />
            <dl className="pv-stat-grid">
              <div className="pv-stat">
                <dt>Deadline</dt>
                <dd>{formatDeadline(deadline)}</dd>
              </div>
              <div className="pv-stat">
                <dt>Time left</dt>
                <dd>{timeLeft(deadline)}</dd>
              </div>
              {v.isConnected && (
                <div className="pv-stat">
                  <dt>Your contribution</dt>
                  <dd>
                    {formatToken(v.myContribution, decimals)} {symbol}
                  </dd>
                </div>
              )}
            </dl>
            {status && <p className="pv-fine">{STATUS_TEXT[status]}</p>}
          </section>

          <section className="pv-panel pv-dark" id="contribute" aria-label="Contribute">
            <h2>Back this campaign</h2>
            <WalletStatus connected={v.isConnected} onChain={v.onChain} account={v.account} />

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
                      <button key={q} type="button" className="pv-pill" disabled={cBusy} onClick={() => setAmountInput(q)}>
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
                  <div className="pv-connect">
                    <ConnectButton label="Connect wallet to contribute" />
                  </div>
                ) : (
                  <button type="button" className="pv-button block" disabled={!v.onChain || cBusy || amount === undefined || wrongToken} onClick={() => void onContribute()}>
                    {contributeLabel}
                  </button>
                )}
                <p className="pv-fine">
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
            <section className="pv-panel" aria-label="Refund">
              <h2>Refund</h2>
              {!v.isConnected ? (
                <>
                  <p className="pv-muted">This campaign missed its target. Connect the wallet you contributed with to see your refund.</p>
                  <div className="pv-connect">
                    <ConnectButton />
                  </div>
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
                    <button type="button" className="pv-button block" disabled={!v.onChain || rBusy || v.myContribution === 0n} onClick={() => void onRefund()}>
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

        {/* ------------------------- information ------------------------- */}
        <div className="pv-info pv-area-info">
          <section>
            <h2>
              About this <em>campaign</em>
            </h2>
            <p className="pv-story">{meta.description}</p>
          </section>

          <section>
            <h2>
              What happens to <em>pledges</em>
            </h2>
            <ol className="pv-timeline">
              {timeline.map((t) => (
                <li key={t.title} className={t.state} aria-current={t.state === "now" ? "step" : undefined}>
                  <strong>{t.title}</strong>
                  <span>{t.text}</span>
                </li>
              ))}
            </ol>
            <div className="pv-either">
              <div className="met">
                <strong>If the goal is met</strong>
                <span>The creator can claim all pledges after the deadline. There are no refunds.</span>
              </div>
              <div className="missed">
                <strong>If the goal is missed</strong>
                <span>The creator gets nothing. You send a refund transaction to take back your pledge.</span>
              </div>
            </div>
          </section>

          <section aria-label="Supporters">
            <div className="pv-section-heading">
              <h2>Supporters</h2>
              {supporters.data && <span className="pv-chip">{supporters.data.length} total</span>}
            </div>
            {supporters.isLoading && (
              <p className="pv-muted" role="status">
                Loading supporters…
              </p>
            )}
            {supporters.isError && (
              <div className="pv-notice warn" role="status">
                <strong>Supporter list unavailable</strong>
                <span>The network didn&apos;t return the event history. Your own contribution is read straight from the contract and is always accurate.</span>
                <button type="button" className="pv-pill" onClick={() => void supporters.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {supporters.data && supporters.data.length === 0 && <p className="pv-muted">No contributions yet. Be the first to back this campaign.</p>}
            {supporters.data && supporters.data.length > 0 && (
              <ul className="pv-supporters">
                {supporters.data.slice(0, 20).map((s) => {
                  const me = v.account && s.address.toLowerCase() === v.account.toLowerCase();
                  return (
                    <li key={s.address}>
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
                        <strong>
                          {formatToken(s.pledged, decimals)} {symbol}
                        </strong>
                        {s.refunded ? <span className="pv-muted"> · refunded</span> : null}
                      </span>
                      {/* Share of all pledges, from the same event data and the contract total. */}
                      <i className="pv-share" aria-hidden="true">
                        <i style={{ width: `${totalRaised > 0n ? Math.min(100, Number((s.pledged * 100n) / totalRaised)) : 0}%` }} />
                      </i>
                    </li>
                  );
                })}
              </ul>
            )}
            {supporters.data && supporters.data.length > 20 && <p className="pv-fine">Showing the 20 largest supporters.</p>}
            <p className="pv-fine">Built from the contract&apos;s Contributed and Refunded events.</p>
          </section>

          <details className="pv-q" open>
            <summary>Contract and token</summary>
            <dl className="pv-kv">
              <dt>Campaign contract</dt>
              <dd>
                {explorer ? (
                  <a href={addressUrl(vault)} target="_blank" rel="noreferrer">
                    {vault}
                  </a>
                ) : (
                  vault
                )}
              </dd>
              <dt>Token ({symbol})</dt>
              <dd>{token ?? "—"}</dd>
              <dt>Network</dt>
              <dd>
                {net.chain.name} ({net.chain.id})
              </dd>
            </dl>
          </details>
        </div>
      </div>

      {contributionsOpen && <PledgeBar />}
    </main>
  );
}

/** Wallet and network state, shown right where the money is entered. */
function WalletStatus({ connected, onChain, account }: { connected: boolean; onChain: boolean; account?: Address }) {
  const { net, select } = useNetwork();
  return (
    <div className="pv-wallet" role="status">
      <i className={`pv-dot ${onChain ? "good" : connected ? "bad" : ""}`} />
      <span>
        {!connected ? (
          <>Wallet not connected · {net.chain.name}</>
        ) : onChain ? (
          <>
            {account ? shortAddress(account) : "Connected"} on {net.chain.name}
          </>
        ) : (
          <>Your wallet is on another network</>
        )}
      </span>
      {connected && !onChain && (
        <button type="button" className="pv-pill" onClick={() => select(net.key)}>
          Switch
        </button>
      )}
    </div>
  );
}

/** Phone-only shortcut to the contribution form, hidden while the form is on screen. */
function PledgeBar() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const form = document.getElementById("contribute");
    if (!form || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => setHidden(Boolean(entries[0]?.isIntersecting)));
    io.observe(form);
    return () => io.disconnect();
  }, []);
  if (hidden) return null;
  return (
    <div className="pv-pledge-bar">
      <button type="button" className="pv-button block" onClick={() => document.getElementById("contribute")?.scrollIntoView({ block: "start" })}>
        Back this campaign
      </button>
    </div>
  );
}

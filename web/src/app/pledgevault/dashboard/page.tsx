"use client";

import { useState } from "react";
import Link from "next/link";
import type { Address, Hash } from "viem";
import { useAccount, useConfig, useReadContracts } from "wagmi";
import {
  simulateContract,
  writeContract,
  waitForTransactionReceipt,
} from "wagmi/actions";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { addressUrl, txUrl } from "@aevum-kit/aevum";

import { useNetwork } from "@/lib/network";
import { pledgeVaultAbi } from "@/lib/pledgevault/abi";
import { configuredVaults, formatDeadline, formatToken, shortAddress, timeLeft } from "@/lib/pledgevault/config";
import { explainVault } from "@/lib/pledgevault/errors";
import { Cover, ProgressBar, StatusBadge, useCampaignMeta } from "@/components/pledgevault/parts";
import { CountAmount, Reveal } from "@/components/pledgevault/motion";
import { useVault } from "@/components/pledgevault/useVault";

function CreatorCampaignCard({ vault }: { vault: Address }) {
  const config = useConfig();
  const { net } = useNetwork();
  const campaign = useVault(vault);
  const meta = useCampaignMeta(vault);

  const [claiming, setClaiming] = useState(false);
  const [message, setMessage] = useState("");
  const [txHash, setTxHash] = useState<Hash | undefined>();

  async function handleClaim() {
    if (!campaign.account || !campaign.canClaim || claiming) return;

    setClaiming(true);
    setMessage("");
    setTxHash(undefined);

    try {
      const { request } = await simulateContract(config, {
        account: campaign.account,
        address: vault,
        abi: pledgeVaultAbi,
        functionName: "claimFunds",
        chainId: campaign.chainId,
      });

      const hash = await writeContract(config, request);
      setTxHash(hash);

      const receipt = await waitForTransactionReceipt(config, {
        hash,
        chainId: campaign.chainId,
      });

      if (receipt.status !== "success") {
        throw new Error("The claim transaction was not successful.");
      }

      await campaign.refetch();
      setMessage("Funds successfully claimed!");
    } catch (error) {
      setMessage(explainVault(error));
    } finally {
      setClaiming(false);
    }
  }

  if (campaign.isLoading || (!campaign.loaded && !campaign.notFound)) {
    return <div className="pv-row pv-skel" aria-busy="true" aria-label="Loading campaign" />;
  }

  if (campaign.notFound || !campaign.loaded) {
    return (
      <div className="pv-empty">
        <h3>Campaign unavailable</h3>
        <p>
          Could not read the PledgeVault contract {shortAddress(vault)} on {net.chain.name}. Check the contract address and selected network.
        </p>
      </div>
    );
  }

  if (!campaign.isCreator) return null;

  const contractLabel = shortAddress(vault);
  return (
    <article className="pv-row">
      <Cover vault={vault} image={meta.image} className="pv-row-cover" />

      <div className="pv-row-main">
        <div className="pv-title-row">
          <StatusBadge status={campaign.status} />
          <span className="pv-category">{meta.category}</span>
        </div>
        <h3>{meta.title}</h3>
        <ProgressBar raised={campaign.totalRaised!} target={campaign.target!} decimals={campaign.decimals} symbol={campaign.symbol} status={campaign.status} />
        <dl className="pv-row-facts">
          <div>
            <dt>{campaign.ended ? "Ended" : "Closes"}</dt>
            <dd>{formatDeadline(campaign.deadline!)}</dd>
          </div>
          <div>
            <dt>Time left</dt>
            <dd>{timeLeft(campaign.deadline!)}</dd>
          </div>
          <div>
            <dt>Contract</dt>
            <dd className="mono">
              {net.hasExplorer ? (
                <a href={addressUrl(vault)} target="_blank" rel="noreferrer">
                  {contractLabel}
                </a>
              ) : (
                contractLabel
              )}
            </dd>
          </div>
        </dl>
      </div>

      <div className={`pv-row-action ${campaign.status}`}>
        {campaign.status === "successful" && (
          <>
            <strong>Funds are ready to claim</strong>
            <span>Your goal was met and the deadline has passed.</span>
            <button type="button" className="pv-button block" onClick={handleClaim} disabled={!campaign.canClaim || claiming}>
              {claiming && <span className="pv-spin" aria-hidden="true" />}
              {claiming ? "Claiming funds…" : "Claim campaign funds"}
            </button>
          </>
        )}
        {campaign.status === "active" && (
          <>
            <strong>Collecting pledges</strong>
            <span>
              {formatToken(campaign.target! - campaign.totalRaised!, campaign.decimals)} {campaign.symbol} to go before the deadline.
            </span>
          </>
        )}
        {campaign.status === "funded" && (
          <>
            <strong>Goal reached</strong>
            <span>You can claim the funds after the deadline.</span>
          </>
        )}
        {campaign.status === "withdrawn" && (
          <>
            <strong>Funds claimed</strong>
            <span>This campaign is complete.</span>
          </>
        )}
        {campaign.status === "failed" && (
          <>
            <strong>Goal missed</strong>
            <span>Supporters can claim their refunds. There is nothing for you to claim.</span>
          </>
        )}
        {!campaign.onChain && <span>Switch your wallet to {net.chain.name} to send transactions.</span>}
        {message && <span role="status">{message}</span>}
        {txHash && (
          <span className="mono">
            Transaction{" "}
            {net.hasExplorer ? (
              <a href={txUrl(txHash)} target="_blank" rel="noreferrer">
                {shortAddress(txHash)}
              </a>
            ) : (
              shortAddress(txHash)
            )}
          </span>
        )}
        <Link href={`/pledgevault/campaign/${vault}`} className="pv-link">
          View campaign →
        </Link>
      </div>
    </article>
  );
}

/** A campaign the connected wallet has pledged to. Read only; refunds happen on the campaign page. */
function PledgeRow({ vault }: { vault: Address }) {
  const v = useVault(vault);
  const meta = useCampaignMeta(vault);
  if (!v.loaded || v.myContribution === 0n) return null;
  const refundable = v.status === "failed";
  return (
    <Link href={`/pledgevault/campaign/${vault}`} className="pv-pledge">
      <span>
        <strong>{meta.title}</strong>
        <StatusBadge status={v.status} />
      </span>
      <span className="num">
        You pledged {formatToken(v.myContribution, v.decimals)} {v.symbol}
      </span>
      <span className={refundable ? "pv-button" : "pv-link"}>{refundable ? "Get your refund" : "View"}</span>
    </Link>
  );
}

/** Totals across this wallet's own campaigns, added up from contract reads. */
function Summary({ account }: { account: Address }) {
  const { net } = useNetwork();
  const FIELDS = ["creator", "token", "target", "deadline", "totalRaised", "fundsClaimed"] as const;
  const reads = useReadContracts({
    contracts: configuredVaults.flatMap((address) => FIELDS.map((functionName) => ({ address, abi: pledgeVaultAbi, functionName, chainId: net.chain.id }))),
    query: { refetchInterval: 10_000 },
  });
  if (!reads.data) return null;

  const rows = configuredVaults.map((_, i) => FIELDS.map((__, j) => reads.data![i * FIELDS.length + j]?.result));
  // Never show a partial total: every campaign must have answered.
  if (rows.some((r) => r.some((x) => x === undefined))) return null;
  const mine = rows.filter((r) => (r[0] as string).toLowerCase() === account.toLowerCase());
  // Amounts in different tokens can't be added.
  if (mine.length === 0 || new Set(mine.map((r) => r[1] as string)).size > 1) return null;

  const now = BigInt(Math.floor(Date.now() / 1000));
  const pledged = mine.reduce((t, r) => t + (r[4] as bigint), 0n);
  const claimable = mine.reduce((t, r) => (now >= (r[3] as bigint) && (r[4] as bigint) >= (r[2] as bigint) && !r[5] ? t + (r[4] as bigint) : t), 0n);

  return (
    <dl className="pv-summary">
      <div>
        <dt>Your campaigns</dt>
        <dd>{mine.length}</dd>
      </div>
      <div>
        <dt>Pledged to them</dt>
        <dd>
          <CountAmount amount={pledged} decimals={6} /> <small>tUSD8</small>
        </dd>
      </div>
      <div className={claimable > 0n ? "hot" : ""}>
        <dt>Ready to claim</dt>
        <dd>
          <CountAmount amount={claimable} decimals={6} /> <small>tUSD8</small>
        </dd>
      </div>
    </dl>
  );
}

export default function CreatorDashboardPage() {
  const { address, isConnected } = useAccount();
  const configured = configuredVaults.length > 0;

  return (
    <main className="pv-page pv-wrap">
      <div className="pv-page-head">
        <h1>
          Your <em>dashboard.</em>
        </h1>
        <p className="pv-sub">Track your campaigns, claim eligible funds and see what you have pledged.</p>
        <Link href="/pledgevault/create" className="pv-button">
          Create campaign
        </Link>
      </div>

      {!isConnected || !address ? (
        <div className="pv-empty">
          <h2>Connect your wallet</h2>
          <p>Connect the wallet you used to create or back a campaign.</p>
          <ConnectButton />
        </div>
      ) : !configured ? (
        <div className="pv-empty">
          <h2>No campaign addresses configured</h2>
          <p>Add your deployed PledgeVault address to NEXT_PUBLIC_PLEDGEVAULT_ADDRESS in web/.env.local, then restart the development server.</p>
        </div>
      ) : (
        <>
          <Summary account={address} />
          <section className="pv-block">
            <h2>Campaigns you created</h2>
            <div className="pv-rows pv-mine">
              {configuredVaults.map((vault, i) => (
                <Reveal key={vault} delay={i}>
                  <CreatorCampaignCard vault={vault} />
                </Reveal>
              ))}
            </div>
            {/* Shown by CSS only when every row above is empty. */}
            <div className="pv-empty pv-none">
              <h3>No campaigns for this wallet</h3>
              <p>None of the campaigns configured in this app were created by the connected wallet.</p>
            </div>
          </section>
          <section className="pv-block">
            <h2>Your pledges</h2>
            <div className="pv-rows pv-pledges">
              {configuredVaults.map((vault) => (
                <PledgeRow key={vault} vault={vault} />
              ))}
            </div>
            <div className="pv-empty pv-none">
              <h3>No pledges yet</h3>
              <p>Campaigns you back from this wallet appear here.</p>
              <Link href="/pledgevault#campaigns" className="pv-button ghost">
                Browse campaigns
              </Link>
            </div>
          </section>
        </>
      )}

      <p className="pv-fine">Only campaigns listed in this app&apos;s configured vault addresses can appear here.</p>
    </main>
  );
}

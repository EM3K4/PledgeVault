
"use client";

import { useState } from "react";
import Link from "next/link";
import type { Address, Hash } from "viem";
import { useAccount, useConfig } from "wagmi";
import {
  simulateContract,
  writeContract,
  waitForTransactionReceipt,
} from "wagmi/actions";
import { ConnectButton } from "@rainbow-me/rainbowkit";

import { useNetwork } from "@/lib/network";
import { pledgeVaultAbi } from "@/lib/pledgevault/abi";
import { configuredVaults, formatToken, shortAddress } from "@/lib/pledgevault/config";
import {
  ProgressBar,
  StatusBadge,
  useCampaignMeta,
} from "@/components/pledgevault/parts";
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
      const reason =
        error instanceof Error ? error.message : "Something went wrong.";

      setMessage(
        reason.length > 220 ? `${reason.slice(0, 220)}…` : reason
      );
    } finally {
      setClaiming(false);
    }
  }

  if (campaign.isLoading || (!campaign.loaded && !campaign.notFound)) {
    return (
      <div className="pv-card">
        <div className="pv-card-body">
          <p className="pv-muted">Loading campaign...</p>
        </div>
      </div>
    );
  }

  if (campaign.notFound || !campaign.loaded) {
    return (
      <div className="pv-card">
        <div className="pv-card-body">
          <h3>Campaign unavailable</h3>
          <p className="pv-desc">
            Could not read this PledgeVault contract on {net.chain.name}.
            Check the contract address and selected network.
          </p>
          <p className="pv-fine mono">{shortAddress(vault)}</p>
        </div>
      </div>
    );
  }

  if (!campaign.isCreator) return null;

  return (
    <article className="pv-card">
      <div className="pv-card-body">
        <div className="pv-card-top">
          <span className="pv-category">CREATOR CAMPAIGN</span>
          <StatusBadge status={campaign.status} />
        </div>

        <h3>{meta.title}</h3>
        <p className="pv-desc">{meta.description}</p>

        <ProgressBar
          raised={campaign.totalRaised!}
          target={campaign.target!}
          decimals={campaign.decimals}
          symbol={campaign.symbol}
          status={campaign.status}
        />

        <div className="pv-meta">
          <span>
            Target:{" "}
            {formatToken(campaign.target!, campaign.decimals)}{" "}
            {campaign.symbol}
          </span>
          <span>
            Raised:{" "}
            {formatToken(campaign.totalRaised!, campaign.decimals)}{" "}
            {campaign.symbol}
          </span>
        </div>

        <p className="pv-fine">
          Contract: <span className="mono">{shortAddress(vault)}</span>
        </p>

        {campaign.status === "funded" && (
          <p className="pv-fine">
            Your campaign has reached its target. You can claim the funds
            after the deadline.
          </p>
        )}

        {campaign.status === "successful" && (
          <div className="pv-panel">
            <h3>Funds are ready to claim</h3>
            <p className="pv-desc">
              Your campaign reached its target and the deadline has passed.
              You can now withdraw the funds to your wallet.
            </p>

            <button
              type="button"
              className="pv-button"
              onClick={handleClaim}
              disabled={!campaign.canClaim || claiming}
            >
              {claiming ? "Claiming funds..." : "Claim campaign funds"}
            </button>
          </div>
        )}

        {campaign.status === "withdrawn" && (
          <p className="pv-fine">
            Funds have already been claimed for this campaign.
          </p>
        )}

        {campaign.status === "failed" && (
          <p className="pv-fine">
            The campaign did not reach its target. Supporters can claim
            their refunds.
          </p>
        )}

        {!campaign.onChain && campaign.isCreator && (
          <p className="pv-fine">
            Switch your wallet to {net.chain.name} to perform campaign
            transactions.
          </p>
        )}

        {message && (
          <p className="pv-fine" role="status">
            {message}
          </p>
        )}

        {txHash && (
          <p className="pv-fine mono">
            Transaction: {shortAddress(txHash)}
          </p>
        )}

        <Link
          href={`/pledgevault/campaign/${vault}`}
          className="pv-link"
        >
          View campaign →
        </Link>
      </div>
    </article>
  );
}

export default function CreatorDashboardPage() {
  const { isConnected } = useAccount();

  return (
    <main className="pv-page">
      <section className="pv-hero">
        <div className="pv-eyebrow">CREATOR SPACE</div>
        <h1>Your campaign dashboard</h1>
        <p>
          Track your campaign funding, monitor its progress, and claim
          funds when your campaign succeeds.
        </p>
      </section>

      <section className="pv-section">
        <div className="pv-section-heading">
          <div>
            <div className="pv-eyebrow">MANAGEMENT</div>
            <h2>Your campaigns</h2>
          </div>
          <Link href="/pledgevault/create" className="pv-link">
            Create campaign →
          </Link>
        </div>

        {!isConnected ? (
          <div className="pv-empty">
            <h2>Connect your creator wallet</h2>
            <p>
              Connect the wallet you used to create your campaign to
              manage it and claim eligible funds.
            </p>
            <ConnectButton />
          </div>
        ) : configuredVaults.length === 0 ? (
          <div className="pv-empty">
            <h2>No campaign addresses configured</h2>
            <p>
              Add your deployed PledgeVault address to
              NEXT_PUBLIC_PLEDGEVAULT_ADDRESS in web/.env.local,
              then restart the development server.
            </p>
            <Link href="/pledgevault/create" className="pv-link">
              Create a campaign →
            </Link>
          </div>
        ) : (
          <div className="pv-grid">
            {configuredVaults.map((vault) => (
              <CreatorCampaignCard key={vault} vault={vault} />
            ))}
          </div>
        )}

        <p className="pv-fine">
          Only campaigns listed in this app's configured vault addresses
          can appear here. Connect the wallet that created a campaign
          to manage it.
        </p>

        <Link href="/pledgevault" className="pv-link">
          ← Back to all campaigns
        </Link>
      </section>
    </main>
  );
}

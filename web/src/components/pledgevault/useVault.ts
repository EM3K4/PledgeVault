"use client";

import { erc20Abi } from "@aevum-kit/aevum";
import { useEffect, useState } from "react";
import { zeroAddress, type Address } from "viem";
import { useAccount, useReadContracts } from "wagmi";
import { useNetwork } from "@/lib/network";
import { pledgeVaultAbi } from "@/lib/pledgevault/abi";

export type CampaignStatus =
  | "active" // before the deadline, target not reached yet
  | "funded" // before the deadline, target already reached (creator claims after the deadline)
  | "successful" // after the deadline, target reached, funds not claimed yet
  | "failed" // after the deadline, target missed: refunds are open
  | "withdrawn"; // creator has claimed the funds

const POLL_MS = 10_000;

/**
 * Everything the UI needs about one PledgeVault, read from the contract.
 * Money, deadline and claimed flag come from the chain. The browser clock is used only to
 * decide whether the deadline has passed for display; every action is simulated against the
 * chain before the wallet is asked to sign, so the contract has the final say.
 */
export function useVault(vault: Address | undefined) {
  const { net } = useNetwork();
  const chainId = net.chain.id;
  const { address: account, isConnected, chainId: walletChainId } = useAccount();
  const onChain = isConnected && walletChainId === chainId;

  // Clock for the deadline check. Starts null so server and browser render the same first frame.
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const vaultReads = useReadContracts({
    contracts: vault
      ? [
          { address: vault, abi: pledgeVaultAbi, functionName: "token", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "creator", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "target", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "deadline", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "totalRaised", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "fundsClaimed", chainId },
          { address: vault, abi: pledgeVaultAbi, functionName: "contributions", args: [account ?? zeroAddress], chainId },
        ]
      : [],
    query: { enabled: Boolean(vault), refetchInterval: POLL_MS },
  });

  const v = vaultReads.data;
  const token = v?.[0]?.result as Address | undefined;
  const creator = v?.[1]?.result as Address | undefined;
  const target = v?.[2]?.result as bigint | undefined;
  const deadline = v?.[3]?.result as bigint | undefined;
  const totalRaised = v?.[4]?.result as bigint | undefined;
  const fundsClaimed = v?.[5]?.result as boolean | undefined;
  const myContribution = account ? ((v?.[6]?.result as bigint | undefined) ?? 0n) : 0n;

  const tokenReads = useReadContracts({
    contracts:
      vault && token
        ? [
            { address: token, abi: erc20Abi, functionName: "decimals", chainId },
            { address: token, abi: erc20Abi, functionName: "symbol", chainId },
            { address: token, abi: erc20Abi, functionName: "balanceOf", args: [account ?? zeroAddress], chainId },
            { address: token, abi: erc20Abi, functionName: "allowance", args: [account ?? zeroAddress, vault], chainId },
          ]
        : [],
    query: { enabled: Boolean(vault && token), refetchInterval: POLL_MS },
  });

  const t = tokenReads.data;
  const decimals = (t?.[0]?.result as number | undefined) ?? 6;
  const symbol = (t?.[1]?.result as string | undefined) ?? "tUSD8";
  const balance = account ? (t?.[2]?.result as bigint | undefined) : undefined;
  const allowance = account ? (t?.[3]?.result as bigint | undefined) : undefined;

  const loaded = target !== undefined && deadline !== undefined && totalRaised !== undefined && creator !== undefined && fundsClaimed !== undefined;
  // The first read failing usually means there is no PledgeVault at this address on this network.
  const notFound = Boolean(vault) && !vaultReads.isLoading && !loaded;

  const ended = nowMs !== null && deadline !== undefined && nowMs / 1000 >= Number(deadline);
  const targetMet = loaded && totalRaised >= target;

  let status: CampaignStatus | undefined;
  if (loaded) {
    if (fundsClaimed) status = "withdrawn";
    else if (!ended) status = targetMet ? "funded" : "active";
    else status = targetMet ? "successful" : "failed";
  }

  const isCreator = Boolean(account && creator && account.toLowerCase() === creator.toLowerCase());

  // What the contract will allow right now (it re-checks everything on chain).
  const canContribute = loaded && !ended && onChain;
  const canClaim = loaded && isCreator && ended && targetMet && !fundsClaimed && onChain;
  const canRefund = loaded && ended && !targetMet && myContribution > 0n && onChain;

  async function refetch() {
    await Promise.all([vaultReads.refetch(), tokenReads.refetch()]);
  }

  return {
    vault,
    chainId,
    account,
    isConnected,
    onChain,
    // contract data
    token,
    creator,
    target,
    deadline,
    totalRaised,
    fundsClaimed,
    myContribution,
    // token data
    decimals,
    symbol,
    balance,
    allowance,
    // derived
    loaded,
    notFound,
    isLoading: vaultReads.isLoading,
    status,
    ended,
    targetMet,
    isCreator,
    canContribute,
    canClaim,
    canRefund,
    refetch,
  };
}
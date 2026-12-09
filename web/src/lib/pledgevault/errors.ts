import { BaseError, ContractFunctionRevertedError } from "viem";
import { explain } from "@/lib/errors";

/** One plain sentence per custom error in contracts/src/PledgeVault.sol. */
const VAULT_ERRORS: Record<string, string> = {
  InvalidToken: "The token address for this campaign isn't valid.",
  InvalidCreator: "The creator address isn't valid.",
  InvalidTarget: "The funding target must be more than zero.",
  InvalidDeadline: "The deadline must be in the future.",
  ZeroAmount: "The amount must be more than zero.",
  CampaignEnded: "This campaign has ended, so it no longer accepts contributions.",
  CampaignActive: "This campaign is still running. This action opens after the deadline.",
  TargetNotReached: "The funding target wasn't reached, so the creator can't claim the funds.",
  TargetReached: "This campaign reached its target, so refunds aren't available.",
  NotCreator: "Only the campaign creator can claim the funds.",
  AlreadyClaimed: "The funds have already been claimed.",
  NothingToRefund: "You have no contribution to refund in this campaign.",
  TransferFailed: "The tUSD8 transfer failed. Check that you have enough tUSD8 and that you approved this amount.",
  Reentrancy: "The contract blocked a repeated call. Wait for the current transaction to finish, then try again.",
};

/**
 * Turns an error from a PledgeVault call into one sentence a user can act on.
 * Falls back to the starter kit's explain() for wallet, RPC and gas errors.
 */
export function explainVault(error: unknown): string {
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name && VAULT_ERRORS[name]) return VAULT_ERRORS[name];
    }
  }
  return explain(error);
}
// Source of truth: contracts/src/PledgeVault.sol
// If you change the Solidity contract, update this file to match.

export const pledgeVaultAbi = [
  {
    type: "constructor",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token_", type: "address", internalType: "8address" },
      { name: "creator_", type: "address", internalType: "address" },
      { name: "target_", type: "uint256", internalType: "uint256" },
      { name: "deadline_", type: "uint256", internalType: "uint256" },
    ],
  },

  // ---- reads ----
  { type: "function", name: "token", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address", internalType: "address" }] },
  { type: "function", name: "creator", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address", internalType: "address" }] },
  { type: "function", name: "target", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256", internalType: "uint256" }] },
  { type: "function", name: "deadline", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256", internalType: "uint256" }] },
  { type: "function", name: "totalRaised", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "uint256", internalType: "uint256" }] },
  { type: "function", name: "fundsClaimed", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "bool", internalType: "bool" }] },
  {
    type: "function",
    name: "contributions",
    stateMutability: "view",
    inputs: [{ name: "", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
  },
  {
    type: "function",
    name: "state",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8", internalType: "enum PledgeVault.State" }],
  },

  // ---- writes ----
  {
    type: "function",
    name: "contribute",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256", internalType: "uint256" }],
    outputs: [],
  },
  { type: "function", name: "claimFunds", stateMutability: "nonpayable", inputs: [], outputs: [] },
  { type: "function", name: "refund", stateMutability: "nonpayable", inputs: [], outputs: [] },

  // ---- events ----
  {
    type: "event",
    name: "CampaignCreated",
    anonymous: false,
    inputs: [
      { name: "creator", type: "address", indexed: true, internalType: "address" },
      { name: "token", type: "address", indexed: true, internalType: "address" },
      { name: "target", type: "uint256", indexed: false, internalType: "uint256" },
      { name: "deadline", type: "uint256", indexed: false, internalType: "uint256" },
    ],
  },
  {
    type: "event",
    name: "Contributed",
    anonymous: false,
    inputs: [
      { name: "contributor", type: "address", indexed: true, internalType: "address" },
      { name: "amount", type: "uint256", indexed: false, internalType: "uint256" },
      { name: "totalRaised", type: "uint256", indexed: false, internalType: "uint256" },
    ],
  },
  {
    type: "event",
    name: "FundsClaimed",
    anonymous: false,
    inputs: [
      { name: "creator", type: "address", indexed: true, internalType: "address" },
      { name: "amount", type: "uint256", indexed: false, internalType: "uint256" },
    ],
  },
  {
    type: "event",
    name: "Refunded",
    anonymous: false,
    inputs: [
      { name: "contributor", type: "address", indexed: true, internalType: "address" },
      { name: "amount", type: "uint256", indexed: false, internalType: "uint256" },
    ],
  },

  // ---- custom errors ----
  { type: "error", name: "InvalidToken", inputs: [] },
  { type: "error", name: "InvalidCreator", inputs: [] },
  { type: "error", name: "InvalidTarget", inputs: [] },
  { type: "error", name: "InvalidDeadline", inputs: [] },
  { type: "error", name: "ZeroAmount", inputs: [] },
  { type: "error", name: "CampaignEnded", inputs: [] },
  { type: "error", name: "CampaignActive", inputs: [] },
  { type: "error", name: "TargetNotReached", inputs: [] },
  { type: "error", name: "TargetReached", inputs: [] },
  { type: "error", name: "NotCreator", inputs: [] },
  { type: "error", name: "AlreadyClaimed", inputs: [] },
  { type: "error", name: "NothingToRefund", inputs: [] },
  { type: "error", name: "TransferFailed", inputs: [] },
  { type: "error", name: "Reentrancy", inputs: [] },
] as const;

/** Mirrors `enum State` in PledgeVault.sol. The order matters: it is the number state() returns. */
export const VaultState = {
  Active: 0, // before the deadline
  Successful: 1, // after the deadline, target met, not yet claimed
  Failed: 2, // after the deadline, target missed, refunds open
  Withdrawn: 3, // creator has claimed the funds
} as const;

export type VaultStateValue = (typeof VaultState)[keyof typeof VaultState];
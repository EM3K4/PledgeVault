import { isAddress, parseUnits, formatUnits, type Address } from "viem";

/* -------------------------------------------------------------------------- */
/* Configured vault(s)                                                         */
/* -------------------------------------------------------------------------- */

// NEXT_PUBLIC_* values must be written out in full so Next.js can inline them into the browser bundle.
const rawVaultEnv = process.env.NEXT_PUBLIC_PLEDGEVAULT_ADDRESS ?? "";

/**
 * Deployed PledgeVault addresses from NEXT_PUBLIC_PLEDGEVAULT_ADDRESS.
 * For now set ONE address. A comma-separated list also works, so supporting several
 * campaigns later needs no code change here.
 */
export const configuredVaults: Address[] = rawVaultEnv
  .split(",")
  .map((v) => v.trim())
  .filter((v): v is Address => isAddress(v));

/** The single campaign used by the MVP, or undefined until you deploy and configure it. */
export const primaryVault: Address | undefined = configuredVaults[0];

export const isVaultConfigured = configuredVaults.length > 0;

/* -------------------------------------------------------------------------- */
/* Campaign metadata (frontend only)                                           */
/* -------------------------------------------------------------------------- */

/**
 * Display-only details. The contract does not store these.
 * Money, deadline and status always come from the contract, never from here.
 */
export interface CampaignMeta {
  title: string;
  description: string;
  category: string;
  /** Optional image URL. Cards show a plain gradient when it's missing. */
  image?: string;
}

/**
 * Permanent metadata, keyed by LOWERCASE vault address.
 * After you deploy, add an entry like this (replace the address with your real one):
 *
 *   "0xyourvaultaddresshereinlowercase": {
 *     title: "Community Solar Lab",
 *     description: "Funding a shared solar workshop for local builders.",
 *     category: "Community",
 *     image: "https://example.com/cover.jpg",
 *   },
 */
export const campaignMetadata: Record<string, CampaignMeta> = {};

export const DEFAULT_META: CampaignMeta = {
  title: "Untitled campaign",
  description: "The creator hasn't added a description yet.",
  category: "General",
};

export const CATEGORIES = ["General", "Community", "Education", "Technology", "Creative", "Health", "Environment"] as const;

const LOCAL_META_KEY = "pledgevault:metadata";

function readLocalMeta(): Record<string, CampaignMeta> {
  try {
    const raw = localStorage.getItem(LOCAL_META_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CampaignMeta>) : {};
  } catch {
    // Storage can be blocked or hold bad data. Falling back to nothing is fine.
    return {};
  }
}

/**
 * Metadata for one vault: the permanent registry first, then metadata saved in this browser
 * when the campaign was created here, then a neutral default. Call this in client code.
 */
export function getCampaignMeta(vault: string): CampaignMeta {
  const key = vault.toLowerCase();
  return campaignMetadata[key] ?? readLocalMeta()[key] ?? DEFAULT_META;
}

/** Remember metadata in this browser only (used right after a campaign is created here). */
export function saveLocalCampaignMeta(vault: string, meta: CampaignMeta): void {
  try {
    const all = readLocalMeta();
    all[vault.toLowerCase()] = meta;
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(all));
  } catch {
    // Not remembering is acceptable: the campaign still works, it just shows the default title.
  }
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                          */
/* -------------------------------------------------------------------------- */

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** 1234567890n with 6 decimals -> "1,234.56". Shows at most 2 decimals. */
export function formatToken(amount: bigint, decimals: number): string {
  const n = Number(formatUnits(amount, decimals));
  return n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * Turns what a user typed into base units, or null if it isn't a valid amount
 * (empty, letters, negative, or more decimals than the token has).
 * Zero is returned as 0n, so the caller must still reject it.
 */
export function parseTokenAmount(input: string, decimals: number): bigint | null {
  const v = input.trim();
  if (!/^\d*\.?\d*$/.test(v) || v === "" || v === ".") return null;
  const [, frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  try {
    return parseUnits(v, decimals);
  } catch {
    return null;
  }
}

/** Percent funded, to 2 decimals. Can exceed 100 when a campaign is overfunded. Uses bigint maths. */
export function fundedPercent(raised: bigint, target: bigint): number {
  if (target === 0n) return 0;
  return Number((raised * 10000n) / target) / 100;
}

/** Width for a progress bar: the same value, capped at 100. */
export function barPercent(raised: bigint, target: bigint): number {
  return Math.min(100, fundedPercent(raised, target));
}

/** Deadline is a unix timestamp in seconds (as stored by the contract). */
export function formatDeadline(deadlineSec: bigint): string {
  return new Date(Number(deadlineSec) * 1000).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * "3d 4h left", "5h 12m left", "Under a minute left" or "Ended".
 * Uses the browser clock for display only. The contract uses block time and has the final say.
 */
export function timeLeft(deadlineSec: bigint, nowMs: number = Date.now()): string {
  const secs = Number(deadlineSec) - Math.floor(nowMs / 1000);
  if (secs <= 0) return "Ended";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  if (m > 0) return `${m}m left`;
  return "Under a minute left";
}
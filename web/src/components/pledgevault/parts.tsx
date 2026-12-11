"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useNetwork } from "@/lib/network";
import {
  barPercent,
  DEFAULT_META,
  formatDeadline,
  formatToken,
  fundedPercent,
  getCampaignMeta,
  shortAddress,
  timeLeft,
  type CampaignMeta,
} from "@/lib/pledgevault/config";
import { VaultArt } from "./art";
import { CountAmount, Tilt } from "./motion";
import { useVault, type CampaignStatus } from "./useVault";

/* -------------------------------------------------------------------------- */
/* Metadata hook                                                               */
/* -------------------------------------------------------------------------- */

/** Details shipped with the app for a deployed campaign, keyed by LOWERCASE vault address. */
const SHIPPED_META: Record<string, Partial<CampaignMeta>> = {
  "0x7968b802809de94f4718daad85729476f199bc4c": {
    title: "Community Solar Workshop",
    category: "Community",
    description:
      "Community Solar Workshop is a community-led initiative to equip a shared learning and workspace with solar energy tools and equipment. Contributions will support the purchase of solar panels, workshop tools, safety equipment and essential materials, helping community members learn practical solar installation skills and explore clean energy solutions together.",
    image: "/pledgevault/community-solar-workshop.webp",
  },
};

/**
 * Title, description, category and image for a vault. Starts with the default so the server
 * and browser render the same first frame, then fills in from the registry / this browser.
 */
export function useCampaignMeta(vault: string | undefined): CampaignMeta {
  const [meta, setMeta] = useState<CampaignMeta>(DEFAULT_META);
  useEffect(() => {
    if (vault) setMeta({ ...getCampaignMeta(vault), ...SHIPPED_META[vault.toLowerCase()] });
  }, [vault]);
  return meta;
}

/** Only plain http(s) image URLs are used; anything else falls back to the gradient. */
/** Where to hold a picture when a slot crops it, for covers whose subject is off centre. */
const COVER_FOCUS: Record<string, string> = {
  "/community-solar-workshop.webp": "32% 65%",
};

export function coverStyle(image: string | undefined): React.CSSProperties | undefined {
  if (!image) return undefined;
  // A single leading slash is a file shipped with the app, in web/public.
  const local = image.startsWith("/") && !image.startsWith("//");
  try {
    const u = new URL(image, local ? "https://local.invalid" : undefined);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    const focus = Object.entries(COVER_FOCUS).find(([file]) => u.pathname.endsWith(file))?.[1];
    return { backgroundImage: `url(${JSON.stringify(local ? image : u.href)})`, ...(focus && { backgroundPosition: focus }) };
  } catch {
    return undefined;
  }
}

/** The creator's cover image, or generated PledgeVault artwork when there is none. */
export function Cover({ vault, image, className = "pv-card-cover" }: { vault: string; image?: string; className?: string }) {
  const style = coverStyle(image);
  return (
    <div className={className}>
      {style ? <div className="pv-cover-img" style={style} /> : <VaultArt seed={vault} className="pv-cover-img" />}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Status badge                                                                */
/* -------------------------------------------------------------------------- */

const STATUS_LABEL: Record<CampaignStatus, string> = {
  active: "Active",
  funded: "Target reached",
  successful: "Funded · claim open",
  failed: "Refunds open",
  withdrawn: "Withdrawn",
};

export function StatusBadge({ status }: { status: CampaignStatus | undefined }) {
  if (!status) return <span className="pv-badge">Loading</span>;
  return <span className={`pv-badge ${status}`}>{STATUS_LABEL[status]}</span>;
}

/* -------------------------------------------------------------------------- */
/* Progress bar                                                                */
/* -------------------------------------------------------------------------- */

export function ProgressBar({
  raised,
  target,
  decimals,
  symbol,
  status,
}: {
  raised: bigint;
  target: bigint;
  decimals: number;
  symbol: string;
  status?: CampaignStatus;
}) {
  const width = barPercent(raised, target);
  const pct = fundedPercent(raised, target);
  const tone = status === "failed" ? "pv-failed" : status === "funded" || status === "successful" || status === "withdrawn" ? "pv-done" : "";
  return (
    <div className="pv-progress">
      <div className="pv-progress-row">
        <span>
          <strong>
            <CountAmount amount={raised} decimals={decimals} />
          </strong> <span className="pv-muted">{symbol} raised</span>
        </span>
        <span className="pv-muted">of {formatToken(target, decimals)}</span>
      </div>
      <div className="pv-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} aria-label="Funding progress">
        <div className={`pv-fill ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <div className="pv-fine">{pct.toLocaleString("en-US", { maximumFractionDigits: 2 })}% funded</div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Campaign card                                                               */
/* -------------------------------------------------------------------------- */

/** One campaign on the Explore page. Money, deadline and status are read from the contract. */
export function CampaignCard({ vault }: { vault: Address }) {
  const { net } = useNetwork();
  const v = useVault(vault);
  const meta = useCampaignMeta(vault);

  if (v.isLoading || (!v.loaded && !v.notFound)) {
    return (
      <div className="pv-card" aria-busy="true">
        <div className="pv-card-cover" />
        <div className="pv-card-body">
          <p className="pv-muted">Loading campaign…</p>
        </div>
      </div>
    );
  }

  if (v.notFound || v.target === undefined || v.deadline === undefined || v.totalRaised === undefined || !v.creator) {
    return (
      <div className="pv-card">
        <div className="pv-card-cover" />
        <div className="pv-card-body">
          <h3>Campaign unavailable</h3>
          <p className="pv-desc">
            Couldn&apos;t read a PledgeVault at <span className="mono">{shortAddress(vault)}</span> on {net.chain.name}. Check the address in
            NEXT_PUBLIC_PLEDGEVAULT_ADDRESS and the selected network.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Tilt className="pv-card-tilt" max={4}>
      <Link href={`/pledgevault/campaign/${vault}`} className="pv-card">
      <Cover vault={vault} image={meta.image} />
      <div className="pv-card-body">
        <div className="pv-card-top">
          <span className="pv-category">{meta.category}</span>
          <StatusBadge status={v.status} />
        </div>
        <h3>{meta.title}</h3>
        <p className="pv-desc">{meta.description}</p>
        <p className="pv-creator">
          By <span className="mono">{shortAddress(v.creator)}</span>
        </p>
        <ProgressBar raised={v.totalRaised} target={v.target} decimals={v.decimals} symbol={v.symbol} status={v.status} />
        <div className="pv-meta">
          <span>{v.ended ? `Ended ${formatDeadline(v.deadline)}` : timeLeft(v.deadline)}</span>
          <span className="pv-view">View campaign →</span>
        </div>
      </div>
      </Link>
    </Tilt>
  );
}

/* -------------------------------------------------------------------------- */
/* Not configured                                                              */
/* -------------------------------------------------------------------------- */

/** Shown on every PledgeVault page until a deployed vault address is set. */
export function NotConfigured({ title = "No campaign is connected yet" }: { title?: string }) {
  return (
    <div className="pv-empty" role="status">
      <h3>{title}</h3>
      <p>No campaign is connected to this app yet. You can deploy one from your own wallet.</p>
      <Link href="/pledgevault/create" className="pv-button">
        Create a campaign
      </Link>
      <details className="pv-q">
        <summary>Setting up this app?</summary>
        <p>
          Add a deployed vault address to <code>web/.env.local</code>, then restart the dev server:
        </p>
        <pre>NEXT_PUBLIC_PLEDGEVAULT_ADDRESS=0xYourDeployedVaultAddress</pre>
      </details>
    </div>
  );
}
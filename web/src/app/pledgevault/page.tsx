"use client";

import Link from "next/link";
import {
  configuredVaults,
  isVaultConfigured,
} from "@/lib/pledgevault/config";
import {
  CampaignCard,
  NotConfigured,
} from "@/components/pledgevault/parts";

export default function ExplorePage() {
  return (
    <main className="pv-page">
      <section className="pv-hero">
        <div>
          <p className="pv-eyebrow">COMMUNITY FUNDING, WITH ACCOUNTABILITY</p>
          <h1>Back ideas worth believing in.</h1>
          <p className="pv-desc">
            Support campaigns transparently. Contributions are held on-chain,
            with clear rules for creator claims and supporter refunds.
          </p>
        </div>

        <Link href="/pledgevault/create" className="pv-button">
          Start a campaign
        </Link>
      </section>

      <section className="pv-section">
        <div className="pv-section-heading">
          <div>
            <p className="pv-eyebrow">DISCOVER</p>
            <h2>Explore campaigns</h2>
          </div>
          <span className="pv-muted">
            {configuredVaults.length} campaign
            {configuredVaults.length === 1 ? "" : "s"}
          </span>
        </div>

        {!isVaultConfigured ? (
          <NotConfigured title="Campaigns are coming soon" />
        ) : (
          <div className="pv-grid">
            {configuredVaults.map((vault) => (
              <CampaignCard key={vault} vault={vault} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
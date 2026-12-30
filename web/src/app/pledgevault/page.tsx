"use client";

import Link from "next/link";
import { configuredVaults, isVaultConfigured } from "@/lib/pledgevault/config";
import { CampaignCard, NotConfigured } from "@/components/pledgevault/parts";
import { Hero, Journeys, Outcomes, Ticker } from "@/components/pledgevault/landing";
import { Reveal, ScrollFocus, Tilt } from "@/components/pledgevault/motion";
import { VaultArt } from "@/components/pledgevault/art";

const FACTS = [
  ["Held by contract", "Pledges sit in the campaign’s own contract, not in the creator’s wallet."],
  ["Fixed terms", "The goal and deadline are set at creation and cannot be edited."],
  ["No admin withdrawal", "There are two ways out: a creator claim after success, or a supporter refund after a miss."],
];

const QUESTIONS = [
  ["Does meeting the goal guarantee the project gets delivered?", "No. The contract controls who can move the pledged tokens. It cannot check what a creator does after claiming, so back people and plans you trust."],
  ["Are there staged milestone payouts?", "No. Each campaign has one funding goal and one deadline. The creator claims the full amount once, after the deadline."],
  ["What is stored on-chain?", "The creator’s address, token, goal, deadline, pledges, claims and refunds. Titles, descriptions and cover images are display details kept by the app, not by the contract."],
  ["What does it cost?", "The PledgeVault contract takes no fee from pledges. Each transaction needs a little tQDAY for network gas."],
  ["Is this real money?", "No. This is a testnet project using test tokens. Do not treat it as an audited financial service."],
];

export default function ExplorePage() {
  return (
    <main>
      <Hero />
      <Ticker />

      <section className="pv-section pv-wrap" id="campaigns">
        <Reveal className="pv-section-heading">
          <div>
            <h2>
              Back what you <em>believe in.</em>
            </h2>
            <p>Every figure on these cards is read from the campaign contract.</p>
          </div>
          <span className="pv-chip">
            {configuredVaults.length} campaign{configuredVaults.length === 1 ? "" : "s"}
          </span>
        </Reveal>
        {!isVaultConfigured ? (
          <NotConfigured title="Campaigns are coming soon" />
        ) : (
          <div className="pv-grid">
            {configuredVaults.map((vault, i) => (
              <Reveal key={vault} delay={i % 3} className="pv-grid-item">
                <CampaignCard vault={vault} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      <ul className="pv-facts pv-wrap">
        {FACTS.map(([title, text], i) => (
          <li key={title}>
            <Reveal delay={i} className="pv-fact-wrap">
              <Tilt className="pv-fact-tilt" max={7}>
                <div className="pv-fact">
                  <span className={`pv-fact-icon i${i}`} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </Tilt>
            </Reveal>
          </li>
        ))}
      </ul>

      <section className="pv-section pv-wrap">
        <Reveal>
          <h2>
            One deadline. <em>Two outcomes.</em>
          </h2>
          <p className="pv-sub">The contract compares the amount pledged with the goal. Choose an outcome to see what it allows.</p>
        </Reveal>
        <Reveal>
          <Outcomes />
        </Reveal>
      </section>

      <section className="pv-section pv-wrap" id="how">
        <Reveal>
          <h2>
            How it <em>works.</em>
          </h2>
        </Reveal>
        <Journeys />
      </section>

      <section className="pv-why-band">
        <ScrollFocus className="pv-wrap pv-why">
          <div className="pv-why-visual" aria-hidden="true">
            <div className="pv-why-a">
              <VaultArt seed="why-a" scene="orbit" />
            </div>
            <div className="pv-why-b">
              <VaultArt seed="why-b" scene="steps" />
            </div>
          </div>
          <div>
            <h2>
              Know before you <em>pledge.</em>
            </h2>
            <p className="pv-sub">Check the numbers yourself: open any campaign contract in the explorer and compare.</p>
            {QUESTIONS.map(([q, a]) => (
              <details key={q} className="pv-q">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </ScrollFocus>
      </section>

      <section className="pv-section pv-wrap">
        <Reveal className="pv-final">
          <div>
            <h2>
              Have an idea worth <em>backing?</em>
            </h2>
            <p>Set a goal, choose a deadline and deploy your campaign from your own wallet.</p>
            <div className="pv-cta-row">
              <Link href="/pledgevault/create" className="pv-button">
                Start a campaign
              </Link>
              <Link href="/pledgevault#campaigns" className="pv-button ghost">
                Browse campaigns
              </Link>
            </div>
          </div>
          <span className="pv-final-art" aria-hidden="true">
            <VaultArt seed="final" scene="vault" />
          </span>
        </Reveal>
      </section>
    </main>
  );
}

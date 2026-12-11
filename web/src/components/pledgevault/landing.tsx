"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Address } from "viem";
import { useNetwork } from "@/lib/network";
import { primaryVault } from "@/lib/pledgevault/config";
import { VaultArt, type Scene } from "./art";
import { ProgressBar, StatusBadge, useCampaignMeta } from "./parts";
import { useVault } from "./useVault";

/* ---------- hero ---------- */

/** Live figures for the first configured campaign. Shows the funding rule until they load. */
function HeroCampaign({ vault }: { vault: Address }) {
  const v = useVault(vault);
  const meta = useCampaignMeta(vault);
  if (!v.loaded || v.target === undefined || v.totalRaised === undefined) return <HeroRule />;
  return (
    <Link href={`/pledgevault/campaign/${vault}`} className="pv-hero-card">
      <span className="pv-hero-card-top">
        <span className="pv-category">Live from the contract</span>
        <StatusBadge status={v.status} />
      </span>
      <strong className="pv-hero-card-title">{meta.title}</strong>
      <ProgressBar raised={v.totalRaised} target={v.target} decimals={v.decimals} symbol={v.symbol} status={v.status} />
    </Link>
  );
}

function HeroRule() {
  return (
    <div className="pv-hero-card">
      <span className="pv-category">The rule, at the deadline</span>
      <span className="pv-rule-row">
        <i className="pv-dot green" /> Goal met: the creator can claim
      </span>
      <span className="pv-rule-row">
        <i className="pv-dot red" /> Goal missed: supporters can refund
      </span>
    </div>
  );
}

const HEADLINE = ["Back", "bold", "ideas.", "Funds", "unlock"];

export function Hero() {
  const { net } = useNetwork();
  return (
    <section className="pv-hero-band">
      {/* Approved hero artwork. Decorative: the headline and text carry the meaning. */}
      <div className="pv-hero">
        <div className="pv-hero-copy">
          <p className="pv-chip">
            <i className="pv-dot red pulse" /> Milestone-based crowdfunding on {net.chain.name}
          </p>
          <h1 aria-label="Back bold ideas. Funds unlock only at the goal.">
            {HEADLINE.map((w, i) => (
              <span key={w} aria-hidden="true">
                <span className="pv-word">
                  <span style={{ animationDelay: `${i * 0.08}s` }}>{w}</span>
                </span>{" "}
              </span>
            ))}
            <span className="pv-word" aria-hidden="true">
              <span style={{ animationDelay: "0.42s" }}>
                <em>only at the goal.</em>
              </span>
            </span>
          </h1>
          <p className="pv-lede">
            Pledge tUSD8 into a campaign’s own smart contract. The creator can claim it only if the goal is met by the deadline. If not, you can take your pledge back.
          </p>
          <div className="pv-cta-row">
            <Link href="/pledgevault#campaigns" className="pv-button">
              Explore campaigns
            </Link>
            <Link href="/pledgevault/create" className="pv-button bone">
              Start a campaign
            </Link>
          </div>
          <p className="pv-hero-note">Testnet project. Pledges use test tokens.</p>
        </div>

        <picture className="pv-hero-art">
          {/* Narrow screens get a crop centred on the sculpture. */}
          <source media="(max-width: 939px)" srcSet="/pledgevault/hero-mobile.webp" width={996} height={941} />
          <img src="/pledgevault/hero.webp" alt="" width={1672} height={941} fetchPriority="high" />
        </picture>
        <div className="pv-hero-live">{primaryVault ? <HeroCampaign vault={primaryVault} /> : <HeroRule />}</div>
      </div>
    </section>
  );
}

/* ---------- ticker ---------- */

const TICKER = ["One goal, fixed at launch", "One deadline, no extensions", "Exact-amount approvals", "Refunds if the goal is missed", "Supporter history on-chain"];

export function Ticker() {
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined}>
      {TICKER.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
  return (
    <div className="pv-ticker">
      <div className="pv-ticker-track">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

/* ---------- the two outcomes ---------- */

const OUTCOMES = [
  {
    key: "reached",
    kicker: "Goal met",
    title: "The creator can claim",
    short: "The pledged tUSD8 goes to the creator.",
    long: "Contributions stay open until the deadline, even after the goal is met. Once the deadline passes, only the creator’s wallet can claim, and only once. Refunds are not available.",
  },
  {
    key: "missed",
    kicker: "Goal missed",
    title: "Supporters can refund",
    short: "Each supporter takes back their own pledge.",
    long: "The creator cannot claim anything. Refunds are not automatic: connect the wallet you pledged from, open the campaign and send the refund transaction.",
  },
];

export function Outcomes() {
  const [open, setOpen] = useState("reached");
  return (
    <div className="pv-paths">
      {OUTCOMES.map((o) => (
        <button key={o.key} type="button" className={`pv-path ${o.key}${open === o.key ? " on" : ""}`} aria-expanded={open === o.key} onClick={() => setOpen(o.key)}>
          <span className="pv-path-art" aria-hidden="true">
            <VaultArt seed={o.key} scene={o.key === "reached" ? "steps" : "orbit"} />
          </span>
          <span className="pv-path-plus" aria-hidden="true">+</span>
          <span className="pv-path-kicker">{o.kicker}</span>
          <span className="pv-path-title">{o.title}</span>
          <span>{o.short}</span>
          <span className="pv-path-more">
            <span>{o.long}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/* ---------- how it works: steps that drive the picture ---------- */

const SCENES: Scene[] = ["vault", "orbit", "steps"];
const JOURNEYS = [
  {
    label: "For creators",
    steps: [
      ["Set the goal", "Add a title, description, funding goal in tUSD8 and a deadline. The goal and deadline cannot be changed later."],
      ["Deploy your vault", "Confirm one transaction. It creates a campaign contract with your wallet as the creator."],
      ["Claim if you succeed", "If the goal is met, claim the funds after the deadline from your dashboard."],
    ],
  },
  {
    label: "For supporters",
    steps: [
      ["Check the campaign", "Read the story, the goal, the deadline and the contract address before pledging."],
      ["Pledge tUSD8", "Approve the exact amount, then contribute. Your pledge is recorded on-chain."],
      ["Wait for the deadline", "If the goal is met, the creator can claim. If not, you can refund your pledge."],
    ],
  },
];

export function Journeys() {
  const [tab, setTab] = useState(0);
  const [step, setStep] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  // Whichever step crosses the middle of the screen chooses the picture.
  useEffect(() => {
    if (!("IntersectionObserver" in window) || !list.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    list.current.querySelectorAll("li").forEach((li) => io.observe(li));
    return () => io.disconnect();
  }, [tab]);

  function choose(i: number) {
    setTab(i);
    setStep(0);
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = 1 - tab;
    choose(next);
    (e.currentTarget.querySelectorAll("button")[next] as HTMLButtonElement | undefined)?.focus();
  }

  return (
    <>
      <div className="pv-tabs" role="tablist" aria-label="Choose a journey" onKeyDown={onKey}>
        <i className="pv-ink" style={{ transform: `translateX(${tab * 100}%)` }} aria-hidden="true" />
        {JOURNEYS.map((j, i) => (
          <button key={j.label} type="button" role="tab" id={`pv-tab-${i}`} aria-controls="pv-journey" aria-selected={tab === i} tabIndex={tab === i ? 0 : -1} onClick={() => choose(i)}>
            {j.label}
          </button>
        ))}
      </div>
      <div className="pv-story-grid">
        <ol key={tab} ref={list} className="pv-steps" id="pv-journey" role="tabpanel" aria-labelledby={`pv-tab-${tab}`}>
          {JOURNEYS[tab]!.steps.map(([title, text], i) => (
            <li key={title} data-step={i} className={step === i ? "on" : ""} onMouseEnter={() => setStep(i)}>
              <span className="pv-step-num" aria-hidden="true">{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
              <span className="pv-step-art" aria-hidden="true">
                <VaultArt seed={title!} scene={SCENES[i]} />
              </span>
            </li>
          ))}
        </ol>
        <div className="pv-story-art" aria-hidden="true">
          {SCENES.map((s, i) => (
            <span key={s} className={step === i ? "on" : ""}>
              <VaultArt seed={s} scene={s} />
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { VaultMark } from "./art";

const links = [
  { href: "/pledgevault#campaigns", label: "Campaigns" },
  { href: "/pledgevault#how", label: "How it works" },
  { href: "/pledgevault/create", label: "Create" },
  { href: "/pledgevault/dashboard", label: "Dashboard" },
];

/** PledgeVault's own navigation. The network switcher is passed in from the shared Header. */
export function VaultHeader({ networkSwitch }: { networkSwitch: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = useRef<HTMLElement>(null);
  const [ink, setInk] = useState<{ x: number; w: number } | null>(null);

  /** Slide the highlight under a link; with no argument, back under the current page. */
  function point(el?: HTMLElement | null) {
    const target = el ?? nav.current?.querySelector<HTMLElement>('a[aria-current="page"]');
    setInk(target ? { x: target.offsetLeft, w: target.offsetWidth } : null);
  }

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => point(), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="pv-nav">
      <div className="pv-nav-inner">
        <Link href="/pledgevault" className="pv-logo" onClick={() => setOpen(false)}>
          <VaultMark />
          <span>
            Pledge<b>Vault</b>
          </span>
        </Link>
        <nav ref={nav} id="pv-menu" className={`pv-links${open ? " open" : ""}`} aria-label="PledgeVault" onMouseLeave={() => point()}>
          <i className="pv-nav-ink" aria-hidden="true" style={ink ? { opacity: 1, width: ink.w, transform: `translateX(${ink.x}px)` } : undefined} />
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined} onClick={() => setOpen(false)} onMouseEnter={(e) => point(e.currentTarget)}>
              {l.label}
            </Link>
          ))}
          {networkSwitch}
        </nav>
        <div className="pv-nav-end">
          <ConnectButton chainStatus="icon" showBalance={false} accountStatus="address" label="Connect wallet" />
          <button type="button" className="pv-burger" aria-expanded={open} aria-controls="pv-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>
            <span />
            <span />
          </button>
        </div>
      </div>
    </header>
  );
}

import type { Metadata } from "next";
import { Lora } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { VaultMark } from "@/components/pledgevault/art";
import "./pledgevault.css";

const display = Lora({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-pv-display", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PledgeVault", template: "%s · PledgeVault" },
  description: "Goal-based crowdfunding on QDay Aevum testnet. A smart contract holds pledges and enforces claims and refunds.",
};

export default function PledgeVaultLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`pv-root ${display.variable}`}>
      {children}
      <footer className="pv-footer">
        <div className="pv-footer-inner">
          <div>
            <p className="pv-logo">
              <VaultMark />
              <span>
                Pledge<b>Vault</b>
              </span>
            </p>
            <p className="pv-fine">A testnet project built for the QDay Aevum Builder Challenge. tUSD8 here is a test token.</p>
          </div>
          <nav aria-label="Footer">
            <Link href="/pledgevault#campaigns">Campaigns</Link>
            <Link href="/pledgevault/create">Create a campaign</Link>
            <Link href="/pledgevault/dashboard">Creator dashboard</Link>
            <Link href="/">Aevum Starter Kit</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

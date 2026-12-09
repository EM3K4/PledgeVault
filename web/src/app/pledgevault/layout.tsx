import type { ReactNode } from "react";
import "./pledgevault.css";

export default function PledgeVaultLayout({ children }: { children: ReactNode }) {
  return <div className="pv-root">{children}</div>;
}
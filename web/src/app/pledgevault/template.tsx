import type { ReactNode } from "react";

/** Re-mounts on every PledgeVault navigation, which gives each page a short entrance. */
export default function PledgeVaultTemplate({ children }: { children: ReactNode }) {
  return <div className="pv-enter">{children}</div>;
}

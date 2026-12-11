"use client";

import { addressUrl, erc20Abi, TUSD8_ADDRESS, txUrl } from "@aevum-kit/aevum";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { useState } from "react";
import type { Address, Hash, Hex } from "viem";
import { useAccount, useConfig, useReadContract } from "wagmi";
import { deployContract, waitForTransactionReceipt } from "wagmi/actions";
import { Cover } from "@/components/pledgevault/parts";
import { useNetwork } from "@/lib/network";
import { pledgeVaultAbi } from "@/lib/pledgevault/abi";
import bytecodeJson from "@/lib/pledgevault/bytecode.json";
import { CATEGORIES, formatDeadline, formatToken, parseTokenAmount, saveLocalCampaignMeta, shortAddress, timeLeft } from "@/lib/pledgevault/config";
import { explainVault } from "@/lib/pledgevault/errors";

type Phase = "idle" | "signing" | "confirming" | "done" | "error";

const MIN_LEAD_SECONDS = 5 * 60; // deadline must be at least 5 minutes ahead of the browser clock
const MAX_TITLE = 80;
const MAX_DESCRIPTION = 500;

/** Accepts the common shapes a bytecode export can have. Returns undefined if none match. */
function extractBytecode(input: unknown): Hex | undefined {
  const pick = (v: unknown): string | undefined => {
    if (typeof v === "string") return v;
    if (v && typeof v === "object") {
      const o = v as { bytecode?: unknown; object?: unknown };
      return pick(o.bytecode) ?? pick(o.object);
    }
    return undefined;
  };
  const raw = pick(input)?.trim();
  if (!raw) return undefined;
  const hex = raw.startsWith("0x") ? raw : `0x${raw}`;
  return /^0x[0-9a-fA-F]+$/.test(hex) && hex.length > 4 ? (hex as Hex) : undefined;
}

const BYTECODE = extractBytecode(bytecodeJson);

/** Tells the creator right away whether their cover link actually loads. */
function ImageCheck({ url }: { url: string }) {
  const [result, setResult] = useState<{ url: string; ok: boolean } | null>(null);
  const state = result?.url === url ? (result.ok ? "ok" : "bad") : "wait";
  return (
    <span className={`pv-image-check ${state}`} role="status">
      {state !== "bad" && <img src={url} alt="" onLoad={() => setResult({ url, ok: true })} onError={() => setResult({ url, ok: false })} />}
      {state === "ok" ? "Image loaded" : state === "bad" ? "That link didn't load an image. Check it before you create." : "Checking the link…"}
    </span>
  );
}

/** Value for <input type="datetime-local"> in the browser's local time. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

interface Errors {
  title?: string;
  description?: string;
  target?: string;
  deadline?: string;
  image?: string;
}

export default function CreateCampaignPage() {
  const { net, select } = useNetwork();
  const appChain = net.chain;
  const config = useConfig();
  const { address: account, isConnected, chainId } = useAccount();
  const onChain = isConnected && chainId === appChain.id;

  // The token is tUSD8 on Aevum (and on the local fork, which copies it). A bare local anvil has no tUSD8.
  const tokenAddress: Address | undefined = net.key === "local" ? undefined : TUSD8_ADDRESS;
  const decimalsRead = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "decimals",
    chainId: appChain.id,
    query: { enabled: Boolean(tokenAddress) },
  });
  const decimals = (decimalsRead.data as number | undefined) ?? 6;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [image, setImage] = useState("");
  const [targetInput, setTargetInput] = useState("");
  const [deadlineInput, setDeadlineInput] = useState("");
  const [touched, setTouched] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<Hash | null>(null);
  const [deployed, setDeployed] = useState<Address | null>(null);
  const [copied, setCopied] = useState(false);

  const busy = phase === "signing" || phase === "confirming";

  /** Validate and return both the messages and the parsed values the constructor needs. */
  function validate(): { errors: Errors; target?: bigint; deadline?: bigint } {
    const errors: Errors = {};

    const t = title.trim();
    if (!t) errors.title = "Give your campaign a title.";
    else if (t.length > MAX_TITLE) errors.title = `Keep the title under ${MAX_TITLE} characters.`;

    const d = description.trim();
    if (!d) errors.description = "Describe what you are raising money for.";
    else if (d.length > MAX_DESCRIPTION) errors.description = `Keep the description under ${MAX_DESCRIPTION} characters.`;

    const img = image.trim();
    if (img && !isHttpUrl(img)) errors.image = "Use a full image link that starts with https://";

    const target = parseTokenAmount(targetInput, decimals);
    if (!targetInput.trim()) errors.target = "Enter a funding target.";
    else if (target === null) errors.target = `Enter a number with at most ${decimals} decimal places.`;
    else if (target === 0n) errors.target = "The target must be more than zero.";

    let deadline: bigint | undefined;
    const ms = deadlineInput ? new Date(deadlineInput).getTime() : NaN;
    if (!deadlineInput || Number.isNaN(ms)) errors.deadline = "Pick a deadline.";
    else if (ms / 1000 < Date.now() / 1000 + MIN_LEAD_SECONDS) errors.deadline = "The deadline must be at least 5 minutes from now.";
    else deadline = BigInt(Math.floor(ms / 1000));

    return { errors, target: target ?? undefined, deadline };
  }

  const { errors, target, deadline } = validate();
  const hasErrors = Object.keys(errors).length > 0;
  const show = (k: keyof Errors) => (touched ? errors[k] : undefined);

  function setDeadlineInDays(days: number) {
    setDeadlineInput(toLocalInput(Date.now() + days * 86_400_000));
  }

  async function onDeploy() {
    setTouched(true);
    setError(null);
    if (hasErrors || target === undefined || deadline === undefined) {
      // Bring the first problem into view once the messages have rendered.
      setTimeout(() => document.querySelector<HTMLElement>('.pv-form [aria-invalid="true"]')?.focus(), 0);
      return;
    }
    if (!account || !tokenAddress || !BYTECODE) return;

    setPhase("signing");
    try {
      // Constructor order must match PledgeVault.sol exactly: (token_, creator_, target_, deadline_).
      const hash = await deployContract(config, {
        abi: pledgeVaultAbi,
        bytecode: BYTECODE,
        args: [tokenAddress, account, target, deadline],
        chainId: appChain.id,
      });
      setTxHash(hash);
      setPhase("confirming");

      const receipt = await waitForTransactionReceipt(config, { hash, chainId: appChain.id });
      if (receipt.status !== "success") throw new Error("The deployment transaction reverted on chain. No campaign was created.");
      if (!receipt.contractAddress) throw new Error("The transaction confirmed but returned no contract address.");

      // Remember the display details in this browser, keyed by the new contract address.
      saveLocalCampaignMeta(receipt.contractAddress, {
        title: title.trim(),
        description: description.trim(),
        category,
        image: image.trim() || undefined,
      });
      setDeployed(receipt.contractAddress);
      setPhase("done");
    } catch (e) {
      setError(explainVault(e));
      setPhase("error");
    }
  }

  async function copyEnvLine() {
    if (!deployed) return;
    try {
      await navigator.clipboard.writeText(`NEXT_PUBLIC_PLEDGEVAULT_ADDRESS=${deployed}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked. The line is shown on screen, so it can be copied by hand.
    }
  }

  const cta = (() => {
    if (phase === "signing") return "Confirm in your wallet…";
    if (phase === "confirming") return "Waiting for confirmation…";
    if (phase === "error") return "Try again";
    return "Create campaign";
  })();
  const ctaDisabled = !onChain || busy || !tokenAddress || !BYTECODE;

  /* ----------------------------- success screen ---------------------------- */
  if (phase === "done" && deployed) {
    return (
      <main className="pv-page pv-wrap pv-narrow">
        <div className="pv-page-head pv-success">
          <div>
            <span className="pv-success-mark" aria-hidden="true">✓</span>
            <h1>
              Your campaign is <em>live.</em>
            </h1>
            <p className="pv-sub" role="status">The deployment is confirmed on {appChain.name}. The contract now holds contributions and enforces the success and refund rules.</p>
          </div>
        </div>

        <section className="pv-panel">
          <dl className="pv-kv">
            <dt>Contract</dt>
            <dd>{net.hasExplorer ? <a href={addressUrl(deployed)} target="_blank" rel="noreferrer">{deployed}</a> : deployed}</dd>
            <dt>Target</dt>
            <dd>{target !== undefined ? `${formatToken(target, decimals)} tUSD8` : "—"}</dd>
            <dt>Creator</dt>
            <dd>{account}</dd>
            {txHash && (
              <>
                <dt>Transaction</dt>
                <dd>{net.hasExplorer ? <a href={txUrl(txHash)} target="_blank" rel="noreferrer">{shortAddress(txHash)}</a> : shortAddress(txHash)}</dd>
              </>
            )}
          </dl>

          <div className="pv-notice info">
            <strong>One more step so the Explore page shows this campaign</strong>
            <span>Add this line to <code>web/.env.local</code>, then restart the dev server (stop it and run <code>npm run dev</code> again):</span>
            <pre>
              NEXT_PUBLIC_PLEDGEVAULT_ADDRESS={deployed}
            </pre>
            <span>Already have an address there? Add this one after a comma instead of replacing it.</span>
          </div>

          <div className="pv-notice warn">
            <strong>Title and description live in this browser only</strong>
            <span>They are saved in this browser&apos;s storage. To keep them for everyone, add an entry for this address to <code>campaignMetadata</code> in <code>web/src/lib/pledgevault/config.ts</code>.</span>
          </div>

          <div className="pv-cta-row">
            <button type="button" className="pv-button ghost" onClick={copyEnvLine}>
              {copied ? "Copied" : "Copy env line"}
            </button>
            <Link className="pv-button" href={`/pledgevault/campaign/${deployed}`}>
              View campaign
            </Link>
            <Link className="pv-link" href="/pledgevault">
              Back to Explore
            </Link>
          </div>
        </section>
      </main>
    );
  }

  /* --------------------------------- form ---------------------------------- */
  const deploySteps = ["Sign in your wallet", "Confirm on chain", "Campaign live"];
  const deployStep = phase === "signing" ? 0 : phase === "confirming" ? 1 : -1;

  return (
    <main className="pv-page pv-wrap">
      <div className="pv-page-head">
        <h1>
          Start your <em>campaign.</em>
        </h1>
        <p className="pv-sub">
          Set a target and a deadline. Supporters contribute tUSD8 and the contract holds it. If you reach the target, you claim the funds after the deadline. If not, supporters get refunds.
        </p>
      </div>

      {!tokenAddress && (
        <div className="pv-notice warn" role="status">
          <strong>No tUSD8 on this network</strong>
          <span>Campaigns use tUSD8. Switch to the Aevum testnet (or the local fork) in the header.</span>
        </div>
      )}
      {!BYTECODE && (
        <div className="pv-notice bad" role="alert">
          <strong>Deployment bytecode is missing or unreadable</strong>
          <span>Check that <code>web/src/lib/pledgevault/bytecode.json</code> exists and contains the compiled PledgeVault bytecode, then reload.</span>
        </div>
      )}

      <ol className="pv-guide" aria-label="Steps">
        {[
          ["pv-step-story", "Tell your story", !errors.title && !errors.description && !errors.image],
          ["pv-step-goal", "Set goal and deadline", !errors.target && !errors.deadline],
          ["pv-step-review", "Review and create", false],
        ].map(([id, label, done], i) => (
          <li key={String(id)} className={done ? "done" : ""}>
            <button type="button" onClick={() => document.getElementById(String(id))?.scrollIntoView({ block: "start" })}>
              <span aria-hidden="true">{done ? "✓" : i + 1}</span>
              {label}
              {done && <i className="pv-sr"> (complete)</i>}
            </button>
          </li>
        ))}
      </ol>

      <div className="pv-create">
        <form
          className="pv-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void onDeploy();
          }}
        >
          <fieldset className="pv-panel" id="pv-step-story">
            <legend>Your story</legend>
          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-title">Title</label>
            <input
              id="pv-title" className="pv-input" value={title} maxLength={MAX_TITLE + 20} disabled={busy}
              placeholder="e.g. Community solar workshop"
              aria-invalid={Boolean(show("title"))} onChange={(e) => setTitle(e.target.value)}
            />
            {show("title") && <span className="pv-field-error">{show("title")}</span>}
          </div>

          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-desc">Description</label>
            <textarea
              id="pv-desc" className="pv-textarea" value={description} disabled={busy}
              placeholder="What are you raising money for, and what will supporters get?"
              aria-invalid={Boolean(show("description"))} onChange={(e) => setDescription(e.target.value)}
            />
            <span className="pv-hint">{description.trim().length}/{MAX_DESCRIPTION}</span>
            {show("description") && <span className="pv-field-error">{show("description")}</span>}
          </div>

          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-category">Category</label>
            <select id="pv-category" className="pv-select" value={category} disabled={busy} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-image">Cover image link <span className="pv-muted">(optional)</span></label>
            <input
              id="pv-image" className="pv-input" value={image} disabled={busy}
              placeholder="https://example.com/cover.jpg"
              aria-invalid={Boolean(show("image"))} onChange={(e) => setImage(e.target.value)}
            />
            {show("image") && <span className="pv-field-error">{show("image")}</span>}
            {image.trim() && isHttpUrl(image.trim()) ? (
              <ImageCheck url={image.trim()} />
            ) : (
              <span className="pv-hint">Paste a link to a picture already online. Without one, your campaign gets PledgeVault artwork.</span>
            )}
          </div>

          </fieldset>

          <fieldset className="pv-panel" id="pv-step-goal">
            <legend>Goal and deadline</legend>
          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-target">Funding target</label>
            <div className="pv-input-wrap">
              <input
                id="pv-target" className="pv-input" inputMode="decimal" value={targetInput} disabled={busy}
                placeholder="1000"
                aria-invalid={Boolean(show("target"))} onChange={(e) => setTargetInput(e.target.value)}
              />
              <span className="pv-suffix">tUSD8</span>
            </div>
            {show("target") && <span className="pv-field-error">{show("target")}</span>}
            <div className="pv-actions">
              {["500", "1000", "5000"].map((q) => (
                <button key={q} type="button" className="pv-pill" disabled={busy} aria-pressed={targetInput === q} onClick={() => setTargetInput(q)}>
                  {Number(q).toLocaleString("en-US")}
                </button>
              ))}
            </div>
          </div>

          <div className="pv-field">
            <label className="pv-label" htmlFor="pv-deadline">Deadline</label>
            <input
              id="pv-deadline" className="pv-input" type="datetime-local" value={deadlineInput} disabled={busy}
              min={toLocalInput(Date.now() + MIN_LEAD_SECONDS * 1000)}
              aria-invalid={Boolean(show("deadline"))} onChange={(e) => setDeadlineInput(e.target.value)}
            />
            <div className="pv-actions">
              {[7, 14, 30].map((d) => (
                <button key={d} type="button" className="pv-pill" disabled={busy} onClick={() => setDeadlineInDays(d)}>
                  {d} days
                </button>
              ))}
            </div>
            <span className="pv-hint">Uses your local time. Contributions close at the deadline, and the creator can claim or supporters can refund after it. It can&apos;t be changed later.</span>
            {deadline !== undefined && (
              <span className="pv-when" role="status">
                Closes {formatDeadline(deadline)} · {timeLeft(deadline)}
              </span>
            )}
            {show("deadline") && <span className="pv-field-error">{show("deadline")}</span>}
          </div>
          </fieldset>

          <section className="pv-panel pv-dark" id="pv-step-review" aria-label="Review and create">
            <h2>Review and create</h2>
            <dl className="pv-kv">
              <dt>Creator</dt>
              <dd>{account ?? "Connect a wallet"}</dd>
              <dt>Token</dt>
              <dd>{tokenAddress ?? "—"}</dd>
              <dt>Network</dt>
              <dd>
                {appChain.name} ({appChain.id})
              </dd>
            </dl>

            {error && (
              <div className="pv-notice bad" role="alert">
                <strong>The campaign wasn&apos;t created</strong>
                <span>{error}</span>
              </div>
            )}

            {deployStep >= 0 && (
              <ol className="pv-deploy" aria-label="Deployment progress">
                {deploySteps.map((label, i) => (
                  <li key={label} className={i < deployStep ? "done" : i === deployStep ? "now" : ""} aria-current={i === deployStep ? "step" : undefined}>
                    {label}
                  </li>
                ))}
              </ol>
            )}

            {phase === "confirming" && txHash && (
              <div className="pv-notice info" role="status">
                <strong>Transaction sent, waiting for confirmation</strong>
                <span>
                  {net.hasExplorer ? <a href={txUrl(txHash)} target="_blank" rel="noreferrer">{shortAddress(txHash)}</a> : shortAddress(txHash)}. Nothing is created until it confirms. Keep this page open.
                </span>
              </div>
            )}

            {touched && hasErrors && (
              <p className="pv-field-error" role="alert">
                Check the highlighted fields above.
              </p>
            )}

            {!isConnected ? (
              <div className="pv-connect">
                <ConnectButton label="Connect wallet to continue" />
              </div>
            ) : !onChain ? (
              <button type="button" className="pv-button block" onClick={() => select(net.key)}>
                Switch to {appChain.name}
              </button>
            ) : (
              <button type="submit" className="pv-button block" disabled={ctaDisabled}>
                {busy && <span className="pv-spin" aria-hidden="true" />}
                {cta}
              </button>
            )}
            <p className="pv-fine">Deploying costs a small amount of tQDAY for gas. The target and deadline are fixed once the campaign is created.</p>
          </section>
        </form>

        <aside className="pv-preview" aria-label="Preview">
          <p className="pv-category">Preview</p>
          <div className="pv-card">
            <Cover vault={account ?? "preview"} image={image.trim() || undefined} />
            <div className="pv-card-body">
              <span className="pv-category">{category}</span>
              <h3>{title.trim() || "Your campaign title"}</h3>
              <p className="pv-desc">{description.trim() || "Your description appears here."}</p>
              <div className="pv-meta">
                <span>Target {target !== undefined && target > 0n ? `${formatToken(target, decimals)} tUSD8` : "not set"}</span>
                <span>{deadline !== undefined ? `Ends ${formatDeadline(deadline)}` : "No deadline yet"}</span>
              </div>
            </div>
          </div>
          <div className="pv-notice">
            <strong>What goes on-chain</strong>
            <span>Your address, the token, target and deadline. Title, description, category and image are saved in this browser until you add them to the app&apos;s config.</span>
          </div>
        </aside>
      </div>
    </main>
  );
}

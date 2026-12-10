# PledgeVault

**Goal-based stablecoin crowdfunding on QDay Aevum Testnet.**

PledgeVault is a decentralized crowdfunding application that allows creators to raise funds for projects through transparent, goal-based campaigns. Supporters contribute test stablecoins, and funds remain held in the campaign smart contract until the campaign reaches its funding goal and its deadline has passed.

If the campaign reaches its goal, the creator becomes eligible to claim the funds. If the campaign fails to reach its goal by the deadline, supporters can request refunds.

PledgeVault is built on **QDay Aevum Testnet**, using Solidity smart contracts and a Next.js frontend.

> **MVP scope:** The current implementation supports one funding goal and one deadline per campaign. It does not yet support multiple milestone stages or staged payouts.

---

## Live Demo

**Try PledgeVault:** https://pledgevault-web.vercel.app/pledgevault

The application is deployed on Vercel and connected to the QDay Aevum Testnet.

## The Problem

Traditional crowdfunding platforms often require users to rely on centralized intermediaries to manage contributions and distribute funds.

This can create uncertainty for supporters who want to know:
- Where their contributions are held.
- Whether a campaign has reached its funding target.
- What happens if a campaign does not reach its goal.
- Whether campaign outcomes can be independently verified.

PledgeVault explores a more transparent approach by using smart contracts to manage campaign contributions and enforce the funding conditions.

## How PledgeVault Works

PledgeVault follows a straightforward campaign lifecycle:

1. **Create a campaign:** A creator deploys a campaign with a funding target and deadline.
2. **Contribute:** Supporters connect their wallets and contribute using tUSD8, the test stablecoin on Aevum.
3. **Track progress:** The campaign page displays the funding target, amount raised, progress and supporter information.
4. **Goal reached:** If the funding target is reached, the creator can claim the funds after the campaign deadline.
5. **Goal missed:** If the target is not reached by the deadline, supporters can request refunds.

Campaign contributions are held by the campaign smart contract rather than being transferred directly to the creator when supporters contribute.

## Key Features

- **On-chain campaign creation:** Campaigns are deployed as smart contracts.
- **Goal-based crowdfunding:** Each campaign has a defined funding target.
- **Deadline-based campaigns:** Campaigns have a fixed closing date.
- **Stablecoin contributions:** Supporters contribute using tUSD8.
- **Campaign progress tracking:** View the amount raised against the funding target.
- **Supporter history:** View contribution activity recorded on-chain.
- **Conditional fund release:** Creators can claim funds when the campaign's success conditions are met.
- **Refund mechanism:** Supporters can recover contributions when a campaign fails to reach its target.
- **Wallet connectivity:** Users interact with campaigns through supported Web3 wallets.

## Technology Stack

| Layer | Technology |
|---|---|
| Smart contracts | Solidity |
| Contract development | Foundry |
| Frontend framework | Next.js |
| UI library | React |
| Application language | TypeScript |
| Styling | CSS |
| Blockchain interaction | viem |
| Wallet connectivity | wagmi, RainbowKit |
| Data fetching | TanStack React Query |
| Network | QDay Aevum Testnet |
| Payment asset | tUSD8 |
## Network Information

PledgeVault is deployed and tested on QDay Aevum Testnet.

| Network detail | Value |
|---|---|
| Network | QDay Aevum Testnet |
| Chain ID | `44005` |
| RPC URL | `https://rpc-test.qday.info` |
| Explorer | https://explorer-test.qday.info |
| Gas token | tQDAY |
| Payment token | tUSD8 |
| Token decimals | 6 |

Useful links:

- [QDay Website](https://qday.io/)
- [Aevum Testnet Explorer](https://explorer-test.qday.info)
- [Aevum Testnet Faucet](https://faucet.qday.info)

## Verified Testnet Activity

PledgeVault has been deployed and tested on Aevum Testnet.

The following activity has been verified:

| Activity | Result |
|---|---|
| Campaign contract deployment | Successful |
| Campaign creation event | Confirmed on-chain |
| tUSD8 contribution | Successful |
| Contribution event | Confirmed on-chain |
| Campaign funding progress | 1 tUSD8 raised against a 1 tUSD8 target |
| Supporter history | Successfully retrieved from on-chain events |

**Verified campaign contract:**

`0x7968B802809de94f4718daad85729476F199bc4C`

**Relevant deployment block:** `5235351`

**Relevant contribution block:** `5306882`

**Verified transaction hashes:**

| Transaction | Status | Block | Transaction Hash |
|---|---|---:|---|
| Campaign deployment | Successful | 5235351 | `0x7ef419032788dc44dcad3597354dc7e26373a1104264408a0f9292f645cee2a5` |
| tUSD8 contribution (1 tUSD8) | Successful | 5306882 | `0x0956b88f57bddc18c712821da60f111770985994fc850c7666a0521b682484b0` |

**Explorer:** [QDay Aevum Testnet Explorer](https://explorer-test.qday.info)

Search either transaction hash above in the explorer to independently verify its on-chain details.

These details can be independently checked using the [Aevum Testnet Explorer](https://explorer-test.qday.info).

*Note: Live testnet verification has covered deployment and contribution. Claim and refund flows have not yet been independently verified on the live testnet.*

## Project Architecture

The project is organized into the following main areas:

```text
aevum-starter-kit/
│
├── contracts/
│   └── src/
│       └── PledgeVault.sol
│
├── packages/
│   └── aevum/
│       └── Aevum network configuration and helpers
│
├── web/
│   └── src/
│       ├── app/
│       │   └── pledgevault/
│       ├── components/
│       │   └── pledgevault/
│       └── lib/
│           └── pledgevault/
│
├── examples/
├── scripts/
├── tools/
│
├── package.json
├── pnpm-lock.yaml
└── README.md
```

### Main Components

- **Smart contract:** Defines campaign funding conditions, contribution handling, creator claims and supporter refunds.
- **Aevum integration:** Provides network configuration and blockchain interaction helpers.
- **Frontend application:** Provides the interface for creating campaigns, contributing and viewing campaign information.
- **Campaign dashboard:** Displays campaign information and available campaign actions.

## Getting Started

### Prerequisites

You will need:

- Node.js 22 or later.
- pnpm.
- Foundry (`foundryup`).

### 1. Clone the repository

```bash
git clone https://github.com/EM3K4/PledgeVault.git
cd PledgeVault
```

### 2. Install dependencies

```bash
pnpm install
```

If you are setting up the full starter-kit environment, the repository also provides:

```bash
make install
```

### 3. Configure environment variables

Create your local environment file using the provided example:

```bash
cp web/.env.example web/.env.local
```

Configure the required variables according to the project configuration and environment examples.

Do not commit private keys, wallet secrets or other sensitive environment variables.

### 4. Start the application

```bash
pnpm --filter web dev
```

The application should be available at:

```text
http://localhost:3000
```

Connect a supported wallet and select the QDay Aevum Testnet to interact with the application.

## Testing and Development

The repository includes Foundry contracts and TypeScript development examples.

Useful starter-kit commands include:

```bash
make check
```

This runs the repository's configured checks, including contract and project checks.

For frontend type checking:

```bash
pnpm --filter web typecheck
```

## Current Limitations

PledgeVault is an MVP developed for the QDay Aevum Builder Challenge.

The current implementation has the following limitations:

- One funding goal and one deadline per campaign.
- No multiple-stage milestone releases.
- Campaign metadata is currently stored in the frontend's local browser storage, so it is not automatically shared across different browsers.
- The dashboard currently relies on configured campaign addresses rather than automatically discovering every campaign deployed by a wallet.
- Claim and refund functionality still requires further live testnet verification.

These limitations define the current scope of the project and provide direction for future development.

## Future Development

Potential improvements include:

- Multiple milestones and staged fund releases.
- Persistent, decentralized campaign metadata.
- Automatic campaign discovery.
- Improved campaign analytics and transaction history.
- Additional campaign verification and transparency features.
- Expanded wallet and user experience support.

## Challenge Context

PledgeVault is being developed for the **QDay Aevum Builder Challenge**.

The project demonstrates how Aevum Testnet can be used as a settlement layer for transparent, smart-contract-based stablecoin crowdfunding.

The implementation focuses on a working end-to-end campaign funding flow, with on-chain campaign deployment, stablecoin contributions and campaign progress verification.

## License

This project uses the license included in this repository. See [LICENSE](LICENSE) for details.

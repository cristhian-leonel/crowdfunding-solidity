# Crowdfunding — Solidity Smart Contracts

**English** | [Español](README.es.md)

![Tests](https://github.com/cristhian-leonel/crowdfunding-solidity/actions/workflows/test.yml/badge.svg)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.x-yellow)
![Foundry](https://img.shields.io/badge/Foundry-fuzzing-orange)
![License](https://img.shields.io/badge/license-MIT-blue)

Kickstarter-style crowdfunding on Ethereum:

- Anyone can **contribute ETH** while a campaign is active and below its goal, subject to its minimum contribution.
- Each campaign has a public **title** of up to 100 bytes, stored on-chain.
- Campaigns last at most **365 days**, so contributions cannot be locked indefinitely.
- If the **goal** is met by the deadline, the creator has **30 days** to **withdraw** the funds to an address of their choice.
- If the creator misses that window, backers can **claim refunds**, so funds never get stuck.
- If the goal is **not** met, every backer can claim a **refund**.
- Anyone can **create a campaign** through the factory. Each one is a separate contract holding its own funds.
- The creator can **cancel** before the deadline, which opens refunds immediately.

![Campaign list in the web interface](docs/demo.png)

## Sepolia deployment

| Contract | Address | Verified source |
|---|---|---|
| `CrowdfundingFactory` | [`0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1`](https://sepolia.etherscan.io/address/0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1) | [Sourcify](https://repo.sourcify.dev/11155111/0xde100D4d8c5433A9e7d89aD1C8175673a74DF3C1) |
| Sample campaign | [`0x71B6FF72d1fc8be259Eb84b51f70F2c094CCb0Aa`](https://sepolia.etherscan.io/address/0x71B6FF72d1fc8be259Eb84b51f70F2c094CCb0Aa) | [Sourcify](https://repo.sourcify.dev/11155111/0x71B6FF72d1fc8be259Eb84b51f70F2c094CCb0Aa) |

## Design

| Pattern | Where |
|---|---|
| **Pull over push** refunds: one failing recipient cannot block the others | `refund()` |
| **Checks-Effects-Interactions** against reentrancy | `withdraw()`, `refund()` |
| **Factory** that never holds funds or controls campaigns | `CrowdfundingFactory.createCampaign()` |
| `immutable` parameters and custom errors to save gas | `Crowdfunding` |
| `call` with a checked result instead of `transfer` | `withdraw()`, `refund()` |
| Events for off-chain indexing | `Contributed`, `Withdrawn`, `Refunded`, `Cancelled`, `CampaignCreated` |
| Paginated reads | `getCampaigns()`, `getCampaignsByOwner()` |

## Flow

```
           contribute() ──► [Active] ── deadline ──► totalRaised >= goal?
                               │                        │
                               │      yes ◄─────────────┴─────────────► no
                               │       │                                 │
                               │ owner: withdraw()               backers: refund()
                               │                                         ▲
                               └── owner: cancel() ──► [Cancelled] ──────┘
                                                      (immediate refunds)
```

If the goal was met but the owner does not call `withdraw()` before `withdrawalDeadline`, `refund()` becomes available.

## Tests

```bash
npm install
npx hardhat test       # unit tests
npx hardhat coverage   # coverage
forge test             # fuzzing and invariants (requires Foundry: https://getfoundry.sh)
```

**Hardhat:** 61 tests with 100% coverage, including deadline edge cases, access control and a reentrancy attack. They also check that the frontend offers exactly the actions the contract accepts in each state.

**Foundry:** 5 fuzz tests and 4 invariants, checked across random sequences of 200 operations:

- All ETH that comes in leaves exactly once or is still in the contract.
- Until a withdrawal happens, the contract can pay every refund.
- A campaign never pays out both a withdrawal and refunds.
- The creator is only paid if the goal was met and the campaign was not cancelled.

Each sequence also ends by checking that no one's funds stay locked after the withdrawal window.

## Static analysis

Slither runs in CI and fails on medium or high severity findings. It reports none. These minor warnings are accepted on purpose:

| Warning | Why it is accepted |
|---|---|
| `timestamp` | Deadlines span days; a validator can only shift the time by seconds |
| `low-level-calls` | `call` avoids the gas limit of `transfer`, and its result is always checked |
| `reentrancy-events` | State is updated before the transfer; only the event is emitted after it |

The contracts have not been externally audited. Do not use them with real funds.

## Run it locally

```bash
# Terminal 1
npx hardhat node

# Terminal 2
npx hardhat run scripts/deploy.js --network localhost
npx serve frontend
```

The frontend is a static ethers.js page with no build step. Campaigns can be browsed without a wallet. To use MetaMask locally, import one of the test accounts printed by `npx hardhat node`. Those keys are public, so never send them real funds.

The network and factory address are set in `frontend/config.js`. Add `?network=sepolia` to the URL to use Sepolia from localhost.

## Deploy to Sepolia

Copy `.env.example` to `.env` and fill in an RPC URL, the key of a test-only wallet and an Etherscan API key.

```bash
npx hardhat run scripts/check-setup.js --network sepolia   # checks the setup, sends nothing
npx hardhat run scripts/deploy.js --network sepolia
npx hardhat verify --network sepolia <FACTORY_ADDRESS>
```

## License

MIT

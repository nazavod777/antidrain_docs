---
title: What AntiDrain Is
description: Overview of AntiDrain's capabilities and core safety rules for preparing EVM wallet rescue flows.
---

# What AntiDrain Is

AntiDrain is a website for manually preparing EVM wallet rescue flows.

In simple words: the site prepares a rescue transaction, simulates it, calculates how much the gas wallet needs, and sends the reviewed rescue. It can help with moving tokens, NFTs and coins, EIP-7702 delegation removal, permit-based token transfers, and supported DeBank withdrawals.

If you are new to web3 rescue, start with [If You Are New and Your Wallet Was Compromised](/en/beginner-guide). It explains the workflow in plain language before the more detailed pages.

## What the Site Does

- Find what a compromised wallet holds, when you ask
- Help you choose a rescue method
- Create or import a gas wallet
- Prepare the transaction and show a simulation result
- Calculate how much the gas wallet needs
- Send the transaction through the selected network and RPC
- Show logs and the final result

## What the Site Does Not Do

::: warning Important Limitations

- Protect wallets automatically
- Block attacker transactions
- Monitor wallets in the background
- Guarantee fund recovery
- Replace your own checks

:::

## The Main Rule

::: danger Always Verify Before Sending

Always check everything before sending:

- Network
- Safe address
- Gas wallet address
- Wallet addresses you add
- Simulation result
- Gas and fee amount
- Final send screen

If you do not understand what the selected method does, do not send the transaction.

:::

## Minimal Rescue Shape

1. Prepare a new wallet for your safe address.
2. Open the workspace: `https://www.antidrain.me/workspace`.
3. Select the network where the assets are.
4. Add the compromised wallets.
5. Choose what to rescue and the method.
6. Enter the safe address.
7. Create a separate gas wallet.
8. Let the **Check** step prepare the rescue, then run the simulation.
9. Top up the gas wallet only with the amount shown by the site, then send.
10. Check the tx hash and the safe address balance.

Do not rush. In a rescue flow, the correct network, correct safe address, and clear simulation result matter more than clicking quickly.

## What It Costs

On top of network gas, the site takes a fee out of the rescued amount: up to 20% of each token or native withdrawal. Some transfers are charged at $5 per unit instead of a percentage — an NFT transfer, for example.

The percentage is the most taken from one transfer, not a bill for the whole rescue, and the amounts beside it are calculated rather than measured — a token that keeps a cut of its own transfers delivers less. The fee is visible before sending, when you top up the gas wallet on the last step. Every case is covered on [Service Fees](/en/service-fees).

## Next

- [How Your Wallet Was Compromised](/en/wallet-compromised) — what happened, and why you must not top up the affected wallet.
- [Before You Start](/en/prepare) — what to gather first.
- [Glossary](/en/glossary) — if any term is unclear.

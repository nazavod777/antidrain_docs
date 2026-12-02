---
title: Affiliate Link
description: How to create and use affiliate links to earn a share of protocol fees from supported rescue methods.
---

# Affiliate Link

The `/affiliate` page helps create a link with your EVM payout address.

If someone opens AntiDrain through your link and later uses a supported paid rescue method, part of the fee can be paid to your address.

## How to Create a Link

1. Open `/affiliate`.
2. Enter your EVM payout address.
3. Copy the link.
4. Share it with the user.

## Affiliate Wallet Requirements

The payout address must be a normal EVM wallet that you control.

Do not use an address if:

- It is a smart contract
- It has an active EIP-7702 delegation
- The address currently shows delegated code

If you are not sure, check the address in an explorer or through RPC before creating the link. If the address has EIP-7702 delegation, remove it with **Remove delegation** first, then use the address as the affiliate wallet.

## How It Works

The link includes your address in the `?affiliate=` parameter.

When a user opens the site with that link, AntiDrain saves your address locally in the user's browser as the affiliate wallet.

If the user's browser already has another affiliate wallet saved, the new address usually does not replace the old one. The user can clear the saved address on `/affiliate`.

The affiliate wallet is also written into the rescue contract the first time one is created for a gas wallet. When the same gas wallet rescues again on the same network and AntiDrain finds that contract, it reuses it instead of paying to create a new one, and the reused contract keeps the affiliate wallet it was created with. That holds even if the browser no longer has the link saved, the user opened a private window, cleared the saved address, or opened a different affiliate link since. A new gas wallet starts from whatever the browser has saved at that moment.

::: info Fee Split Only

At the fee shown in [Service Fees](/en/service-fees), the affiliate link does not increase the user's total fee. It only changes how an existing fee is split between protocol and affiliate. The **Fund Gas Wallet** panel, on the top-up screen of step 6, shows the rate that applies to your rescue and the calculation made from it; what is finally collected is settled while the transaction runs.

It can still change what ends up being collected. The fee is then paid out to two addresses instead of one, and if the affiliate address cannot accept its share, that share usually goes to the protocol rather than staying with the user.

:::

## Percentages and Rewards

There are two payout types.

### 1. Token Service Fee {#1-token-rescue-fee}

This is a fee in the asset being rescued: in the token itself, or in the network's native coin when the rescue moves a native balance.

When a supported token rescue method applies the standard token fee, and the whole fee is collected:

- Total fee is 20% of the rescued amount
- The user's safe address receives 80%
- Protocol receives 15%
- Affiliate receives 5%

If there is no active affiliate wallet:

- The user's safe address receives 80%
- Protocol receives 20%
- Affiliate receives 0%

Examples:

- If 100 USDT is rescued, the affiliate receives 5 USDT
- If 1,000 TOKEN is rescued, the affiliate receives 50 TOKEN
- If 0.5 ETH is rescued through a supported native transfer-all with the same split, the affiliate receives 0.025 ETH

These figures are the ordinary case, worked out from the percentage. The rate is the most that is taken from a transfer, not a guaranteed amount: a token whose rules refuse part of the fee leaves less to split, and a token that keeps a cut of every transfer delivers less than the arithmetic here to every address involved, yours included. [Service Fees](/en/service-fees#1-token-rescue-fee) explains both.

### 2. Native Service Fee

This is a separate fee in the network's native coin: ETH, BNB, POL, AVAX, and so on.

The site calculates it in fee units. One fee unit is $5, then it is converted into the native coin using the current price.

If an affiliate wallet is active:

- Protocol receives 75% of the native service fee
- Affiliate receives 25% of the native service fee

The rule is the share, not a fixed figure: 25% of whatever the native service fee comes to. When a fee unit is quoted at $5, that works out to $1.25 per unit — but when the site cannot price the native coin it falls back to an estimate, and then a unit is not $5 and the reward is not $1.25.

Examples:

- If the service fee is $5, the affiliate reward is $1.25 in the native coin
- If the service fee is $10, the affiliate reward is $2.50 in the native coin
- If the service fee is $15, the affiliate reward is $3.75 in the native coin

The exact ETH/BNB/POL amount depends on the native coin price when the quote is calculated.

## When the Affiliate Gets Paid

The affiliate receives a payout only when all of these are true:

- The user opened the site through your link
- Your EVM address was saved as the affiliate wallet
- The user reached a paid rescue method
- The selected method supports affiliate fee sharing
- The transaction was sent and executed successfully
- That method actually had a fee that can be split

The affiliate can receive a payout in these cases:

- Supported ERC-20 token rescue where token fee applies
- **Transfer by signature (Permit)** in either of its modes, since the token fee applies to both
- DeBank/Bundler token transfer when that route applies fee split
- DeBank native transfer-all, which is added when a selected pool pays out the native coin: the native balance is swept with the same percentage split, so the affiliate share is taken out of it whenever there is a balance large enough to split
- The native coin a **Transaction builder** rescue returns from the compromised wallet to the gas wallet at the end: it is swept with the same percentage split, so the affiliate share is taken out of it whenever there is a balance large enough to split
- **Transaction builder** / **Withdraw from protocols (DeBank)** calls with native service fee, such as raw calls, NFT/pool actions, or other fee-bearing operations

The affiliate does not receive a payout if:

- The user did not open your link
- The address was not saved or was cleared
- The method is free
- The method does not support affiliate fee sharing
- The transaction was not sent or failed before payout
- The affiliate wallet cannot receive the payout

## Important

::: info Safe Fallback Logic

An affiliate link does not change rescue safety.

If the affiliate wallet cannot receive a native payout or token payout, rescue execution should not break. In that case the affiliate reward may use fallback logic, usually sending that share to the protocol recipient.

:::

## What to Check

Check that:

- The address is correct
- The address is not a smart contract
- The address has no active EIP-7702 delegation
- The full link was copied
- The user opened your link
- `/affiliate` shows the expected saved affiliate wallet for the user
- The method actually supports fee sharing
- The selected method has a fee that can produce a payout

## Next

- [Service Fees](/en/service-fees) — the full fee breakdown.
- [FAQ](/en/faq) — short answers to common questions.

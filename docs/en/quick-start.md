---
title: Quick Start
description: Step-by-step guide through the workspace to rescue wallet assets.
---

# Quick Start

This guide shows the simplest path through the workspace: `https://www.antidrain.me/workspace`.

If this is your first time, read [Before You Start](/en/prepare) first: it covers creating the wallet for your safe address, finding the network, and getting the gas coin. On top of gas, the site takes up to 20% of each token or native withdrawal, and some methods are charged at $5 per unit; the percentage is the most taken from one transfer and the amounts shown are calculated rather than measured, so see [Service Fees](/en/service-fees).

If this is your first web3 rescue, keep three addresses in mind:

- **compromised wallet** — the wallet the attacker can reach, where the assets are now;
- **safe address** — the new wallet only you control, where the assets should arrive;
- **gas wallet** — a clean wallet the site creates for you, which pays the gas and sends the rescue.

::: warning Do Not Top Up the Gas Wallet Early

First reach the top-up calculation on the last step, **Top up and send**. That is where the site shows the needed amount. Then send only that amount.

:::

## 1. Open Workspace

Go to:

```text
/workspace
```

Make sure the correct network is selected. If you need another network, use the network selector at the top of the site.

![The site header: the network selector with the current network, its coin and a MEV PROTECTED mark on the left, the block number and gas price next to it, and the advanced-mode and EN/RU language toggles on the right.](/screenshots/en/04-header.webp)

The **MEV PROTECTED** mark beside the network name means the preset's default connection keeps your transaction out of the public queue — through private routing or because the network has no public mempool. The mark is on the closed selector, so you can see it without opening the list — why it matters is in [How Your Wallet Was Compromised](/en/wallet-compromised). No mark — or switching to **Your own RPC address** — means what bots can see depends on that network and node.

Network checking is mandatory. If tokens are on one network and the site is set to another, that transaction will not rescue those tokens.

## 2. Add the Compromised Wallets

The first step is **Compromised wallets**. Paste the private key of a compromised wallet into **Private key of a compromised wallet** and press **Add**. The key stays in this browser and is never sent anywhere. To rescue from more than one wallet, press **Add another wallet** and repeat.

![The Compromised wallets step with the private key field and the Add button. The field is blurred in this screenshot on purpose.](/screenshots/en/01-compromised-empty.webp)

Each wallet added gets a row that shows its address, whether it has a delegation and its balance. A check that does not get an answer says it could not check, and **Check again** repeats it.

![The same step with one wallet added: the key field is empty again, with Add another wallet below it, and the wallet's row shows its address, No delegation and its balance. The key itself is not shown.](/screenshots/en/02-compromised-added.webp)

Paste only compromised wallets here. The wallet that will pay the gas comes later, on step 4, and is never one of these.

## 3. Choose What to Rescue {#3-choose-an-action}

The second step is **What to rescue**. For each wallet you can press **Find assets**: the site asks DeBank what the wallet holds. Only the address goes to DeBank, never the key, and nothing is asked until you press the button. A token or an NFT the search does not list can be added with **Add by hand**.

The **Advice** box then recommends a method and says why. Choose one under **How to rescue**:

![The What to rescue step: the wallet with its Find assets and Add by hand buttons, the Advice box, and the four method cards, each with a short description underneath.](/screenshots/en/03-assets.webp)

- **Remove delegation**
- **Transaction builder**
- **Transfer by signature (Permit)**
- **Withdraw from protocols (DeBank)**

If you are not sure which one fits, the recommendation is the place to start, and [Rescue Methods](/en/rescue-actions) explains each.

A simple guide:

- The wallet is delegated and there is nothing to move: Remove delegation
- Tokens, NFTs or coins to move: Transaction builder
- The token accepts a signed permit: Transfer by signature (Permit)
- Deposits in DeFi protocols that DeBank lists: Withdraw from protocols (DeBank)

### Pick the Assets {#4-fill-in-the-data}

Under the method cards, the chosen method shows what it will move. Tick the assets, or fill in the tokens and NFTs it asks for. Leave a transfer's recipient empty: it then goes to your safe address from the next step.

## 4. Enter the Safe Address

The third step is **Where to send**. Paste the **Safe address** — the new wallet you prepared, which only you control.

![The Where to send step with the Safe address field.](/screenshots/en/10-destination.webp)

Check the address carefully. The site refuses one of your compromised wallets, the zero address and a token's own contract, and asks you to confirm before sending to a smart contract or a delegated wallet. It cannot tell whether an ordinary wallet is yours: a wrong address sends the assets somewhere you cannot get them back from.

## 5. Create or Import a Gas Wallet {#2-create-or-import-a-donor-wallet}

The fourth step is **Gas wallet**. It pays the gas and sends the prepared rescue.

You can:

- Create a new gas wallet with **Generate Wallet**
- Import one you already have with **Import Wallet**

![The Gas Wallet panel before a wallet exists: the Mnemonic, Private Key and Address fields show dashes, and below them sit Generate Wallet, Import Wallet and Export Backup, then Erase gas wallet in a row of its own. Export Backup and Erase gas wallet are greyed out, each with its reason written under it: "Generate or import a wallet first" and "Nothing to erase yet: this browser is holding no gas wallet. Generate or import one first."](/screenshots/en/11-gas-wallet-empty.webp)

After creating it, press **Export Backup** and save the file. Without a backup, you may lose access to the gas wallet. Then tick *I saved the backup file and can restore the wallet from it*: until it is ticked, the next step stays locked.

![The Gas Wallet panel after the wallet is created: the mnemonic, private key and address fields are filled, the first two with an eye button and a copy button beside them, and the backup confirmation is ticked below. The values are blurred on purpose — the site hides them behind dots by default.](/screenshots/en/12-gas-wallet-created.webp)

The gas wallet should not be your main wallet. It is better to create a new one and keep only the amount needed for the current operation.

## 6. Run Simulation

The fifth step is **Check**. When you open it, the site prepares the rescue by itself — there is no build button. Then press **Run Simulation**: the transaction is tried out before broadcast.

Read the first line of the result before anything else. If it says the check did not finish, nothing was established either way: press **Run the Check Again** rather than changing the transaction. If it says the transaction will likely fail, that is a real answer — do not send until you understand the reason.

A successful simulation does not guarantee recovery, but a failure the check actually measured almost always means you should stop and investigate. Both results, and what to press for each, are in [If Simulation Fails](/en/simulation-funding-sending#if-simulation-fails).

### If the Rescue Cannot Be Prepared {#5-build-the-transaction}

Sometimes the step cannot prepare the rescue at all. It then says why, in one sentence, and nothing has been sent. When the fix is on an earlier step, a button takes you there — for example **Go to: Where to send** when no safe address is set. When the cause is a network answer that did not come, the button is **Try again**.

## 7. Top Up the Gas Wallet {#7-fund-the-donor}

The last step is **Top up and send**, and it starts with the top-up. The **Fund Gas Wallet** panel shows how much the gas wallet needs.

Send only that amount. Do not keep large balances on the gas wallet without a reason.

The native coin for gas depends on the network: ETH on Ethereum/Base/Arbitrum, BNB on BNB Chain, POL on Polygon, and so on.

## 8. Send the Transaction

Before sending, check again:

- Selected network
- Gas wallet address
- Safe address
- Rescue method
- Amount
- Simulation result

After sending, wait for the logs and result state.

If **Send Transaction** stays greyed out and a box above the send buttons explains why — for example, after the page was reloaded in the middle of a send — do not hurry to send again. [Simulation, Funding, and Sending](/en/simulation-funding-sending#after-a-reload-in-the-middle-of-a-send) says when to wait and how to check the gas wallet in an explorer.

Save the tx hash. If the UI closes or the RPC is delayed, the tx hash helps you check the real transaction state in an [explorer](/en/glossary#explorer).

## Next

- [Rescue Methods](/en/rescue-actions) — how the four methods differ.
- [Simulation, Funding, and Sending](/en/simulation-funding-sending) — steps 6 to 8 in detail.
- [Troubleshooting](/en/troubleshooting) — if something did not work.

---
title: Workspace Flow
description: Overview of the six steps in the workspace, from the compromised wallets to sending the rescue.
---

# Workspace Flow

The workspace has six steps, shown in a bar across the top. Go through them in order: a step stays locked until the one before it is done, and the locked button says *Complete the previous step first*.

The first three steps ask what is being rescued, how, and where it goes. The fourth creates the wallet that pays for it. The last two check the rescue and send it. Nothing is sent before step 6.

## 1. Compromised wallets

Paste the private key of each compromised wallet — the wallet the attacker can reach, where the assets are now. The key stays in this browser and is never sent anywhere. You can add several wallets.

As soon as a wallet is added, the site checks it on the selected network: whether it has an [EIP-7702 delegation](/en/glossary#eip-7702-delegation) and what its balance is. A check that does not get an answer says *could not check* rather than "none", and offers **Check again**.

## 2. What to rescue {#2-action-builder}

Here you see what each compromised wallet holds and choose how to rescue it.

- **Find assets** asks DeBank what the wallet holds. Only the wallet's address is sent — never its key — and only when you press the button.
- **Add by hand** adds a token or an NFT the search does not list.

The **Advice** box recommends one of the four methods and says why. You choose the method under **How to rescue**:

- **Remove delegation** — cancels the attacker's EIP-7702 delegation and moves nothing;
- **Transaction builder** — moves tokens, NFTs and coins, and runs any contract call you need — all in one transaction;
- **Transfer by signature (Permit)** — moves tokens that accept a signed permit;
- **Withdraw from protocols (DeBank)** — withdraws deposits from DeFi protocols.

Each method then shows what it will move, and you pick or fill in the assets there. [Rescue Methods](/en/rescue-actions) explains each one.

## 3. Where to send

Enter the **Safe address**: a wallet only you control, where the rescued assets go. Every method that moves assets delivers there by default.

The site checks the address before you can go on. It refuses one of your compromised wallets, the zero address and the contract of a token you are rescuing. If the address is a smart contract or a delegated wallet, it explains the risk and asks you to confirm before you go on.

**Remove delegation** moves nothing, so with that method this step only says *This rescue moves nothing, so no address is needed.* and counts as done.

The same happens with **Transaction builder** when every transaction on **What to rescue** names a recipient of its own. Then the step says *No row in this batch uses a safe address from this step: each one names where it goes. So none is needed here.* and counts as done as well.

## 4. Gas wallet {#1-donor-wallet}

Create or import the gas wallet: a new, clean wallet that pays the network fee and sends the rescue. It is not the safe address, and it is never one of the compromised wallets.

Press **Export Backup**, check the file is really saved, and tick *I saved the backup file and can restore the wallet from it*. The next step stays locked until that box is ticked. Do not top the gas wallet up yet: step 6 says how much it needs. [Gas Wallet](/en/donor-wallet) covers this step in detail.

## 5. Check {#4-simulation}

Simulation checks the transaction before anything is sent.

### How the Rescue Is Prepared {#3-build}

There is no build button. When you open this step, the site prepares the rescue from what you entered on steps 1–4: it reads the chain, signs any Permit in this browser, and assembles the transaction. You see *Preparing your rescue: reading the chain and signing permits in this browser…* and then *Your rescue is prepared*.

If it cannot be prepared, the step says why and, where the fix is on an earlier step, offers a button that goes there — for example **Go to: Where to send**; otherwise it offers **Try again**. Nothing has been sent at that point.

Then press **Run Simulation**. If it succeeds, you can move on to step 6. If it fails, understand the error first — unless it reports that the check did not finish, which establishes nothing and simply asks to be run again.

## 6. Top up and send

The last step has two parts, and the step bar names the one you are on: **Top up**, then **Send**.

### Top up {#5-fund-donor}

The **Fund Gas Wallet** panel shows how much the gas wallet needs. Send that amount of the network's coin to the gas wallet, then refresh the balance.

### Send {#6-send}

The site sends the rescue. Before sending, check all details. After sending, watch the log and the transaction hash. [Simulation, Funding, and Sending](/en/simulation-funding-sending) covers both parts.

## Can You Go Back?

Yes: press an earlier step in the step bar.

What you change on steps 1–3 is kept, but a transaction already prepared on **Check** is of the old entries: the site discards it, prepares the rescue again from what you entered now, and you run the simulation again. Replacing the gas wallet does the same. While a rescue is being sent, the entries cannot be changed.

## Next

- [Rescue Methods](/en/rescue-actions) — which method to choose.
- [Simulation, Funding, and Sending](/en/simulation-funding-sending) — the last two steps.
- [Glossary](/en/glossary) — what the terms mean.

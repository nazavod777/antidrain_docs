---
title: If You Are New and Your Wallet Was Compromised
description: Beginner-friendly introduction to AntiDrain's workflow for rescuing compromised wallets.
---

# If You Are New and Your Wallet Was Compromised {#if-you-are-new-and-your-wallet-is-at-risk}

This page is for the moment when you do not know many web3 terms yet, but you need to understand what AntiDrain expects from you.

The basic idea is simple: add the compromised wallet, choose what to rescue and how, enter a new safe address, create a separate gas wallet, check the rescue with simulation, top the gas wallet up only for gas, and send.

## Stop and Prepare First

::: warning Prepare Before Starting

Before you start, prepare:

- A clean browser without unnecessary extensions
- The correct site links: the workspace is `https://www.antidrain.me/workspace`, the docs are `https://docs.antidrain.me`
- A new wallet for your safe address, where rescued funds should arrive
- The networks where your assets are located, such as Ethereum, BNB Chain, Base, or Arbitrum
- Token or NFT contract addresses, if you already know what you need to rescue
- A small amount of native coin for the gas wallet, but only after the last step, **Top up and send**, shows the required amount

:::

The gas coin is needed on the gas wallet, not on the compromised one. Never send gas to the compromised address: it will be swept along with everything else — see [How Your Wallet Was Compromised](/en/wallet-compromised). [Before You Start](/en/prepare) covers how to gather all of this.

If you are using someone else's computer, screen sharing, recording your screen, or working on a device with suspicious extensions, stop first.

## In Very Simple Words

**Compromised wallet** means a wallet whose private key may be known by an attacker.

**Safe address** means the new wallet only you control, where you want the assets to go.

**Gas wallet** means a separate wallet that pays gas and sends rescue transactions. Do not keep large balances on it.

**Gas** means the network fee for running a transaction. Gas is paid in the native coin of the network, such as ETH, BNB, or POL.

**Network** means the blockchain where the assets are. An asset on Ethereum cannot be rescued by a transaction sent on BNB Chain.

**RPC** means the network connection used by the site to read balances, simulate, and send transactions. If the RPC is bad, balances, simulation, or sending may fail.

**Simulation** means a check before sending. It helps you see whether the transaction is likely to work, but it is not a full guarantee.

**Tx hash** means the transaction number. You can use it to find the transaction in a block explorer.

## Which Method to Choose {#which-action-to-choose}

The workspace recommends a method on its second step, **What to rescue**, once it has checked the wallets. The four methods:

Choose **Remove delegation** if the site shows an active [EIP-7702 delegation](/en/glossary#eip-7702-delegation) and you need to remove it. This removes delegated code, but it does not make the old private key safe again, and it moves nothing.

Choose **Transaction builder** if you know which tokens, NFTs or coins to move. **Find assets** can list the tokens for you; an NFT needs its contract address and number, added with **Add by hand**.

For an ordinary token this is the clearest manual path. Ordinary tokens are the [ERC-20](/en/glossary#erc-20) standard: USDT, USDC and most others.

The same method also has a raw contract call mode. It needs [calldata](/en/glossary#calldata) — the call data in hex form. If that phrase means nothing to you, leave that mode alone.

Choose **Transfer by signature (Permit)** if the token supports [permit](/en/glossary#permit) and the site can prepare the signature. Not every token supports this: the site checks each token you add and says whether it accepts a signature.

Choose **Withdraw from protocols (DeBank)** if your assets are deposits in DeFi protocols that **Find assets** shows and the site marks as supported for withdrawal. If an asset is missing or unsupported, do not try to send blindly.

If you do not know what to choose, take the recommendation and start small: find the network and one asset, check the safe address, create a gas wallet, run simulation, and do not send until the result is clear.

## Low-Risk Order of Actions

1. Open `https://www.antidrain.me/workspace`.
2. Select the correct network at the top of the site.
3. On **Compromised wallets**, paste the key of each compromised wallet.
4. On **What to rescue**, choose a method and add only the assets it needs.
5. On **Where to send**, enter the safe address. This should be your new wallet.
6. On **Gas wallet**, create a new gas wallet, save the backup and confirm it. Do not fund it yet.
7. On **Check**, wait for the rescue to be prepared, then press **Run Simulation**.
8. If simulation succeeds, carefully review the summary.
9. On **Top up and send**, top the gas wallet up only with the shown amount plus a small gas buffer.
10. Send only if the network, safe address, amount, and simulation result look expected.
11. Save the tx hash and check the balance of the safe address in your wallet or explorer.

## When You Must Not Continue

::: danger Do Not Send

Do not send the transaction if:

- The wrong network is selected
- You do not recognize the safe address
- The site shows an unexpected address
- The check ran, reported the transaction will fail, and you do not understand why
- The amount is larger than expected
- RPC shows a different chain ID
- The site asks you to confirm continuing past a failure, and you do not understand why
- You accidentally pasted the gas wallet's private key as a compromised wallet

In these cases, go back, check the data, and let the **Check** step prepare the rescue again.

:::

## After Rescue

After a successful send:

- Save the tx hash
- Check that assets arrived at the safe address
- Withdraw leftovers from the gas wallet through Gas Wallet Asset Withdrawal
- Stop using the compromised wallet
- Clear browser data if you used someone else's device

AntiDrain helps you prepare and check the rescue, but you still decide whether to send.

## What It Costs

On top of network gas, the site takes up to 20% of each token or native withdrawal. Some transfers, an NFT transfer for example, are charged at $5 per unit.

The amount is visible before sending, when you top up the gas wallet on the last step. Treat it as a calculation rather than a final bill: the percentage is the most taken from one transfer, less is sometimes collected, and a token that keeps a cut of its own transfers delivers less than the figure shown. Every case is covered on [Service Fees](/en/service-fees).

## Next

- [Before You Start](/en/prepare) — how to create the safe address, find the network, and get the gas coin.
- [Quick Start](/en/quick-start) — eight steps from the compromised wallets to the send.
- [Glossary](/en/glossary) — what the terms mean.

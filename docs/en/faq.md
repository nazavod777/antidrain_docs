---
title: FAQ
description: Answers about AntiDrain — what it can and cannot recover, keys, the gas wallet, EIP-7702 delegation, Permit and simulation.
---

# FAQ

## Will AntiDrain block an attack automatically?

No. AntiDrain does not monitor wallets and does not block transactions automatically. You prepare and send every rescue yourself.

## Can AntiDrain recover funds that were already stolen? {#already-stolen}

No. AntiDrain can only move what is still on the compromised wallet at the moment you send. It cannot reverse a confirmed transaction, trace the thief or bring back anything that has already left the wallet. If a drainer empties the wallet the moment funds arrive, the rescue can fail; see [How Your Wallet Was Compromised](/en/wallet-compromised).

## I am completely new. Where should I start?

Start with a new wallet for your safe address and `https://www.antidrain.me/workspace`. Select the network, add the compromised wallet, choose one clear method, create a gas wallet, run the simulation on the **Check** step, and do not send until you understand the summary.

## Do my keys leave the browser?

The site is a client-side app. Keys are used in the browser. This does not remove browser, extension, XSS, or local storage risks.

## Can I use my main wallet as the gas wallet? {#can-i-use-my-main-wallet-as-the-donor}

Technically yes, but it is safer to use a separate gas wallet with only the required amount.

## Where should rescued funds go?

To your safe address: a new wallet only you control. Every method delivers there. Do not send funds back to an address whose private key may be stolen.

## When should I top up the gas wallet? {#when-should-i-fund-the-donor}

After a successful simulation, on the last step, **Top up and send**. The site shows **Total to Fund** and **Remaining to Fund**. Before that, do not keep a large balance on the gas wallet.

## Why is the amount to top up higher than usual?

On some networks the network's answer for this rescue, with a safety margin added, comes out above the site's usual gas estimate, so the site used the larger figure. The top-up screen says so in a notice above the amount. Top up only what **Remaining to Fund** shows, and nothing if it is zero. Gas set aside for the rescue but not used by it is not charged: it stays on the gas wallet, and you can withdraw it afterwards. See [When the Amount Is Higher Than Usual](/en/simulation-funding-sending#when-the-amount-is-higher-than-usual).

## What should I do after a successful rescue?

Check the safe address balance, save the tx hash, withdraw leftovers from the gas wallet, and stop using the compromised key. Erasing the gas wallet is the one step that waits: the text above **Erase keys from this browser** has to say the network has confirmed the rescue is permanent first. The site keeps checking that by itself for as long as the sending step is open; there is nothing to press.

## The transaction is confirmed. Why can I not erase the gas wallet? {#the-transaction-is-confirmed-why-can-i-not-erase-the-donor-wallet}

Because for a while — from a few seconds to about half an hour, depending on the network — a network can still reshuffle its most recent blocks, and a transaction reshuffled away stops having happened. The gas wallet holds the only key that could send the rescue again if that happens, so the site will not let you throw it away until your transaction is proved permanent. The same check guards **Generate Wallet** and **Import Wallet**, because a new gas wallet is written over the stored one. Nothing is wrong and nothing is lost — press **Erase and reload** again later; where the site knows how long your network usually takes, the dialog's notice says so. Read the notice the dialog adds before you settle in to wait, though: if it says the transaction is not in a block yet and the place in the queue it was signed for is still free for it, the send step can replace that transaction rather than wait it out. Both cases are covered in [Why an Irreversible Step Can Be Withheld](/en/donor-wallet#why-an-irreversible-step-can-be-withheld) and [After Sending: Is the Transaction Permanent?](/en/simulation-funding-sending#after-sending-is-the-transaction-permanent).

## The transaction has been sent and is not in a block. What can I do?

Press **Check again** first — it sits in the line above the buttons at the bottom of the **Send** screen. It costs nothing, it asks the network afresh, and a transaction that has simply arrived ends the question on its own. If that same line also says the place in the queue your transaction was signed for is still free for it, there is a second button beside it — **Replace with a higher gas price** — which rebuilds the rescue for that same place in the queue and outbids what is waiting there.

Do not send the rescue a second time yourself. A second transaction from the gas wallet takes the *next* place in the queue and waits behind the first, so you would pay for both and arrive no sooner. The full answer, including what to do when a network turns a replacement down, is [Sent, Not in a Block Yet, and Replaceable](/en/simulation-funding-sending#sent-not-in-a-block-yet-and-replaceable).

## Why do I need simulation?

Simulation helps check that the transaction looks executable before sending it to the network.

## Simulation succeeded. Is that a guarantee?

No. It is only a check at the time of simulation. Network state can change.

## What is EIP-7702 delegation?

It is a mechanism where an account can temporarily act through delegated code. **Remove delegation** clears that delegation, but it does not change the private key.

Simpler: it is like a program connected to the account. Remove delegation disconnects it, but if the private key was stolen, the old wallet is still unsafe.

## What is Transfer by signature (Permit)? {#what-is-permit-rescue}

It is a rescue method that uses a token permit signature if the token supports that approval method. The signature is made on the **Check** step, in your browser.

Not every token supports Permit. If the site says a token does not accept a signature, or that the check did not get an answer, fix that first and do not send blindly.

## What is Withdraw from protocols (DeBank)? {#what-is-debank-withdraw}

It is a rescue method that uses what **Find assets** found through DeBank to prepare withdrawals from DeFi protocols.

If DeBank does not see an asset or the site says a position cannot be rescued, that asset is not ready for automatic withdrawal through this method.

## What is a native token?

It is the main coin used for gas on a network: ETH, BNB, POL, and similar coins. ERC-20 tokens like USDT or USDC usually do not pay gas.

## What is RPC?

It is the connection to the network. Through RPC, the site reads balances, checks chain ID, runs simulation, and sends the transaction. If RPC is bad or unavailable from the browser, choose another one: open **Your own RPC address** in the network selector in the header and enter another address. [RPC Does Not Work](/en/troubleshooting#rpc-does-not-work) walks through it.

## What if I have a tx hash but the UI shows an error?

Check the tx hash in an explorer. Sometimes the transaction was already sent, but the UI or RPC could not wait for confirmation. If the card shows two hashes, look up both — see [When the RPC Answers With a Different Hash](/en/simulation-funding-sending#when-the-rpc-answers-with-a-different-hash).

## What if I am not sure?

Do not send the transaction. First check network, addresses, amounts, simulation, and transaction details.

## Next

- [Glossary](/en/glossary) — what the terms mean.
- [Troubleshooting](/en/troubleshooting) — if something is not working.
- [Quick Start](/en/quick-start) — the step-by-step path.

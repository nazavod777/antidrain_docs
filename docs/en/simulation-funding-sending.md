---
title: Simulation, Funding, and Sending
description: The last two steps — Check, where the rescue is prepared and simulated, and Top up and send, where the gas wallet is funded and the rescue goes out.
---

# Simulation, Funding, and Sending

This page covers the last two steps of the workspace: step 5, **Check**, and step 6, **Top up and send**. Nothing goes to the network before step 6.

## Step 5: Check {#simulation}

This step does two things, one after the other. First the site prepares the rescue from what you entered on steps 1–4. Then you simulate it: the site runs the transaction as a trial, without sending it, to see whether it would work.

### How the Rescue Is Prepared

There is no button to build the transaction. As soon as you open **Check**, the site prepares the rescue by itself:

1. it reads from the network what this method needs — for **Remove delegation**, each wallet's transaction count and whether it is delegated; for **Transfer by signature (Permit)**, whether each token accepts a permit. Only addresses go out in those reads, never a key;
2. for **Transfer by signature (Permit)**, it signs the permits in this browser, with the key of the compromised wallet you pasted on step 1;
3. it assembles the transaction.

While it works, the step reads *Preparing your rescue: reading the chain and signing permits in this browser…*. When it is done, it reads *Your rescue is prepared*, and the simulation appears in its place.

If you go back and change something on an earlier step, the rescue prepared from the old entries is discarded. The next time you open **Check**, it is prepared again from what you entered now, and you simulate it again.

### When the Rescue Cannot Be Prepared

If something stops the preparation, the step says why in one sentence and offers one button. Nothing has been sent at that point, and nothing has been spent.

**The button tells you where the fix is.** When it reads *Go to:* and the name of a step — **Go to: What to rescue**, **Go to: Where to send** or **Go to: Gas wallet** — the thing to fix was entered on that step. Press it, put it right, and come back to **Check**: the rescue is prepared again by itself. When the button reads **Try again**, nothing earlier is wrong, and pressing it repeats the preparation on this step.

Sentences that send you back to an earlier step include:

- *Nothing is selected to rescue.* — pick what to rescue on **What to rescue**.
- *None of the selected wallets has a delegation to remove.* — **Remove delegation** has nothing to do for these wallets, so choose another method on **What to rescue**.
- *A selected token does not support permits. Remove it or choose another method.*
- *A permit token has no amount yet: its balance was not filled in. Enter the amount in base units.*
- *The asset search is too old: balances may have changed. Search again.* — press **Find assets** again on **What to rescue**.
- *The safe address has a warning you have not accepted yet. Read it before anything is sent there.* — read it on **Where to send**.
- *The gas wallet is one of the compromised wallets. Use a new, clean gas wallet.* — replace it on **Gas wallet**.

Sentences answered with **Try again** include:

- *Whether a wallet is delegated is not known yet.* — a reading is still on its way. Wait a moment, then press **Try again**.
- *Whether a token supports permits could not be read.* or *The transaction count of the wallets listed below could not be read.* — the network did not answer; the second one lists the wallets under it. If pressing **Try again** brings the same sentence back, open **Your own RPC address** in the network selector in the header and enter another [RPC](/en/glossary#rpc) address for this network.
- *The network selected in the header refuses requests from a browser, so the wallets could not be checked. Choose another network in the header’s network selector, or open “Your own RPC address” there and enter another address, then try again.* — do what it says; trying again with the same address will not help.
- *A permit has expired.*, *A permit expires too soon to send safely.* or *A permit could not be signed.* — this step makes the signatures itself, so **Try again** signs them afresh. Once the rescue is prepared, signatures that run short get a sentence of their own and the **Sign again** button instead — see [When Permit Signatures Are Expiring](#when-permit-signatures-are-expiring).
- *Your rescue could not be prepared. Nothing was sent.* — something went wrong that has no sentence of its own.

### Running the Simulation

Once the rescue is prepared, press **Run Simulation**. There is nothing to set up before it runs, and no fields to fill in. The site may use a separate [RPC](/en/glossary#rpc) connection for simulation and try another permitted connection if that check is unavailable. This does not change the RPC used to send your transaction; simulation needs no separate account or settings.

It can help detect:

- Wrong address
- Wrong network
- Missing balance
- Contract revert
- Gas issue
- Unsupported flow

With the header toggle on **Advanced**, this step also shows the gas price fields. Changing one discards the prepared rescue and prepares it again at the new price, so run the simulation again afterwards.

### When the Plan Can No Longer Be Sent

Sometimes **Check** opens on a plan prepared earlier that the site will no longer send, and says so above it: *This plan can no longer be sent: it was prepared before an update, or from entries that have changed since. Prepare it again from what you entered now, or start over.* You can still look at it and simulate it, but nothing will be sent from it.

The site sends a plan only when it can prove which entries the plan was prepared from, and that those are the entries you have now. It keeps a plan it cannot prove on screen, read-only, in three cases:

- **It was prepared by an earlier version of the site** — from before plans recorded what they were prepared from, or with that record in an older format this version cannot compare. Nothing it can check says what this plan is for, so it is not sent.
- **You changed an entry on an earlier step after this plan had been sent from this tab** — fully, partly, or in a send a reload interrupted. The plan stays so that what was sent, and how it ended, can still be followed, but it is not sent again.
- **You changed an entry, and the site cannot find out from its record whether this plan was sent** — this browser will not let it read the record, or the record it reads cannot be matched to this plan. The site cannot tell whether a send of it is on its way, so it keeps the plan rather than throw away something that may have gone out — even when, in fact, it was never sent. Before you prepare it again, look up the gas wallet in an explorer, as [described below](#how-to-look-up-the-gas-wallet-in-an-explorer), to see whether anything was sent from it for this rescue.

A changed entry on its own does not do this. When the site's record says plainly that the plan was never sent, the site simply discards it, and **Check** prepares a new one from what you entered now — see [How the Rescue Is Prepared](#how-the-rescue-is-prepared). And a plan that still matches what you entered is kept, not made view-only, even when the site cannot read that record. **Send Transaction** still stays greyed out until the record can be read or you have checked the gas wallet yourself — see [When the Site Cannot Read Whether This Rescue Was Already Sent](#when-the-site-cannot-read-whether-this-rescue-was-already-sent).

- **Prepare again** discards that plan and prepares a new one from what you entered now. Your entries and the gas wallet stay; simulate the new plan as usual.
- **Start over** discards the plan and everything you entered about the compromised wallets, what to rescue and where to send it. It asks first, in a window titled **Start the rescue over?**: the compromised wallets' keys you pasted are removed from this tab, so you will paste them again on step 1, and the gas wallet and its backup stay. **Keep this plan** closes the window and changes nothing. If this browser does not let the erase finish, a box says so — see [What Start Over and Finish Erase](#what-start-over-and-finish-erase).

On the top-up and send screens, the same plan carries a box titled **This Plan Can No Longer Be Sent**. Its **Prepare again** button takes you back to **Check**, where the plan is prepared again. When the site knows this plan was already sent from this tab, there is no box there: the **Send** screen keeps showing that send and how it ended, as before. When it only cannot rule a send out, the box is shown.

### When Permit Signatures Are Expiring

A **Transfer by signature (Permit)** rescue carries signatures that expire. If too little time is left to top up the gas wallet and send the rescue before they do, **Check** says so: *The Permit signatures in this plan expire too soon to fund the gas wallet and send the rescue before they do. Sign them again: the rescue is prepared again from your draft with new signatures, and you simulate and approve it as before.* Press **Sign again**. Until you do, **Run Simulation** is not available.

The same can happen after you have moved on. Then the top-up or send screen says *The Permit signatures this plan relies on expire too soon to fund the gas wallet and send it. Planning again will not help: go back to the Check step, sign the permits again and approve the new plan.* — or, on the send screen, that they have expired or are about to — and offers **Return to Check and sign again**. It takes you back to **Check**, where the rescue is prepared again with new signatures. Running the simulation again does not help here: a signature cannot be extended, only made again.

## If Simulation Succeeds

If simulation succeeds:

1. Check the summary.
2. Make sure the rescue looks as you expect.
3. Press **Proceed to Fund Gas Wallet**.

The top-up screen does not open at once. First the site prepares the final plan, and meanwhile the button says that the plan is being prepared. Depending on the rescue and on your settings, the site may read the current gas price again and ask the network how much gas the rescue needs there. The plan's own ten minutes start only when that is done and the top-up screen opens. A deadline the rescue already carries from **Check** — Permit signatures always have one — keeps running during that time, though, so the time left can be shorter. Go by the countdown the next screens show — see [Transaction plan](/en/glossary#transaction-plan).

A rescue is sometimes sent as two transactions rather than one. The site calls those two the *steps* of the rescue, and a successful result does not always mean the simulation measured both. When it did not, a note under the result says so: the two steps were not checked together, the first was estimated on its own, and the second was calculated rather than measured, so the real cost can differ.

That is a limit on the number, not a problem with the transaction. When you press **Proceed to Fund Gas Wallet**, the site works out the plan's own gas limit for each step — its usual limit, set well above what a step normally costs — and tries to measure the second step on the network before you top up. It compares the measurement with that limit, not with the figure the simulation showed. If the measurement, with a safety margin added, comes out above the limit, the larger figure goes into the amount and the top-up screen says so — see [When the Amount Is Higher Than Usual](#when-the-amount-is-higher-than-usual); it still has to fit the limit the network reports, or the plan is stopped as described below. If it comes out lower, or the step cannot be measured, the plan keeps its usual limit. Either way, the real cost can still come out higher or lower than the simulation's figure. Fund with the buffer the next step already includes, and do not read the total as an exact price.

### Simulated Deliveries to Your Safe Address {#simulated-deliveries}

Under the gas figures, when the simulation attaches a delivery preview, the result card shows **Simulated deliveries to your safe address** (it is omitted when not applicable, such as **Remove delegation**, or when no delivery preview is attached; gas-only and unreadable checks still render the section with one of the explanatory sentences below). When shown with deliveries, it is what the simulation says the rescue delivers to your [safe address](/en/glossary#recipient): the address under the label **Safe address**, and under it one row per asset. A token row names the token and its contract address, and gives the amount; press the address to copy it in full. An NFT row gives its `#` token ID instead of an amount, and an ERC-1155 also shows `×` and how many. If a rescue has several safe addresses, each gets its own group.

Under the amounts the card always says: *Amounts reflect this simulation. Actual amounts can change, including when a token charges a transfer fee.* Read the figures as a trial run's answer, not as a receipt: nothing has been sent, and the amounts are shown in plain ink with no tick on purpose. Hover over an amount to see it with every digit.

A few lines explain where a figure comes from:

- *Token-reported transfer* marks a row the site read only from the token's own log, not from the rescue contract's measurement. If the token's log and the measurement disagreed, the card says *The token reported a different amount. Shown is the balance change measured in the simulation.*
- When the site does not know a token's decimals, it shows the plain whole number followed by *base units*, instead of guessing a scale.
- *Native currency is shown where the rescue contract reported a payout.* A native amount appears only when the contract reported it.
- *Native payouts to the gas wallet are outside this preview.* The network's coin that a **Transaction builder** batch leaves on the gas wallet is not in this list, because it does not go to your safe address.
- *Some delivery details could not be verified from the simulation logs.* The list is shown, but it may be incomplete. If it holds no rows at all, that does not say that nothing arrives — only a complete read can say that, and it is the one that gets the warning below.

If the simulation passed, its logs were read in full and they showed no delivery to the safe address, the card shows a warning with the safe address beside it: *The simulation showed no delivery to this safe address. Review the assets and destination before continuing.* The simulation passing is announced as *Simulation passed; no delivery to your safe address.* This does not block you — it asks you to check the assets and the address on the earlier steps before you go on.

In some cases there is a single sentence instead of a list:

- *This check could estimate gas but could not show deliveries to your safe address.* The check priced the gas only, so there was nothing to read.
- *The check ran, but the delivery details could not be read.*
- *This batch uses destinations set on its rows. Review the addresses on those rows.* A **Transaction builder** batch whose rows each name their own address has no single safe address to show, so the check does not promise one — read the address on each row.
- *The plan changed after this simulation. Run Check again to see delivery details.* The plan you approve is not the one the simulation read, so its amounts are not shown.

If the preview itself could not be loaded, the card says *Delivery preview could not be loaded. You can still continue.* and nothing else on the step is affected.

### When the Plan Is Stopped Over Gas

After you press **Proceed to Fund Gas Wallet**, the site can still stop the plan. Then the top-up screen does not open, and **Check** shows an error card saying the final plan could not be prepared, with a sentence under it giving the reason. Two of those reasons are about gas. Both can appear only when the network's answer for this rescue, with the safety margin added, comes out above the site's usual estimate — see [When the Amount Is Higher Than Usual](#when-the-amount-is-higher-than-usual).

- **The rescue needs more gas than one transaction may use there.** With the safety margin added, the rescue came out above the limit this connection reports for one transaction, so the plan cannot be sent. That limit can be the network's own, or a lower one the [RPC](/en/glossary#rpc) sets for itself, so another RPC address can let the same plan through. Open **Your own RPC address** in the network selector in the header and enter another address for this network — [RPC Does Not Work](/en/troubleshooting#rpc-does-not-work) shows how. A new address takes the rescue back to **What to rescue** and discards the plan: check what is selected there, then go on through the steps to **Check**, where the plan is prepared again through the new address. If it stops the same way there, try an address from another provider: several providers can set the same lower limit while another one accepts the plan, so a few matching refusals do not mean every address will refuse.

- **The network did not say how much gas one transaction may use.** The rescue needs more gas than usual, and the site does not approve a larger amount it cannot check against a limit — and this time the network did not name one, so the plan was stopped. Try again on the same address first: press **Run Simulation**, then **Proceed to Fund Gas Wallet** again. If it stops the same way, change the RPC address as described above.

Either way, the card says that no transaction of this plan was sent: none was broadcast, and this attempt spent nothing from the gas wallet. To measure the rescue, the site does show the RPC what the rescue would do, but nothing of it is sent to the network as a transaction.

## If Simulation Fails

**Two different things end up here, and they are not the same news.** One is an answer: the check ran, it ran your transaction as a trial, and the trial did not succeed. The other is the absence of an answer: the check never finished — the network did not reply, what came back could not be read, or the request never got out — so nothing was established about your transaction at all, in either direction.

The site shows a different card for each, because what to do next is different. **The card's first line says which one you have**, and the colour of the card says it a second time:

- **The check ran and the transaction failed.** The first line reads *This transaction will likely fail on-chain.* The card behind it is tinted amber, and that line is amber too. Yours is [When the Check Says the Transaction Will Fail](#when-the-check-says-the-transaction-will-fail).
- **The check did not finish.** The first line reads *The check did not finish, so nothing is known about this transaction yet.* The card behind it is plain grey, with no amber in it at all, and that line is in ordinary text rather than amber. Yours is [When the Check Did Not Finish](#when-the-check-did-not-finish).

Go by the sentence if the two look the same colour to you. A high-contrast mode turned on in your system replaces the site's palette with its own, and the amber goes with it — then the wording is the whole of the difference. Where there is colour, read it off the block the sentence sits in rather than off the buttons: with the header toggle on **Advanced**, both cards grow the same amber tick box and amber button underneath, because going on is the cautious act either way.

### When the Check Did Not Finish

The check did not run to an answer. The site could not reach the network it checks through, or what came back was not something it could use, or the request never went out — or the plan that was prepared produced no transaction to check in the first place. Whichever it was, nothing was established about your transaction: not that it would work, and not that it would fail.

**The card's own sentence says which of those it was, and that is what decides your next move.** There are four of them, and they do not ask for the same thing:

- *The network did not answer the check.* Nothing came back at all. The connection is the thing to work on, and the rest of this section is about doing that.
- *The check did not come back with a usable answer.* Something did come back, and it could not be used. A different connection does not mend this one, and what is wrong may well be in the transaction — so the sentence asks you to review the transaction **and** to check again afterwards. What goes into the transaction is what you entered on **What to rescue**, **Where to send** and **Gas wallet**. Advanced mode shows what actually came back.
- *There was no transaction to check: this plan produced none.* This is the one case where checking again cannot help, because there was never anything to run. The sentence sends you back to **What to rescue**: look at what is selected there.
- *The check could not be completed.* Nothing beyond that is known. Press **Run the Check Again**, and advanced mode shows the technical details.

**Press Run the Check Again first**, unless the sentence says there was no transaction to check. The button sits inside the simulation card, under its text. It costs nothing, sends nothing to the blockchain, spends no gas, and runs exactly the check that did not finish. A check that did not get through once very often does on the next try, so this is the first move rather than the last resort. While it runs, the card disappears and the **Run Simulation** button above shows that a check is in progress; the answer comes back in the same place. (The send step, described much further down this page, has a **Check again** button; it asks about a transaction that has already gone out.)

If there is no **Run the Check Again** button in the card at all, it is because **Run Simulation** above is blocked for some reason — the retry is the same check, so it is never offered where that button cannot run. The reason is already on screen: in a line right under that button, or — when the step already says it in a note of its own, such as *Your rescue is not prepared yet. This step prepares it from the steps before it.* — in that note. Put right what it names, and run the check from there.

If the same card still says the network did not answer, the site may already have tried other permitted simulation connections. **Run the Check Again** may help; if it keeps failing, check your connection, then open **Your own RPC address** in the network selector in the header and try another [RPC](/en/glossary#rpc) address for this network. A simulation that could not finish is not evidence that the transaction itself will fail.

::: tip An Open Question, Not a Verdict

This card is not the other one worded gently. Nobody ran your transaction, so nothing here says it would fail — and, just as much, nothing here says it would work. Read it as a question still open rather than as bad news: the rescue you are in the middle of is exactly where it was, and the compromised wallet is still the thing that needs you.

:::

**You can go on without the check, and that takes Advanced mode.** In simple mode there is no button for it; in its place the card says *Going on without a finished check is blocked by default. Switch to Advanced mode if you want to send this transaction unchecked.* Set the header toggle to **Advanced** and the card gains a **Gas Limit** field, a tick box, and a button reading **Continue Without the Check**. The **Gas Limit** arrives filled in with a suggested figure, so there is nothing you have to work out.

Read the tick box before you tick it: *I understand nobody checked this transaction, and I am going on without knowing whether it will work.* That is the whole of what you are agreeing to — not that the transaction is bad, only that nobody established anything either way. Until it is ticked, **Continue Without the Check** stays disabled and says why: *Confirm you are going on without a finished check.*

If the transaction then does fail on-chain, what it costs you is the gas it spent getting there, and the time. That is the case for pressing **Run the Check Again** a few times and trying another RPC first: the check is the cheap place to find a problem, and sending is the expensive one. It is also the case for the button existing at all — when your own connection will not answer, there is no second one to switch to, and a rescue abandoned half-way costs more than a failed transaction does.

### When the Check Says the Transaction Will Fail

Here the check finished, and the answer is the bad one. Your transaction really was run as a trial, and the trial did not succeed: the contract reverted it, or the trial run came back failed. So *This transaction will likely fail on-chain.* is a measurement rather than a guess, and that is what earns the warning.

**There is no Run the Check Again button on this card, and that is deliberate.** Running the same check a second time asks the same question of the same network and gets the same answer back. What changes the answer is changing something about the transaction, and that is what the list below is for.

::: danger Do Not Send

Do not send blindly.

Check:

- Selected network
- RPC
- Gas wallet address
- Safe address
- Balances
- Private keys entered
- Whether the chosen method supports these assets

The button at the bottom of this card — **Continue Anyway** — is only for someone who understands the error.

:::

**What you change, you change on the step where you entered it.** What to rescue and the method are on step 2, the safe address on step 3, the gas wallet on step 4; the network and the RPC are in the network selector in the header, the RPC behind **Your own RPC address**. The row of numbered steps across the top of the page takes you to each — on a phone that row shows only the numbers, so look for the number. When you come back to **Check**, the rescue is prepared again from what you entered now; then run the simulation again.

**Continue Anyway** is built like **Continue Without the Check** on the other card and means something else. It needs the header toggle on **Advanced** in the same way, and it has a tick box of its own — but that tick box says something stronger: *I understand this transaction was not verified by simulation and may fail or spend funds unexpectedly.* What differs is what you accept by pressing it: here, a risk somebody measured; there, the absence of a measurement. This is the one to be slow about.

## Step 6: Top Up and Send

Step 6 is one step on two screens, and the step bar names the one you are on: **Top up**, then **Send**. You reach it from **Check** by pressing **Proceed to Fund Gas Wallet**.

### Top Up {#fund-donor}

The **Fund Gas Wallet** panel shows how much the gas wallet needs before the rescue can be sent.

The gas wallet usually needs funds for:

- **Estimated Gas Cost**
- **Native Value to Send**, if the rescue sends native currency
- **Native Service Fee**, if there is one
- A buffer for gas price changes

The panel adds these up as **Total to Fund**, and under it shows **Remaining to Fund**: the total minus what the gas wallet already holds (or `N/A` while the balance or total is unknown). Send the **Remaining to Fund** amount of the network's coin to the gas wallet address the panel shows — and nothing, if it is zero — press **Refresh balance**, and once the balance is enough, press **Proceed to Send**. If the balance check fails, the panel retries automatically and, if that still fails, offers **Retry balance check** under **Gas Wallet Balance**.

Under the address the panel also shows a QR code of it, with a reminder to send only the network's own coin on the network the plan uses. To top up from another device, scan the code with that device's wallet app. On narrow screens the code is collapsed behind the **QR code** toggle until you open it. Tokens, and the same coin on a different network, do not count toward the top-up.

If the native service fee quote could not load, the panel withholds the total instead of showing zero and keeps **Proceed to Send** disabled even if the gas wallet already holds funds — the line under it reads *Service fee quote failed. Retry before continuing.* Check your connection and press **Retry service fee quote** so the panel can calculate the total and unlock **Proceed to Send**.

Use the figure this plan shows you. The estimate is worked out for the route this particular rescue takes, so the same wallet and the same token can need a different amount on another run — an amount you remember from last time is not a substitute for the one on screen.

The same panel can also list **Token Service Fee**, and that one is not part of the total. It is a percentage of what the rescue moves, taken out of the rescued assets when the transaction runs rather than out of the gas wallet's balance — and some of its rows carry an extra line saying the fee may not be charged at all. [Service Fees](/en/service-fees#when-a-fee-row-says-it-may-not-apply) explains both.

Read that percentage as the most that transfer will be charged. Less can be collected, for reasons the site cannot see beforehand, and the amounts beside it — including the **Calculated recipient share**, which is what is meant for your safe address — are worked out from the rate rather than measured. They do not include what the token itself charges for a transfer, so what reaches your safe address can be lower than the figure on screen. [Service Fees](/en/service-fees#1-token-rescue-fee) works through why.

Below the fee lines, the panel can also show **Simulated deliveries to your safe address** — the same answer the simulation gave on **Check**, folded away and reconciled against the approved plan (if the plan changed after the simulation, it shows the plan-changed notice instead of stale figures). The heading line already names the first two amounts, so you see what is being rescued without opening anything; press it for the full list, with each safe address and each token's contract address. It opens by itself when some details could not be verified or when the simulation showed no delivery to the safe address. The sentence *Amounts reflect this simulation. Actual amounts can change, including when a token charges a transfer fee.* stays on screen under it even while it is closed, so the amounts never appear without it. Inside the delivery preview, rows come from two different sources, and neither is the same kind of figure as the **Calculated recipient share** shown separately above in the **Token Service Fee** list. A row the rescue contract measured is a balance change it saw at your safe address during this simulation, so it already reflects any transfer fee the token applied in that trial run — although balances, prices and the token's own transfer fee can still change before you send. A *Token-reported transfer* row shows whatever amount the token itself wrote in its own transfer log; the contract did not measure the balance change for it, so it can differ from what actually arrives. By contrast, **Calculated recipient share** in the **Token Service Fee** list above is only the service-fee arithmetic — the share left after the percentage, worked out from the rate without the token's own transfer fee — and stays separate from the delivery preview (the **Token Service Fee** list still appears even when the delivery preview is hidden). So these figures can differ from each other, and none of them is a receipt. The panel omits the delivery preview when you continued past a failed check with your own gas limit — there is no simulation then — and it keeps the token service fee lines and the gas wallet's address and QR code apart from it: those are what this step charges and asks you to fund, not what arrives at your safe address. The other sentences described under [Simulated Deliveries to Your Safe Address](#simulated-deliveries) appear here too.

### When the Amount Is Higher Than Usual

Before the amount is shown, the site may ask the network how much gas this rescue needs, add a safety margin to the answer, and compare the result with its usual estimate. Usually the estimate is enough, and nothing changes. On some networks the rescue needs more — for example, after the network has started charging more for some operations — and then the measured, larger figure goes into the amount. The safety margin alone can be what tips it over. The panel says so in a notice above the figures: the network needs more gas than usual for this rescue right now, so the gas in the amount was measured on the network itself and the amount is higher than the usual estimate.

That is expected, not a sign that something is wrong. Every transaction states the most [gas](/en/glossary#gas) it may use, and gas set aside for the rescue but not used by it is not charged. That is about the gas part of the amount: the amount can also include native coin the rescue sends and a native service fee, which are not part of the gas. Top up what **Remaining to Fund** shows, as always — nothing more if it is zero. Whatever gas the rescue does not use stays on the gas wallet, and you can take it back afterwards with [Gas Wallet Asset Withdrawal](/en/asset-manager).

With the header toggle on **Advanced**, the notice also shows the figures behind it. There is one line for each step whose limit the measurement raised, named *Deploying the rescue contract* or *The rescue transaction*. A step that was measured and still fits the usual estimate gets no line, so a two-step rescue can show just one. Each line gives three numbers. The first is what the network answered. The second is that answer with a safety margin added, and it is the most gas the step will be allowed to use when it is sent. The third is the site's usual estimate, for comparison. A last line gives one more figure and says that every limit above was checked against it and fits within it. That figure is what the site read through your RPC address when it asked how much gas one transaction may use. It may be the network's own limit or one the RPC sets for itself, and some RPCs simply repeat the figure they were asked about, so it is not proof of the network's real limit: all the line claims is that every limit above fits under it.

### Send {#send}

The **Send** screen broadcasts the rescue.

Before pressing **Send Transaction**, check:

- Network
- Rescue method
- Gas wallet address
- Safe address
- What the rescue will move
- Gas/funding summary
- Simulation result

After sending, wait for the tx hash and final status. If the page is reloaded before that, read [After a Reload in the Middle of a Send](#after-a-reload-in-the-middle-of-a-send).

Right after a top-up, the network can take a few seconds to show it. Some [RPC](/en/glossary#rpc) addresses pass each request to one of several servers, and the server asked to estimate the gas for a step may not have seen the top-up yet. So before signing that step, the site waits and quietly asks again, for up to about 20 seconds. In simple mode the log says so once for that step: *The network does not show the gas wallet's funds yet — waiting a few seconds for them…* Nothing of that step is signed or spent while it waits (in a rescue of several steps, an earlier one may already have gone through and spent gas). If the funds show up, the send goes on by itself. If they do not (or if an open deadline for that step — the plan deadline on the first step, or a packet or Permit deadline — runs out while waiting), that step stops before signing — with the first of the two messages in [If Sending Fails](#if-sending-fails), or with the expiry message if a deadline ran out first. A plan you went on with in Advanced mode — **Continue Anyway** or **Continue Without the Check** — waits only about 6 seconds, and then continues with the gas limit the plan approved for that step (subject to the remaining checks before sending) instead of stopping.

While the rescue goes out, the button reads **Sending…**. Once the send ends — whether it went through or failed — **Send Transaction** goes away, and two buttons take its place: **Retry — Back to Check** and **Finish — Manage Gas Wallet Assets**. Usually only one of them can be pressed, and a line under the pair says why the other cannot:

- after a send that went through: *Retry is not needed: the transaction is confirmed*;
- after a send that failed: *Finishing needs a confirmed transaction, and this one is not. To try again, press “Retry — Back to Check”*.

If the keyboard focus was still on **Send Transaction** when the send ended — for example, you pressed it with **Enter** — the focus moves to the heading of the result card that appears above, so the next **Tab** carries on from the result instead of jumping back to the top of the page.

Holding a key down does not send twice. A held **Enter** or **Space** presses **Send Transaction** once, not once for every repeat of the key — and a key you began pressing while the button was still greyed out does nothing, even if the button turns on while you are holding it.

Once the transaction is confirmed, the send controls also offer **Erase gas wallet**, which retires the gas wallet and reloads the page — see [How to Erase the Gas Wallet](/en/donor-wallet#how-to-erase-the-donor-wallet). Erasing waits for the check described below.

Before **Send Transaction** turns on, the site reads what this tab recorded about earlier sends of this rescue, so that it never sends the same rescue twice. While it reads, the line under the button says *Checking whether this rescue was already sent from this tab*. That usually takes a moment. Two boxes can keep the button greyed out for longer, and each says why: the two sections below explain them.

### After a Reload in the Middle of a Send

If the page was reloaded while the rescue was being sent, the site stopped following that send. The transaction may already be on its way to the network, so the site treats it as a send that may still land, and keeps a second one from competing with it:

- The **Send** screen shows a card titled **Transaction Failed**: *Page reload interrupted the in-flight send. Review the saved log and use Retry to return to Check.* Despite the title, this does not say the rescue failed. It says the page lost track of it.
- The fields on the earlier steps stay locked and say *A rescue is being sent*.
- **Clear** in the transaction log is greyed out, and the line under it says: *The interrupted send may still reach the network, so its log stays: it shows what was sent. To send again, press “Retry — Back to Check”.* **Export** and **Copy** still work. Saving the log now is a good idea.
- If you press **Retry — Back to Check** and come back to **Send** with the rescue prepared again, **Send Transaction** stays greyed out. A box above the send buttons says: *An earlier send from this tab may still be on its way: a reload stopped the page from following it, and the network has not yet shown how it ended.* Under that are the **Gas wallet** address with a copy button, and a tick box.

**Usually the right thing is to wait.** It costs nothing. The site keeps asking the network, and **Send Transaction** turns on by itself as soon as the network shows how the earlier send ended — at the latest 10 minutes after the reload. The lock on the earlier steps and on **Clear** ends at the same moment.

If the network shows the earlier send has ended while the card is still on screen, the card gives way to a note titled **Interrupted send settled**: *The network holds no waiting transaction of the send the reload interrupted: each was included in a block, or another transaction took its place. Whether the rescue went through cannot be seen from here — look up the gas wallet in a block explorer before sending again.* It means only that nothing is waiting any more. It does not say the rescue worked, and it does not say it failed. Look up the gas wallet as [described below](#how-to-look-up-the-gas-wallet-in-an-explorer), and check the balance of your safe address, before you send anything again.

The tick box is for when you cannot wait — for example, the explorer shows the earlier transaction still waiting because its gas fee was too low, and you cannot afford to lose those minutes. It reads: *I looked up the gas wallet in a block explorer and am sending again, knowing the earlier send may still go through*. Ticking it turns **Send Transaction** on straight away; unticking it turns it off again. Do not tick it if the explorer already shows the earlier send in a block: there is nothing to send again, and the site will see it too.

### When the Site Cannot Read Whether This Rescue Was Already Sent

Sometimes this browser will not let the site read its own record of earlier sends. **Send Transaction** then stays greyed out, and a box above the send buttons says: *This browser will not let the site read whether this rescue was already sent from this tab.* This is about this browser, not about your wallets or the network. The box also shows the **Gas wallet** address with a copy button, a **Check again** button and a tick box.

What to do:

1. Press **Check again** in the box. It costs nothing: it only reads the record again, and the button reads **Checking…** while it does. If the read works, the box goes away.
2. If the box stays, look up the gas wallet in an explorer, as [described below](#how-to-look-up-the-gas-wallet-in-an-explorer).
3. If you see a transaction sent from the gas wallet for this rescue, do not send again. The rescue may already have gone through, and a second send would fail and hide that the first one worked. Check the balance of your safe address instead.
4. Only if nothing was sent from it for this rescue, tick the box: *I looked up the gas wallet in a block explorer: nothing was sent from it for this rescue*. **Send Transaction** turns on.

In both boxes the tick counts only for the rescue as it is prepared now. If you prepare it again, the box asks again.

### How to Look Up the Gas Wallet in an Explorer

1. Copy the address with the copy button beside **Gas wallet** in the box — or, if you arrived here from a failure card that has no copy box, copy the gas wallet's public address on step 4 (**Gas wallet**) or from your top-up transfer.
2. Open the [explorer](/en/glossary#explorer) for the network your rescue is on, and paste the address into its search.
3. Look at the newest transactions. The rescue is sent *from* the gas wallet, so look for one sent from this address around the time you pressed **Send Transaction**.

An explorer may not list a transaction that is still waiting for a block, or may list it separately as pending. So an empty list does not prove that nothing was sent a minute ago. If you are unsure, wait a few minutes and look again.

### When the RPC Answers With a Different Hash

Every transaction has its own number, the [tx hash](/en/glossary#tx-hash), and the site knows it before the transaction leaves this browser: it follows from what was signed. The [RPC](/en/glossary#rpc) — the server the site sends the transaction through — normally answers with that same number. Once in a while it answers with a different one.

That does not mean the send failed. The RPC took the transaction, so the site treats it as sent and watches for it under both numbers. In simple mode the transaction log says so: *The RPC answered with a different transaction hash. Both hashes are being watched — do not send again until one of them is confirmed.* With the header toggle on **Advanced**, the log shows a technical line in its place instead.

While the site is watching:

- **Wait, and do not send again.** The send button reads **Sending…**, and **Retry — Back to Check** is not on screen yet: it appears only once the send has ended. Either number may still turn out to be your transaction, and the site is still finding out which.
- **The RPC's number counts only once the network shows it is this very transaction** — sent from the same wallet, at the same place in its queue, with the same contents. If the network shows that the number belongs to some other transaction, the site stops watching it for the rest of this send, and in simple mode the log says: *The other hash the RPC gave belongs to a different transaction, so it is ignored. Only this transaction's own hash is being watched now.* That is not the last word on it: after the send, whenever the site needs the RPC's number — that is, while this transaction's own number has not been found in a block — it asks about it afresh, and still counts it if the network then shows it is this very transaction.

If the transaction gets into a block under its own number, or under the RPC's number once the network has shown that number is this very transaction, the send ends the way any other send does. A check after the send that has to rely on the RPC's number asks about it afresh in the same way: it counts at that check only if, at that check, the network shows it is this transaction.

If the site's wait for a confirmation runs out and neither number is confirmed, a card titled **Sent — Status Unconfirmed** appears. It reads: *The transaction was sent, but the RPC answered with a different hash than this transaction's own, and neither has been confirmed yet. Either one may still be mined: look up both hashes in a block explorer before sending again.* Below that are both numbers, each with its own copy button: **TX Hash** is the transaction's own number, and **Hash the RPC answered with** is the other one.

What to do then:

1. Copy each number with the button beside it — the second button is **Copy the hash the RPC answered with** — and look both up in an [explorer](/en/glossary#explorer) for this network.
2. If the explorer shows a transaction under **TX Hash**, that transaction is yours: this number follows from what was signed, so no other transaction can have it.
3. Do not decide by eye that a transaction under the RPC's number is yours. An explorer can only rule it out: if it also shows a transaction under **TX Hash** and the two differ in the sender (From), the place in the queue (Nonce), the recipient (To), the amount or the data, the RPC's number belongs to someone else's transaction and tells you nothing about yours. If all of those match, that is still not proof — the site also compares the signature, which these fields do not show. Leave that verdict to the site, which checks the number itself after the send (see [After Sending: Is the Transaction Permanent?](#after-sending-is-the-transaction-permanent)), and meanwhile check the balance of the safe address.
4. One transaction in a block is not always the whole rescue. A rescue can be made of several transactions, and the site sends the next one only after the one before it is confirmed — so if this card is about one step of several, the steps after it were not sent. The transaction log on the **Send** screen shows how far the send itself saw it get. In simple mode it prints *Transaction executed — included in a block.* for a transaction only when the site saw it succeed in a block while it was still sending. A transaction that reached a block after the wait ran out gets no such line, even if a later check confirms it, and neither does one that got into a block but failed there. With the header toggle on **Advanced** every line carries which transaction of how many it is, such as `tx=1/2`. Do not send again yet: check the balance of the safe address. The line above the buttons names a step only when it shows an answer that needs something from you (see [Which Step of the Plan the Answer Is About](#which-step-of-the-plan-the-answer-is-about)); while the site waits for a block to become permanent, and once it is, that line is empty.
5. If the explorer shows neither number, the transaction may still be waiting in the queue. Read the line above the buttons: the site checks the network again on its own and says which case this is — see [Sent, but Not in a Block Yet](#sent-but-not-in-a-block-yet).

**Retry — Back to Check** appears together with the card. Pressing it sends nothing: it takes you back to the **Check** step, where the rescue is prepared again, and nothing goes to the network until you go on from there and press **Send Transaction** on the **Send** screen. The site picks the new plan's place in the queue (its [nonce](/en/glossary#nonce)) as the lowest of two: the next place the network reports, and any place an earlier attempt saved in this browser was sent at and that is not used up yet. So while your first attempt is still waiting and the site has its record, the new plan normally takes that same place. Then it is a replacement, not a second rescue: at most one of the two can get into a block, and the replacement has to pay a higher gas price to be accepted — see [Sent, Not in a Block Yet, and Replaceable](#sent-not-in-a-block-yet-and-replaceable). If the two end up at different places — for example because the first attempt has already got into a block the site has not seen yet, or because the site has no record of it — they are two separate transactions: both can get into a block, and each one pays for gas. So do not press it before you have checked both numbers in the explorer and read that line.

If the site found that the RPC's number belongs to another transaction, the card shows only **TX Hash**, and its text says why: *The transaction was sent. The RPC answered with a hash that belongs to a different transaction, so that hash was ignored. This transaction's own hash has not been confirmed yet and may still be mined: look it up in a block explorer before sending again.* Look up that one number the same way.

## After Sending: Is the Transaction Permanent?

A confirmed transaction is not automatically a finished rescue. For a short while a network can still reshuffle its most recent blocks, and a transaction whose block gets reshuffled away stops having happened at all.

So the moment the send step finishes — whether it succeeded or failed — the site asks the network whether your transaction's block is still part of the chain. An answer that needs something from you appears in a line just above **Retry — Back to Check** and **Finish — Manage Gas Wallet Assets**, which this page calls *the line above the buttons*; the ordinary wait for the block to become permanent does not, and the text above **Erase keys from this browser** says where that wait stands instead. The answer decides whether four things are allowed: **Finish — Manage Gas Wallet Assets**, replacing the gas wallet, erasing it, and erasing the whole rescue session from this browser.

The last three are the ones that leave the gas wallet's private key unrecoverable, so this page speaks of them together — **the three that discard the gas wallet**. Replacing counts because **Generate Wallet** and **Import Wallet** write the new gas wallet over the stored one; see [How to Replace the Gas Wallet](/en/donor-wallet#how-to-replace-the-donor-wallet).

One more thing waits for the same answer, and it has nothing to do with finishing the rescue: the optional share card, covered in [Sharing the Rescue](#sharing-the-rescue).

Two things to know about the check itself:

- **It runs on its own, and keeps asking while the answer is to wait.** While the transaction is not yet permanent, the site checks again by itself every so often, quietly — nothing on the page changes until the answer does. It stops once the answer is final; for as long as this step stays open and the answer is to wait, it keeps asking, with no time limit. Every other answer stays as it is until you press **Check again** beside it, and pressing it also starts the automatic checks over. Changing the network or the RPC starts a fresh check on its own.
- **It only reads.** It does not send anything, costs no gas, and cannot undo the transaction. If your rescue was sent as more than one transaction, every one of them is checked and the line reports the worst answer, which may not be about the last tx hash you saw.

**Which buttons you have depends on two things: how the send step itself ended, and what this line answers.** Usually the send step is what decides and the line only holds something back. So where an answer below says **Finish — Manage Gas Wallet Assets** works, or says anything about the success card — the card the send step shows when the transaction went through — it is describing a send that reported success, which is the ordinary way to arrive here.

A send that ended in an **error** gets a line too, because the check reads back everything this rescue has already sent rather than only the last attempt. There you see the error instead of the success card, **Retry — Back to Check** is offered and **Finish — Manage Gas Wallet Assets** is not, whatever the line says. The three that discard the gas wallet are held back either way.

That is the ordinary shape of it, and the answers below take it as read. One of them is the error case and nothing else: [Sent, Not in a Block Yet, and Replaceable](#sent-not-in-a-block-yet-and-replaceable) is almost always reached by a send that ended in an error, so there Retry without Finish is the ordinary case rather than a sign that something extra went wrong. The rare exception is described in that section.

Two of them are the exception, and they are the only two: [The Network Reorganised and the Rescue Did Not Happen](#the-network-reorganised-and-the-rescue-did-not-happen) and [The Network Included the Transaction Again and Something Else Came of It](#the-network-included-the-transaction-again-and-something-else-came-of-it). Those two refute what the send step recorded, so there the line does more than hold a button back: after a send that reported success, **Finish — Manage Gas Wallet Assets** is blocked and **Retry — Back to Check** is offered anyway. No other answer overrules the send step like that — the rest can only take something away.

One more thing about the buttons themselves: **a button the page has held back says why, in plain sight.** On this screen the reason is a line of text right under the button, or under the pair it sits in — there is nothing to hover over or tap to make it appear. Where the step already says the reason in a note of its own, the button does not say it a second time; that note is its reason. And a button whose own label names the wait, such as **Sending…**, needs no line at all. A held-back button still takes its turn when you move through the page with the **Tab** key, and a screen reader reads its reason together with it; pressing it does nothing. The answers below quote those reasons as they appear.

Every answer the check can give has a section of its own below. Two things are worth knowing before you read them: an empty line means nothing is needed from you — the transaction is permanent or on its way there, and the text above **Erase keys from this browser** says which — and exactly one answer comes with a button that changes something.

### While the Site Is Still Checking

The first check after sending runs quietly, and the line stays empty while it does. After you press **Check again** beside one of the answers below, the line reads *Checking that the transaction is permanent…* until the new answer arrives.

Nothing to do. Wait for it to finish.

### When the Line Goes Empty

Nothing at all: the line is blank, and there is no **Check again** button.

The line is empty in two of the answers, and both are good news: the transaction is [permanent](/en/glossary#permanent-transaction), or it is on its way there and nothing is needed from you — see the next section. The text above **Erase keys from this browser** tells them apart. Once it says *The rescue transaction went through, and the network has confirmed it is permanent.*, the rescue is as finished as anything on a blockchain gets, and the gas wallet can now be erased.

### Not Yet Permanent — Nothing to Do but Wait {#not-yet-permanent-wait-and-check-again}

The line above the buttons stays empty. The text above **Erase keys from this browser** ends *…and erasing them waits until the network confirms the rescue is permanent.*

If you press one of the three that discard the gas wallet anyway, its dialog refuses and says why: *The transaction is on the blockchain but not yet permanent. For a while a network can still reshuffle its most recent blocks — anywhere from a few seconds to about half an hour, depending on the network — and until that settles the rescue could be undone. Wait, then check again.*

On a network where the site knows how long this usually takes, the dialog adds that too — for example *On this network that usually takes about 20 minutes from when the transaction was sent.*

Your transaction is on the blockchain and everything is going the way it should. **Finish — Manage Gas Wallet Assets** works normally, so you can go on and withdraw what is left on the gas wallet. The only things being held back are the three that discard the gas wallet: replacing the gas wallet, erasing it, and erasing the whole rescue session.

You do not have to press anything: the site checks again by itself, and once the transaction is permanent the text above **Erase keys from this browser** changes to say so. You do not have to sit and watch it either: this state holds back only the three that discard the gas wallet, so if you are not erasing or replacing anything, press **Finish — Manage Gas Wallet Assets** and carry on.

::: tip This Is Normal, Not an Error

Every transaction on every network passes through this state. Being in it does not mean anything went wrong, and there is nothing to fix — the network simply has not put enough blocks on top of yours yet. How long that takes depends on the network — seconds on some, up to about half an hour on others. The figure the dialog gives is a usual time, not a deadline: a transaction that takes longer has not gone wrong.

:::

### On the Blockchain, but the Page Could Not See How Many Blocks Are on Top

The line reads *This transaction is on the blockchain, in a block the network still stands behind. What this page could not get is how many blocks have been built on top of it, so it cannot yet call the rescue permanent — that is the only thing missing, and nothing here says anything went wrong. Wait a moment and run the check again; nothing is lost while you wait.*

This is the one answer that is partly good news, and the good part is the part that matters most: your transaction is in a block, and that block is still one the network stands behind. The check established that, it did not assume it. What it could not get is the second half of the same question — how many blocks the network has built on top of yours — and that second half is what proof of permanence is made of.

What it means:

- **The transaction is on the blockchain.** That much is settled rather than hoped for. Nothing here says your rescue went wrong, and nothing here is a reason to send it again.
- **The success card stays.** Nothing has refuted it, and a number the page could not read is not news.
- **Finish — Manage Gas Wallet Assets works.** You can go on and withdraw what is left on the gas wallet, exactly as in [Not Yet Permanent — Nothing to Do but Wait](#not-yet-permanent-wait-and-check-again) above.
- **The three that discard the gas wallet are held back.** Replacing the gas wallet, erasing it and erasing the whole rescue session each ask for proof that the rescue can no longer be undone — and that proof is the one thing missing.
- **Retry — Back to Check is not offered**, because nothing has been refuted. Sending the rescue a second time would spend gas on a transaction that is already in a block.

Wait a moment, then press **Check again**. Ordinarily the blocks on top of yours only pile up, so a check that could not read the count this time may read it the next — and the waiting itself costs you nothing. The one thing that takes blocks back is a reorganisation, and it does not leave you reading this sentence: it has answers of its own, starting with [The Network Reorganised and the Rescue Did Not Happen](#the-network-reorganised-and-the-rescue-did-not-happen).

This answer is ordinary rather than rare. A great many networks are read through a source that hands out blocks by height perfectly happily and simply will not answer how deep one of them sits: everything except the last question goes through, which is why the sentence blames nothing. There is nothing here to blame.

If every press gives you this same sentence, the source you are reading that network through is one of those, and it is not going to start answering because you asked again. [When the Check Keeps Refusing](#when-the-check-keeps-refusing) is about exactly that: which networks it happens on, what still works meanwhile, and what to do about a key you pasted on someone else's computer.

### Sent, but Not in a Block Yet

The line reads *The transaction has been sent, and it cannot be confirmed yet that a block holds
it. This says nothing about your rescue, only that the check could not be completed. Wait a minute
and check again; nothing is lost while you wait.*

This is not either of the two states above. In both of those your transaction is already in a block;
here there is no block yet — the network accepted the transaction and has not put it in one. An
ordinary queue at a low gas price looks exactly like this.

Wait a minute and press **Check again**. Do not send the transaction a second time: it will not make
the first one arrive sooner, and the site is already watching for the one you sent.

There is a second version of this sentence, and it is the one to hope for: it adds that the place in
the queue your transaction was signed for is still free for it, and it comes with a button. If that
is what you are reading, go to [Sent, Not in a Block Yet, and
Replaceable](#sent-not-in-a-block-yet-and-replaceable) instead. This shorter sentence is what you get
when a replacement cannot be aimed — the site could not read the queue, could not keep the hash, or
something else has already taken that place in the queue — and then waiting really is the honest
advice.

This sentence usually comes from a send that ended in an error, the same as the one below it — a
broadcast that nothing came back to confirm is what produces both — so **Finish — Manage Gas
Wallet Assets** is usually not available here either. It can also reach a send that succeeded, and then it
works. None of the three that discard the gas wallet works in either case, for the same reason as above:
the site treats only a proven block as a yes.

### Sent, Not in a Block Yet, and Replaceable

The line reads *The transaction has been sent and is not in a block yet, and the place in the queue it was signed for is still free for it — so it can still go through on its own. Wait a moment and check again; nothing is lost while you wait. If nothing changes, you can replace it by offering more for gas: the replacement takes that same place in the queue instead of queueing up behind it.*

This answer almost always arrives with the send step reporting an **error**, and it is the one place on
this page where that is the ordinary case rather than the exception. The send failed because nothing
came back to confirm it — the transaction is out there all the same, which is what the line is
telling you. So **Retry — Back to Check** is already offered above, and **Finish — Manage Gas Wallet
Assets** is not, exactly as after any failed send.

Beside **Check again** there is then a second button: **Replace with a higher gas price**. It is the
only answer on this page that comes with a button of its own, and what it adds is not a way out that
Retry does not already give you — it goes to the same place. What it adds is the *name*: it says what
preparing the rescue again will do with your money here, which is to outbid the transaction already
waiting rather than to start a second one.

Rarely, the same line appears while the send step reports **success**. Then **Retry — Back to Check**
stays greyed out, **Finish — Manage Gas Wallet Assets** works, and **Replace with a higher gas price**
is the only way to prepare the rescue again — it goes where Retry would have gone.

Read the two buttons in the order they sit in, because that order is the advice:

1. **Check again** first. It is free, it asks the network afresh, and a transaction that has simply
   arrived ends the whole state on its own. Nothing is lost while you wait.
2. **Replace with a higher gas price** if nothing changes. This one costs gas, so it is worth doing
   only after the check has said the place in the queue is still free.

The button takes you back to the **Check** step — the same place **Retry — Back to Check** goes —
where the rescue is prepared again at a higher gas price. From there you go the same way as the
first time: simulate, top up the gas wallet if it asks for more, send. Nothing new goes to the network
until that last part, and three things are true of the plan prepared on the way:

- **The replacement is signed for the waiting transaction's own place in the queue**, not for the
  next one. That is what makes it a replacement instead of a second transaction: only one of the two
  can ever take effect, so you are not paying twice and you are not queueing behind your own send.
  The place in the queue is what a [nonce](/en/glossary#nonce) is.
- **In simple mode you do not have to work the new price out.** The **Check** step chooses the
  replacement gas price itself and states it, with the figure filled in: *An earlier attempt from
  the gas wallet is still waiting at this place in the queue. To replace it, this transaction pays …
  gwei for gas.* Nothing is asked of you and there is no field to type into. Read that number as the
  most your replacement can pay rather than as what the network is demanding — it is the ceiling the
  transaction carries, and the demand is a separate figure that moves with every block. Until the
  live gas quote arrives there is no price to state, so the step does not prepare the rescue yet and
  says *Waiting for the live gas quote: it sets the price that replaces the earlier attempt.*; that
  clears on its own. If the gas wallet cannot pay that price, the step says *The gas wallet cannot
  cover this price. Lower it, or top the gas wallet up and try again.* — in simple mode there is no
  price to lower, so top the gas wallet up.
- **If you set the price by hand, the Check step is where a too-low one is refused.** With the
  header toggle on **Advanced**, the fee fields on that step name the minimum before you type
  anything — a line reading **Minimum to replace**, with the figure in gwei — and a smaller number is
  turned down on the spot. The field says an earlier attempt is still waiting at this place in the
  queue and names the figure you have to reach, and the rescue is not prepared until you raise the
  number. Nothing is prepared, so nothing is signed and nothing reaches the simulation.

The simulation can refuse the plan too, when you press **Proceed to Fund Gas Wallet**, for either of
two reasons. The minimum is recomputed from the network, so it can rise between the moment the plan
is prepared and that press. And the **Check** step can only hold you to a minimum it managed to read
in the first place — when the network would not tell it, the plan goes through to the simulation and
is caught there instead. Either way the refusal names the lowest the site will now accept in gwei.
Nothing has gone to the network at that point either, so it costs you nothing but the time it took to
read. With **Advanced** on, raise the price above what it named in the fee fields on the same step,
and simulate again. In simple mode there is no field: once the step has raised its own price, it
discards the plan and prepares it again at the new price — then simulate again.

::: warning It Is Offered, Not Promised

The site can offer the replacement; it cannot promise the network will take it. A network can turn one down for reasons no published threshold covers, and then you are back at this same sentence, with this same button and a higher minimum than last time. That is a loop, not a dead end: **Check again** is still free, the transaction you already sent is still valid and may still arrive, and nothing you have already rescued is affected either way.

:::

Two things this state is not:

- **It is not about how long you have been waiting.** The site measures no waiting time anywhere, so
  a transaction sent two seconds ago reaches this sentence exactly as one sent twenty minutes ago
  does. There is no period you are meant to sit through first, and no number the site is keeping from
  you. If you have used **Speed Up** in an ordinary wallet, this is the same move, and those wallets
  offer it straight away for the same reason.
- **It is not the state above.** [Sent, but Not in a Block Yet](#sent-but-not-in-a-block-yet) is the
  shorter sentence with no button, and the difference between them is not how bad things are — it is
  whether there is an action. If your line has no **Replace with a higher gas price** button, the
  replacement cannot be aimed from here, and the section above is yours.

**Finish — Manage Gas Wallet Assets** does not work in this state, and here that is because the send
failed rather than because of anything the line says. None of the three that discard the gas wallet works
either, for the reason it does not in the state above: a transaction that is not yet in a block is
not a proven one. If you met this sentence inside a confirmation dialog rather than in the line —
erasing the gas wallet, erasing the session, or replacing the gas wallet — the button is not in the dialog.
Close the dialog with its keep button, and both **Check again** and **Replace with a higher gas
price** are waiting in the line above the buttons on the **Send** screen.

### Sent on a Different Network

The line reads *The transaction was sent on a different network from the one this page is set to now, so it cannot be checked from here — and waiting will not change that. This says nothing about your rescue, only that the check cannot be made while another network is selected. Switch back to the network you sent it on, then run the check again.*

This one is about the page, not about your transaction. The check asks whichever network the selector at the top of the site is pointing at, and your transaction is on a different one, so there is nothing there to look up. Your rescue has not been refuted — and it has not been confirmed either, because no question was asked.

It is also the one answer where waiting is the thing that will not help. The states above are waiting on the network to do something; here nothing was asked at all, so there is nothing for time to change, and **Check again** with another network selected gives the same answer for as long as you keep pressing it.

There is one fix, and one control does it: set the network selector back to the network you sent on. Switching starts a fresh check by itself, so the line answers again without you pressing anything. If you no longer remember which network that was, set the header toggle to **Advanced**: the same sentence then ends with a technical line giving the [chain ID](/en/glossary#chain-id) the transaction went to and the one this page is set to now. If you met this sentence inside a confirmation dialog rather than in the line — erasing the gas wallet, erasing the session, or replacing the gas wallet — the fix is the same one: close the dialog, switch the selector back, then press the button again.

**Finish — Manage Gas Wallet Assets** works in this state. None of the three that discard the gas wallet does: a question nobody asked is never treated as a yes.

### The Source for That Network Would Not Say Which Network It Is

The line reads *We could not confirm that the transaction is permanent, because the source this page reads that network through would not say which network it is — and a source that will not identify itself cannot be trusted to answer about your money. This says nothing about your rescue. Wait a moment and run the check again; nothing is lost while you wait. If it keeps happening, set a different address for that network at the top of the page, then run the check again.*

This is the neighbour of [Sent on a Different Network](#sent-on-a-different-network) above, and what separates them is what you can do about it. Before every check the site asks each address it is about to read through which network it serves — and nothing further down asks again. An address quietly serving a different network answers about a different wallet entirely, and the site would have called the rescue done on the strength of that answer. So an address that will not answer that question is not used at all.

Refusing to answer is a fact about the address, not about your transaction. It is exactly where you left it, and your rescue has not been refuted.

Switching networks does not help here, and that is the whole difference from the section above: selecting this network asks the same silent addresses and gets the same silence. Waiting does not fix it by itself either, though it is worth one try — the address may simply have been unavailable for a moment.

What to do:

1. Press **Check again**. A single refusal here is ordinary.
2. If it keeps happening, open **Your own RPC address** in the network selector at the top of the page and enter a different [RPC](/en/glossary#rpc) address for that network. That is the fix that works here.

**Finish — Manage Gas Wallet Assets** works in this state. None of the three that discard the gas wallet does: an answer the site could not get never counts as a yes.

### The Page Could Not Read Back What This Rescue Has Sent

The line reads *We could not confirm that the transaction is permanent, because this page could not read back its own list of what this rescue has already sent. This says nothing about your rescue and nothing about the network — only that the check could not be completed. Wait a moment and run the check again; nothing is lost while you wait. If it keeps happening, whatever is in the way is here rather than on the network — this browser may not be letting the page keep its own data for this session.*

This one is about the page, not about the network, and that is the whole difference between it and [The Check Could Not Be Completed](#the-check-could-not-be-completed) below. The site writes down what this rescue sends, and the check reads that list first, to know which transactions to ask the network about. When the list cannot be read in full there is nothing to ask about, so no question goes out at all — your transaction is exactly where you left it, and what the site has lost sight of is its own note of it, not the transaction.

Several different things end in this sentence: this browser refuses the page the data it keeps for this session, something written down cannot be read back by this version of the site, a send could not be written down in the first place, or one of those turns up again after the checks have finished. None of them is about your rescue, and none of them is about the network.

What to do:

1. Press **Check again**. A one-off refusal like this is common, so it is worth pressing, and nothing is lost while you wait.
2. If every press gives you the same sentence, what is in the way is on this side rather than on the network, and it is not going to clear on its own. Which of the reasons above it is, the sentence does not say. If it is this browser not letting the page keep its own data for this session — a private window with site data blocked does exactly that — an ordinary window or a different browser is the way out of it. If it is one of the others, the browser is storing perfectly well and moving to another one changes nothing.

What will not help either way is a different [RPC](/en/glossary#rpc) or a different network. No endpoint was contacted about this, so neither selector has anything to change.

**Finish — Manage Gas Wallet Assets** works in this state. None of the three that discard the gas wallet does, for the same reason as everywhere else on this page: an answer the site could not get is never treated as a yes. If you met this sentence inside a confirmation dialog rather than in the line — erasing the gas wallet, erasing the session, or replacing the gas wallet — it means the same thing there, and every press of confirm asks again.

### The Check Could Not Be Completed

The line reads *We could not confirm that the transaction is permanent — the network did not answer. This says nothing about your rescue, only that the check could not be completed. Check your internet connection and run the check again in a minute; nothing is lost while you wait.*

Read the middle sentence twice. This is a fact about the connection, not about your transaction: your rescue is in exactly the state it was in a moment ago, and nothing about it has been refuted. Some RPC endpoints simply will not answer this particular question.

Try these, in order:

1. press **Check again**;
2. open the list of networks in the header, then **Your own RPC address** under it, and enter a different [RPC](/en/glossary#rpc) address for the same network — switching starts a fresh check by itself, and **Check again** repeats it;
3. look the tx hash up in an [explorer](/en/glossary#explorer), which answers the same question without the site.

Switching to another network is not on that list, and it used to be. A transaction sent on another network now gets [its own answer](#sent-on-a-different-network) instead of this one, so if you are reading this sentence, the selector is not what went wrong.

This sentence is now only about the network in the other direction as well. It used to be shown when the site could not read back its own list of what this rescue has sent — an obstacle inside this browser, where checking your internet connection was never going to help. That case has [its own answer](#the-page-could-not-read-back-what-this-rescue-has-sent) above, so reading this sentence means a lookup really was made and the network did not answer it.

**Finish — Manage Gas Wallet Assets** works in this state as well. None of the three that discard the gas wallet does: an answer the site could not get is never treated as a yes.

### When the Check Keeps Refusing

More than one sentence can repeat for as long as you keep pressing, and this section is about the two
that repeat because of the network: the one that says the page could not see how many blocks are on
top of yours, and the one that says the network did not answer at all. If the first of those is what
you are reading, your transaction is in a block and only its permanence is open — the reasons below
are why that question goes unanswered on some networks, and [On the Blockchain, but the Page Could
Not See How Many Blocks Are on
Top](#on-the-blockchain-but-the-page-could-not-see-how-many-blocks-are-on-top) is the section for the
sentence itself. If yours is the one about the page not being able to read back
its own list of what this rescue has sent, the network is not what is refusing, and a different RPC
will not change it — [The Page Could Not Read Back What This Rescue Has
Sent](#the-page-could-not-read-back-what-this-rescue-has-sent) is yours instead.

On some networks all three of the remedies above can fail, every time, and nothing is wrong with your
browser. Your rescue is not affected by any of this; if you would rather skip the reason, what still
works and what to do about a key you pasted on someone else's computer are listed further down. The
site treats the network's own **finalized** block as the answer, and where an endpoint will not serve
it there is no confirmation count the site is willing to put in its place — not on Optimism, Polygon,
Base, Arbitrum, nor on any network the site has not reviewed. Three different reasons end in that
same refusal:

- **Optimism, Base and Arbitrum settle on Ethereum.** Counting their own blocks would only measure how
  many of them they have produced since, not whether Ethereum has accepted the result — and it is Ethereum
  accepting it that decides whether your transaction can still be undone.
- **Polygon is refused on its own record.** It capped reorganisations at 32 blocks in January 2023 and
  then reorganised 157 blocks the month after, so no small number of blocks can be trusted to mean
  permanent there.
- **A network the site has not reviewed has no reviewed depth at all**, and the site will not invent
  one.

Ethereum and BNB Chain are the only two where the site is willing to count blocks instead when the
tag is unavailable. On the rest, an endpoint
that never answers this question means the three that discard the gas wallet can be refused for as long
as you keep asking. None of the three can be overridden, and that is deliberate: the rescue you could lose by
discarding the gas wallet early cannot be recovered, and discarding it can always be done later.

What you have in that state:

- **none of this reaches anything except those three.** **Finish — Manage Gas Wallet Assets**, the
  transaction log, the tx hash it gave you and your rescued funds are all unaffected;
- **an [explorer](/en/glossary#explorer) answers the question the site could not** — you can see for
  yourself that your transaction is where you left it;
- **if what you wanted erased is the private key you pasted in**, and this is not your own computer,
  remove it outside the site rather than waiting for the check: close the tab — keys the page held in
  memory go with it — and clear this site's data in your browser, which takes the gas wallet with it. Next
  time, run the rescue in a private window, where nothing survives closing it. None of that is a way
  around the check: the check exists to stop the *site* from destroying a key the network may still
  need, and it has no opinion about what you delete yourself;
- **keep the backup file you exported.** It is what makes a gas wallet left in place something you can
  walk away from.


### The Check Was Overtaken by Your Own Rescue

The line reads *Something about this rescue changed while the check was running, so its answer would describe how things were a moment ago rather than how they are now. Nothing is lost — run the check again.*

This one looks like [the previous answer](#the-check-could-not-be-completed) and is about something else. The previous one is about a question that came back empty; this one is about an answer that went out of date while it was being assembled — a block arrived for the very transaction being checked, or the send still running in this tab reached its next step.

So the answer the site had assembled was about a state that no longer exists, and it threw it away rather than show it to you. That matters most in one case: had it shown you the earlier reading, it could have offered to replace a transaction that is already in a block — a payment for nothing.

There is one thing to do:

1. Press **Check again**.

You do not need to wait a minute first, and you do not need to look at your connection — the site is not asking you to fix anything. It is telling you that the thing it was measuring was still moving, and by the time you read the sentence it has usually stopped. If a send in this tab is still running, it may take another try or two before the check and the send stop overlapping.

**Finish — Manage Gas Wallet Assets** works in this state as well. None of the three that discard the gas wallet does, for the same reason as everywhere else on this page: an answer the site does not stand behind is never treated as a yes.


### The Network Reorganised and the Rescue Did Not Happen

The line reads *The network reorganised and this transaction is no longer part of the blockchain, so the rescue did not take effect. Nothing has been erased: the gas wallet is still here, so run the rescue again — it checks what that wallet holds before it sends anything.*

This is the one answer that is bad news, and it is recoverable. What it means:

- **The assets were not moved.** Whatever the transaction was going to do, it did not happen.
- **Nothing was deleted.** The gas wallet and its private key are still in this browser, and that is what makes running the rescue again possible. What is left on that wallet is a separate question, and not one this check asks — it reads blocks, not balances. The top-up screen is where it gets answered.
- **Finish — Manage Gas Wallet Assets** is blocked, and its reason reads *This transaction is no longer on the blockchain, so there is nothing to finish yet — run the rescue again.*
- **Retry — Back to Check** becomes available. That is the way out, and it is available for exactly this reason.

Press **Retry — Back to Check**: the rescue is prepared again there. Simulate it again and send it again. A rollback returns the gas that transaction would have spent, so a fresh top-up is usually not needed — but the site does not assume it: the top-up screen reads what the gas wallet actually holds and asks you to top it up if it is short.

Notice that the sentence says *run the rescue again* and not "start over". How much of the plan that costs depends on the plan, and where the site can prove the answer it tells you. A rescue sent as more than one transaction carries a step-scope sentence — see [Which Step of the Plan the Answer Is About](#which-step-of-the-plan-the-answer-is-about) — and where every *other* step of that plan has been proved permanent, one more sentence follows it: *The rest of this plan already went through and is not affected — running the rescue again will not repeat it, only pick up from here.*

That sentence appears only when the site holds that proof for every other step, so not seeing it is not bad news about them: it means the site has not proved them permanent, not that they were undone. And read it as a description of what the new plan will find rather than a promise about what it will cost. There is one control — prepare the plan again — and the planner works out for itself which parts are still needed; a wallet whose tokens have already moved comes out with nothing left to send. It can still turn out that a helper contract has to be deployed a second time, for instance if the site itself has been updated in between. That is a surprise on the gas estimate rather than a loss, and deploying again is the right thing to do when it happens.

::: danger Send It Again, and Do Not Put It Off

The compromised wallet is still compromised and whatever was draining it is still draining it. A rescue the network has reorganised away is a rescue that has not happened, so treat this as being back where you started, not as a finished job with a warning on it.

:::

### The Network Included the Transaction Again and Something Else Came of It

The line reads *This transaction is on the blockchain, but not with the result this page recorded for it: the network reorganised and included it again, and what came of it the second time is different. So what you were shown about this step is no longer what happened. Nothing has been erased and the gas wallet is still here, though the attempt may have spent some of its gas. Check the balance of the wallet you were rescuing, and the gas left on the gas wallet, before you do anything else; then run the rescue again if the funds are still where they were.*

This is the neighbour of the section above and its other half. There the reorganisation threw the transaction out of the blockchain altogether; here the network threw it out of one block and included it in another — and the second time round, something else came of it. Most often that means a transaction that went through reverted on its way back in: gas was spent and nothing was moved.

So the sentence does not say the transaction is gone: it is there, and sending it again as though it were not would be wrong. And for the same reason it does not stay quiet: the step is still showing a success the site can no longer stand behind.

What changes on screen:

- **The success card goes away.** The site stops claiming what it can no longer prove.
- **Finish — Manage Gas Wallet Assets** is blocked, as it is after a reorganisation — but it says something else, because something else is true here. Its reason reads *This transaction is on the blockchain, but it came out differently from what is recorded here, so there is nothing to finish yet — run the rescue again.* After a reorganisation it says the transaction is no longer on the blockchain; here it is, and that is the whole difference between the two answers.
- **Retry — Back to Check** becomes available, and it does so whether the step ended in success or in an error, because that is the way out.

Check the balance of the wallet you were rescuing first — in [an explorer](/en/glossary#explorer) or in your own wallet. That is the only thing that settles it here: the result the page recorded and the result the network reports disagree, and the balance is what tells the truth. If the funds are still where they were, run the rescue again; if they have already left, there is nothing to repeat.

Running it again is offered rather than urged: sending again costs gas and can revert the same way. The gas wallet itself is still here either way — it is the key the rescue is run with, and nothing removes it. How much gas is left on it is a different question, and the site does not know the answer: a transaction that reverted on its way back into the blockchain spent its gas doing so, while one the reorganisation returned did not. So check that balance too before you send anything again, in the same explorer.

::: danger Do Not Put Off Checking the Balance

The compromised wallet is still compromised. If the rescue reverted on its way back in then it did not happen — and whatever was draining the wallet has not gone anywhere in the meantime.

:::

### The Network Included the Transaction Again and the Site Cannot Compare the Result

The line reads *This transaction is on the blockchain, but this page cannot tell whether what came of it is what it recorded for this step — one of the two results is missing, not different, so nothing here says your rescue went wrong. Check the balance of the wallet you were rescuing, because that is what settles it, and run the check again.*

This is the quietest neighbour of the two sections above, and the difference is worth being exact about, because the words are close and what they mean is not.

In the section above, the site has *two* answers about what came of the transaction — its own and the network's — and they disagree. Here it has only one. Either the step was recorded by an older version of the site that did not store what came of the transaction, or the network reported the result in a form this site will not guess at. In both cases there is nothing to compare, and a comparison that was not made is not a comparison that failed.

So the sentence claims nothing:

- **The success card stays.** Nothing has refuted it. Taking it down because a field is missing would be inventing bad news, and this site does not do that in either direction.
- **Finish — Manage Gas Wallet Assets works**, and that is one more thing separating this answer from the one above, where it is blocked. Nothing here has been refuted, so nothing is taken away from you: go on and withdraw what is left on the gas wallet if that is what you were doing. What stays held back is the three that discard the gas wallet — replacing the gas wallet, erasing it, and erasing the whole rescue session — because the site did not reach "this is permanent", and only reaching it unlocks those three.
- **Retry — Back to Check is not offered**, because nothing says the rescue needs repeating — and repeating it costs gas.

What ends it is the same thing that ends the section above: look at the balance of the wallet you were rescuing, in [an explorer](/en/glossary#explorer) or in your own wallet. If the funds have moved, the rescue happened. Then run the check again — on a later check the network may name the block in a form the site can read.

### Which Step of the Plan the Answer Is About

Some rescues send more than one transaction: one that deploys its own helper contract and then
executes the transfer through it sends two. Where the plan has more than one step, the line adds
*This answer is about step 2 of 2 in this plan.*

It is there because the site always shows you the **worst** answer it has. If the first step is
already permanent and the second was reorganised away, what you read is about the second — and
without that sentence there is no way to tell which half of the rescue the news is about. A plan with
a single step says nothing about steps at all, so seeing the sentence means there was something to
tell apart.

One sentence can follow it, and only after a reorganisation: the one that says the rest of the plan
already went through and is not affected. [The Network Reorganised and the Rescue Did Not
Happen](#the-network-reorganised-and-the-rescue-did-not-happen) covers when it appears and how much
to read into it.

## Erasing the Keys From This Browser

Under the result card, the send step offers one more button: **Erase keys from this browser**. It is
not the same button as [Erase gas wallet](/en/donor-wallet#how-to-erase-the-donor-wallet) — it
erases more. It takes the gas wallet mnemonic and private key, the compromised wallet keys you pasted,
and the saved state of this session, and then reloads the page. The text above it says so, and how
it ends follows the line described in
[After Sending: Is the Transaction Permanent?](#after-sending-is-the-transaction-permanent). Until
that check has confirmed the rescue is permanent, the text adds that erasing waits for that
confirmation. Once the check confirms it, the text says instead that the network has confirmed the
rescue is permanent and that you can erase them now. Go by this text, not by the line: the line is
empty while the check is still answering and while the transaction is on its way to becoming
permanent, so an empty line does not by itself mean the rescue is permanent.

Pressing it opens a dialog titled **Erase the rescue session?**, with **Keep them for now** and
**Erase and reload**. Nothing is deleted until you choose **Erase and reload**, and not even then
until the site has asked the network — at that moment, not when the dialog opened — whether your
transaction is still part of the blockchain. The refusal, its wording and what to do about it are
exactly the ones described in
[Why an Irreversible Step Can Be Withheld](/en/donor-wallet#why-an-irreversible-step-can-be-withheld): the button reads
**Checking that the transaction is permanent…** while the question is out, the dialog stays open with
the reason on it if the answer is anything but a clear yes, and every press asks again.

There is one more answer, and it comes from the browser rather than from the network: where the
browser will not confirm that this site's own data was deleted, the erase says so instead of
reloading. Either *nothing* was erased — the browser is blocking storage for this site, so everything
is exactly where it was — or the erase *did not finish*: the browser did not confirm that every entry
was deleted, so some of it may still be here and some of it may already be gone, and the page is
deliberately left as it is rather than reloaded, because a reload would look like success. In both
cases the sentence under the button ends the same way: close the tab, which drops what was in
memory, then clear this site's data in your browser settings.

::: warning Have the Pasted Keys to Hand

This erase takes the compromised wallet keys you pasted with it, and nothing on this site can give
them back. If you might still need them — a second rescue on the same wallet, another asset the plan
did not cover — keep them somewhere of your own before you press **Erase and reload**.

:::

## What Start Over and Finish Erase

Two more buttons end a rescue in this browser: **Start over**, which **Check** offers for a plan it will no longer send (see [When the Plan Can No Longer Be Sent](#when-the-plan-can-no-longer-be-sent)), and **Finish — Manage Gas Wallet Assets**, at the end of a send. Both erase the compromised wallets' keys you pasted, what you chose to rescue and where to send it. Both keep the gas wallet and its backup, so after **Finish — Manage Gas Wallet Assets** you can still withdraw what is left on the gas wallet.

Usually that is all there is to it. Sometimes a box over the step you land on says how the erase went:

- **Erasing the Keys Waits for the Send to End** — a send in this tab had not ended yet. The erase waits for every send still running in this tab, not only this rescue's, and then happens by itself, even if you leave the Workspace meanwhile. Until then the earlier steps cannot be changed, and the box warns: *Until then, do not reload the page or leave the site in this tab: the erase would be cancelled, and the keys would stay stored.*
- **The Keys Were Erased** — the send it waited for has ended, and the erase is done. **Dismiss** hides the box.
- **The Compromised Wallets' Keys Were Not Erased** — the site could not confirm the erase. The next section is about this box.
- **The Keys Were Not Erased: the Rescue Changed** — the erase waited for a send, and in the end the site found something other than what it expected in storage. The box says the rescue changed after you confirmed and the erase was cancelled. That is one possibility; the same box also appears when the erase was in fact written and only the read the site makes afterwards to check it found a different record or nothing at all. The site cannot tell which happened, so treat the keys as possibly still stored. **Try again** erases what is there now, as in the next section.

### The Compromised Wallets' Keys Were Not Erased

The box reads: *This browser did not let the erase finish. The keys you pasted, what you chose to rescue and where to send it are still stored here, and a reload brings them back. Nothing on the blockchain is affected.*

The screen moved on as if the erase had happened, but the site could not confirm that it did. Usually that is because this browser would not let it change what it had stored, and then the keys are still here. Sometimes the erase was in fact written, and only the read the site makes afterwards to check it was refused or did not find what it expected. The box cannot tell those apart, so read it as a warning rather than as proof: **assume the keys may still be stored in this browser**. Nothing about your rescue has changed: what was sent stays sent, and the gas wallet is where it was. What is at stake is only who else can read this browser's storage — which matters most on a computer that is not yours.

What to do:

1. Press **Try again**. As the box says: *“Try again” erases them, together with anything entered since. The gas wallet and its backup stay.* So if you have already started typing a new rescue, that goes too.
2. If the box comes back, this browser is still refusing. Close the tab, then clear this site's data in your browser settings. That removes the gas wallet as well, so first make sure you have its backup.

The same title can also greet you after a reload, with a different sentence under it: *You asked to erase them, and the erase did not finish before this page was loaded again. The keys you pasted, what you chose to rescue and where to send it are still stored here. Nothing on the blockchain is affected.* Here you choose: *“Erase now” erases them, together with anything entered since. “Keep them” leaves them stored and hides this notice. The gas wallet and its backup stay either way.* On a computer that is not yours, press **Erase now**. **Keep them** is for when you still need those keys here — for example, to run another rescue for the same wallets.

## Sharing the Rescue

After a send that went through, the site can make a picture of what the rescue saved, for you to post. It is optional and changes nothing about the rescue. The site calls it a share card, and it is not the success card described above.

There is no button to make it: the card waits for the same proof as the erase above, and makes itself once that proof arrives. Until the check described in [After Sending: Is the Transaction Permanent?](#after-sending-is-the-transaction-permanent) has confirmed the rescue — what this page calls [permanent](/en/glossary#permanent-transaction) — nothing about the card appears at all. The card has no check of its own: it follows that one. If the site cannot back a card with what it read of the rescue, or the picture cannot be drawn, nothing appears either, and that says nothing about the rescue itself.

Once the card is ready, it opens over the page in a window titled **Share your rescue**, once for each transaction. The window says what the card is: *An image of what this rescue saved, ready to post anywhere. It shows the amounts, the network and the date — never an address or a transaction hash.* If another window is open on the page at that moment, the card waits for it to close. The window covers the warning under the result for as long as it is open, so it repeats that warning under its buttons.

Under the card are the ways to take it elsewhere: **Download PNG**, **Copy image**, **Share…** and **Post on X**. **Copy image** and **Share…** appear only in a browser that can do them, so a missing one is not an error. The site publishes nothing on its own: where the picture goes is up to you. About X the window adds: *X cannot take an image from a link: download the card first, then attach it to your post.*

Close the window with **Close**, the Escape key, or a click outside it. A **Share your rescue** button stays in the result card and opens the same card again. The window does not open by itself a second time for the same transaction — not after you leave the step and come back, and not after a reload.

How to read what the card says:

- **A dollar total is an estimate.** The window says so under the card: *≈ — valued at current prices (DefiLlama, CoinGecko), not at the moment of the rescue.*
- **A plus after the total means it is not everything.** *+ — some rescued assets have no price here and are not in the total.*
- **The card can show less than the rescue moved, and that says nothing about the rescue itself.** It states only amounts the rescue contract measured itself, and it names a token only from a verified list. Assets reported only by the token's own transfer log — NFTs among them — are left off the card, and the window counts them in a line of its own.
- **The picture is in English**, whichever language the site is set to.

A **Remove delegation** send moves no assets, so it gets no card at all. Nor does a result saved by an earlier version of the site, from before it kept a record of what a rescue delivered.

## If Sending Fails

Save the error and tx hash if there is one.

Check whether the transaction was actually broadcast. Sometimes a UI error does not mean nothing happened on-chain.

The message on the card titled **Transaction Failed**, above the buttons, says what happened to this step and what to do next, in that order. Several of these messages ask you first to open the gas wallet address or the transaction hash in an explorer: the transaction may still have reached the network, and sending again before you know would spend gas a second time.

Once you know the rescue still needs to be sent — nothing is pending and your assets have not arrived at the safe address yet — press **Retry — Back to Check**. It takes you back to **Check**, where the plan is prepared again from what you entered; simulate it, approve it with **Proceed to Fund Gas Wallet**, and top up and send as before. When the message is about Permit signatures, the permits are signed again there as well. Two messages ask for one more thing — an approval in the batch addressed to a wallet, and a token transfer that also sends native currency: after **Retry — Back to Check**, change that entry on **What to rescue**.

Two messages say the network sees too little in the gas wallet. They look alike, but what you do first is different, because one comes before the step was signed and the other after:

- **Before signing:** *The network does not yet show enough in the gas wallet to pay for this step — a top-up may still be on its way. This step was not signed or sent, and it spent nothing. Check the gas wallet's balance or its top-up, then press “Retry — Back to Check”.* The wait described under [Send](#send) ran out. Nothing of this step was signed or sent, so this step spent nothing. In a rescue of several steps an earlier one may already have gone through — the log shows which. Check the gas wallet's balance, or its top-up. If the top-up is still on its way, wait a minute. Then press **Retry — Back to Check**.
- **After signing:** *The network refused this signed step: it saw too little in the gas wallet to pay for it. The step was handed to the network, so it may still go through — check the gas wallet address in an explorer before you press “Retry — Back to Check”.* This step was already signed and handed to the network, so the site cannot prove that no server took it. Look up the gas wallet in an explorer first, as [described above](#how-to-look-up-the-gas-wallet-in-an-explorer). If the explorer shows a confirmed transaction, check your safe address and the log: in a two-step rescue that confirmed transaction may only be the helper-contract deployment, while the asset-transfer step never ran. If your assets already arrived at the safe address, do not send again; if only the deployment went through and the assets are still on the compromised wallet, press **Retry — Back to Check** (the new plan checks whether the deployed contract can be reused). If the transaction is still pending, or you are still unsure whether it went out, wait a few minutes and look again rather than retrying. Press **Retry — Back to Check** only once you know nothing is pending and the rescue is still needed.

One message is about gas. It says that the network, or the RPC address you chose, allows one transaction less gas than the plan approved for this step, so this step was neither signed nor sent and its funds are still in the gas wallet; it points to the log above for the steps that had already gone through. The site does not squeeze the step under that limit: a step sent with less gas than it needs runs out of gas on the network, and the gas it burned is still paid for. There are two ways on:

- **Keep the address:** press **Retry — Back to Check** and go on as above. The plan is prepared again through the same address.
- **Change the address:** open **Your own RPC address** in the network selector in the header and enter another address for this network. A new address takes the rescue back to **What to rescue** and discards the plan: check what is selected there, then go on through the steps to **Check**, where the plan is prepared again through the new address.

If the same message comes back on the same address, try another one. If that gives the same message too, try an address from another provider: several providers can set the same lower limit while another one accepts the step, so a few matching messages do not mean every address will refuse.

## Next

- [Gas Wallet Asset Withdrawal](/en/asset-manager) — what to do with what is left on the gas wallet after sending.
- [Troubleshooting](/en/troubleshooting) — if simulation or sending failed.
- [Service Fees](/en/service-fees) — what goes into the amount to top up.

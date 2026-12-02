---
title: Troubleshooting
description: Solutions for common issues when using AntiDrain like disabled buttons, RPC errors, and simulation failures.
---

# Troubleshooting

If you are new, do not fix errors by clicking randomly. Read the error, check network, addresses, and RPC, then repeat only the needed step.

| What You See | Go To |
| --- | --- |
| Button is disabled | [Button Is Disabled](#button-is-disabled) |
| Key not accepted | [Invalid Private Key](#invalid-private-key) |
| Network requests fail | [RPC Does Not Work](#rpc-does-not-work) |
| Network mismatch in wallet | [Chain ID Does Not Match](#chain-id-does-not-match) |
| Assets list is empty | [DeBank Did Not Load Assets](#debank-did-not-load-assets) |
| Check cannot prepare the rescue | [Check Cannot Prepare the Rescue](#check-cannot-prepare-the-rescue) |
| Simulation fails | [Simulation Failed](#simulation-failed) |
| Plan is outdated | [Transaction Plan Expired](#transaction-plan-expired) |
| Transaction sent, but no block holds it | [Transaction Is Pending](#transaction-is-pending) |
| Confirmed, but not permanent | [Confirmed but Not Permanent](#confirmed-but-not-permanent) |
| Balance unchanged | [Balance Did Not Update](#balance-did-not-update) |
| Error after broadcast | [Sending Failed After Broadcast](#sending-failed-after-broadcast) |
| Saved data disappeared | [Some Saved Data Was Removed](#some-saved-data-was-removed) |
| A panel came back empty | [A Draft May Not Have Been Saved](#a-draft-may-not-have-been-saved) |
| Page stayed in the same language | [The Language Did Not Switch](#the-language-did-not-switch) |

## Button Is Disabled

Usually a button is disabled because required data is missing.

Check:

- Compromised wallets: the key of each wallet is pasted
- What to rescue: a method is chosen, and what it should move
- Where to send: the safe address is entered
- Gas wallet: a gas wallet is created or imported, and its backup is saved
- Balances finished loading
- Check: the rescue is prepared and the simulation passed

A greyed-out button usually says why in a line of text right under it — or, when the step already explains it in a note of its own, that note is the reason. Read it: it usually tells you exactly what is missing. A button whose label names the wait, such as **Sending…** or **Simulating…**, needs no line: the label is the reason. A few small icon buttons have no room for a line — the refresh button beside a balance in **Gas Wallet Asset Withdrawal** is one — and keep their reason in a small bubble that appears when you point at the button, move to it with the **Tab** key or tap it. A step in the row of numbered steps across the top that you cannot open yet carries a padlock beside its number; press it, and a line under the row names the step and says why — for example *Step 5, “Check”, is not open yet. Complete the previous step first*. The **Check** step also stays closed until the gas wallet backup is saved and confirmed, and says so. While a rescue is going out, the fields on the earlier steps are locked and say *A rescue is being sent*. After a reload in the middle of a send they stay locked until the network shows how that send ended, and at most 10 minutes after the reload.

**Send Transaction** can also stay greyed out with a box above the send buttons that says why: the page was reloaded in the middle of a send, or this browser will not let the site read whether the rescue was already sent. Re-entering data does not help with either. Read [After a Reload in the Middle of a Send](/en/simulation-funding-sending#after-a-reload-in-the-middle-of-a-send) or [When the Site Cannot Read Whether This Rescue Was Already Sent](/en/simulation-funding-sending#when-the-site-cannot-read-whether-this-rescue-was-already-sent).

Two cases after a successful send are not on the list above and no amount of re-entering data will fix them: **Finish — Manage Gas Wallet Assets** is greyed out when the network has reorganised your transaction away, and when the network has included the transaction again and something else came of it. **Erase gas wallet** is different again — it is not greyed out at all, but confirming it can refuse, and **Generate Wallet** and **Import Wallet** refuse the same way once a rescue has been sent from this tab. All of them are [Confirmed but Not Permanent](#confirmed-but-not-permanent).

## Invalid Private Key

Check that the key:

- Starts with `0x`
- Has the correct length
- Has no spaces
- Belongs to the expected wallet
- Is not the gas wallet private key when the field expects a compromised wallet

Do not paste a seed phrase into a private-key field. A private key is one `0x...` string; a seed phrase is a list of words.

## RPC Does Not Work

Try:

- Refresh the page
- Open **Your own RPC address** in the network selector and enter another address (how, below)
- Check chain ID
- Check your internet connection
- Try again later

RPC must be reachable from the browser. If an RPC blocks browser requests, choose another RPC with CORS support.

Another RPC address goes in the network selector at the top of the page. Open it: under the list of networks is a button, **Your own RPC address**. In simple mode the field behind it stays hidden until you press it. With the header toggle on **Advanced**, or once the field already holds an address or a check result, it is shown from the start. Inside are the advice *Use an MEV-Protected RPC* and the field. Paste an address that starts with `https://` and press Enter, or the check mark at the end of the field (**Check and use this RPC address**). The site asks that address which network it serves and switches to that network, so take an address for the network your assets are on. *RPC is valid and ready to use.* means it is in use now. *This RPC cannot be used from the browser because direct requests are blocked or rejected. Enter another address.* is the browser block described above.

## Chain ID Does Not Match

This means the selected RPC is answering for the wrong network.

For example, you selected Ethereum, but the RPC responds as another chain. The header says *The selected RPC either answered with the wrong chain, or did not answer at all.* Do not continue:

1. select the correct network;
2. open **Your own RPC address** in the network selector and enter another address — see [RPC Does Not Work](#rpc-does-not-work);
3. refresh the balance;
4. go through the steps again.

When the RPC answers for another chain, the site discards the rescue prepared so far and takes you back to step 1, **Compromised wallets**. What you entered on the steps is kept, so you do not type it again: go through the steps in order, and the rescue is prepared again when you reach **Check**.

## DeBank Did Not Load Assets

Possible reasons:

- DeBank does not support the network
- Asset is not indexed
- Address is empty or wrong
- DeBank is temporarily unavailable
- Selected asset is not supported by the chosen method

If the asset is in the wallet but DeBank does not show it, this is not always a site bug. DeBank may be delayed or may not support that position.

## Check Cannot Prepare the Rescue

On step 5, **Check**, the site prepares the rescue itself before you can simulate it. When something stops it, the step says why in one sentence — for example *Nothing is selected to rescue.* or *Your rescue could not be prepared. Nothing was sent.* — and offers one button. Nothing has been sent and nothing has been spent at that point.

- **Go to:** and a step name — **Go to: What to rescue**, **Go to: Where to send** or **Go to: Gas wallet** — means the thing to fix was entered on that step. Fix it there and come back to **Check**; the rescue is prepared again by itself.
- **Try again** means nothing earlier is wrong: an answer from the network is missing or still on its way, or a permit has to be signed again. Press it; if the same sentence comes back, open **Your own RPC address** in the network selector in the header and enter another address for this network.

If **Check** instead says *This plan can no longer be sent*, the site cannot prove the plan on screen matches what you entered now: an earlier version of the site prepared it, or you changed an entry after it, and either its record says the plan was already sent from this tab or the site cannot read or match that record. Press **Prepare again** — though in the last case, look up the gas wallet in an explorer first, to see whether something was already sent from it.

Every sentence, and what to do about it, is in [When the Rescue Cannot Be Prepared](/en/simulation-funding-sending#when-the-rescue-cannot-be-prepared) and [When the Plan Can No Longer Be Sent](/en/simulation-funding-sending#when-the-plan-can-no-longer-be-sent).

## Simulation Failed

**First, read the first line of the card.** If it says *The check did not finish, so nothing is known about this transaction yet.* — the simulation did not fail, it never ran, and nothing in this section applies to it. Press **Run the Check Again**, and read [When the Check Did Not Finish](/en/simulation-funding-sending#when-the-check-did-not-finish). Everything below is about the other card, the one that reads *This transaction will likely fail on-chain.*

::: danger Do Not Send

Do not send blindly.

Check:

- Correct network
- Available balance
- Allowance or permit
- Nonce
- Safe address
- Contract state

If the error is unclear, do not go on to step 6, **Top up and send**, with **Continue Anyway** at the bottom of the card. Try a simpler method or check one asset separately.

:::

In simple mode, read the failure line for what is known and what to try next. Advanced mode also shows the error returned by the network and any revert data. Sometimes a token gives no reason, so neither mode can tell you why it failed. The notes under the result follow the same rule: simple mode says what was checked; Advanced mode names the methods used.

An older dispatcher may report only `ERC20TransferFailed`: the token's original reason was lost and cannot be recovered from that error. A new rescue uses updated dispatcher code; a gas wallet with an older dispatcher will need a new deployment the next time it is used, with the usual deployment gas cost. This does not mean a transaction has already been sent or a contract deployed for you.

A newer token transfer can return a written reason or an error code. Standard error text and panic codes may be decoded; a custom error code may match names in the site's local reference list, but even one match is only a clue, not proof of the token's reason. A token can also return `false` instead of reverting. If it gives no reason, do not infer one from the balance or the error code. A message about a blocked sender or recipient cannot tell you which address is blocked.

If the token **explicitly** reports insufficient vested funds, the displayed balance may include tokens that cannot yet be transferred. In the ERC-20 transfer on **What to rescue** (**Transaction builder**), turn off **max** and enter an amount you know is unlocked, **before** the service fee is deducted. Run the simulation again. If you do not know the unlocked amount, do not guess or use **Continue Anyway** to force the send.

## The Plan Was Stopped Over Gas

After **Proceed to Fund Gas Wallet**, **Check** can show an error card saying the final plan could not be prepared, with a sentence giving one of two gas reasons. No transaction of the plan was broadcast and the attempt spent nothing.

- **The rescue needs more gas than one transaction may use there.** Another [RPC](/en/glossary#rpc) address can help: open **Your own RPC address** in the network selector in the header and enter another address. That takes the rescue back to **What to rescue**; check what is selected there and go on through the steps to **Check**.
- **The network did not say how much gas one transaction may use.** Press **Run Simulation** and **Proceed to Fund Gas Wallet** again on the same address first; change the address only if it stops the same way.

Both reasons and what to do about each are in [When the Plan Is Stopped Over Gas](/en/simulation-funding-sending#when-the-plan-is-stopped-over-gas).

If a send ends with a message saying the network or the RPC address allows one transaction less gas than the plan approved, this step was not signed or sent and its funds are still on the gas wallet. Either press **Retry — Back to Check** on the same address, or change the address, which takes the rescue back to **What to rescue** — see [If Sending Fails](/en/simulation-funding-sending#if-sending-fails).

## Transaction Plan Expired

The transaction plan is valid only for a limited time. This prevents old gas and fee calculations from being used too late.

What to do:

1. return to **Check** — on the top-up and send screens the **Return to Check and approve again** button beside the message takes you there, discarding the expired simulation result while keeping your entered wallets, assets and addresses;
2. run simulation again;
3. approve the new plan by pressing **Proceed to Fund Gas Wallet**;
4. check the top-up screen again;
5. continue to the send screen.

These same steps are the fix whenever the site refuses a plan and tells you to prepare it again, and an expired plan is only one of the reasons it can give. After a failed send the message names the button to press, **Retry — Back to Check**: it takes you to **Check** in the same way, and the plan is prepared again there. For what happened to your funds, read the message itself rather than guessing, and do first whatever it asks first — some messages ask you to look up the gas wallet address or the transaction hash in an explorer before anything else. Where it says nothing was signed and nothing was sent, preparing the plan again costs you nothing but the time. Where it says *this step* was not signed or not sent, a plan can have more than one step and an earlier one may already have gone through — the transaction log above the message is what lists them, and preparing the plan again is still the way forward.

There is one exception. When the message says the plan's Permit signatures are expiring, running the simulation again does not help: a new plan cannot outlast the signatures it is built from. On the top-up and send screens, press **Return to Check and sign again**: it takes you back to **Check**, where the rescue is prepared again with new signatures; then simulate and approve it as before. When **Check** itself says the signatures expire too soon, the button there is **Sign again**. [When Permit Signatures Are Expiring](/en/simulation-funding-sending#when-permit-signatures-are-expiring) describes where each of these messages appears, and [Transfer by signature (Permit)](/en/rescue-actions#permit-rescue) describes the method.

## Transaction Is Pending

The transaction went out to the network and no block holds it yet. Check the tx hash in an [explorer](/en/glossary#explorer) — it shows you the same thing the site is looking at.

If the rescue was sent from this tab, you do not have to work out what to do from the explorer: the line above the buttons at the bottom of the **Send** screen has already run the check and says which case this is. One of its answers comes with a button, because the transaction can be replaced instead of waited out — read [Sent, Not in a Block Yet, and Replaceable](/en/simulation-funding-sending#sent-not-in-a-block-yet-and-replaceable).

In either case, two things hold:

- **Press Check again first.** It costs nothing, it asks the network afresh, and a transaction that has simply arrived ends the whole question on its own.
- **Do not send the rescue a second time.** A second transaction from the gas wallet is signed for the *next* place in the queue — its [nonce](/en/glossary#nonce) — so it waits behind the first rather than replacing it, and you pay for both. A replacement has to take the same place in the queue, and **Replace with a higher gas price** is the control that prepares one.

## Confirmed but Not Permanent

The transaction is confirmed, but the text above **Erase keys from this browser** says erasing waits until the network confirms the rescue is permanent, or the line above the buttons at the bottom of the **Send** screen says that it is in a block the network still stands behind but the page could not see how many blocks have been built on top of it, or that no block holds the transaction yet, or that no block holds it yet and the place in the queue it was signed for is still free for it — so it can be replaced, or that the check could not be completed, or that the page could not read back its own list of what this rescue has sent, or that the check was overtaken because the rescue itself moved while it ran, or that it was sent on a network this page is no longer set to, or that the source for that network would not say which network it is, or that the network included the transaction again and something else came of it, or that the network included it again and the site cannot compare the result, or that the network reorganised. This is not a failure of the site and it is not something you have entered wrongly: a network can still reshuffle its most recent blocks, so the site checks whether your transaction's block is still in the chain before it treats the rescue as final.

Which of the states you are in decides what to do, and they are not the same thing at all: one is normal, and it is the one that leaves that line empty; one says the transaction is in a block the network still stands behind and that only the count of blocks on top of it could not be read, which asks for the same wait the normal one does; two say the transaction is not in a block yet and differ only in whether there is anything to do about it — the second comes with a button that replaces the waiting transaction, the first does not; two say nothing about your rescue and differ in what could not answer — the network in one, this browser's own record of what the rescue has sent in the other, which is why a different RPC is worth trying for the first and pointless for the second; one says the answer went out of date while it was being worked out, and asks only that you run the check again; one is only about which network the page is set to, and its neighbour is about the source for that network refusing to say which network it is, where switching networks is exactly what does not help; one means the transaction is on the blockchain but with a different result from the one the page showed you, where the first thing to do is look at the balance of the wallet you were rescuing; one means the transaction is on the blockchain and the page simply has nothing to compare its result against, which takes nothing away from you and asks for the same balance check; and one means the rescue has to be sent again. Each outcome, the exact sentence it puts on screen and the steps for it are in [After Sending: Is the Transaction Permanent?](/en/simulation-funding-sending#after-sending-is-the-transaction-permanent).

Three symptoms lead here rather than to [Button Is Disabled](#button-is-disabled):

- **Erase gas wallet** opens its dialog, you confirm, and nothing is erased. See [Why an Irreversible Step Can Be Withheld](/en/donor-wallet#why-an-irreversible-step-can-be-withheld).
- **Finish — Manage Gas Wallet Assets** is greyed out after a successful send. Exactly two answers do that, and both of them say the rescue you were shown did not stand: the network reorganised your transaction out of the blockchain, or it included the transaction again and something else came of it. Under every other answer **Finish — Manage Gas Wallet Assets** works — while the transaction is merely not permanent yet, and equally while the site could not establish that it is.
- **Generate Wallet** or **Import Wallet** opens a dialog about replacing the gas wallet, you confirm, and nothing is replaced. It is the same rule for the same reason — see [Why an Irreversible Step Can Be Withheld](/en/donor-wallet#why-an-irreversible-step-can-be-withheld).

All three dialogs quote the same sentence the line does — and for the normal wait, which the line does not show, a sentence of their own — so read which one it is before you settle in to wait. If it says the transaction is not in a block yet and the place in the queue it was signed for is still free for it, there is a button — not in the dialog, but in the line above the buttons at the bottom of the **Send** screen: [Sent, Not in a Block Yet, and Replaceable](/en/simulation-funding-sending#sent-not-in-a-block-yet-and-replaceable).

## Balance Did Not Update

Click refresh, check RPC, and check the explorer.

Some RPC providers update data with a delay.

That delay can also hide a top-up of the gas wallet from the send. The site waits for it for a few seconds before signing; if the send still stops on the gas wallet's funds, [the next section](#sending-failed-after-broadcast) says what to check first.

## Sending Failed Before Signing or After Broadcast {#sending-failed-after-broadcast}

If the site shows an error after sending but a tx hash already exists, check that hash in an explorer first.

Two things are possible:

- The transaction was sent and is waiting for confirmation
- The transaction reverted or was rejected by the network

Do not send again until you understand what happened to the first tx hash. If the network rejected it, **Retry — Back to Check** takes you back to **Check**, where the plan is prepared again — see [If Sending Fails](/en/simulation-funding-sending#if-sending-fails).

If the card says the network sees too little in the gas wallet, read whether the step was signed:

- *This step was not signed or sent, and it spent nothing.* — it stopped before signing. Check the gas wallet's balance or its top-up, wait a minute if the top-up is still on its way, then press **Retry — Back to Check**.
- *The network refused this signed step* — it was already handed to the network and may still go through. Look up the gas wallet in an explorer first: if a transaction succeeded, check your safe address and the send log (in a two-step rescue that may only be the helper-contract deployment while assets have not moved yet — if your assets already arrived at the safe address, do not send again; if only the deployment went through and the assets are still on the compromised wallet, press **Retry — Back to Check**, which checks whether the deployed contract can be reused); if it is pending or unclear, wait a few minutes and look again rather than retrying. Press **Retry — Back to Check** only once you know nothing is pending and the rescue is still needed.

[If Sending Fails](/en/simulation-funding-sending#if-sending-fails) explains both.

If the card reads *Page reload interrupted the in-flight send. Review the saved log and use Retry to return to Check.*, the page was reloaded during the send and lost track of it. The card does not mean the rescue failed, and the send may still land. The site itself keeps **Send Transaction** greyed out until the network shows how that send ended, and at most 10 minutes after the reload — see [After a Reload in the Middle of a Send](/en/simulation-funding-sending#after-a-reload-in-the-middle-of-a-send).

One card looks like this and is not a failure: **Sent — Status Unconfirmed** with two hashes on it, **TX Hash** and **Hash the RPC answered with**. The RPC answered your send with a different number, and either one may still be your transaction. Look up both in an explorer before you do anything else — [When the RPC Answers With a Different Hash](/en/simulation-funding-sending#when-the-rpc-answers-with-a-different-hash) says what to do in each case.

## Some Saved Data Was Removed

The workspace shows a box titled **Some Saved Data Was Removed**, with a list of what it was. Each
line in that list names what to do about it; the same three remedies are spelled out below. Once you
have read it, **Dismiss** closes the box.

This is the site telling you something it had saved could not be read back, so it deleted it. It is
not an error you can retry, and it is not about the blockchain: your wallets, your funds and any
transaction already sent are untouched. Only what this browser had written down is gone.

What to do depends on the line in the list:

- **the gas wallet saved in this browser** — if the gas wallet you need is not back yet, generate or
  import a gas wallet again on the **Gas wallet** step. If you exported the backup file, the old gas
  wallet is still reachable from it and whatever gas is left on that address is still there.
- **the saved progress of this rescue, including the panels you had filled in** — the step that
  needs a value will ask for it again. If that is the compromised wallet's key, paste it once more on
  the **Compromised wallets** step.
- **the network you had selected** — if the network you need is not selected yet, pick it again in
  the header.

The site removes a saved value only after it has established that the value cannot be read at all —
never because a read merely failed. That distinction is the point of the other notice, **Saved State
Not Opened**: it deletes nothing and asks you to try again.

## A Draft May Not Have Been Saved

The workspace shows a box titled **A Draft May Not Have Been Saved**.

This one is about a save that was still running. Everything you type into a panel is encrypted before
it is written down, and that takes a moment; the site gives each save a minute and then stops waiting
for it. The minute runs out on its own, whatever you were doing — the panel does not have to have
been closed, and a tab left in the background reaches the same deadline with the panel still on
screen. Nothing was deleted — the value never got as far as being saved at all.

What to do: look over the panel you were last typing in. In most cases what you entered is still
there, because the panel had kept it in memory and saved it again. If a field is empty, type it in
again — there is nothing to recover and nothing to retry.

This is not the same as [Some Saved Data Was Removed](#some-saved-data-was-removed), which is about
something the site had saved and then could not read back, and not the same as **Pasted Keys Are Not
Being Saved**, which is about a browser that cannot save pasted keys at all. This notice says neither:
saving works here, and a draft may have missed its turn. It goes away once that draft is changed
again and the change saves — typing into it again is what clears it, and reopening the panel to
look at what is already there does not. The notice does not say which draft it was, and more than
one can be waiting behind it, so it stays until each of them has been saved that way.

## The Language Did Not Switch

You press the **EN/RU** language toggle in the header and the page stays in the language it was
already in. A line appears under the header: *The other language could not be downloaded, so the
page stayed in this one. Check your connection and press again.*

The workspace text is downloaded separately for each language, so in the workspace switching needs
a working internet connection. When that download does not succeed, the site leaves the page in
the language it can still display rather than clearing a rescue in progress off the screen. This
is not something you entered wrongly, and it is not about the blockchain: your gas wallet, your
saved progress and any transaction already sent are untouched, and every button and field keeps
working in the language you are in.

What to do:

- Press the toggle again — each press tries the download again.
- Check your internet connection — the same checks as in [RPC Does Not Work](#rpc-does-not-work).
- Carry on in the language you have; nothing in the rescue depends on which one it is.

One case looks worse than it is. If you use the browser's Back button to go to the other language's
copy of a page, a failed download can leave the browser's address bar saying one language while the
page shows the other — `/ru/workspace` while you are still reading English. It is the address bar
that is wrong, not the page, and the next switch that does go through makes them match again.
**Do not reload the page to line them up.** While that language still will not download, a reload
opens the workspace in the language the address bar names, fails to download it a second time, and
puts an error screen where your rescue was.

## Next

- [FAQ](/en/faq) — if the question is not about an error.
- [Glossary](/en/glossary) — if a term in the error message is unclear.
- [Core Safety Rules](/en/safety) — what to check so it does not happen again.

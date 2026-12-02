---
title: Gas Wallet
description: How to create, import, and manage the gas wallet that pays gas and sends rescue transactions.
---

# Gas Wallet {#donor-wallet}

The gas wallet sends transactions and pays gas. It is the fourth step of the workspace, **Gas wallet**, and its panel is titled **Gas Wallet**.

It allows the rescue to be sent even though the compromised wallet must not pay gas directly: any coin sent to a compromised wallet can be taken at once.

## Why the Gas Wallet Is Needed {#why-the-donor-is-needed}

The gas wallet:

- Pays gas
- Sends the prepared rescue, whichever method you chose
- Can withdraw its own leftover assets through Gas Wallet Asset Withdrawal

It does not receive the rescued assets. They go to the safe address you entered on the step before, **Where to send** — with every method that uses it, Permit and DeBank included (except **Transaction builder** rows with their own **Recipient Address**, or a **Custom Transaction**, whose target and calldata decide where assets go). The one thing that can come back to the gas wallet is the network's coin left on a compromised wallet when a **Transaction builder** rescue runs: the top-up screen lists it with its service fee.

## How to Create a Gas Wallet {#how-to-create-a-donor}

1. Open `https://www.antidrain.me/workspace` and go through the first three steps.
2. On the fourth step, **Gas wallet**, press **Generate Wallet**.
3. Press **Export Backup** and save the file.
4. Check that the file really is saved, tick *I saved the backup file and can restore the wallet from it*, and press **Go to Check**. The next step stays locked until the box is ticked.
5. Fund the gas wallet only when the site shows the required amount, on the last step.

If this browser is already holding a gas wallet, **Generate Wallet** does not add a second one — it writes the new wallet over the stored one. A dialog opens first, and if a rescue has already been sent from this tab the site can hold that dialog back. Read [How to Replace the Gas Wallet](#how-to-replace-the-donor-wallet) before you press it.

## How to Import a Gas Wallet {#how-to-import-a-donor}

If you already have a gas wallet:

1. Press **Import Wallet**.
2. Paste the private key or the mnemonic — or, to restore a gas wallet you backed up, press **Open Backup File** and choose the file **Export Backup** saved. The site checks that the key and the mnemonic in the file open the address written in it, and refuses the file if they do not. It cannot tell whether that address is your gas wallet, so compare it with the gas wallet address you know in the next step.
3. Check the address.
4. Press **Export Backup** if this gas wallet is new to you, and tick the backup confirmation.

**Import Wallet** replaces in exactly the same way: importing into a browser that already holds a gas wallet destroys the one that was there. The same dialog opens — see [How to Replace the Gas Wallet](#how-to-replace-the-donor-wallet).

## How to Replace the Gas Wallet {#how-to-replace-the-donor-wallet}

This browser holds one gas wallet at a time. **Generate Wallet** and **Import Wallet** never add a second one: the new wallet is written over the stored one, and the previous recovery phrase and private key stop existing here. Writing over a key destroys it exactly as [erasing](#how-to-erase-the-donor-wallet) it does, so both buttons are treated as the irreversible step they are rather than as a fresh start.

Your first gas wallet is not a replacement, and nothing asks about it. When the step opens, the site looks in this browser for a saved gas wallet, and that usually takes less time than it takes you to press a button. Once it has looked and found none, the wallet you generate or import is installed straight away, with no dialog and no check.

If you press **Generate Wallet** or **Import Wallet** before the site has finished looking, the dialog opens anyway and says it is still looking. Its confirm button reads **Looking for a saved wallet…** and cannot be pressed, for five seconds at most. This only reads the browser's own storage and asks nothing of the network. If no saved wallet is found, the dialog closes by itself and your new wallet is installed, just as if you had pressed a moment later. If one is found, or the site cannot tell, the dialog stays open and waits for you to choose.

The dialog also opens straight away whenever a gas wallet **may** be there: either one is saved, or the site could not read its own storage to find out and will not assume the browser is empty. So meeting it on a browser you believe holds no gas wallet does not mean something is broken. It means the site could not confirm the browser is empty, and it would rather ask than overwrite a key it cannot see.

There is one case where nothing is asked even though something was saved: a saved wallet the site found and could not read. The gas wallet step then says: *The saved gas wallet could not be read and was removed. Import your backup file, or create a new gas wallet.* By the time you press **Generate Wallet** or **Import Wallet** there is nothing left to write over, and asking first would only stand between you and the backup file that fixes it. That holds only when the browser confirms the record is gone. If it cannot, the step says instead: *The saved gas wallet could not be read, and the browser could not confirm it was removed. Import your backup file, or create a new gas wallet.* Then the replacement asks first, as it does whenever a wallet may still be there.

Export the backup of a gas wallet you might still want before you replace it.

When it opens, the dialog is titled **Replace the gas wallet?** and has two buttons: **Keep the current wallet** and **Replace the gas wallet**. Nothing is overwritten until you choose **Replace the gas wallet**.

It says what you are agreeing to, in one of four sentences, depending on what the site knows about this browser at that moment:

- **A gas wallet is saved here:** *This browser is already holding a gas wallet. Continuing writes the new one over it, so its recovery phrase and private key are gone from here — only your exported backup file can bring them back.*
- **The site is still looking:** *Checking whether this browser is holding a saved gas wallet. If it is, continuing writes the new one over it, so its recovery phrase and private key are gone from here — only your exported backup file can bring them back.*
- **The site could not find out:** *This browser could not confirm whether a gas wallet is saved here. If one is, saving the new one takes its place: the old recovery phrase and private key are gone from here, and only your exported backup file can bring them back.*
- **A later check found nothing while the dialog was already open:** *A later check found no gas wallet saved in this browser. If one is still open on this page, the new one replaces it here: its recovery phrase and private key are gone, and only your exported backup file can bring them back.* The dialog does not close on this sentence: you still choose.

Under that sentence it lists three consequences, once the site knows whether a wallet is saved. While it is still looking, the space for the list is kept empty. The first and the last are the ones the erase dialog also shows: whatever is left at the old gas wallet address stays stranded there, and the attacker can delegate the compromised wallet again. The one between them belongs to replacing: *What you entered on the first three steps stays, but the transaction prepared on the “Check” step is cleared along with the old wallet, so a rescue already under way has to be checked again with the new one. Transactions already sent stay sent, and nothing on the blockchain changes.*

Unlike the erase, replacing does not reload the page — it does not need to. The compromised wallets, what to rescue and the safe address stay as you entered them. The transaction prepared on **Check** is cleared on the spot, you are taken back to the **Gas wallet** step if you were past it, and the site forgets that a backup was ever exported, so **Export Backup** and the backup confirmation apply to the new wallet from the start exactly as they did to the first one.

::: warning The Old Gas Wallet Keeps Whatever Is Sitting on It

Replacing does not empty the old gas wallet address. Gas and tokens left there stay there, and without that gas wallet's backup file nothing in this browser can reach them again. Nothing checks whether you ever exported one, either — the dialog will overwrite a gas wallet you have no backup of. Withdraw the leftovers first through **Gas Wallet Asset Withdrawal**, the panel on the **Gas wallet** step right below these buttons — see [how to use it](/en/asset-manager).

:::

Like the erase, this dialog can be refused. If a rescue transaction was sent in this tab, the site checks that the transaction is permanent before it lets the stored gas wallet be overwritten, and the notice it adds begins: *The gas wallet cannot be replaced until the transaction is permanent — the one this browser is already holding is the only key that could run the rescue again if the network undoes it, and generating or importing another one writes over it.* The rule behind that is the same one for both buttons and for the erase: [Why an Irreversible Step Can Be Withheld](#why-an-irreversible-step-can-be-withheld).

## Backup

Backup lets you restore the gas wallet later.

::: warning Check Your Downloads Folder

The site can start the backup download, but the browser does not always prove that the file was actually saved. Check your Downloads folder or selected folder manually.

:::

## Show / Hide Private Key {#show--hide-private-key}

![The Gas Wallet panel with a created wallet: the mnemonic and private key fields each have an eye button to reveal the value and a copy button beside it, and the address field has a copy button. Below them sit Generate Wallet, Import Wallet and Export Backup, and below those, in a row of its own, Erase gas wallet, with the backup confirmation ticked under it. The values are blurred in this screenshot on purpose.](/screenshots/en/12-gas-wallet-created.webp)

The **Show private key** button reveals the value; the same button then reads **Hide private key**. Use it only when there is no screen share, screen recording, or other person nearby.

After a page reload, the private key should be hidden again.

## How to Erase the Gas Wallet {#how-to-erase-the-donor-wallet}

When the rescue is over, you can remove the gas wallet from this browser. The button reads **Erase gas wallet** and sits in two places. On the **Gas wallet** step it has a row of its own, below **Generate Wallet**, **Import Wallet** and **Export Backup**. The second place is the send controls, on the last step, **Top up and send**.

Each place has its own single reason for the button to be unavailable, and the two reasons are not the same:

- **On the gas wallet step** the button is live as soon as a gas wallet exists — before any transaction is prepared or sent. It is disabled only while this browser is holding no gas wallet: *Nothing to erase yet: this browser is holding no gas wallet. Generate or import one first.*
- **In the send controls** the button appears once the send has ended, in a row of its own under **Retry — Back to Check** and **Finish — Manage Gas Wallet Assets**, and it can be pressed only after a send that went through. After a send that failed it stays greyed out, and the line under it says: *Available once the transaction is confirmed. The gas wallet signs and pays for the rescue, so it has to stay until then.*

Pressing it never erases anything straight away. A dialog opens first, titled **Erase the gas wallet?**, with two buttons: **Keep the gas wallet** and **Erase and reload**. Nothing is deleted until you choose **Erase and reload** — and if you sent a rescue transaction in this tab, not even then until the site has proved that transaction is permanent. See [Why an Irreversible Step Can Be Withheld](#why-an-irreversible-step-can-be-withheld) below.

The dialog lists four consequences. The first and the last are the same wherever you pressed the button; the second depends on which of the two places you pressed it from, and the third depends on what this browser does with pasted keys. Everything else about the dialog is shared. Read the dialog you actually get before you accept it.

Erasing deletes the gas wallet from this browser: its recovery phrase, its private key and its saved copy.

::: warning Withdraw the Leftovers First

Whatever is still sitting at the gas wallet address stays there, and without the backup file nothing in this browser can reach it again. Withdraw the leftover gas and tokens through **Gas Wallet Asset Withdrawal**, the panel on the **Gas wallet** step, before you erase — see [how to use it](/en/asset-manager).

:::

::: warning Check What the Dialog Says About Your Pasted Keys

The third point in the dialog is about the compromised wallet keys you pasted, and which of two sentences it shows depends on this browser. One says the pasted keys stay in this browser for the next transaction. The other says: *This browser is not saving what you paste — the compromised wallet keys exist only in this tab, so the reload takes them with it. Have them to hand before you confirm.* If you see the second one, have those keys in front of you before you press **Erase and reload** — the reload takes them, and nothing on this site can give them back.

:::

::: warning The Attacker Can Delegate Again

The attacker can delegate the compromised wallet again, and a follow-up rescue needs a new gas wallet with a balance to pay for gas.

:::

::: tip What the Reload Takes with It

**From the send controls:** the page reloads, this report closes and the flow starts over at step one, so copy the transaction hash above the button before you confirm if you still need it.

**From the gas wallet step:** there is no report and no hash there. The step you had reached and the transaction prepared on **Check** are cleared along with the gas wallet, so a rescue already under way needs a new gas wallet and a new check.

Either way, transactions already sent stay sent, nothing on the blockchain changes, and your rescued funds are unaffected.

:::

### If the Erase Does Not Finish

Erasing can also fail, and a message below the button says which of two things happened. They are opposites, so read which one it is:

- **Nothing was erased.** This browser is blocking storage for the site, so the gas wallet is still here — exactly where it was, with nothing lost. Close the tab to drop it from memory, then clear this site's data in your browser settings.
- **The erase did not finish.** The browser did not confirm that every entry was deleted, so some of the gas wallet may still be here, and some of the rescue progress may already be gone. The page is left as it is on purpose. Close the tab to drop the wallet from memory, then clear this site's data in your browser settings.

::: danger A Partial Erase Means the Key May Still Be on This Device

If the message says the erase did not finish, do not walk away treating the gas wallet's private key as gone. Part of the gas wallet can still be in this browser's storage even if part of the rescue progress is already lost. Clear this site's data in your browser settings, and until you have, keep treating that gas wallet address as one this device can still reach.

:::

## Why an Irreversible Step Can Be Withheld

Three things can leave the gas wallet's private key unrecoverable, and one check guards all three: [replacing](#how-to-replace-the-donor-wallet) the gas wallet, [erasing](#how-to-erase-the-donor-wallet) it from either of the two places that button sits, and [erasing the whole rescue session](/en/simulation-funding-sending#erasing-the-keys-from-this-browser) from the send step. None of them always goes through. If a rescue transaction was sent in this tab, the site asks the network — right then, not when the dialog opened — whether that transaction is still part of the blockchain. Only a clear yes lets the step through.

Each dialog says why. The erase dialog: *The gas wallet cannot be erased until the transaction is permanent — it is the only key that could run the rescue again if the network undoes it.* The replacement dialog: *The gas wallet cannot be replaced until the transaction is permanent — the one this browser is already holding is the only key that could run the rescue again if the network undoes it, and generating or importing another one writes over it.*

That is the whole reason, and it does not depend on which of them you pressed. Losing the gas wallet's private key is a one-way door: the gas wallet is the wallet that pays for and signs the rescue, so if the network reshuffles your transaction away after that key is gone, nothing in this browser can send the rescue again, and the gas sitting on that address is out of reach as well. Only the backup file can bring that gas wallet back, and only if you exported one. Writing a new wallet over the old one destroys it just as finally as deleting it does, which is why the question the site asks is not whether a button deletes the gas wallet but whether its key can stop being recoverable after it.

The replacement dialog can have one wait before this check. If it opened while the site was still looking for a saved gas wallet, its confirm button first reads **Looking for a saved wallet…**. That wait reads only this browser's storage and asks the network nothing; it is described under [How to Replace the Gas Wallet](#how-to-replace-the-donor-wallet). The check below starts only when you press the confirm button.

While the check runs, the confirm button stops reading **Erase and reload** or **Replace the gas wallet** and reads **Checking that the transaction is permanent…** instead, and cannot be pressed. Then one of two things happens:

- **The transaction is permanent.** The step goes ahead: the erase erases and the page reloads, the replacement writes the new gas wallet over the old one.
- **It is not permanent, or the site could not tell.** Nothing is erased and nothing is overwritten. The dialog stays open and adds a notice: the sentence above, followed by which case it was. That second sentence is the same one the line above the buttons on the **Send** screen uses — except for the ordinary wait, which that line does not show — and every case it can name has its own section under [After Sending: Is the Transaction Permanent?](/en/simulation-funding-sending#after-sending-is-the-transaction-permanent) — which is where to read what each one means and what to do about it.

The confirm button is not greyed out while that notice is on screen. It stays pressable on purpose: the notice is there to be read, and the decision is yours. Nothing is lost while the step is withheld. Close the dialog with whichever keep button it has — **Keep the gas wallet**, **Keep the current wallet** or **Keep them for now** — or wait and press confirm again; every press runs the check again. Where the site knows how long your network usually takes to make a transaction permanent, the notice says so.

Waiting is not always all that is left, so read which case the notice names. Three of them have a control behind them, and none of those controls is in the dialog. If it says the transaction went to a network this page is no longer set to, the network selector is the fix. If it says the source for that network would not say which network it is, the fix is in the same selector, but it is a different fix: a different [RPC](/en/glossary#rpc) address for that network, entered under **Your own RPC address** below the list of networks. If it says the transaction is not in a block yet **and that the place in the queue it was signed for is still free for it**, the send step can replace that transaction instead of waiting it out — so close the dialog, go back to the line above the buttons on the **Send** screen and read [Sent, Not in a Block Yet, and Replaceable](/en/simulation-funding-sending#sent-not-in-a-block-yet-and-replaceable). Two cases are not a waiting problem at all: where the network reorganised and the transaction is gone, and where the network included it again and something else came of it. Both are dealt with at the send step rather than waited out, and the second one asks you to check the balance of the wallet you were rescuing before you repeat anything. For every other case the notice can name, pressing confirm again after a moment is the whole of what this dialog can do.

::: warning "Could Not Tell" Is Not "Yes"

An unanswered check withholds the step exactly as a refuted one does, and that is on purpose: a check that could not be completed says nothing about your rescue, so it must not be allowed to authorise something irreversible. If the notice says the network did not answer and it keeps saying it, open **Your own RPC address** in the network selector, enter a different RPC address for this network and press the button again. Read the notice first, though, because the RPC is the remedy for some of these sentences and not for others. It is also the remedy where the notice says the source for that network would not say which network it is: a source that will not identify itself is not used at all, and a different address is a different source. Where it says the transaction was sent on a network this page is no longer set to, the RPC cannot fix it and the network selector can. Where it says the page could not read back its own list of what this rescue has sent, no endpoint was asked in the first place, so neither selector changes anything — whatever is in the way there is on this side rather than on the network, and [The Page Could Not Read Back What This Rescue Has Sent](/en/simulation-funding-sending#the-page-could-not-read-back-what-this-rescue-has-sent) is what to do about it. On some networks it can go on refusing for as long as you keep asking — [When the Check Keeps Refusing](/en/simulation-funding-sending#when-the-check-keeps-refusing) says which ones, and what to do about a pasted private key you wanted off a computer that is not yours.

:::

If nothing was sent from this tab, there is nothing for the check to look at and the step goes ahead as it always did — a gas wallet you generated and then decided not to use is erased, or replaced, immediately. There is one exception: a browser that will not let the site read its own session data cannot show the check that nothing was sent either, so it answers that it could not tell — with the notice about the page not being able to read back its own list of what this rescue has sent. That is the same browser condition as the erase failures above, and [The Page Could Not Read Back What This Rescue Has Sent](/en/simulation-funding-sending#the-page-could-not-read-back-what-this-rescue-has-sent) is what to do about it.

The reverse also holds longer than people expect: the check keeps applying on the gas wallet step after you have pressed **Finish — Manage Gas Wallet Assets** and moved on, because it is still the same rescue in the same tab.

## When to Fund the Gas Wallet {#when-to-fund-the-donor}

::: tip Wait for the Top-Up Calculation

You do not need to fund the gas wallet with a large amount in advance. Wait for the last step, **Top up and send**: its **Fund Gas Wallet** panel shows the calculated required amount along with the gas wallet address and its [QR code](/en/simulation-funding-sending#fund-donor) for topping up from another device.

:::

## Next

- [Workspace Flow](/en/workspace-flow) — the steps the workspace is made of.
- [Gas Wallet Asset Withdrawal](/en/asset-manager) — how to withdraw leftovers after a rescue.
- [Service Fees](/en/service-fees) — what makes up the final amount.

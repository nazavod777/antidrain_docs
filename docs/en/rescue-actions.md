---
title: Rescue Methods
description: The four rescue methods, including removing EIP-7702 delegation — what each one moves on the What to rescue step and how to choose.
---

# Rescue Methods {#rescue-actions}

The site has four rescue methods. You choose one on the second step of the workspace, **What to rescue**.

If you are new, do not choose only by the name. First answer a simple question: what exactly do you want to do with the wallet or assets?

## What the Step Shows

Each compromised wallet you added on step one gets a block of its own, with two headed parts: **Search via DeBank** and **Added by hand**.

- Under **Search via DeBank**, **Find assets** asks DeBank what the wallet holds. Only the wallet's address goes to DeBank, never its key, and nothing is asked until you press the button. The block then says how many tokens and positions were found.
- Under **Added by hand**, **Add by hand** adds a token or an NFT the search does not list. The step says so itself: *NFTs and tokens DeBank does not list are always added by hand.*

If the search cannot run, the block says why. On a network DeBank does not cover, it says *DeBank does not cover this network. Add the assets by hand.* If DeBank turns the request down, it says *DeBank refused the request because our DeBank integration needs an update. Your wallet and keys are fine. Add the assets by hand — searching again is unlikely to help until then.* In advanced mode a **Technical detail** line follows with the raw error.

The **Advice** box recommends a method and says why, for example *Recommended: Transaction builder* with *The wallets hold assets and none of them is delegated.* It needs to know whether each wallet is delegated and what its balance is, so until those checks answer it says so, and when one could not be made it offers **Check again**. Until you search, it adds *“Find assets” may change this advice.*

Then you choose the method under **How to rescue**. Each card has a short description, and the recommended one is marked **Recommended**:

![The What to rescue step: the wallet with its Find assets and Add by hand buttons, the Advice box, and the four method cards, each with a short description underneath.](/screenshots/en/03-assets.webp)

Under the cards, the method you chose shows what it will move, and that is where you pick or fill in the assets. Nothing is signed or sent on this step.

## Remove delegation {#remove-delegation}

This method cancels an [EIP-7702 delegation](/en/glossary#eip-7702-delegation) on your compromised wallets. It moves nothing.

Use it when:

- The wallet has an active EIP-7702 delegation
- There is nothing on the wallet to move, or you want the delegation gone first

The card says what it does not do: *Cancels the attacker’s delegation. Moves nothing. The stolen key stays with the attacker, so do not keep using this wallet.*

In simple words: this method removes delegated code connected to the account. It is like disconnecting a risky add-on, but the wallet key itself stays the same, and the attacker still has it.

Under the cards, **Wallets to clear** lists your compromised wallets with a tick each and what the check found: **Delegated**, **No delegation**, **Checking…** or **Could not check**. Untick a wallet to leave it out. When no wallet is delegated, it says *No wallet is delegated, so there is no delegation to remove.*

Because nothing moves, this method needs no safe address: on **Where to send** it says *This rescue moves nothing, so no address is needed.*

Before it prepares the rescue, the **Check** step reads every wallet again — the gas wallet included — for where it stands in its queue of transactions (its [nonce](/en/glossary#nonce)) and whether it really has a delegation to remove. If a compromised wallet's read fails, it says so and offers **Try again**, which asks the network again and sends nothing. If the gas wallet's read fails, the button is **Go to: Gas wallet**. One case pressing **Try again** alone does not fix: *The network selected in the header refuses requests from a browser, so the wallets could not be checked. Choose another network in the header’s network selector, or open “Your own RPC address” there and enter another address, then try again.*

When to Stop:

- The site says there is no delegation
- A wallet's transaction count still cannot be read after **Try again**
- You are not sure you added the correct wallet

## Transaction builder {#custom-batch}

This method moves tokens, NFTs and coins from your compromised wallets, and runs any contract call you need — all in one transaction. It has four transaction types, and the type you pick decides which fields you fill in. Three of them are ready-made transfers; **Custom Transaction** sends a call you write yourself.

Under the cards, **Transactions** lists each wallet. For each one:

1. If you ran **Find assets**, **Found by the search** lists the tokens it found: **Add** puts one in the list.
2. **Add a transaction** opens the type picker. Choose a type.
3. Fill in that type's fields.
4. Repeat for the remaining assets and wallets.

![The transaction type picker: Transfer Tokens (ERC-20), Transfer NFT (ERC-721), Transfer NFT (ERC-1155) and Custom Transaction, each with an info button beside it, and Cancel below.](/screenshots/en/05-tx-types.webp)

What you added with **Add by hand** in the wallet's block is part of this rescue too: the editor counts it as *Added by hand above*.

### Where the Transactions Go {#the-donor-toggle-beside-recipient-address}

On the three transfer types — Transfer Tokens (ERC-20), Transfer NFT (ERC-721) and Transfer NFT (ERC-1155) — leave **Recipient Address** empty. The step says it under the list: *Leave the recipient empty to send to your safe address from “Where to send”.* Each of those transfers then goes to the safe address you enter on the next step. **Custom Transaction** has no recipient field, so that fallback never applies to it: the call and any attached native coin go to the **Target Contract** address you enter, and any asset recipient inside a contract call is decided by its calldata.

The field is optional. You can type another recipient into a row, and when every row has one, **Where to send** needs no safe address and says so: *No row in this batch uses a safe address from this step: each one names where it goes. So none is needed here.* The site warns you about a recipient in two cases:

- *This recipient is the contract of a token you are rescuing. Tokens sent to a token contract are usually lost for good — check the address.*
- *This sends coins to a compromised wallet. The attacker holds its key and can take them at once.*

A row that sends to one of your compromised wallets is not prepared at all: the **Check** step refuses it.

One thing does go to the gas wallet. Any of the network's coin left on a compromised wallet when the rescue runs, including change a called contract refunds, is sent to your gas wallet after the service fee. The top-up panel on the last step says so. To get that coin to your safe address afterwards, use [Gas Wallet Asset Withdrawal](/en/asset-manager).

### Transfer Tokens (ERC-20)

The most common case: USDT, USDC and most other tokens. Suitable for a beginner as long as you know the token's contract address — **Add** under **Found by the search** fills it in for you.

Fields:

- **Token Contract** — the contract address of the token you are moving.
- **Decimals** — a unit dropdown, where `Wei (10^-18)` corresponds to 18 places. Ordinary tokens use 18, but there are exceptions: USDT and USDC use 6. The site tries to read this number out of the token contract and fill it in for you. If you are unsure, check it in an [explorer](/en/glossary#explorer).
- **Amount** — how much to move. There is a "max" toggle next to it: with it on, the field reads "Transferring all tokens" and the amount comes from the full balance at execution time.
- **Recipient Address** — leave it empty to send to your safe address.

![The ERC-20 transfer form: Token Contract and Recipient Address on top, then Amount with its max toggle and the Decimals dropdown showing "Wei (10^-18)".](/screenshots/en/06-tx-erc20.webp)

::: warning If the decimals could not be read, set them yourself
Sometimes the site cannot get this number out of the contract. It then says *Decimals could not be read from this contract — enter them yourself*.

**The field does not go empty.** It keeps whatever was already in it, and a fresh ERC-20 transfer starts at 18 — so if the token really uses 6, a wrong number sits there looking exactly like a correct one.

Look the token up in an [explorer](/en/glossary#explorer), find its decimals, and set the dropdown to that number by hand. Every place you are out multiplies the amount by ten, and 18 where the real answer is 6 puts you twelve places out. Set the number too high and the transfer asks for a million million times what you meant: there is not that much in the wallet, so it fails — simulation will at least show you that. Set it too low and it succeeds, moving a speck of what you were trying to save, with nothing anywhere reporting a problem.
:::

### Transfer NFT (ERC-721)

For NFTs that exist as a single copy. One item moves per transfer.

Fields:

- **NFT Contract** — the collection address.
- **Token ID(s)** — the item's number inside the collection, for example `42`.
- **Recipient Address** — leave it empty to send the NFT to your safe address.

The fee here is not a percentage but [fee units](/en/glossary#fee-unit): one per NFT transfer.

![The ERC-721 transfer form: NFT Contract, Recipient Address and Token ID(s) with the hint "e.g. 42".](/screenshots/en/07-tx-erc721.webp)

### Transfer NFT (ERC-1155)

The same NFT family, except an item can exist in several copies and one transfer can move several different IDs at once.

Fields:

- **NFT Contract**.
- **Token ID(s)** — one number or several separated by commas: `42` or `1,2,3`.
- **Transfer Amount(s)** — correspondingly `10` or `1,5,2`. The order must match the order of the IDs.
- **Recipient Address** — leave it empty to send the NFTs to your safe address.

![The ERC-1155 transfer form: NFT Contract, Recipient Address, Token ID(s) hinted as "e.g. 42 or 1,2,3" and Transfer Amount(s) hinted as "e.g. 10 or 1,5,2".](/screenshots/en/08-tx-erc1155.webp)

### Custom Transaction

Full control over what goes to the network. Needed when an asset cannot be moved by an ordinary transfer — when you have to call a contract method, for example.

Fields:

- **Target Contract** — the address the call is addressed to.
- **Calldata (hex)** — the [call data](/en/glossary#calldata) in hex form.
- **Amount (Native)** — how much native coin to attach to the call, as a decimal or as hex (`0x…`) in `wei`. Usually `0`. A **Unit** dropdown next to it picks `Ether` or `wei` for decimal input; when you enter a hex value it is always treated as `wei` and the **Unit** selector is locked.

There is no recipient field here: the call and any attached native coin go to **Target Contract**, and where any contract-moved assets go is decided by the calldata itself, so the safe address does not apply to this type.

::: danger Do not use this type on a guess
The site sends exactly the data you entered and does not check what it does. A mistake in the calldata can send assets to the wrong place or burn gas for nothing.

If you do not know where to get calldata, use one of the three types above, or [Withdraw from protocols (DeBank)](#debank-withdraw).
:::

![The custom transaction form: Target Contract and Calldata (hex) on top, then Amount (Native) and a Unit dropdown showing "Ether (10^18 wei)". This form has no recipient field.](/screenshots/en/09-tx-custom.webp)

A call written out by hand is charged like any other. If the calldata you paste turns out to be an ordinary ERC-20 transfer, the token service fee applies to it exactly as it would to a transfer built with the form above. The top-up on the last step shows it as a row saying the fee may not apply, because the site cannot tell from the data alone whether the call really moves a token balance — [When a Fee Row Says It May Not Apply](/en/service-fees#when-a-fee-row-says-it-may-not-apply) explains what that row promises and what it does not.

## Transfer by signature (Permit) {#permit-rescue}

This method moves tokens that accept a signed permit, when the token supports one of these standards:

- EIP-2612
- EIP-3009
- DAI-like permit

In simple words: some tokens let you sign permission for a transfer without sending a separate approve transaction. The site checks which kind each token supports, and the signature itself is made later, on **Check**, in this browser.

Under the cards, **Tokens to move by signature** lists each wallet. If you ran **Find assets**, its tokens are offered there with **Add**; otherwise **Add Token** takes a contract address. As soon as a token is in the list, the site asks the network whether it accepts a permit:

- *Accepts a signature — this token can be moved by Permit.* The token can be ticked.
- A refusal says why, and that the token can go with **Transaction builder** instead. It offers **Check again**, because a contract can come to accept a permit later.
- *The network did not answer, so whether this token accepts a signature is not known yet. Retry the check.* — with a **Retry check** button.

For each ticked token you set:

- **Transfer Mode** — **Balance at execution** or **Exact amount**. An EIP-3009 token is signed only for an exact amount, and the field says so: *This token accepts a signature only for an exact amount, so the rescue moves exactly the amount set for it.*
- **Amount (base units)** — filled in with the token's balance once the check answers, unless you typed one first. When there is no balance to fill in, the field says which of two things happened:
  - the check read the balance and found none: *The check found no balance of this token to fill in. Press Check again, or type the amount to rescue, in base units.*
  - the token accepts a permit, but its balance could not be read: *Could not read the balance of this token from the network yet. Press Check again, or enter the amount manually.*

  In both cases the token's row offers **Check again**. It asks the network for this token's balance once more, without leaving the step, and fills in the amount if it finds a balance. An amount you typed yourself stays as it is. A token is not signed until it has an amount.
- **Min received (base units)** — the smallest delivery you are willing to accept.

The tokens go to your safe address, like every other method's.

**Min received (base units)** is the smallest delivery you are willing to accept: if less than that arrives, the rescue is rejected rather than going through. The service fee is 20% of the rescued amount and comes out of the tokens themselves, so the calculation leaves 80% — but that 80% is a calculation, and it leaves out what the token itself charges for a transfer. Choose the minimum below what you expect to receive rather than copying the calculated figure into it, or a token that charges for its own transfers has your rescue rejected for arriving short.

### When the Signature Expires

You do not choose a deadline: the signature is made on **Check** and is valid for a short time on purpose. The site watches that time and stops before an expiring signature can be sent. The cure is always the same — sign again — because nothing later in the process can extend a signature.

- **On Check.** When the signatures in a prepared rescue expire too soon, the step says *The Permit signatures in this plan expire too soon to fund the gas wallet and send the rescue before they do. Sign them again: the rescue is prepared again from your draft with new signatures, and you simulate and approve it as before.* Press **Sign again**.
- **On Top up and send.** If the plan has expired for that reason, the step says so and its **Return to Check and sign again** button takes you back.
- **While sending.** A rescue can take two transactions: first deploying the rescue contract, then the rescue itself. The site checks the time again before each one and does not send a step the signatures could no longer get through; the log shows which steps already went through. Press **Retry — Back to Check**, sign again and approve the new plan. If the contract was already deployed, the new plan first checks whether it can be reused, and if it can, you do not pay for it again. In the rare case a signature expires while a step is on its way, the rescue contract refuses that step: it moves no tokens, and only its network fee is spent.

When to Stop:

- The token is refused, and **Check again** gives the same answer
- The token shows that the check did not get an answer, and **Retry check** does not help — open **Your own RPC address** in the network selector in the header, enter another address and try again
- The row warns that the wallet is delegated: *This compromised wallet is delegated, and some tokens refuse its signatures, so this Permit may fail. “Remove delegation” first makes it usable.*
- Signing fails on **Check**
- You do not understand what amount will move or what minimum should arrive

What can go wrong:

- The note under the token says the standard EIP-2612 format is assumed: the token does not say which Permit format it uses. If it uses another one, one of two things happens. Either the rescue fails as a whole: nothing moves and no service fee is taken, but the network fee already paid for the transactions sent stays spent — the failed one, and the contract deployment if it went first. Or it goes through without moving that token: the network fee is paid, and so is the service fee in the network's own coin if one is due. A gas-only or incomplete check before sending cannot show the second case, and even a complete [simulated delivery preview](/en/simulation-funding-sending#simulated-deliveries) only shows the zero-delivery warning when the rescue as a whole delivered nothing to the safe address — if another asset in the same rescue arrived there, one silently skipped token will not trigger that warning on its own — so check the preview rows and, after sending, verify that each token arrived; if it did not, rescue it with **Transaction builder**.

## Withdraw from protocols (DeBank) {#debank-withdraw}

This method withdraws deposits from DeFi protocols, using what DeBank found on the wallet.

It works from the search, so press **Find assets** for the wallet first; until then the method says *Press “Find assets” for this wallet first.* The current flow focuses on supported [Bundler](/en/glossary#bundler) token transfers and [pool exits](/en/glossary#pool-exit).

Under the cards, **Found tokens and positions** lists what the search found for each wallet. **Show** filters the list to tokens or positions, and there are buttons to select all tokens or all positions. Two notes sit above the list:

- *A transfer sends whatever is in the wallet when the transaction runs, not the amount shown now — so anything that arrives in the meantime is moved too.*
- *A service fee is taken from the assets actually rescued, and leaving a DeFi position can add a separate fee in the network's own coin. Both are shown in full before you send.*

Each position shows **Payload checks** of the calls DeBank returned. A warning there is a reason to look, not proof of an attack. A position the rescue cannot handle says so under it: leave it unselected and rescue the rest.

What you choose goes to your safe address.

In simple words: the site finds assets through DeBank and prepares withdrawals only for what it knows how to handle. Not every DeFi position can be withdrawn automatically.

### When You Search Again

A search result ages. When it is over a few minutes old, the wallet's block says *search again before the check*, and **Check** refuses a search that is too old.

While a new search for a wallet is running, the earlier result is not used: *This wallet is being searched again. Its earlier result is not used until the new one arrives.* If the new search does not finish, the earlier result stays unused, and you search again to choose from a fresh one.

When the new result no longer offers something you had ticked in the same form, the tick comes off and the method lists what changed under *Your choice changed after the update:* — *These are no longer selected, because the updated search no longer offers them as you chose them. They are not part of the rescue unless you choose them again.* Press **Got it** once you have read it.

If DeBank does not show assets or returns an error, check:

- Network
- Wallet address
- RPC
- DeBank availability
- Whether the asset is supported by the current flow

::: warning Check Permit Compatibility

A token in this list can be switched from **Bundler** to **Permit**, but this method cannot send that variant: *Withdraw from protocols (DeBank) can currently send only Bundler token transfers and pool exits*. Switch it back, or rescue the token with [Transfer by signature (Permit)](#permit-rescue).

:::

## Method Comparison {#scenario-comparison}

| Method | When to Use | What to Prepare |
| --- | --- | --- |
| Remove delegation | Need to clear EIP-7702 delegation | Private key of wallet, gas wallet, correct network |
| Transaction builder | Need to move tokens, NFTs or coins, or send a contract call of your own | Private key, contract addresses, safe address, network |
| Transfer by signature (Permit) | Token accepts a signed permit | Private key, token contract address, safe address, network |
| Withdraw from protocols (DeBank) | Deposits are visible in DeBank and supported | Private key, safe address, a finished search, network |

## How to Choose

Start with the **Advice** box: it reads the wallets and recommends one method.

If you need to clear EIP-7702 delegation and there is nothing to move, choose Remove delegation.

If you need to move ordinary tokens, NFTs or coins, or send a contract call of your own, choose Transaction builder.

If the token accepts a signed permit, choose Transfer by signature (Permit).

If deposits are visible in DeBank and the site supports the withdrawal, choose Withdraw from protocols (DeBank).

## If You Still Do Not Know

::: info Do Not Guess

Do not guess. Use this safer order:

:::

1. Check the network.
2. Choose the simplest method for one asset.
3. Enter and check the safe address.
4. Create the gas wallet.
5. Let the **Check** step prepare the rescue, then run the simulation.
6. If the result is unclear, do not send.

## Next

- [Simulation, Funding, and Sending](/en/simulation-funding-sending) — what happens on the last two steps.
- [Service Fees](/en/service-fees) — what each method is charged.
- [Affiliate Link](/en/affiliate) — how the fee is split.

---
title: Gas Wallet Asset Withdrawal
description: How to withdraw leftover funds and manage assets in the gas wallet after rescue.
---

# Gas Wallet Asset Withdrawal {#donor-asset-manager}

Gas Wallet Asset Withdrawal is the panel on step 4, **Gas wallet**, below the gas wallet itself. It helps you manage the gas wallet's own assets.

It is usually used after rescue to withdraw what is left on the gas wallet. **Finish — Manage Gas Wallet Assets**, at the end of a send, brings you to it. The rescued assets are not here: they went to your safe address.

## What You Can Do

Depending on the network and available assets, you can:

- View native balance
- View ERC-20 balance
- Withdraw native token
- Withdraw ERC-20 token

## How to Withdraw Native Balance

1. Open the workspace: `https://www.antidrain.me/workspace`.
2. Go to Gas Wallet Asset Withdrawal on the **Gas wallet** step.
3. Enter the recipient — usually your safe address.
4. Click Withdraw.
5. Check the confirmation.
6. Confirm sending.

## How to Withdraw ERC-20

1. Make sure the token is shown.
2. Enter the recipient — usually your safe address.
3. Check the amount.
4. Click Withdraw.
5. Confirm.

## Important Checks

Before withdrawing, check:

- Recipient is not the gas wallet itself
- Recipient address is correct
- Selected network is correct
- The gas wallet has enough gas
- Token is really the token you want to withdraw

## Why Sending May Be Blocked

| Reason | What to Check |
| --- | --- |
| Balance is zero | No assets on the gas wallet to withdraw |
| Recipient is invalid | Enter the correct recipient address |
| Recipient equals the gas wallet | Cannot send to the same address |
| RPC is unavailable | Check your connection, then open **Your own RPC address** in the network selector in the header and enter another address |
| chain ID does not match | The RPC answered for a different network: check that the right network is selected; if it is, open **Your own RPC address** in the network selector in the header and enter an address for this network |
| Gas is not enough | Insufficient funds on the gas wallet for gas |
| Token is not found | Token contract is not supported |

## Next

- [Service Fees](/en/service-fees) — whether a fee applies to gas wallet withdrawals.
- [Troubleshooting](/en/troubleshooting) — if the withdraw button is disabled.

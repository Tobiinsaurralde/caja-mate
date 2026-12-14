# Caja Mate privacy policy

Last updated: 14 December 2026

Caja Mate is a cash-register app for shops that charge in Argentine pesos and get paid on Solana. It has no user
accounts, no analytics, no advertising and no tracking. This policy explains the little data the app handles.

## Data that stays on your phone

- Your sales (amount in pesos, token, amount, payment reference, status and time), so the Cierre screen can show them.
- Your settings: shop name, margin, language, network and custom RPC URL.
- The last price quote, so the app can keep working briefly without a connection.

This data is stored only on the device. Uninstalling the app or clearing its data deletes it. Caja Mate never sees
your wallet's private keys or seed phrase: signing happens inside your wallet app through Mobile Wallet Adapter.

## Data sent over the network

- **Caja Mate price service** (our proxy at `caja-mate-proxy.vercel.app`): to fetch prices and token data it receives
  the token address you check, the wallet address whose balances the Cierre screen shows, the time range of a price
  history, and, when you ask for devnet test SOL, your wallet address. It forwards these to the CoinGecko API. It does
  not store them beyond a short cache and the hosting provider's standard request logs (which include IP addresses).
- **Solana RPC** (the public endpoint of the network you pick, or your own RPC URL): the app sends transactions you
  approve and looks up payments by reference. Solana transactions and addresses are public by nature.
- **Your wallet app** receives the transactions to sign through Mobile Wallet Adapter, under its own privacy policy.

## Permissions

- **Camera:** only to scan payment QR codes and token addresses. Images are processed on the device and never stored
  or sent.
- **Notifications and vibration:** to alert you when a payment arrives. Notifications are local, with no push server.

## Children

Caja Mate is a business tool and is not directed at children under 13.

## Changes and contact

Changes to this policy are published at this same address, with the date above updated. Questions:
open an issue at https://github.com/Tobiinsaurralde/caja-mate/issues.

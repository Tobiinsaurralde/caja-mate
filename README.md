# Caja Mate

A cash register for Argentine shops that charge in pesos and get paid in crypto on Solana. The shopkeeper types an
amount in ARS, Caja Mate turns it into USDC, USDT or SOL at the live CoinGecko rate, shows a Solana Pay QR, and rings
when the payment lands. If the customer wants to pay with some other Solana token, CoinGecko's on-chain data decides
whether the shop should accept it and what liquidity discount to charge. At the end of the day, the close screen shows
what was charged in pesos and what it is worth now.

Native Android app built from the official Solana Mobile template (`npx solana-mobile@latest create`, Expo +
`@solana/kit`). Entry for the Long Tail hackathon, Seeker Mobile Apps track. The APK is attached to the
[latest GitHub release](../../releases/latest).

<table>
  <tr>
    <td><img alt="Cobrar: Solana Pay QR for 2.000 pesos in SOL" src="docs/screenshots/cobrar-qr.png" width="200"></td>
    <td><img alt="Payment notification: Entraron 0.021185 SOL" src="docs/screenshots/cobrado-notificacion.png" width="200"></td>
    <td><img alt="Otro token: BONK accepted with a 0,5 % liquidity discount" src="docs/screenshots/otro-token-bonk.png" width="200"></td>
    <td><img alt="Cierre: charged in pesos, value at payment and now" src="docs/screenshots/cierre.png" width="200"></td>
  </tr>
  <tr>
    <td>Charge in pesos, QR in SOL</td>
    <td>Notification when it lands</td>
    <td>Accept another token?</td>
    <td>End-of-day close</td>
  </tr>
</table>

## Screens

- **Cobrar (Charge):** ARS amount, pick USDC / USDT / SOL, live CoinGecko quote with its age, optional margin, Solana
  Pay QR with a unique reference. The app watches the chain for that reference and fires a local notification plus
  haptics when the exact amount reaches the shop's wallet.
- **Pagar (Pay):** scan a Solana Pay QR with the camera (or paste the link) and pay it from a Mobile Wallet Adapter
  wallet. Also lets one phone play both roles for a demo ("Pagar desde este teléfono").
- **Otro token (Other token):** paste any Solana mint. Caja Mate pulls the token's info, pools, GT Score, holder
  concentration and authorities from CoinGecko and returns accept / reject with reasons and a discount sized to the
  price impact of selling the sale amount into the main pool. On mainnet it can charge directly in that token.
- **Cierre (Close):** today's sales, what was charged in pesos, what each payment was worth when it arrived (CoinGecko
  history) and what it is worth now, plus the wallet's mainnet balances valued by CoinGecko.
- **Ajustes (Settings):** wallet, balance, devnet test SOL, language (Spanish by default, English toggle for judges),
  shop name, margin, network and RPC URL.

Shop connections are often flaky, so the app keeps working offline where it safely can: the last CoinGecko quote is
stored on the phone and shown with its age; new charges are blocked once that quote is more than 15 minutes old; an
open charge keeps watching the chain and says so while the network is down; and every error says whether it is the
connection, CoinGecko's rate limit, a missing token, the service, or a cancelled signature.

## How Coingecko API is used

CoinGecko is the source of every number in the app. All calls go through the proxy in [`proxy/`](proxy); the API key
lives only there as a server-side env var and never ships in the APK.

| Proxy route                      | CoinGecko endpoint                                         | Used for                           |
| -------------------------------- | ---------------------------------------------------------- | ---------------------------------- |
| `GET /v1/prices`                 | `/simple/price` (USDC, USDT, SOL in ARS and USD)           | Every charge quote                 |
| `GET /v1/token/{mint}`           | `/onchain/networks/solana/tokens/{mint}/info` and `/pools` | Accept / reject and discount       |
| `GET /v1/history/{coin}`         | `/coins/{id}/market_chart/range?vs_currency=ars`           | Value at payment time on the close |
| `GET /v1/wallet/{addr}/balances` | `/onchain/wallets/{addr}/balances`                         | Wallet value on the close          |

Acceptance rule (in [`src/features/caja/util/acceptance.ts`](src/features/caja/util/acceptance.ts)): reject when the
token has a freeze authority, is flagged as a honeypot, has no pool, its main pool holds less than USD 10k, its GT Score
is under 30, the top 10 holders own over 70 %, there is no price, or the discount would exceed 15 %. The discount is
the price impact of selling the sale into the main pool plus a 0.3 % swap fee, rounded up to 0.5 %, with 2 % more when
a mint authority exists.

Data from [CoinGecko API](https://www.coingecko.com/en/api); every screen that shows prices carries the attribution.

## How Solana Mobile is used

- Starts from the `expo-kit-wallet` template of `npx solana-mobile@latest create`.
- Connects and signs through **Mobile Wallet Adapter** (`@wallet-ui/react-native-kit`): the shop connects the wallet
  that receives payments, and the payer signs and sends a Solana Pay transfer (SOL, or SPL with `transferChecked`)
  built with `@solana/kit` through `signAndSendTransactions`.
- Phone-only features: camera QR scanning, local push notifications and haptics when a payment lands.
- Native Android APK, no web view.

## Trying it (judges)

1. Install the APK from the [latest release](../../releases/latest) on an Android phone with a Mobile Wallet Adapter
   wallet (Phantom, Solflare, Seed Vault), or in an emulator with Fake Wallet.
2. Ajustes: connect the wallet, choose Devnet and tap "Pedir SOL de prueba" for test SOL. Switch the language to
   English there if you prefer.
3. Cobrar: type an amount, pick SOL, tap "Generar QR de cobro".
4. Tap "Pagar desde este teléfono" (or scan the QR from a second phone in Pagar) and approve in the wallet.
5. The charge turns into "¡Cobrado!" with a notification; Cierre shows it.
6. Otro token: try the BONK and TSLAx examples to see an accept and a reject.

Prices are real on every network; on devnet the money is test money.

## Setup

Requirements: Node 22, Java 17+, Android SDK.

[`.env.example`](.env.example) lists every variable. None of them goes into the app except the proxy's public URL:

| Variable                | Where it lives                                | What it is                                        |
| ----------------------- | --------------------------------------------- | ------------------------------------------------- |
| `COINGECKO_API_KEY`     | `proxy/.dev.vars` locally, proxy host env var | CoinGecko Pro API key (server-side only)          |
| `DEVNET_FAUCET_KEY`     | proxy host env var                            | Throwaway devnet keypair for the judge faucet     |
| `EXPO_PUBLIC_PROXY_URL` | build environment                             | Public HTTPS URL of the proxy, baked into the APK |

```bash
npm install
cp .env.example .env            # fill in locally; .env and proxy/.dev.vars are gitignored
npm test                        # unit tests (amounts, Solana Pay, acceptance rule, offline states, proxy parsing)
npx tsc --noEmit && npx expo lint
```

Proxy (Node locally, Vercel in production):

```bash
cd proxy && npm install
cp ../.env .dev.vars            # only COINGECKO_API_KEY (and DEVNET_FAUCET_KEY) are read
npm start                       # http://localhost:8787/v1/health
npx vercel deploy               # set COINGECKO_API_KEY and DEVNET_FAUCET_KEY as Vercel env vars
```

Cloudflare Workers also work for CoinGecko (`npm run dev`), but public Solana RPC rejects Worker requests, so the
devnet faucet needs Vercel or Node.

App:

```bash
EXPO_PUBLIC_PROXY_URL=https://your-proxy.example npx expo run:android    # dev build
EXPO_PUBLIC_PROXY_URL=https://your-proxy.example scripts/build-release.sh  # release APK in dist/
```

`scripts/build-release.sh` signs with `CAJA_KEYSTORE`, `CAJA_KEYSTORE_PASSWORD`, `CAJA_KEY_ALIAS` and
`CAJA_KEY_PASSWORD` (debug key if unset), and fails if anything shaped like a CoinGecko key ends up in the APK. A
pre-commit hook in `.githooks/` blocks key-shaped strings and env files (`git config core.hooksPath .githooks`).

Local end-to-end test without devnet SOL: run `solana-test-validator`, expose it over HTTPS (for example a cloudflared
tunnel), set it as the Localnet RPC URL in Ajustes, and use a wallet that supports localnet (Fake Wallet does).

## New since 1 Dec

Everything in this repository was written during the hackathon, from 1 Dec 2026; there is no earlier project. The
starting point is the unmodified official Solana Mobile template (`expo-kit-wallet`, first commit). On top of it, all
of this is new: the Caja Mate screens and logic in [`src/features/caja/`](src/features/caja), the CoinGecko proxy and
devnet faucet in [`proxy/`](proxy), the tests in [`tests/`](tests), the release script in [`scripts/`](scripts), the
key-blocking hooks in [`.githooks/`](.githooks), and the Spanish / English translation of the template's settings
screens. The template's demo screens (wallet tools, activity) were removed.

## License

Apache License 2.0, as in the template. See [LICENSE](LICENSE).

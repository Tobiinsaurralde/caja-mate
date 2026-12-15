# Release notes

The text under each version is what goes into `--whats-new` when that version is published.

## 0.2.0

- Pay any USDC QR with another token: one-signature Jupiter swap that delivers exact USDC, blocked if the quote is over
  3 % from CoinGecko's price.
- Cierre shows how much charging in USDC protected the shop from the peso over the last 30 days, with example data on
  demand.
- Tokens from identified issuers (stablecoins, tokenized stocks) are accepted with a freeze warning instead of rejected.
- Charge in SKR, show your .skr name on the QR, a Seeker badge for Genesis Token holders, and a shareable receipt with
  an on-chain memo.
- More reliable payment detection, new icon and splash screen.
- Signed with a new key: uninstall v0.1.0 before installing v0.2.0.

## 0.1.0

First release. Charge in pesos with a Solana Pay QR priced by CoinGecko in USDC, USDT or SOL; payment detection with a
notification; accept or reject other tokens with CoinGecko on-chain data; end-of-day close valued then and now;
offline quote cache; Spanish and English.

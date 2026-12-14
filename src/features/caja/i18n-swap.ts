import { formatNumber } from './util/amounts'
import type { SwapErrorCode } from './data-access/jupiter'

const es = {
  swapTitle: 'O pagá con otro token',
  swapHelp: 'El comercio recibe el USDC exacto. Jupiter cambia tu token en la misma transacción.',
  swapLoading: 'Buscando tus tokens (CoinGecko)…',
  swapNone: 'No encontramos otros tokens con valor en esta wallet.',
  swapBalancesError: 'No se pudieron leer tus saldos de CoinGecko.',
  swapChecking: 'Revisando el token y cotizando en Jupiter…',
  swapYouPay: (amount: string, symbol: string) => `Pagás ≈ ${amount} ${symbol}`,
  swapMax: (amount: string, symbol: string) => `máximo ${amount} ${symbol} (con 0,5 % de deslizamiento)`,
  swapSpread: (pct: number) => `Diferencia con el precio de CoinGecko: ${formatNumber(pct * 100, 'es-AR', 2)} %`,
  swapRoute: (labels: string) => `Ruta: ${labels}`,
  swapPay: (symbol: string) => `Firmar y pagar con ${symbol}`,
  swapNotAccepted: 'Este token no pasa el chequeo de riesgo:',
  swapNoPrice: 'CoinGecko no tiene precio para este token.',
  walletTimeout: 'La wallet tardó demasiado en responder y el pago no salió.',
  retryHint: 'Tocá «Firmar y pagar» de nuevo. Si la wallet pregunta si enviar la transacción, aceptá enseguida.',
  swapErrors: {
    'insufficient-sol': 'No te alcanza el SOL para la comisión de red.',
    'insufficient-token': 'No tenés suficiente de ese token (contando el deslizamiento).',
    jupiter: 'Jupiter no respondió. Reintentá.',
    'no-route': 'Jupiter no encontró ruta para ese token.',
    spread: (pct: number) =>
      `Jupiter cobra ${formatNumber(pct * 100, 'es-AR', 2)} % más que el precio de CoinGecko (máximo 3 %). No te dejamos pagar así.`,
  } satisfies Record<SwapErrorCode, string | ((pct: number) => string)>,
}

const en: typeof es = {
  swapTitle: 'Or pay with another token',
  swapHelp: 'The shop receives the exact USDC. Jupiter swaps your token in the same transaction.',
  swapLoading: 'Finding your tokens (CoinGecko)…',
  swapNone: 'No other tokens with value found in this wallet.',
  swapBalancesError: 'Could not read your balances from CoinGecko.',
  swapChecking: 'Checking the token and quoting on Jupiter…',
  swapYouPay: (amount, symbol) => `You pay ≈ ${amount} ${symbol}`,
  swapMax: (amount, symbol) => `at most ${amount} ${symbol} (0.5 % slippage)`,
  swapSpread: (pct) => `Difference from the CoinGecko price: ${formatNumber(pct * 100, 'en-US', 2)} %`,
  swapRoute: (labels) => `Route: ${labels}`,
  swapPay: (symbol) => `Sign and pay with ${symbol}`,
  swapNotAccepted: 'This token fails the risk check:',
  swapNoPrice: 'CoinGecko has no price for this token.',
  walletTimeout: 'The wallet took too long to answer and the payment was not sent.',
  retryHint: 'Tap "Sign and pay" again. If the wallet asks whether to send the transaction, confirm right away.',
  swapErrors: {
    'insufficient-sol': 'Not enough SOL for the network fee.',
    'insufficient-token': 'Not enough of that token (slippage included).',
    jupiter: 'Jupiter did not answer. Try again.',
    'no-route': 'Jupiter found no route for that token.',
    spread: (pct) =>
      `Jupiter charges ${formatNumber(pct * 100, 'en-US', 2)} % more than the CoinGecko price (max 3 %). Payment blocked.`,
  },
}

export function swapStrings(locale: string) {
  return locale.startsWith('en') ? en : es
}

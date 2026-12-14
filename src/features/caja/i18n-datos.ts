import type { IssuerKind } from './util/acceptance'
import { formatArs, formatNumber } from './util/amounts'

const es = {
  issuerLabel: (kind: IssuerKind, programme: string | null) =>
    `Emisor identificado · ${kind === 'stablecoin' ? 'Stablecoin' : 'Acción tokenizada'}${programme ? ` (${programme})` : ''}`,
  issuerSource: 'Verificado en GeckoTerminal y categorizado por CoinGecko.',
  freezeByIssuer:
    'El emisor puede congelar el token (freeze authority): es una herramienta de cumplimiento, no bloquea.',
  mintByIssuer: 'El emisor puede crear más tokens (mint authority) contra sus reservas: sin descuento extra.',

  dollarTitle: 'Lo que te cuidó el dólar',
  dollarPeriod: 'Últimos 30 días',
  dollarSales: (n: number) =>
    n === 1 ? '1 venta en dólar digital (USDC/USDT)' : `${n} ventas en dólar digital (USDC/USDT)`,
  dollarCharged: 'En pesos al cobrar',
  dollarNow: 'Lo que valen hoy',
  dollarSaved: (v: number, locale: string) =>
    v >= 0 ? `El dólar te cuidó ${formatArs(v, locale)}` : `Hoy valen ${formatArs(-v, locale)} menos`,
  dollarNoSales: 'Todavía no cobraste en USDC o USDT en los últimos 30 días.',
  devaluation: (pct: number, from: number, to: number, locale: string) =>
    `${pct >= 0 ? 'El peso perdió' : 'El peso ganó'} ${formatNumber(Math.abs(pct) * 100, locale, 1)} % contra el dólar en 30 días: 1 USDC pasó de ${formatArs(from, locale)} a ${formatArs(to, locale)}.`,
  devaluationUnavailable: 'No pudimos traer la historia del dólar de CoinGecko.',
  dollarNote: 'Pesos cobrados contra lo que valen hoy esos USDC/USDT. Dólar: historia usd-coin/ARS de CoinGecko.',
}

const en: typeof es = {
  issuerLabel: (kind, programme) =>
    `Identified issuer · ${kind === 'stablecoin' ? 'Stablecoin' : 'Tokenized stock'}${programme ? ` (${programme})` : ''}`,
  issuerSource: 'Verified on GeckoTerminal and categorized by CoinGecko.',
  freezeByIssuer: 'The issuer can freeze the token (freeze authority): a compliance tool, not a block.',
  mintByIssuer: 'The issuer can mint more (mint authority) against its reserves: no extra discount.',

  dollarTitle: 'What the dollar saved you',
  dollarPeriod: 'Last 30 days',
  dollarSales: (n) => (n === 1 ? '1 sale in digital dollars (USDC/USDT)' : `${n} sales in digital dollars (USDC/USDT)`),
  dollarCharged: 'In pesos when charged',
  dollarNow: 'What they are worth today',
  dollarSaved: (v, locale) =>
    v >= 0 ? `The dollar saved you ${formatArs(v, locale)}` : `They are worth ${formatArs(-v, locale)} less today`,
  dollarNoSales: 'No USDC or USDT sales in the last 30 days yet.',
  devaluation: (pct, from, to, locale) =>
    `The peso ${pct >= 0 ? 'lost' : 'gained'} ${formatNumber(Math.abs(pct) * 100, locale, 1)} % against the dollar in 30 days: 1 USDC went from ${formatArs(from, locale)} to ${formatArs(to, locale)}.`,
  devaluationUnavailable: 'Could not load the dollar history from CoinGecko.',
  dollarNote: 'Pesos charged vs what those USDC/USDT are worth today. Dollar: CoinGecko usd-coin/ARS history.',
}

export const datosText = { en, es }

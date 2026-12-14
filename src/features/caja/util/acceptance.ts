import type { PoolSummary, TokenCheck } from '../data-access/proxy-client'

export const MIN_RESERVE_USD = 10_000
export const MIN_GT_SCORE = 30
export const MAX_TOP10_PCT = 70
export const WARN_TOP10_PCT = 40
export const MAX_DISCOUNT = 0.15
export const SWAP_FEE = 0.003
export const MINT_AUTHORITY_EXTRA = 0.02
export const DISCOUNT_STEP = 0.005

export type ReasonCode =
  | 'freezeAuthority'
  | 'honeypot'
  | 'noPool'
  | 'lowLiquidity'
  | 'liquidityOk'
  | 'lowScore'
  | 'scoreOk'
  | 'noScore'
  | 'concentrated'
  | 'concentratedWarn'
  | 'mintAuthority'
  | 'authoritiesOk'
  | 'noPrice'
  | 'discountTooHigh'

export interface Reason {
  code: ReasonCode
  kind: 'block' | 'warn' | 'ok'
  value?: number
}

export interface Decision {
  accept: boolean
  /** Fraction, e.g. 0.005 for 0.5 %. */
  discount: number
  reasons: Reason[]
  mainPool: PoolSummary | null
  issuer: Issuer | null
}

/** `categories` comes from proxies newer than v0.1.0; older ones omit it. */
export type TokenWithCategories = TokenCheck & { categories?: string[] | null }

export type IssuerKind = 'stablecoin' | 'tokenizedStock'

export interface Issuer {
  kind: IssuerKind
  /** Issuer or programme named in CoinGecko's categories, e.g. "xStocks". */
  programme: string | null
}

const PROGRAMMES: [RegExp, string][] = [[/xstocks/i, 'xStocks']]

/**
 * A known issuer: GeckoTerminal verified the token and CoinGecko files it as a stablecoin or tokenized stock.
 * Their freeze authority is a compliance tool, so it warns instead of blocking.
 */
export function identifiedIssuer(token: TokenWithCategories): Issuer | null {
  if (token.gtVerified !== true || !token.coingeckoCoinId || !token.categories?.length) return null
  const has = (re: RegExp) => token.categories!.some((c) => re.test(c))
  const kind: IssuerKind | null = has(/stablecoin/i)
    ? 'stablecoin'
    : has(/tokeni[sz]ed stock/i)
      ? 'tokenizedStock'
      : null
  if (!kind) return null
  const programme = PROGRAMMES.find(([re]) => has(re))?.[1] ?? null
  return { kind, programme }
}

/** Constant-product price impact of selling `saleUsd` into a pool whose two sides total `reserveUsd`. */
export function priceImpact(saleUsd: number, reserveUsd: number): number {
  if (!(reserveUsd > 0)) return 1
  return saleUsd / (reserveUsd / 2 + saleUsd)
}

export function roundUpDiscount(d: number): number {
  const steps = Math.ceil(d / DISCOUNT_STEP - 1e-9)
  return Math.max(DISCOUNT_STEP, steps * DISCOUNT_STEP)
}

export function decide(token: TokenWithCategories, saleUsd: number): Decision {
  const reasons: Reason[] = []
  const mainPool = token.pools[0] ?? null
  const issuer = identifiedIssuer(token)

  if (token.freezeAuthority) reasons.push({ code: 'freezeAuthority', kind: issuer ? 'warn' : 'block' })
  if (token.isHoneypot) reasons.push({ code: 'honeypot', kind: 'block' })

  if (!mainPool) reasons.push({ code: 'noPool', kind: 'block' })
  else if (mainPool.reserveUsd < MIN_RESERVE_USD)
    reasons.push({ code: 'lowLiquidity', kind: 'block', value: mainPool.reserveUsd })
  else reasons.push({ code: 'liquidityOk', kind: 'ok', value: mainPool.reserveUsd })

  if (token.gtScore === null) reasons.push({ code: 'noScore', kind: 'warn' })
  else if (token.gtScore < MIN_GT_SCORE) reasons.push({ code: 'lowScore', kind: 'block', value: token.gtScore })
  else reasons.push({ code: 'scoreOk', kind: 'ok', value: token.gtScore })

  if (token.top10HoldersPct !== null) {
    if (token.top10HoldersPct > MAX_TOP10_PCT)
      reasons.push({ code: 'concentrated', kind: 'block', value: token.top10HoldersPct })
    else if (token.top10HoldersPct > WARN_TOP10_PCT)
      reasons.push({ code: 'concentratedWarn', kind: 'warn', value: token.top10HoldersPct })
  }

  if (token.mintAuthority) reasons.push({ code: 'mintAuthority', kind: 'warn' })
  if (!token.mintAuthority && !token.freezeAuthority) reasons.push({ code: 'authoritiesOk', kind: 'ok' })
  if (!token.priceUsd) reasons.push({ code: 'noPrice', kind: 'block' })

  let discount = 0
  if (mainPool && mainPool.reserveUsd > 0) {
    discount = roundUpDiscount(
      // An identified issuer mints against reserves, so its mint authority is not a dilution risk.
      priceImpact(saleUsd, mainPool.reserveUsd) +
        SWAP_FEE +
        (token.mintAuthority && !issuer ? MINT_AUTHORITY_EXTRA : 0),
    )
    if (discount > MAX_DISCOUNT) reasons.push({ code: 'discountTooHigh', kind: 'block', value: discount })
  }

  const blocks = reasons.filter((r) => r.kind === 'block')
  const order = { block: 0, ok: 2, warn: 1 }
  reasons.sort((a, b) => order[a.kind] - order[b.kind])
  return { accept: blocks.length === 0, discount, issuer, mainPool, reasons }
}

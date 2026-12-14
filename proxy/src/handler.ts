import { drip, FaucetError, type FaucetEnv } from './faucet.js'

export interface Env extends FaucetEnv {
  COINGECKO_API_KEY: string
  COINGECKO_API_BASE?: string
}

const DEFAULT_BASE = 'https://pro-api.coingecko.com/api/v3'
const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const HISTORY_COINS = new Set(['usd-coin', 'tether', 'solana', 'seeker'])
const DAY_S = 24 * 3600
// usd-coin gets a month so Cierre can show the peso's devaluation; the others stay short to save API credits.
const MAX_HISTORY_DAYS: Record<string, number> = { 'usd-coin': 31 }
const DEFAULT_HISTORY_DAYS = 3
const COINGECKO_COIN_ID = /^[a-z0-9-]{1,100}$/

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

interface Ctx {
  waitUntil?(promise: Promise<unknown>): void
}

export async function handle(req: Request, env: Env, ctx?: Ctx): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(), status: 204 })
  try {
    return await route(req, env, ctx)
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    return json({ error: 'upstream error' }, 502)
  }
}

function requestPath(req: Request): { path: string; url: URL } {
  const url = new URL(req.url)
  // On Vercel the rewrite sends /v1/* to /api?path=*.
  if (url.pathname.startsWith('/api')) {
    const rest = url.searchParams.get('path') ?? ''
    url.searchParams.delete('path')
    return { path: `/v1/${rest}`, url }
  }
  return { path: url.pathname, url }
}

async function route(req: Request, env: Env, ctx?: Ctx): Promise<Response> {
  const { path, url } = requestPath(req)
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'v1') throw new HttpError(404, 'unknown route')
  const [, resource, id, sub] = parts

  if (resource === 'faucet' && id && !sub) {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
    if (!BASE58_ADDRESS.test(id)) throw new HttpError(400, 'invalid Solana address')
    const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
    try {
      return json(await drip(env, id, ip))
    } catch (e) {
      if (e instanceof FaucetError) throw new HttpError(e.status, e.message)
      throw new HttpError(502, 'devnet transfer failed')
    }
  }

  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed')
  if (resource === 'health' && !id) return json({ ok: true })

  if (resource === 'prices' && !id) return cached(req, ctx, 30, () => prices(env))

  if (resource === 'token' && id && !sub) {
    if (!BASE58_ADDRESS.test(id)) throw new HttpError(400, 'invalid Solana mint address')
    return cached(req, ctx, 120, () => token(env, id))
  }

  if (resource === 'wallet' && id && sub === 'balances') {
    if (!BASE58_ADDRESS.test(id)) throw new HttpError(400, 'invalid Solana address')
    return cached(req, ctx, 30, () => balances(env, id))
  }

  if (resource === 'history' && id && !sub) {
    if (!HISTORY_COINS.has(id)) throw new HttpError(400, 'unsupported coin')
    const from = Math.floor(Number(url.searchParams.get('from')))
    const to = Math.floor(Number(url.searchParams.get('to')))
    if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= from) {
      throw new HttpError(400, 'from and to must be unix seconds with from < to')
    }
    const maxDays = MAX_HISTORY_DAYS[id] ?? DEFAULT_HISTORY_DAYS
    if (to - from > maxDays * DAY_S) throw new HttpError(400, `range too long (max ${maxDays} days)`)
    return cached(req, ctx, 300, () => history(env, id, from, to))
  }

  throw new HttpError(404, 'unknown route')
}

async function cg<T>(env: Env, path: string): Promise<T> {
  if (!env.COINGECKO_API_KEY) throw new HttpError(503, 'proxy is missing its CoinGecko key')
  const res = await fetch(`${env.COINGECKO_API_BASE ?? DEFAULT_BASE}${path}`, {
    headers: { accept: 'application/json', 'x-cg-pro-api-key': env.COINGECKO_API_KEY },
  })
  if (res.status === 404) throw new HttpError(404, 'not found on CoinGecko')
  if (res.status === 429) throw new HttpError(429, 'CoinGecko rate limit, try again shortly')
  if (!res.ok) throw new HttpError(502, `CoinGecko answered ${res.status}`)
  return (await res.json()) as T
}

type SimplePrice = Record<string, { ars?: number; usd?: number; last_updated_at?: number }>

async function prices(env: Env) {
  const data = await cg<SimplePrice>(
    env,
    '/simple/price?ids=usd-coin,tether,solana&vs_currencies=ars,usd&include_last_updated_at=true',
  )
  const pick = (id: string) => ({ ars: data[id]?.ars ?? null, usd: data[id]?.usd ?? null })
  const stamps = Object.values(data)
    .map((v) => v.last_updated_at)
    .filter((v): v is number => typeof v === 'number')
  return {
    sol: pick('solana'),
    updatedAt: stamps.length ? Math.min(...stamps) : Math.floor(Date.now() / 1000),
    usdc: pick('usd-coin'),
    usdt: pick('tether'),
  }
}

interface TokenInfoResponse {
  data: {
    attributes: {
      name: string
      symbol: string
      decimals: number | null
      image_url: string | null
      coingecko_coin_id: string | null
      gt_score: number | null
      gt_verified?: boolean
      mint_authority: string | null
      freeze_authority: string | null
      is_honeypot?: boolean | string | null
      holders?: { count?: number | null; distribution_percentage?: { top_10?: string | number | null } } | null
    }
  }
}

interface PoolsResponse {
  data: {
    attributes: { address: string; name: string; reserve_in_usd: string | null }
    relationships?: { dex?: { data?: { id?: string } } }
  }[]
}

interface TokenPriceResponse {
  data: { attributes: { token_prices: Record<string, string | null> } }
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}

async function token(env: Env, mint: string) {
  const poolsP = cg<PoolsResponse>(env, `/onchain/networks/solana/tokens/${mint}/pools?page=1`).catch(() => ({
    data: [],
  }))
  const priceP = cg<TokenPriceResponse>(env, `/onchain/simple/networks/solana/token_price/${mint}`).catch(() => null)
  const info = await cg<TokenInfoResponse>(env, `/onchain/networks/solana/tokens/${mint}/info`)
  const a = info.data.attributes
  const [pools, price, categories] = await Promise.all([poolsP, priceP, coinCategories(env, a.coingecko_coin_id)])
  const onchainPrice = num(price?.data.attributes.token_prices[mint] ?? null)
  const priceUsd = onchainPrice ?? (await coinPriceUsd(env, a.coingecko_coin_id))
  const poolList = pools.data
    .map((p) => ({
      address: p.attributes.address,
      dex: p.relationships?.dex?.data?.id ?? null,
      name: p.attributes.name,
      reserveUsd: num(p.attributes.reserve_in_usd) ?? 0,
    }))
    .sort((x, y) => y.reserveUsd - x.reserveUsd)
  const honeypot = a.is_honeypot === true || a.is_honeypot === 'yes' || a.is_honeypot === 'true'
  return {
    categories,
    coingeckoCoinId: a.coingecko_coin_id,
    decimals: a.decimals,
    freezeAuthority: authority(a.freeze_authority),
    gtScore: num(a.gt_score),
    gtVerified: a.gt_verified ?? null,
    holdersCount: num(a.holders?.count),
    imageUrl: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
    isHoneypot: honeypot,
    mint,
    mintAuthority: authority(a.mint_authority),
    name: a.name,
    pools: poolList.slice(0, 5),
    priceUsd,
    symbol: a.symbol,
    top10HoldersPct: num(a.holders?.distribution_percentage?.top_10),
    totalReserveUsd: poolList.reduce((s, p) => s + p.reserveUsd, 0),
  }
}

/** CoinGecko categories of the coin behind a mint (e.g. "Stablecoins", "Tokenized Stocks"); null when unknown. */
async function coinCategories(env: Env, coinId: string | null): Promise<string[] | null> {
  if (!coinId || !COINGECKO_COIN_ID.test(coinId)) return null
  try {
    const coin = await cg<{ categories?: unknown }>(
      env,
      `/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`,
    )
    if (!Array.isArray(coin.categories)) return null
    return coin.categories.filter((c): c is string => typeof c === 'string' && c.length > 0)
  } catch {
    return null
  }
}

/** Aggregated USD price of a CoinGecko coin, for when the on-chain token price is missing. */
async function coinPriceUsd(env: Env, coinId: string | null): Promise<number | null> {
  if (!coinId || !COINGECKO_COIN_ID.test(coinId)) return null
  try {
    const data = await cg<SimplePrice>(env, `/simple/price?ids=${coinId}&vs_currencies=usd`)
    return num(data[coinId]?.usd)
  } catch {
    return null
  }
}

// CoinGecko reports a missing authority as the string "no".
function authority(value: string | null | undefined): string | null {
  if (!value || value === 'no' || value === 'none' || value === 'null') return null
  return value
}

async function balances(env: Env, address: string) {
  const raw = await cg<{ data?: unknown }>(env, `/onchain/wallets/${address}/balances?networks=solana`)
  return normalizeBalances(raw)
}

export function normalizeBalances(raw: { data?: unknown }) {
  const attributes = (raw.data as { attributes?: { balances?: unknown; total_value_usd?: unknown } } | undefined)
    ?.attributes
  const items = Array.isArray(attributes?.balances) ? (attributes.balances as Record<string, unknown>[]) : []
  const tokens = items
    .filter((b) => (b.network ?? 'solana') === 'solana')
    .map((b) => ({
      amount: num(b.balance),
      mint: b.token_type === 'native' ? null : ((b.address ?? null) as string | null),
      name: (b.name ?? null) as string | null,
      symbol: (b.symbol ?? null) as string | null,
      valueUsd: num(b.value_usd),
    }))
    .filter((t) => t.amount !== null)
    .sort((x, y) => (y.valueUsd ?? 0) - (x.valueUsd ?? 0))
  const total = num(attributes?.total_value_usd)
  return { tokens, totalUsd: total ?? tokens.reduce((s, t) => s + (t.valueUsd ?? 0), 0) }
}

async function history(env: Env, coin: string, from: number, to: number) {
  const data = await cg<{ prices: [number, number][] }>(
    env,
    `/coins/${coin}/market_chart/range?vs_currency=ars&from=${from}&to=${to}`,
  )
  return { coin, prices: data.prices }
}

async function cached(req: Request, ctx: Ctx | undefined, ttl: number, load: () => Promise<unknown>) {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
  const key = new Request(req.url, { method: 'GET' })
  if (cache) {
    const hit = await cache.match(key)
    if (hit) return hit
  }
  const res = json(await load(), 200, ttl)
  if (cache) {
    const put = cache.put(key, res.clone())
    if (ctx?.waitUntil) ctx.waitUntil(put)
    else await put
  }
  return res
}

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-origin': '*',
  }
}

export function json(body: unknown, status = 200, maxAge = 0): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      ...corsHeaders(),
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
      'content-type': 'application/json; charset=utf-8',
    },
    status,
  })
}

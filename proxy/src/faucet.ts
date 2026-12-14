import {
  address,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  devnet,
  getBase64EncodedWireTransaction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'

export interface FaucetEnv {
  DEVNET_FAUCET_KEY?: string
  DEVNET_RPC_URL?: string
  FAUCET_LAMPORTS?: string
}

export class FaucetError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const LAMPORTS_PER_SOL = 1_000_000_000n
const DEFAULT_DRIP = 200_000_000n
const ENOUGH_ALREADY = LAMPORTS_PER_SOL
const WINDOW_MS = 24 * 3600 * 1000
// Fake Wallet makes a fresh keypair per connection, so one judge on one network may need a few addresses.
export const DRIPS_PER_IP = 3
export const DRIPS_PER_ADDRESS = 1
const memoryDrips = new Map<string, number[]>()

const cacheKey = (key: string) => `https://faucet.drips/${key}`

/** Drip times (unix ms) for `key` within the last 24 h. */
async function recentDrips(key: string, now: number): Promise<number[]> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
  let stamps: unknown = memoryDrips.get(key) ?? []
  if (cache) {
    const hit = await cache.match(cacheKey(key))
    stamps = hit ? await hit.json().catch(() => []) : []
  }
  return Array.isArray(stamps) ? stamps.filter((t): t is number => typeof t === 'number' && t > now - WINDOW_MS) : []
}

async function saveDrips(key: string, stamps: number[]): Promise<void> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
  if (cache) {
    await cache.put(
      cacheKey(key),
      new Response(JSON.stringify(stamps), { headers: { 'cache-control': `max-age=${WINDOW_MS / 1000}` } }),
    )
    return
  }
  memoryDrips.set(key, stamps)
}

export async function checkDripLimits(to: string, clientIp: string | null, now = Date.now()): Promise<void> {
  if ((await recentDrips(`addr:${to}`, now)).length >= DRIPS_PER_ADDRESS)
    throw new FaucetError(429, 'this wallet already received test SOL today')
  if (clientIp && (await recentDrips(`ip:${clientIp}`, now)).length >= DRIPS_PER_IP)
    throw new FaucetError(429, `this network already received test SOL ${DRIPS_PER_IP} times today`)
}

export async function recordDrip(to: string, clientIp: string | null, now = Date.now()): Promise<void> {
  for (const key of [`addr:${to}`, ...(clientIp ? [`ip:${clientIp}`] : [])]) {
    await saveDrips(key, [...(await recentDrips(key, now)), now])
  }
}

export async function drip(env: FaucetEnv, to: string, clientIp: string | null) {
  if (!env.DEVNET_FAUCET_KEY) throw new FaucetError(503, 'faucet is not configured')
  await checkDripLimits(to, clientIp)

  const rpc = createSolanaRpc(devnet(env.DEVNET_RPC_URL ?? 'https://api.devnet.solana.com'))
  const amount = env.FAUCET_LAMPORTS ? BigInt(env.FAUCET_LAMPORTS) : DEFAULT_DRIP
  const recipient = address(to)
  const { value: current } = await rpc.getBalance(recipient, { commitment: 'confirmed' }).send()
  if (current >= ENOUGH_ALREADY) throw new FaucetError(409, 'this wallet already has test SOL')

  const signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(env.DEVNET_FAUCET_KEY) as number[]))
  const { value: available } = await rpc.getBalance(signer.address, { commitment: 'confirmed' }).send()
  if (available < amount + 10_000n) throw new FaucetError(503, 'faucet is empty')

  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) =>
      appendTransactionMessageInstruction(
        getTransferSolInstruction({ amount: lamports(amount), destination: recipient, source: signer }),
        m,
      ),
  )
  const signed = await signTransactionMessageWithSigners(message)
  const signature = await rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send()
  await recordDrip(to, clientIp)
  return { lamports: amount.toString(), signature }
}

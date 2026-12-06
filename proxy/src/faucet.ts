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
const COOLDOWN_S = 24 * 3600
const memoryCooldown = new Map<string, number>()

async function onCooldown(key: string): Promise<boolean> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
  if (cache) return !!(await cache.match(`https://faucet.cooldown/${key}`))
  const until = memoryCooldown.get(key)
  return until !== undefined && until > Date.now()
}

async function startCooldown(key: string): Promise<void> {
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default
  if (cache) {
    await cache.put(
      `https://faucet.cooldown/${key}`,
      new Response('1', { headers: { 'cache-control': `max-age=${COOLDOWN_S}` } }),
    )
    return
  }
  memoryCooldown.set(key, Date.now() + COOLDOWN_S * 1000)
}

export async function drip(env: FaucetEnv, to: string, clientIp: string | null) {
  if (!env.DEVNET_FAUCET_KEY) throw new FaucetError(503, 'faucet is not configured')
  const keys = [`addr:${to}`, ...(clientIp ? [`ip:${clientIp}`] : [])]
  for (const k of keys) {
    if (await onCooldown(k)) throw new FaucetError(429, 'already received test SOL today')
  }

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
  for (const k of keys) await startCooldown(k)
  return { lamports: amount.toString(), signature }
}

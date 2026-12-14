import { checkDripLimits, DRIPS_PER_IP, recordDrip } from '../proxy/src/faucet'
import { handle } from '../proxy/src/handler'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { afterEach, test } from 'node:test'

const HOUR = 3600 * 1000
const addr = (n: number) => `Addr${n}`.padEnd(32, '1')

async function refused(p: Promise<unknown>) {
  await assert.rejects(p, (e: { status?: number }) => e.status === 429)
}

test('faucet limits: 3 drips per IP and 1 per address per rolling day', async () => {
  const ip = '203.0.113.7'
  const t0 = Date.UTC(2026, 11, 15, 12)
  for (let i = 0; i < DRIPS_PER_IP; i++) {
    await checkDripLimits(addr(i), ip, t0 + i)
    await recordDrip(addr(i), ip, t0 + i)
  }
  await refused(checkDripLimits(addr(9), ip, t0 + HOUR))
  await refused(checkDripLimits(addr(0), '198.51.100.1', t0 + HOUR))
  await checkDripLimits(addr(9), '198.51.100.1', t0 + HOUR)
  await checkDripLimits(addr(9), ip, t0 + 24 * HOUR + 10)
  await checkDripLimits(addr(0), ip, t0 + 24 * HOUR + 10)
})

test('faucet limits: without a client IP only the address limit applies', async () => {
  const t0 = Date.UTC(2026, 11, 16, 12)
  for (let i = 0; i < 5; i++) {
    await checkDripLimits(addr(100 + i), null, t0)
    await recordDrip(addr(100 + i), null, t0)
  }
  await refused(checkDripLimits(addr(100), null, t0))
})

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function faucetKey(): { json: string; address: string } {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const seed = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32)
  const pub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let n = BigInt(`0x${pub.toString('hex')}`)
  let address = ''
  while (n > 0n) {
    address = ALPHABET[Number(n % 58n)] + address
    n /= 58n
  }
  return { address, json: JSON.stringify([...seed, ...pub]) }
}

function mockDevnet(faucetAddress: string) {
  const sent: string[] = []
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const req = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] }
    const ok = (result: unknown) => new Response(JSON.stringify({ id: req.id, jsonrpc: '2.0', result }))
    if (req.method === 'getBalance')
      return ok({ context: { slot: 1 }, value: req.params[0] === faucetAddress ? 9_800_000_000 : 0 })
    if (req.method === 'getLatestBlockhash')
      return ok({
        context: { slot: 1 },
        value: { blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 },
      })
    if (req.method === 'sendTransaction') {
      sent.push(String(req.params[0]))
      return ok('5'.repeat(88))
    }
    return new Response('{}', { status: 500 })
  }) as typeof fetch
  return sent
}

test('POST /v1/faucet: 0.2 SOL per drip, a 4th address from the same IP and a repeat address are refused', async () => {
  const key = faucetKey()
  const sent = mockDevnet(key.address)
  const env = { COINGECKO_API_KEY: 'test', DEVNET_FAUCET_KEY: key.json } as Parameters<typeof handle>[1]
  const post = (to: string, ip: string) =>
    handle(
      new Request(`https://proxy.test/v1/faucet/${to}`, { headers: { 'x-forwarded-for': ip }, method: 'POST' }),
      env,
    )
  const wallets = [
    '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    '2omGXz13BkrnJFhyGTzEG9GdpgSqYL9MyKDjfXvfb3bv',
    'CyibMGA1kABU17X42V22dkbuq6U2RXCmQyNwJH2EATsP',
    'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  ]
  for (const w of wallets.slice(0, 3)) {
    const res = await post(w, '192.0.2.50')
    assert.equal(res.status, 200)
    assert.equal(((await res.json()) as { lamports: string }).lamports, '200000000')
  }
  assert.equal(sent.length, 3)
  assert.equal((await post(wallets[3], '192.0.2.50')).status, 429)
  assert.equal((await post(wallets[0], '192.0.2.99')).status, 429)
  assert.equal((await post(wallets[3], '192.0.2.99')).status, 200)
  assert.equal(sent.length, 4)
})

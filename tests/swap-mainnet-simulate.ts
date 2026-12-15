// Builds the real "pay any token, merchant gets exact USDC" transaction against mainnet and runs
// simulateTransaction from an address that holds the input token. Never sends anything.
//   npx tsx tests/swap-mainnet-simulate.ts [payer] [inputMint] [usdcAmount] [merchant]
import { address, compileTransaction, createNoopSigner, getBase64EncodedWireTransaction } from '@solana/kit'
import { findAssociatedTokenPda } from '@solana-program/token'

import { createSolanaClient } from '../src/features/cluster/data-access/create-solana-client'
import { buildSwapPaymentMessage, prepareSwap } from '../src/features/caja/data-access/jupiter'
import { toBaseUnits } from '../src/features/caja/util/amounts'
import { createReference, saleMemo } from '../src/features/caja/util/solana-pay'

const PROXY = process.env.PROXY_URL ?? 'https://caja-mate-proxy.vercel.app'
const RPC = process.env.RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const [
  payer = 'MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa',
  inputMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  amount = '1.23',
  merchant = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
] = process.argv.slice(2)

async function main() {
  const client = createSolanaClient({
    id: 'solana:mainnet',
    label: 'Mainnet',
    url: RPC,
    urlWs: RPC.replace('https', 'wss'),
  } as never)
  const [token, prices] = await Promise.all([
    fetch(`${PROXY}/v1/token/${inputMint}`).then((r) => r.json()),
    fetch(`${PROXY}/v1/prices`).then((r) => r.json()),
  ])
  const reference = createReference()
  const request = {
    amount,
    label: 'Kiosco Mate',
    memo: saleMemo('4Ymk2aQ9xT1b', '$ 2.000'),
    message: null,
    recipient: merchant,
    reference: [reference],
    splToken: USDC,
  }
  console.log('request', request)
  console.log('coingecko', { inPriceUsd: token.priceUsd, symbol: token.symbol, usdcUsd: prices.usdc.usd })

  const prepared = await prepareSwap({
    client,
    inPriceUsd: token.priceUsd,
    inputMint,
    outPriceUsd: prices.usdc.usd,
    payer: address(payer),
    request,
  })
  console.log('quote', {
    inAmount: prepared.quote.inAmount,
    maxIn: prepared.maxIn.toString(),
    outAmount: prepared.quote.outAmount,
    route: prepared.quote.routePlan.map((r) => r.swapInfo.label),
    spreadVsCoinGeckoPct: (prepared.spread * 100).toFixed(3),
    swapMode: prepared.quote.swapMode,
  })

  const { value: blockhash } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const message = await buildSwapPaymentMessage({
    blockhash,
    client,
    prepared,
    request,
    signer: createNoopSigner(address(payer)),
  })
  const tx = compileTransaction(message)
  const wire = getBase64EncodedWireTransaction(tx)
  console.log('tx bytes', Buffer.from(wire, 'base64').length)

  const [merchantAta] = await findAssociatedTokenPda({
    mint: address(USDC),
    owner: address(merchant),
    tokenProgram: prepared.outTokenProgram,
  })
  const before = await client.rpc
    .getTokenAccountBalance(merchantAta, { commitment: 'confirmed' })
    .send()
    .then((r) => BigInt(r.value.amount))
    .catch(() => 0n)
  const { value: payerLamportsBefore } = await client.rpc.getBalance(address(payer)).send()
  const sim = await client.rpc
    .simulateTransaction(wire, {
      accounts: { addresses: [merchantAta, address(payer)], encoding: 'jsonParsed' },
      commitment: 'confirmed',
      encoding: 'base64',
      replaceRecentBlockhash: true,
      sigVerify: false,
    })
    .send()
  const v = sim.value
  const post = v.accounts?.[0] as { data?: { parsed?: { info?: { tokenAmount?: { amount: string } } } } } | null
  const after = BigInt(post?.data?.parsed?.info?.tokenAmount?.amount ?? '0')
  const staticKeys = (
    message as unknown as { instructions: { accounts?: { address: string }[] }[] }
  ).instructions.flatMap((ix) => (ix.accounts ?? []).map((a) => a.address))
  console.log('simulation', {
    err: v.err,
    merchantAta,
    merchantUsdcBefore: before.toString(),
    merchantUsdcAfter: after.toString(),
    merchantUsdcDelta: (after - before).toString(),
    referenceInTx: staticKeys.includes(reference),
    payerSolSpent: (
      Number(payerLamportsBefore - BigInt((v.accounts?.[1] as { lamports?: bigint } | null)?.lamports ?? 0)) / 1e9
    ).toFixed(6),
    unitsConsumed: v.unitsConsumed?.toString(),
  })
  console.log('logs (last 12)\n' + (v.logs ?? []).slice(-12).join('\n'))
  const expected = toBaseUnits(amount, prepared.outDecimals)
  console.log(after - before === expected ? `PASS: merchant receives exactly ${amount} USDC` : 'FAIL')
  if (v.err || after - before !== expected) process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

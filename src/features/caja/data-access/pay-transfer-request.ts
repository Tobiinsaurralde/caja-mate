import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  type Address,
  createTransactionMessage,
  getBase58Decoder,
  getBase64Encoder,
  type Instruction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  type TransactionSendingSigner,
} from '@solana/kit'
import { getAddMemoInstruction } from '@solana-program/memo'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
} from '@solana-program/token'
import type { Account } from '@wallet-ui/react-native-kit'

import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { toBaseUnits } from '../util/amounts'
import type { TransferRequest } from '../util/solana-pay'

const FEE_RESERVE_LAMPORTS = 3_000_000n
// SPL Memo v2, the program Solana Pay wallets and explorers read; @solana-program/memo defaults to another id.
export const MEMO_PROGRAM = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

export class PayError extends Error {
  constructor(readonly code: 'insufficient-sol' | 'insufficient-token' | 'mint-not-found' | 'no-amount') {
    super(code)
  }
}

export async function getMintInfo(client: SolanaClient, mint: Address) {
  const { value } = await client.rpc.getAccountInfo(mint, { commitment: 'confirmed', encoding: 'base64' }).send()
  if (!value) throw new PayError('mint-not-found')
  const data = getBase64Encoder().encode(value.data[0])
  // SPL mint layout: decimals is the u8 at byte 44 (same for Token-2022 base mints).
  return { decimals: data[44], tokenProgram: value.owner }
}

function withReference(ix: Instruction, references: string[]): Instruction {
  return {
    ...ix,
    accounts: [...(ix.accounts ?? []), ...references.map((r) => ({ address: address(r), role: AccountRole.READONLY }))],
  }
}

export async function payTransferRequest({
  account,
  client,
  getTransactionSigner,
  request,
}: {
  account: Account
  client: SolanaClient
  getTransactionSigner: (address: Address, minContextSlot: bigint) => TransactionSendingSigner
  request: TransferRequest
}): Promise<string> {
  if (!request.amount) throw new PayError('no-amount')
  const payer = account.address
  const recipient = address(request.recipient)
  const { context, value: blockhash } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const signer = getTransactionSigner(payer, context.slot)
  const { value: solBalance } = await client.rpc.getBalance(payer, { commitment: 'confirmed' }).send()

  let instructions: Instruction[]
  if (!request.splToken) {
    const amount = toBaseUnits(request.amount, 9)
    if (solBalance < amount + FEE_RESERVE_LAMPORTS) throw new PayError('insufficient-sol')
    instructions = [
      withReference(
        getTransferSolInstruction({ amount: lamports(amount), destination: recipient, source: signer }),
        request.reference,
      ),
    ]
  } else {
    if (solBalance < FEE_RESERVE_LAMPORTS) throw new PayError('insufficient-sol')
    const mint = address(request.splToken)
    const { decimals, tokenProgram } = await getMintInfo(client, mint)
    const amount = toBaseUnits(request.amount, decimals)
    const [source] = await findAssociatedTokenPda({ mint, owner: payer, tokenProgram })
    const [destination] = await findAssociatedTokenPda({ mint, owner: recipient, tokenProgram })
    const held = await client.rpc
      .getTokenAccountBalance(source, { commitment: 'confirmed' })
      .send()
      .then((r) => BigInt(r.value.amount))
      .catch(() => 0n)
    if (held < amount) throw new PayError('insufficient-token')
    instructions = [
      getCreateAssociatedTokenIdempotentInstruction({
        ata: destination,
        mint,
        owner: recipient,
        payer: signer,
        tokenProgram,
      }),
      withReference(
        getTransferCheckedInstruction(
          { amount, authority: signer, decimals, destination, mint, source },
          { programAddress: tokenProgram },
        ),
        request.reference,
      ),
    ]
  }

  // Solana Pay: the memo instruction goes immediately before the transfer it describes.
  if (request.memo) {
    const memoIx = getAddMemoInstruction({ memo: request.memo }, { programAddress: MEMO_PROGRAM })
    instructions.splice(instructions.length - 1, 0, memoIx)
  }

  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  )
  const signature = await signAndSendTransactionMessageWithSigners(message)
  return getBase58Decoder().decode(signature)
}

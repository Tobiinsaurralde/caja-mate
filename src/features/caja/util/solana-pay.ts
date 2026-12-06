import { getBase58Decoder, isAddress as kitIsAddress } from '@solana/kit'

export interface TransferRequest {
  recipient: string
  amount: string | null
  splToken: string | null
  reference: string[]
  label: string | null
  message: string | null
}

export function isAddress(value: string): boolean {
  return kitIsAddress(value)
}

export function encodeBase58(bytes: Uint8Array): string {
  return getBase58Decoder().decode(bytes)
}

export function createReference(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return encodeBase58(bytes)
}

export function encodeTransferRequest(req: {
  recipient: string
  amount: string
  splToken: string | null
  reference: string
  label?: string
  message?: string
}): string {
  const params: string[] = [`amount=${req.amount}`]
  if (req.splToken) params.push(`spl-token=${req.splToken}`)
  params.push(`reference=${req.reference}`)
  if (req.label) params.push(`label=${encodeURIComponent(req.label)}`)
  if (req.message) params.push(`message=${encodeURIComponent(req.message)}`)
  return `solana:${req.recipient}?${params.join('&')}`
}

export function parseTransferRequest(input: string): TransferRequest {
  const text = input.trim()
  if (!text.toLowerCase().startsWith('solana:')) throw new Error('not a Solana Pay link')
  const body = text.slice('solana:'.length)
  const q = body.indexOf('?')
  const recipient = decodeURIComponent(q === -1 ? body : body.slice(0, q))
  if (!isAddress(recipient)) throw new Error('invalid recipient')
  const params = new URLSearchParams(q === -1 ? '' : body.slice(q + 1))
  const amount = params.get('amount')
  if (amount !== null && !/^\d+(\.\d+)?$/.test(amount)) throw new Error('invalid amount')
  const splToken = params.get('spl-token')
  if (splToken !== null && !isAddress(splToken)) throw new Error('invalid spl-token')
  const reference = params.getAll('reference')
  if (reference.some((r) => !isAddress(r))) throw new Error('invalid reference')
  return { amount, label: params.get('label'), message: params.get('message'), recipient, reference, splToken }
}

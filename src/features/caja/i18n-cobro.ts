import { useT } from './i18n'

export interface ReceiptData {
  merchant: string
  ars: string
  amount: string
  symbol: string
  date: string
  memo: string | null
  txUrl: string | null
}

const es = {
  seekerMerchant: 'Comercio Seeker',
  preview: 'vista previa',
  payTo: (name: string) => `Pagás a ${name}`,
  memoLine: (memo: string) => `Comprobante en la cadena: ${memo}`,
  skrPriceError: 'No se pudo obtener el precio de SKR en CoinGecko.',
  skrMainnetOnly: 'SKR se cobra en mainnet (precio de CoinGecko, id seeker).',
  shareReceipt: 'Compartir comprobante',
  receiptTitle: 'Comprobante de pago',
  receipt: (r: ReceiptData) =>
    [
      `${r.merchant} · Comprobante de pago`,
      `${r.ars} = ${r.amount} ${r.symbol}`,
      r.date,
      r.memo ? `Memo: ${r.memo}` : null,
      r.txUrl ? `Transacción: ${r.txUrl}` : null,
      'Cobrado con Caja Mate · precios de CoinGecko',
    ]
      .filter(Boolean)
      .join('\n'),
  seekerTitle: 'Seeker',
  skrName: (name: string) => `Tu nombre .skr principal: ${name}. Aparece en tus QR de cobro.`,
  noSkrName: 'Sin nombre .skr principal. Si tenés uno, elegilo como principal y aparece en tus QR.',
  genesisYes: 'Tenés el Seeker Genesis Token: tus cobros muestran el sello «Comercio Seeker».',
  genesisNo: 'Sin Seeker Genesis Token en esta wallet.',
  seekerChecking: 'Consultando mainnet…',
  seekerError: 'No se pudo consultar mainnet ahora.',
}

const en: typeof es = {
  seekerMerchant: 'Seeker merchant',
  preview: 'preview',
  payTo: (name: string) => `You pay ${name}`,
  memoLine: (memo: string) => `Onchain receipt: ${memo}`,
  skrPriceError: 'Could not get the SKR price from CoinGecko.',
  skrMainnetOnly: 'SKR is charged on mainnet (CoinGecko price, id seeker).',
  shareReceipt: 'Share receipt',
  receiptTitle: 'Payment receipt',
  receipt: (r: ReceiptData) =>
    [
      `${r.merchant} · Payment receipt`,
      `${r.ars} = ${r.amount} ${r.symbol}`,
      r.date,
      r.memo ? `Memo: ${r.memo}` : null,
      r.txUrl ? `Transaction: ${r.txUrl}` : null,
      'Charged with Caja Mate · prices by CoinGecko',
    ]
      .filter(Boolean)
      .join('\n'),
  seekerTitle: 'Seeker',
  skrName: (name: string) => `Your primary .skr name: ${name}. It shows on your payment QRs.`,
  noSkrName: 'No primary .skr name. If you own one, set it as primary and it shows on your QRs.',
  genesisYes: 'You hold the Seeker Genesis Token: your charges show the "Seeker merchant" badge.',
  genesisNo: 'No Seeker Genesis Token in this wallet.',
  seekerChecking: 'Checking mainnet…',
  seekerError: 'Could not reach mainnet right now.',
}

export const cobroText = { en, es }

export function useCobroT() {
  const { lang, locale } = useT()
  return { c: cobroText[lang], locale }
}

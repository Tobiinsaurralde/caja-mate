/** Parses a peso amount typed the Argentine way: "12.000", "12000", "1.234,50" or "1,5". */
export function parseArs(input: string): number | null {
  const clean = input.replace(/[$\s]/g, '')
  if (!clean) return null
  let normalized: string
  if (clean.includes(',')) {
    normalized = clean.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
    normalized = clean.replace(/\./g, '')
  } else {
    normalized = clean
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  return Number.isFinite(value) && value > 0 ? value : null
}

/** Token amount for a peso price, rounded up so the shop never receives less than it asked for. */
export function arsToTokenAmount(ars: number, arsPerToken: number, decimals: number): string | null {
  if (!(ars > 0) || !(arsPerToken > 0)) return null
  const places = Math.min(decimals, 6)
  const factor = 10 ** places
  const raw = (ars / arsPerToken) * factor
  // Float noise like 7405213.000000001 must not round up a whole unit.
  const units = Math.ceil(raw - 1e-6)
  return (units / factor).toFixed(places).replace(/\.?0+$/, '')
}

export function toBaseUnits(amount: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(amount)) throw new Error(`invalid amount: ${amount}`)
  const [whole, frac = ''] = amount.split('.')
  if (frac.length > decimals) throw new Error(`too many decimals: ${amount}`)
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0')
}

export function fromBaseUnits(units: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals)
  const whole = units / base
  const frac = (units % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return frac ? `${whole}.${frac}` : whole.toString()
}

export function formatArs(value: number, locale = 'es-AR'): string {
  const tiny = Math.abs(value) > 0 && Math.abs(value) < 1
  return new Intl.NumberFormat(
    locale,
    tiny
      ? { currency: 'ARS', maximumSignificantDigits: 3, style: 'currency' }
      : { currency: 'ARS', maximumFractionDigits: 0, style: 'currency' },
  ).format(value)
}

export function formatNumber(value: number, locale = 'es-AR', maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value)
}

export function formatUsd(value: number, locale = 'es-AR'): string {
  const tiny = Math.abs(value) > 0 && Math.abs(value) < 0.01
  return `US$ ${new Intl.NumberFormat(locale, tiny ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}`
}

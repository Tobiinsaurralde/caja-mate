const es = {
  showExample: 'Ver con ventas de ejemplo',
  exampleBanner: 'Datos de ejemplo',
  exampleBannerHelp:
    '30 días de ventas inventadas en USDC, con el precio real de CoinGecko de cada día. No son cobros; tus ventas reales siguen guardadas.',
  clearExample: 'Quitar datos de ejemplo',
  exampleError: 'No se pudo traer el historial de CoinGecko para armar el ejemplo.',
}

const en: typeof es = {
  showExample: 'View with example sales',
  exampleBanner: 'Example data',
  exampleBannerHelp:
    '30 days of made-up USDC sales, priced with the real CoinGecko rate of each day. Not real payments; your real sales are kept.',
  clearExample: 'Clear example data',
  exampleError: 'Could not load CoinGecko history to build the example.',
}

export function exampleStrings(locale: string) {
  return locale.startsWith('en') ? en : es
}

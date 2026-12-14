const es = {
  charge: 'Cobrar',
  paid: (n: number) => (n === 1 ? '1 cobro' : `${n} cobros`),
  pending: (n: number) => `${n} esperando`,
  title: 'Caja de hoy',
}

const en: typeof es = {
  charge: 'Charge',
  paid: (n: number) => (n === 1 ? '1 sale' : `${n} sales`),
  pending: (n: number) => `${n} waiting`,
  title: "Today's till",
}

export const widgetText = { en, es }

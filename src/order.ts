import order from './order.json' with { type: 'json' }

export { order }
export type Item = (typeof order.items)[number]
export type Filter = 'all' | 'matched' | 'pending' | 'unavailable'

// The last three snapshots demonstrate one possible outcome of the request.
// Only the nine offered products are covered by the supplied invoice.
export const scenarios = [
  {
    id: 'received',
    step: 0,
    title: 'Заявка принята',
    payment: null,
    message: 'Получили 10 позиций. Проверим цены и сроки отгрузки. Пока от вас ничего не требуется.',
  },
  {
    id: 'selection',
    step: 1,
    title: 'Подбираем товары',
    payment: order.paymentStatus,
    message: 'Проверяем цены и сроки отгрузки. Дождитесь итогового предложения.',
  },
  {
    id: 'offer',
    step: 2,
    title: 'Предложение готово',
    payment: 'unpaid',
    message: 'Тройника DN160/110 нет в наличии. Проверьте 9 предложенных товаров и скачайте счёт.',
  },
  {
    id: 'paid',
    step: 3,
    title: 'Готовим к отгрузке',
    payment: 'paid',
    message: 'Получили оплату за 9 позиций. Собираем заказ без тройника DN160/110. Дождитесь отгрузки.',
  },
  {
    id: 'shipped',
    step: 4,
    title: 'Заказ отгружен',
    payment: 'paid',
    message: 'Передали перевозчику все 9 оплаченных позиций. При получении сверьте товары с накладной.',
  },
] as const
export type Scenario = (typeof scenarios)[number]
export const steps = ['Приём', 'Подбор', 'Предложение', 'Сборка', 'Отгрузка']

export function snapshot(scenario: Scenario) {
  const items = order.items.map((item) => {
    if (scenario.step === 0)
      return {
        ...item,
        status: 'pending',
        supplierName: null,
        supplierSku: null,
        unitPriceKopecks: null,
        lineTotalKopecks: null,
        shippingEta: null,
      }
    if (scenario.step >= 2 && item.status === 'pending') return { ...item, status: 'unavailable' }
    return item
  })
  const matched = items.filter((item) => item.status === 'matched')
  const total = matched.length ? matched.reduce((sum, item) => sum + item.lineTotalKopecks!, 0) : null
  return { items, total, count: matched.length, other: items.length - matched.length }
}

const format = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: order.currency,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})
export function price(kopecks: number) {
  return format.format(kopecks / 100)
}

// Keep dimensions together in the UI. Source data and search strings remain unchanged.
export function productName(text: string) {
  return text.replace(/(\d) +(мм|см|м|кг|мл|л|шт\.?)(?=$|[\s,;.)])/giu, '$1\u00a0$2')
}

function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[‐‑–—]/g, '-')
    .replace(/(\d)[хx](?=\d)/g, '$1×')
}

export function filterItems(items: Item[], filter: Filter, query: string) {
  const words = normalize(query).split(/\s+/)
  return items.filter((item) => {
    if (filter !== 'all' && item.status !== filter) return false
    const text = normalize([item.clientName, item.supplierName, item.supplierSku].join(' '))
    return words.every((word) => text.includes(word))
  })
}

import order from './order.json' with { type: 'json' }

export { order }
export type Item = (typeof order.items)[number]
export type Filter = 'all' | 'matched' | 'other'

// The last three snapshots demonstrate one possible outcome of the request.
// Only the nine offered products are covered by the supplied invoice.
export const scenarios = [
  {
    id: 'received',
    step: 0,
    title: 'Заявка принята',
    payment: null,
    message:
      'Мы получили список товаров. Скоро начнём проверять цены и сроки отгрузки. Пока от вас ничего не требуется.',
  },
  {
    id: 'selection',
    step: 1,
    title: 'Подбираем товары',
    payment: order.paymentStatus,
    message:
      'Уточняем цену и срок отгрузки ещё одного товара. Проверьте подобранные позиции и дождитесь окончательного предложения.',
  },
  {
    id: 'offer',
    step: 2,
    title: 'Предложение готово',
    payment: 'unpaid',
    message:
      'Тройника DN160/110 нет в наличии. Проверьте предложение на остальные 9 позиций. Если всё подходит, скачайте счёт для ознакомления.',
  },
  {
    id: 'paid',
    step: 2,
    title: 'Готовим к отгрузке',
    payment: 'paid',
    message:
      'Оплата за 9 позиций получена. Комплектуем заказ без тройника DN160/110. Дополнительных действий не требуется.',
  },
  {
    id: 'shipped',
    step: 3,
    title: 'Заказ отгружен',
    payment: 'paid',
    message: 'Передали перевозчику все 9 оплаченных позиций. При получении сверьте товары с накладной.',
  },
] as const
export type Scenario = (typeof scenarios)[number]
export const steps = ['Заявка принята', 'Подбор товаров', 'Предложение', 'Отгрузка']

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

export function filterItems(items: Item[], filter: Filter, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/)
  return items.filter((item) => {
    if (filter !== 'all' && (filter === 'matched') !== (item.status === 'matched')) return false
    const text = [item.clientName, item.supplierName, item.supplierSku].join(' ').toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

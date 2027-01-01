import { order, scenarios, snapshot, type Scenario } from './order'

export type OrderView = {
  scenario: Scenario
  data: ReturnType<typeof snapshot>
  number: string
  payer: typeof order.payer
  invoice: string | null
  payment: string | null
  demo: boolean
}
export type Access = { number: string; token: string } | null
type ApiOrder = Omit<typeof order, 'invoice' | 'totalKopecks'> & {
  invoice: typeof order.invoice | null
  totalKopecks: number | null
  stage: string
  isDemo: boolean
}

export function parseLink(hash: string): Access {
  const params = new URLSearchParams(hash.slice(1))
  if (!params.has('order') && !params.has('token')) return null
  const unique = (key: string) => (params.getAll(key).length === 1 ? params.get(key)! : '')
  return { number: unique('order'), token: unique('token') }
}

// Only the demonstration has a local fallback. Never substitute it for a private request.
export function localView(scenario: Scenario): OrderView {
  return {
    scenario,
    data: snapshot(scenario),
    number: order.number,
    payer: order.payer,
    invoice: scenario.payment ? './' + order.invoice.filename : null,
    payment: scenario.payment,
    demo: true,
  }
}

function checkOrder(dto: ApiOrder) {
  const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0
  const payer = dto?.payer
  if (
    !payer ||
    ![payer.name, payer.inn, payer.kpp, payer.address, payer.email].every(text) ||
    !Array.isArray(dto.items) ||
    !dto.items.length ||
    dto.items.length > 500 ||
    dto.totalCount !== dto.items.length ||
    dto.currency !== 'RUB' ||
    !['unpaid', 'paid', 'none'].includes(dto.paymentStatus) ||
    (dto.paymentStatus === 'none' ? dto.invoice !== null : !text(dto.invoice?.number))
  )
    return false
  const ids = new Set<number>()
  let count = 0,
    total = 0
  for (const item of dto.items) {
    if (
      !item ||
      !Number.isSafeInteger(item.id) ||
      ids.has(item.id) ||
      !text(item.clientName) ||
      !text(item.unit) ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      (item.shippingEta != null && !text(item.shippingEta))
    )
      return false
    ids.add(item.id)
    if (item.status === 'matched') {
      const price = item.unitPriceKopecks
      if (
        !text(item.supplierName) ||
        price == null ||
        !Number.isSafeInteger(price) ||
        price <= 0 ||
        item.lineTotalKopecks !== item.quantity * price
      )
        return false
      count++
      total += item.lineTotalKopecks
    } else if (
      !['pending', 'unavailable'].includes(item.status) ||
      item.supplierName != null ||
      item.unitPriceKopecks != null ||
      item.lineTotalKopecks != null
    )
      return false
  }
  return (
    count === dto.processedCount && Number.isSafeInteger(total) && (count ? total : null) === dto.totalKopecks
  )
}

export async function readOrder(scenario: Scenario, access: Access, abort: AbortSignal): Promise<OrderView> {
  const number = access?.number ?? order.number
  if (access && (!/^[\w-]{1,48}$/.test(number) || !/^[a-f\d]{64}$/i.test(access.token)))
    throw Error('Invalid link')
  const path = '/api/orders/' + number
  const headers: HeadersInit = access ? { Authorization: 'Bearer ' + access.token } : {}
  const response = await fetch(path + (access ? '' : '?scenario=' + scenario.id), {
    headers,
    signal: AbortSignal.any([abort, AbortSignal.timeout(10000)]),
    cache: 'no-store',
  })
  if (!response.ok) throw Error('Cannot access order')
  const dto: ApiOrder = await response.json()
  const current = scenarios.find((s) => s.id === dto.stage)
  if (
    dto.number !== number ||
    dto.isDemo !== !access ||
    !current ||
    !checkOrder(dto) ||
    (!access && current.id !== scenario.id)
  )
    throw Error('Unexpected order')
  return {
    scenario: current,
    number,
    payer: dto.payer,
    invoice: dto.invoice ? path + '/invoice' : null,
    demo: dto.isDemo,
    payment: dto.paymentStatus === 'none' ? null : dto.paymentStatus,
    data: {
      items: dto.items,
      count: dto.processedCount,
      total: dto.totalKopecks,
      other: dto.items.length - dto.processedCount,
    },
  }
}

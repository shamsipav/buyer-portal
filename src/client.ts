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

type ApiOrder = Omit<typeof order, 'invoice' | 'totalKopecks'> & {
  invoice: typeof order.invoice | null
  totalKopecks: number | null
  stage: string
  isDemo: boolean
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

export const privateLink = new URLSearchParams(location.hash.slice(1))
export const isPrivate = privateLink.has('order') || privateLink.has('token')
export const withApi = isPrivate || import.meta.env.VITE_USE_API === 'true'

export async function readOrder(scenario: Scenario, abort: AbortSignal): Promise<OrderView> {
  const number = isPrivate ? privateLink.get('order') : order.number
  const token = privateLink.get('token')
  if (!number || !/^[\w-]{1,48}$/.test(number) || (isPrivate && !token)) throw Error('Invalid order link')
  const path = '/api/orders/' + number
  const signal = AbortSignal.any([abort, AbortSignal.timeout(10000)])
  const headers: HeadersInit = token ? { Authorization: 'Bearer ' + token } : {}
  const request = { headers, signal, cache: 'no-store' } as const
  const response = await fetch(path + (isPrivate ? '' : '?scenario=' + scenario.id), request)
  if (!response.ok) throw Error('Cannot access order')
  const dto: ApiOrder = await response.json()
  const current = scenarios.find((s) => s.id === dto.stage)
  if (
    dto.number !== number ||
    dto.isDemo !== !isPrivate ||
    !current ||
    !dto.items?.length ||
    (!isPrivate && current.id !== scenario.id)
  )
    throw Error('Unexpected order')
  let invoice = dto.invoice ? path + '/invoice' : null
  if (token && invoice) {
    const pdf = await fetch(invoice, request)
    if (!pdf.ok || !pdf.headers.get('content-type')?.startsWith('application/pdf'))
      throw Error('Invoice unavailable')
    invoice = URL.createObjectURL(await pdf.blob())
  }
  return {
    scenario: current,
    number,
    payer: dto.payer,
    invoice,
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

export function release(view: OrderView | null) {
  if (view?.invoice?.startsWith('blob:')) URL.revokeObjectURL(view.invoice)
}

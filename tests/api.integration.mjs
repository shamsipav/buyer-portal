import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import demo from '../src/order.json' with { type: 'json' }

// Writes permanent records. Run only against a disposable local database.
const { API_URL, INTEGRATION_KEY: key } = process.env
assert.ok(/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(API_URL), 'Set API_URL=http://127.0.0.1:PORT')
assert.ok(key?.length >= 32, 'Set INTEGRATION_KEY for the local API')
const pdf = readFileSync(new URL('../public/invoice-demo.pdf', import.meta.url))
const stages = ['received', 'selection', 'offer', 'paid', 'shipped']
const payment = ['none', 'unpaid', 'unpaid', 'paid', 'paid']
const orders = '/api/orders'
const sample = orders + '/' + demo.number

async function request(path, status, token, method = 'GET', body) {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(new URL(path, API_URL), {
    method,
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  assert.equal(response.status, status, method + ' ' + path)
  return response
}

async function read(path, token) {
  return (await request(path, 200, token)).json()
}

test('public demo exposes five consistent states and keeps the original invoice', async () => {
  await request('/api/health', 200)
  const original = await read(sample)
  assert.equal(original.stage, 'selection')
  assert.equal(original.isDemo, true)
  await request(sample + '?scenario=invalid', 400)
  await request(sample + '/invoice?scenario=received', 404)
  for (const [i, stage] of stages.entries()) {
    const data = await read(sample + '?scenario=' + stage)
    assert.equal(data.stage, stage)
    assert.equal(data.paymentStatus, payment[i])
    assert.equal(data.processedCount, i ? 9 : 0)
    assert.equal(data.totalKopecks, i ? 13178600 : null)
    assert.equal(data.items.length, 10)
    assert.equal(data.items[9].status, i < 2 ? 'pending' : 'unavailable')
    if (i) assert.equal(data.invoice.url, sample + '/invoice')
    else assert.equal(data.invoice, null)
  }
  const invoice = await request(sample + '/invoice', 200)
  assert.match(invoice.headers.get('content-type'), /^application\/pdf/)
  assert.deepEqual(Buffer.from(await invoice.arrayBuffer()), pdf)
  await request(sample, 403, key, 'PUT', payload(demo.number, 1))
  assert.deepEqual(await read(sample), original)
})

function payload(number, index) {
  const items = demo.items.map((item) => {
    if (index === 0)
      return {
        ...item,
        status: 'pending',
        supplierName: null,
        supplierSku: null,
        shippingEta: null,
        unitPriceKopecks: null,
        lineTotalKopecks: null,
      }
    return index > 1 && item.status === 'pending' ? { ...item, status: 'unavailable' } : { ...item }
  })
  return {
    order: {
      number,
      stage: stages[index],
      paymentStatus: payment[index],
      currency: demo.currency,
      payer: demo.payer,
      items,
      invoice: index ? demo.invoice : null,
    },
    pdfBase64: index ? pdf.toString('base64') : undefined,
    expectedVersion: index || undefined,
  }
}

test('private buyer, authorized updates, version conflicts and history', async () => {
  const number = randomUUID()
  const path = orders + '/' + number
  const initial = payload(number, 0)
  await request(orders, 401, undefined, 'POST', initial)
  const created = await request(orders, 201, key, 'POST', initial)
  const { buyerToken, version } = await created.json()
  assert.ok(buyerToken && buyerToken !== key)
  assert.equal(version, 1)
  await request(orders, 409, key, 'POST', initial)
  await request(path + '?scenario=shipped', 400, buyerToken)
  await request(path + '/invoice', 404, buyerToken)
  const invalid = payload(number, 1)
  invalid.order.items[0].lineTotalKopecks++
  await request(path, 400, key, 'PUT', invalid)
  await request(path, 401, buyerToken, 'PUT', payload(number, 1))
  await request(path, 409, key, 'PUT', { ...payload(number, 3), expectedVersion: 1 })
  assert.equal((await read(path, buyerToken)).version, 1)
  for (let i = 1; i < stages.length; i++) {
    await request(path, 200, key, 'PUT', payload(number, i))
    const current = await read(path, buyerToken)
    assert.equal(current.stage, stages[i])
    assert.equal(current.version, i + 1)
    assert.equal(current.totalKopecks, 13178600)
    assert.equal(current.isDemo, false)
    await request(path, 409, key, 'PUT', payload(number, i))
  }
  const changed = payload(number, 4)
  changed.expectedVersion = 5
  changed.order.items[0].supplierName = 'Замена после оплаты'
  await request(path, 409, key, 'PUT', changed)
  for (const suffix of ['', '/invoice', '/history']) {
    await request(path + suffix, 401)
    await request(path + suffix, 404, randomUUID())
  }
  const invoice = await request(path + '/invoice?download=true', 200, buyerToken)
  assert.match(invoice.headers.get('content-disposition'), /^attachment/)
  assert.deepEqual(Buffer.from(await invoice.arrayBuffer()), pdf)
  const events = await read(path + '/history', buyerToken)
  events.sort((a, b) => a.version - b.version)
  assert.deepEqual(
    events.map((e) => [e.version, e.stage, e.paymentStatus]),
    stages.map((stage, i) => [i + 1, stage, payment[i]]),
  )
})

test('invalid form values cannot create an order or reserve its number', async () => {
  const number = randomUUID()
  for (const mutate of [
    (p) => (p.order.payer = null),
    (p) => (p.order.payer.name = '  '),
    (p) => (p.order.payer.inn = '123'),
    (p) => (p.order.payer.kpp = '00000000X'),
    (p) => (p.order.payer.email = 'invalid-address'),
    (p) => (p.order.items[0].quantity = 0),
    (p) => (p.order.items[0].unitPriceKopecks = -1),
    (p) => (p.order.items[1].id = p.order.items[0].id),
    (p) => (p.order.items[9].unitPriceKopecks = 0),
    (p) => (p.order.paymentStatus = 'paid'),
    (p) => (p.pdfBase64 = Buffer.from('no document').toString('base64')),
  ]) {
    const invalid = structuredClone(payload(number, 1))
    mutate(invalid)
    await request(orders, 400, key, 'POST', invalid)
  }
  await request(orders + '/' + number, 404, key)
})

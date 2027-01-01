import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { productName, order, scenarios, snapshot, filterItems } from '../src/order.ts'

test('order matches source CSV, invoice and line totals', () => {
  const csv = readFileSync('src/positions.csv', 'utf8')
    .trim()
    .split(/[\r\n]+/)
  const keys = csv.shift().split(',')
  assert.equal(order.items.length, csv.length)
  order.items.forEach((item, index) => {
    const row = keys.map((k) => String(item[k] ?? '')).map((s) => (s.includes(',') ? '"' + s + '"' : s))
    assert.equal(row.join(','), csv[index])
    if (item.status === 'matched') assert.equal(item.lineTotalKopecks, item.quantity * item.unitPriceKopecks)
    else assert.equal(item.lineTotalKopecks, null)
  })
  const data = snapshot(scenarios[1])
  assert.equal(data.total, 13178600)
  assert.equal(data.total, order.totalKopecks)
  assert.equal(data.count, 9)
  assert.equal(data.other, 1)
})

test('new order hides later quotes and snapshots do not change source data', () => {
  assert.equal(snapshot(scenarios[0]).total, null)
  assert.equal(snapshot(scenarios[4]).items[9].status, 'unavailable')
  assert.equal(snapshot(scenarios[1]).items[9].status, 'pending')
  assert.equal(filterItems(order.items, 'matched', 'sinikon demo-001').length, 1)
  assert.equal(filterItems(order.items, 'pending', '160/110')[0].id, 10)
})

test('search tolerates decimal dimensions, nonbreaking hyphens and whitespace', () => {
  assert.equal(filterItems(order.items, 'all', '  DEMO‑008  ')[0].id, 8)
  assert.equal(filterItems(order.items, 'matched', '110x3,2')[0].id, 1)
  assert.equal(filterItems(order.items, 'pending', '  ').length, 1)
  assert.equal(filterItems(order.items, 'unavailable', '').length, 0)
})

test('dimension units stay with the number without changing product identifiers', () => {
  assert.equal(productName('SN4 Ду110, 3 м'), 'SN4 Ду110, 3\u00a0м')
  assert.equal(productName('DN110×3,2 SN4, 3000 мм'), 'DN110×3,2 SN4, 3000\u00a0мм')
  assert.equal(productName('Тройник DN160/110 45°'), 'Тройник DN160/110 45°')
})

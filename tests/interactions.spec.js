import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const fixture = JSON.parse(readFileSync('src/order.json', 'utf8'))
const invoice = readFileSync('public/invoice-demo.pdf')
const link = (number) => '#order=' + number + '&token=' + 'a'.repeat(64)
const details = (number) => ({ ...fixture, number, stage: 'selection', isDemo: false })

test('Keyboard, search, filter reset and complete print selection', async ({ page }) => {
  await page.goto('/')
  const input = page.getByRole('textbox')
  await input.fill('   DEMO‑008   ')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('.sku')).toContainText('DEMO-008')
  await input.press('Escape')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await input.fill('123')
  await page.getByLabel('Очистить поиск').click()
  await expect(input).toBeFocused()
  await input.fill('не существующий артикул')
  await expect(page.locator('.empty')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await expect(page.locator('.empty')).toBeVisible()
  await page.getByText('Показать все товары').click()
  await expect(input).toBeFocused()
  await page.getByRole('button', { name: /Ждут подбора/ }).click()
  await page.getByRole('combobox').click()
  await page.getByRole('option', { name: /Готовим к отгрузке/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await expect(page.locator('[aria-current=step]')).toHaveText('Сборка')
  await expect(page.locator('.bill p')).toContainText('Исходный PDF')
  await page.getByRole('combobox').click()
  await page.getByRole('option', { name: /Заказ отгружен/ }).click()
  await expect(page.locator('.shipping')).toHaveCount(9)
  await expect(page.locator('.shipping').first()).toContainText('Отгружено')
  await expect(page.locator('tbody')).not.toContainText('рабочих')
})

test('Copy fallback is visible, dialog returns focus on Escape', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/')
  await page.locator('.company').click()
  await page.getByText('Скопировать реквизиты').click()
  await expect(page.locator('dialog [role=status]')).toContainText('вручную')
  await page.keyboard.press('Escape')
  await expect(page.locator('.company')).toBeFocused()
})

test('Private order remains usable during PDF failure; changed hash cannot keep old data', async ({
  page,
}) => {
  let attempts = 0
  await page.route(/\/api\/orders\/TEST-/, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/invoice')) {
      if (++attempts === 1) return route.fulfill({ status: 503 })
      return route.fulfill({ contentType: 'application/pdf', body: invoice })
    }
    if (path.endsWith('TEST-B')) return route.fulfill({ status: 404 })
    if (path.endsWith('TEST-C')) return route.fulfill({ json: { ...details('TEST-C'), payer: null } })
    return route.fulfill({ json: details('TEST-A') })
  })
  await page.goto('/')
  await expect(page.locator('.demo')).toBeVisible()
  await page.evaluate((hash) => (location.hash = hash), link('TEST-A'))
  await expect(page.locator('h1')).toContainText('TEST-A')
  await expect(page.locator('.invoice-error')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await page.getByText('Повторить').click()
  await expect(page.locator('a[download]')).toHaveAttribute('href', /^blob:/)
  await page.evaluate((hash) => (location.hash = hash), link('TEST-B'))
  await expect(page.getByText('Заявка недоступна')).toBeVisible()
  await expect(page.locator('a[download]')).toHaveCount(0)
  const invalidReply = page.waitForResponse((resp) => resp.url().endsWith('/TEST-C'))
  await page.evaluate((hash) => (location.hash = hash), link('TEST-C'))
  await invalidReply
  await expect(page.getByText('Заявка недоступна')).toBeVisible()
  await page.evaluate(() => (location.hash = ''))
  await expect(page.locator('h1')).toContainText('853933')
  await expect(page.locator('.demo')).toBeVisible()
})

test('Mixed selection separates pending and unavailable items', async ({ page }) => {
  const dto = details('TEST-MIXED')
  dto.items = [
    ...fixture.items,
    { ...fixture.items[9], id: 11, status: 'unavailable', clientName: 'Нет на складе' },
  ]
  dto.totalCount = 11
  await page.route('**/api/orders/TEST-MIXED', (route) => route.fulfill({ json: dto }))
  await page.route('**/api/orders/TEST-MIXED/invoice', (route) =>
    route.fulfill({ contentType: 'application/pdf', body: invoice }),
  )
  await page.goto('/' + link(dto.number))
  await page.getByRole('button', { name: /Ждут подбора/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody')).not.toContainText('Нет на складе')
  await page.getByRole('button', { name: /Нет в наличии/ }).click()
  await expect(page.locator('tbody')).toContainText('Нет на складе')
})

test('Scenario list previews with arrows and commits only on selection', async ({ page }) => {
  await page.goto('/')
  const picker = page.getByRole('combobox', { name: 'Демо-сценарий' })
  const list = page.getByRole('listbox')
  const title = page.locator('.progress h2')
  await picker.focus()
  await page.keyboard.press('Enter')
  await expect(list).toBeVisible()
  await expect(list.getByRole('option', { selected: true })).toContainText('Подбираем товары')
  await page.keyboard.press('End')
  await expect(title).toHaveText('Подбираем товары')
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await expect(picker).toBeFocused()
  await expect(title).toHaveText('Подбираем товары')
  await page.keyboard.press('Space')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(title).toHaveText('Предложение готово')
  await expect(picker).toBeFocused()
  await picker.click()
  await expect(list.getByRole('option', { selected: true })).toContainText('Предложение готово')
  await page.keyboard.press('Tab')
  await expect(list).toBeHidden()
  await expect(picker).not.toBeFocused()
  await picker.click()
  await page.locator('h1').click()
  await expect(list).toBeHidden()
})

test('Last scenario is reachable with a short mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 280 })
  await page.goto('/')
  await page.getByRole('combobox').click()
  const list = page.getByRole('listbox')
  await expect(list).toBeVisible()
  const { y, height } = await list.boundingBox()
  expect(y).toBeGreaterThanOrEqual(0)
  expect(y + height).toBeLessThanOrEqual(280)
  await page.getByRole('option').last().click()
  await expect(page.locator('.progress h2')).toHaveText('Заказ отгружен')
})

test('Pending item shortcut clears search without showing the invoice total as its price', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/')
  await page.getByRole('textbox').fill('Sinikon')
  await page.getByRole('button', { name: /Показать позицию/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody tr')).toBeInViewport()
  await expect(page.locator('tbody tr')).toContainText('Тройник DN160/110')
  await expect(page.locator('.products')).not.toContainText('₽')
  await expect(page.locator('.total')).toHaveText('131 786 ₽')
  await expect(page.getByRole('textbox')).toHaveValue('')
  await page.getByRole('button', { name: /Все/ }).click()
  await expect(page.locator('.table-end')).toContainText('131 786 ₽')
})

test('Long buyer and supplier names stay readable at 125% text size', async ({ page }) => {
  const dto = details('TEST-LONG')
  const title =
    'Труба ПВХ для наружных сетей канализации с раструбом, уплотнительным кольцом и дополнительным покрытием, DN110×3,2, SN4, 3000 мм'
  dto.items[0] = { ...dto.items[0], clientName: title, supplierName: title + ' ' + 'AB123'.repeat(22) }
  await page.route('**/api/orders/TEST-LONG', (route) => route.fulfill({ json: dto }))
  await page.route('**/api/orders/TEST-LONG/invoice', (route) =>
    route.fulfill({ contentType: 'application/pdf', body: invoice }),
  )
  await page.goto('/' + link(dto.number))
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await page.addStyleTag({
    content: '.description strong {font-size:18.75px!important} .supplier {font-size:17.5px!important}',
  })
  for (const width of [320, 390, 768, 800, 901, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    const row = page.locator('tbody tr').first()
    await expect(row.locator('.description strong')).toHaveText(title)
    await expect(row.locator('.supplier')).toContainText(dto.items[0].supplierName)
    const clipping = await row.evaluate((el) =>
      [
        el.closest('.products'),
        ...el.querySelectorAll('td, .description, .supplier, .description strong, .supplier > span'),
      ]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
        .map((e) => e.className),
    )
    expect(clipping, 'overflow at ' + width).toEqual([])
  }
})

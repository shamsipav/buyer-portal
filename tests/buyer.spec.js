import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

for (const width of [320, 390, 768, 1024, 1440]) {
  test('Buyer journey at ' + width, async ({ page }) => {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.locator('tbody tr')).toHaveCount(10)
    await expect(page.locator('.total')).toHaveText('131 786 ₽')
    await page.getByRole('button', { name: /Ждут подбора/ }).click()
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await expect(page.locator('tbody')).toContainText('Тройник DN160/110')
    await expect(page.locator('tbody')).not.toContainText('₽')
    await page.getByRole('button', { name: /Все/ }).click()
    await page.getByRole('textbox').fill('demo-008')
    await expect(page.locator('tbody tr')).toHaveCount(1)
    await page.getByRole('textbox').fill('нет совпадений')
    await page.getByText('Показать все товары').click()
    await expect(page.locator('.progress li').nth(2)).toHaveText('3 Предложение', { useInnerText: true })
    const details = page.locator(width <= 670 ? '.payer' : '.company')
    await expect(details.getByText('Реквизиты', { exact: true })).toBeVisible()
    await details.click()
    await expect(page.getByRole('dialog')).toContainText('buyer@example.com')
    await page.keyboard.press('Escape')
    await expect(page.locator('.summary')).toHaveAttribute('aria-busy', 'false')
    if (process.env.EXPECT_API) {
      await expect(page.locator('a[download]')).toHaveAttribute('href', '/api/orders/853933/invoice')
    }
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: /Скачать счёт/ }).click()
    expect(
      readFileSync(await (await download).path()).equals(readFileSync('public/invoice-demo.pdf')),
    ).toBeTruthy()
    for (const index of [0, 1, 2, 3, 4]) {
      const picker = page.getByRole('combobox', { name: 'Демо-сценарий' })
      await picker.click()
      const options = page.getByRole('option')
      await expect(options).toHaveCount(5)
      const bounds = await page.getByRole('listbox').boundingBox()
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
      const title = [
        'Заявка принята',
        'Подбираем товары',
        'Предложение готово',
        'Готовим к отгрузке',
        'Заказ отгружен',
      ][index]
      await options.nth(index).click()
      await expect(picker).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('.progress h2')).toHaveText(title)
      if (index === 2) {
        await expect(page.locator('.progress p')).toContainText(
          'скачайте счёт. После подтверждения оплаты начнём сборку заказа.',
        )
      }
      await expect(page.locator('a[download]')).toHaveCount(index ? 1 : 0)
      if (index > 0) await expect(page.locator('.badge')).toHaveText(index > 2 ? 'Оплачено' : 'Не оплачено')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect(await page.locator('.products').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(
        2,
      )
    }
    await expect(page.locator('.summary')).toHaveAttribute('aria-busy', 'false')
    await expect(page.locator('.offline')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

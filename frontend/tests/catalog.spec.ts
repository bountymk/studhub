import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const subject = { id: 'physics', name: 'Физика' }
const date = '2026-12-01T10:00:00Z'
const space = {
  id: 'physics-space',
  title: 'Квантовая физика',
  subject_id: subject.id,
  user_id: userId,
  is_public: true,
  created_at: date,
}
const materials = Array.from({ length: 62 }, (_, index) => ({
  id: `file-${index + 1}`,
  space_id: index === 61 ? 'source-space' : space.id,
  subject_id: subject.id,
  subject_name: subject.name,
  user_id: userId,
  title: `Лекция ${index + 1}`,
  description: 'Введение в квантовую физику и статистическую механику. '.repeat(
    5
  ),
  authors: index === 0 ? 'Александр Александрович '.repeat(5) : null,
  file_type: 'txt',
  is_public: true,
  created_at: new Date(Date.parse(date) - index * 86_400_000).toISOString(),
  added_at: date,
  file_size_bytes: (62 - index) * 1024,
  page_count: index + 1,
  additions_count: index,
}))

test('catalog keeps the table outline on the header and loads every public page of a space', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  test.setTimeout(60_000)
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'catalog-test-token',
        refresh_token: 'catalog-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'catalog@example.test', user_metadata: {} },
      })
    )
  }, userId)

  const offsets: number[] = []
  await page.route(`${backend}/**`, async (route) => {
    const url = new URL(route.request().url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization',
    }

    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers })
    }

    switch (url.pathname) {
      case '/api/v1/dashboard':
        return route.fulfill({
          headers,
          json: {
            spaces: [],
            recent_materials: [{ ...materials[0], is_public: false }],
          },
        })
      case '/spaces':
      case '/spaces/public':
        return route.fulfill({ headers, json: [space] })
      case '/subjects':
        return route.fulfill({ headers, json: [subject] })
      case '/api/v1/materials': {
        expect(url.searchParams.get('space_id')).toBe(space.id)
        const offset = Number(url.searchParams.get('offset'))
        const limit = Number(url.searchParams.get('limit'))
        const sort = url.searchParams.get('sort')
        const reverse =
          sort === 'date_asc' || sort === 'size_asc' || sort === 'popular'
        const ordered = reverse ? [...materials].reverse() : materials
        offsets.push(offset)
        return route.fulfill({
          headers,
          json: {
            items: ordered.slice(offset, offset + limit),
            total: materials.length,
            offset,
            limit,
          },
        })
      }
      default:
        return route.fulfill({ headers, json: [] })
    }
  })

  const logo = page.getByRole('button', { name: 'STUDHUB — главная' })
  const badgeColor = (element: Element) => {
    const { color, backgroundColor } = getComputedStyle(element)
    return { color, backgroundColor }
  }
  await page.goto('/')
  const homeBadge = page.locator('main [data-format="txt"]')
  await expect(homeBadge).toBeVisible()
  const color = await homeBadge.evaluate(badgeColor)
  const homeLogoBounds = await logo.boundingBox()

  await page.goto(`/catalog?space_id=${space.id}`)
  await expect(
    page.getByRole('heading', { name: /Публичные материалы пространства/ })
  ).toBeVisible()
  const badges = page.locator('main [data-format="txt"]')
  await expect(badges.first()).toBeVisible()
  expect(await badges.first().evaluate(badgeColor)).toEqual(color)
  expect(await logo.boundingBox()).toEqual(homeLogoBounds)

  const header = page.getByText('ФОРМАТ', { exact: true }).locator('..')
  await expect(header).toHaveCSS('border-top-width', '1px')
  await expect(header).toHaveCSS('border-radius', '9px')
  await expect(header.locator('..')).toHaveCSS('border-top-width', '0px')
  await page.screenshot({ path: testInfo.outputPath('catalog-1920x1080.png') })

  const firstRow = badges.first().locator('..')
  const sortToggle = page.locator('button[aria-expanded]').filter({
    hasText: 'По дате загрузки (сначала новые)',
  })
  await sortToggle.click()
  const sortOption = page.getByRole('button', {
    name: 'По популярности',
    exact: true,
  })
  for (const [width, height, visibleColumns] of [
    [1440, 900, 9],
    [1280, 800, 9],
    [1180, 800, 9],
    [1100, 800, 7],
    [768, 800, 3],
    [390, 844, 3],
    [1920, 1080, 9],
  ]) {
    await test.step(`resize to ${width}×${height}`, async () => {
      await page.setViewportSize({ width, height })
      await expect(sortOption).toBeInViewport({ ratio: 1 })

      const columns = (element: Element) =>
        Array.from(element.children, (child, index) => {
          const { left, right, width } = child.getBoundingClientRect()
          return { index, left, right, width }
        }).filter((column) => column.width > 0)

      const headings = await header.evaluate(columns)
      const cells = await firstRow.evaluate(columns)
      expect(headings).toHaveLength(visibleColumns)
      expect(cells.map((cell) => cell.index)).toEqual(
        headings.map((heading) => heading.index)
      )
      for (const [index, cell] of cells.entries()) {
        expect(Math.abs(cell.left - headings[index].left)).toBeLessThanOrEqual(
          1
        )
        expect(
          Math.abs(cell.right - headings[index].right)
        ).toBeLessThanOrEqual(1)
      }

      const wrapped = await header.evaluate((element) => {
        const labels = element.querySelectorAll('span:first-child, button')
        return Array.from(labels)
          .filter((label) => {
            if (!label.getClientRects().length || !label.firstChild)
              return false
            const text = document.createRange()
            text.selectNodeContents(label.firstChild)
            const arrow = label.querySelector('svg')
            return (
              text.getClientRects().length > 1 ||
              (arrow !== null &&
                arrow.getBoundingClientRect().left <
                  text.getBoundingClientRect().right)
            )
          })
          .map((label) => label.textContent)
      })
      expect(wrapped).toEqual([])

      await expect
        .poll(() =>
          page.evaluate(() => {
            const root = document.documentElement
            return root.scrollWidth - root.clientWidth
          })
        )
        .toBeLessThanOrEqual(1)
      await expect(
        firstRow.getByRole('button', {
          name: 'Добавить материал в пространство',
        })
      ).toBeInViewport({ ratio: 1 })
    })
  }
  await sortToggle.click()

  await expect(async () => {
    await badges.last().scrollIntoViewIfNeeded()
    await expect(badges).toHaveCount(62, { timeout: 500 })
  }).toPass({ timeout: 10000 })
  await expect(
    page.getByRole('button', { name: 'Лекция 62', exact: true })
  ).toBeVisible()
  expect(offsets).toEqual([0, 30, 60])

  for (const [column, sort, firstTitle] of [
    [/^Дата загрузки$/i, 'date_asc', 'Лекция 62'],
    [/^Дата загрузки$/i, 'date_desc', 'Лекция 1'],
    [/^Объём$/i, 'size', 'Лекция 1'],
    [/^Объём$/i, 'size_asc', 'Лекция 62'],
    [/^Добавления$/i, 'popular', 'Лекция 62'],
    [/^Добавления$/i, 'popular_asc', 'Лекция 1'],
  ] as const) {
    const request = page.waitForRequest((req) => {
      const url = new URL(req.url())
      return (
        url.pathname.endsWith('/api/v1/materials') &&
        url.searchParams.get('sort') === sort &&
        url.searchParams.get('offset') === '0'
      )
    })
    const button = header.getByRole('button', { name: column })
    await button.click()
    await request
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(
      firstRow.getByRole('button', { name: firstTitle, exact: true })
    ).toBeVisible()
  }
})

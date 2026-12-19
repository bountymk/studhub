import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const subject = { id: 'physics', name: 'Физика' }
const subjects = [
  { id: 'math', name: 'Математика' },
  { id: 'programming', name: 'Программирование' },
  { id: 'biology', name: 'Биология' },
  subject,
  { id: 'english', name: 'Английский язык' },
]
const date = '2026-12-01T10:00:00Z'
const space = {
  id: 'physics-space',
  title: 'Квантовая физика',
  subject_id: subject.id,
  user_id: userId,
  is_public: true,
  created_at: date,
}
const destination = { ...space, id: 'my-space', title: 'Математика' }
const ownSpaces = [
  destination,
  ...['Компьютерные науки', 'Физика', 'Биология', 'Английский язык'].map(
    (title, index) => ({ ...space, id: `my-space-${index}`, title })
  ),
]
const materialCount = 102
const lastTitle = `Лекция ${materialCount}`
const materials = Array.from({ length: materialCount }, (_, index) => ({
  id: `file-${index + 1}`,
  space_id: index === materialCount - 1 ? 'source-space' : space.id,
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
  file_size_bytes: (materialCount - index) * 1024,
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
  const pageSortOffsets: number[] = []
  let hasOwnSpaces = true
  let linked = false
  const listRequests: string[] = []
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
        return route.fulfill({
          headers,
          json: hasOwnSpaces ? ownSpaces : [],
        })
      case '/spaces/public':
        listRequests.push(url.pathname)
        return route.fulfill({ headers, json: [space] })
      case '/materials':
        return route.fulfill({
          headers,
          json:
            linked && url.searchParams.get('space_id') === destination.id
              ? materials.filter((item) => item.id === 'file-1')
              : [],
        })
      case `/spaces/${destination.id}/materials/file-1`:
        expect(route.request().method()).toBe('POST')
        linked = true
        return route.fulfill({ status: 201, headers, json: {} })
      case '/subjects':
        return route.fulfill({ headers, json: subjects })
      case '/api/v1/materials': {
        const spaceId = url.searchParams.get('space_id')
        expect([space.id, null]).toContain(spaceId)
        const offset = Number(url.searchParams.get('offset'))
        const limit = Number(url.searchParams.get('limit'))
        const sort = url.searchParams.get('sort')
        const reverse = sort === 'date_asc' || sort === 'popular'
        if (spaceId && limit === 100) {
          expect(sort).toBe('date_desc')
          pageSortOffsets.push(offset)
        }
        const catalog = spaceId ? materials : materials.slice(0, 6)
        let ordered = url.searchParams.has('search')
          ? []
          : reverse
            ? [...catalog].reverse()
            : catalog
        if (sort === 'title_asc' || sort === 'title_desc') {
          ordered = [...ordered].sort((first, second) =>
            sort === 'title_asc'
              ? first.title.localeCompare(second.title, 'ru')
              : second.title.localeCompare(first.title, 'ru')
          )
        }
        offsets.push(offset)
        return route.fulfill({
          headers,
          json: {
            items: ordered.slice(offset, offset + limit),
            total: ordered.length,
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

  const header = page
    .getByRole('columnheader', { name: /^формат$/i })
    .locator('..')
  await expect(header).toHaveCSS('border-top-width', '1px')
  await expect(header).toHaveCSS('border-radius', '9px')
  await expect(header.locator('..')).toHaveCSS('border-top-width', '0px')
  await page.screenshot({ path: testInfo.outputPath('catalog-1920x1080.png') })

  const firstRow = page
    .getByRole('table', { name: 'Материалы общего каталога' })
    .getByRole('row')
    .nth(1)
  const sortByTitle = header.getByRole('button', {
    name: 'Название материала',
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
      await expect(sortByTitle).toBeInViewport({ ratio: 1 })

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
        if (cell.index !== 0) {
          expect(
            Math.abs(cell.right - headings[index].right)
          ).toBeLessThanOrEqual(1)
        }
      }

      const wrapped = await header.evaluate((element) => {
        const labels = element.querySelectorAll(
          '[data-column="format"], button'
        )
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
  const list = page.getByRole('region', { name: 'Список материалов каталога' })
  const title = page.getByRole('heading', { level: 1 })
  const titleBeforeScroll = await title.boundingBox()
  await expect(async () => {
    await badges.last().scrollIntoViewIfNeeded()
    await expect(badges).toHaveCount(materialCount, { timeout: 500 })
  }).toPass({ timeout: 10000 })
  await expect
    .poll(() => list.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  expect((await title.boundingBox())?.y).toBe(titleBeforeScroll?.y)
  await expect(header).toBeInViewport({ ratio: 1 })
  await expect(
    page.getByRole('button', { name: lastTitle, exact: true })
  ).toBeVisible()
  expect(offsets).toEqual([0, 30, 60, 90])
  const lastRow = page.getByRole('row').filter({ hasText: lastTitle })
  await lastRow
    .getByRole('button', { name: 'Добавить материал в пространство' })
    .click()
  await expect(
    page.getByRole('form', { name: 'Добавить в пространство' })
  ).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('form', { name: 'Добавить в пространство' })
  ).toHaveCount(0)

  for (const [column, direction, firstTitle] of [
    ['Дата загрузки', 'ascending', lastTitle],
    ['Дата загрузки', 'descending', 'Лекция 1'],
    ['Объём', 'descending', lastTitle],
    ['Объём', 'ascending', 'Лекция 1'],
    ['Добавления', 'descending', lastTitle],
    ['Добавления', 'ascending', 'Лекция 1'],
  ] as const) {
    const button = header.getByRole('button', { name: column, exact: true })
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button.locator('..')).toHaveAttribute('aria-sort', direction)
    await expect(
      firstRow.getByRole('button', { name: firstTitle, exact: true })
    ).toBeVisible()
    if (column === 'Объём') {
      await expect(firstRow.locator('[data-column="size"]')).toHaveText(
        direction === 'ascending' ? '1 стр.' : `${materialCount} стр.`
      )
      if (direction === 'descending') expect(pageSortOffsets).toEqual([0, 100])
    }
  }

  await page.goto('/catalog')
  await expect(
    page.getByRole('heading', { name: 'Общий каталог' })
  ).toBeVisible()
  await expect(badges.first()).toBeVisible()
  const tableBounds = await header.boundingBox()
  expect(tableBounds?.x).toBeCloseTo(284, 0)
  expect(Math.abs((tableBounds?.y ?? 0) - 203)).toBeLessThanOrEqual(2)
  await page.screenshot({ path: testInfo.outputPath('catalog-default.png') })

  await expect(page.getByRole('button', { name: /^Сортировка:/ })).toHaveCount(
    0
  )
  await expect(
    firstRow.getByRole('button', { name: 'Лекция 1', exact: true })
  ).toBeVisible()
  for (const [serverSort, direction, firstTitle] of [
    ['title_asc', 'ascending', 'Лекция 1'],
    ['title_desc', 'descending', 'Лекция 6'],
    ['date_desc', null, 'Лекция 1'],
  ] as const) {
    const request =
      direction &&
      page.waitForRequest((request) => {
        const url = new URL(request.url())
        return (
          url.pathname === '/api/v1/materials' &&
          url.searchParams.get('sort') === serverSort
        )
      })
    await sortByTitle.click()
    await request
    const titleHeader = sortByTitle.locator('..')
    if (direction === null) {
      await expect(titleHeader).not.toHaveAttribute('aria-sort')
    } else {
      await expect(titleHeader).toHaveAttribute('aria-sort', direction)
    }
    await expect(
      firstRow.getByRole('button', { name: firstTitle, exact: true })
    ).toBeVisible()
  }
  const noAuthor = page.getByRole('row').filter({
    has: page.getByRole('button', { name: 'Лекция 2', exact: true }),
  })
  await expect(noAuthor.getByText('Не указан', { exact: true })).toBeVisible()
  await expect(
    noAuthor.locator('[data-column="author"] [aria-hidden]')
  ).toHaveText('-')

  const add = firstRow.getByRole('button', {
    name: 'Добавить материал в пространство',
  })
  const chooser = page.getByRole('form', { name: 'Добавить в пространство' })
  await add.click()
  await chooser.getByRole('radio', { name: destination.title }).check()
  await expect(
    chooser.getByRole('button', { name: `Добавить в «${destination.title}»` })
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('catalog-add-menu.png') })
  await chooser
    .getByRole('button', { name: `Добавить в «${destination.title}»` })
    .click()
  await expect(chooser.getByText('Добавлено', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(chooser).toHaveCount(0)

  hasOwnSpaces = false
  await page.reload()
  await add.click()
  await expect(chooser.getByText('У вас пока нет пространств')).toBeVisible()
  await expect(
    chooser.getByText('Создайте пространство для добавления файла')
  ).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('catalog-no-spaces.png') })
  await page.keyboard.press('Escape')

  await page.getByRole('searchbox').fill('Нет такого материала')
  await expect(
    page.getByText('По вашему запросу ничего не найдено')
  ).toBeVisible()
  await expect(header).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('catalog-no-results.png') })
})

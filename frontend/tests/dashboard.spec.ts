import { expect, test, type Locator } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const subjects = [
  'Математика',
  'Компьютерные науки',
  'Биология',
  'Физика',
  'Английский язык',
]
const date = '2026-12-01T11:00:00Z'
const fileCounts = [34, 34, 46, 33, 28]
const spaces = subjects.map((title, index) => ({
  id: `space-${index}`,
  user_id: index === 1 ? 'another-user' : userId,
  subject_id: `subject-${index}`,
  title,
  subject_name: title,
  is_public: index === 1,
  is_own: index !== 1,
  materials_count: fileCounts[index],
  created_at: date,
  last_activity_at: date,
}))
const material = {
  id: 'notes',
  space_id: spaces[0].id,
  user_id: userId,
  subject_id: spaces[0].subject_id,
  subject_name: spaces[0].title,
  title: 'Дифференциальные уравнения (лекция 4)',
  description: 'Линейные неоднородные ДУ 2-го порядка',
  authors: 'Алексей П.',
  file_type: 'pdf',
  page_count: 24,
  file_size_bytes: 4096,
  file_url: null,
  is_public: true,
  created_at: '2026-12-01T10:20:00Z',
  added_at: date,
}
const recentMaterials = [
  material,
  {
    ...material,
    id: 'lecture',
    title: 'Дифференциальные уравнения (лекция 3)',
    description: 'Однородные уравнения с постоянными коэффициентами',
    page_count: 18,
    created_at: '2026-11-30T14:05:00Z',
    added_at: '2026-11-30T14:05:00Z',
  },
  {
    ...material,
    id: 'algorithms',
    space_id: spaces[1].id,
    subject_name: spaces[1].title,
    title: 'Алгоритмы и структуры данных (семестр 3)',
    description: 'Красно-черные деревья и B-деревья поиска',
    authors: 'Михаил С.',
    file_type: 'docx',
    page_count: 16,
    created_at: '2026-11-08T10:00:00Z',
    added_at: '2026-11-08T10:00:00Z',
  },
]

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type, range',
  'access-control-allow-methods': 'GET, PATCH, DELETE, OPTIONS',
}

test.use({
  viewport: { width: 1920, height: 1080 },
  timezoneId: 'Europe/Samara',
})

async function expectBounds(
  locator: Locator,
  expected: { x: number; y: number; width: number; height: number }
) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(box![key] - expected[key]), key).toBeLessThanOrEqual(4)
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'dashboard-test-token',
        refresh_token: 'dashboard-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'ivan@example.test', user_metadata: {} },
      })
    )
    localStorage.setItem(`studyhub:user-name:${id}`, 'Иван Иванов')
  }, userId)
})

test('aggregates recent data and opens a material or either kind of space', async ({
  page,
}, testInfo) => {
  await page.clock.setFixedTime(new Date(date))
  let release = () => {}
  const ready = new Promise<void>((resolve) => {
    release = resolve
  })
  const requests: string[] = []
  let ownSpace = { ...spaces[0] }
  let hasOriginalFiles = true
  let deleted = false
  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    const url = new URL(request.url())
    const path = url.pathname
    requests.push(path)
    if (path === '/api/v1/dashboard') {
      expect(await request.headerValue('authorization')).toBe(
        'Bearer dashboard-test-token'
      )
      await ready
      return route.fulfill({
        headers,
        json: {
          spaces: deleted ? spaces.slice(1) : [ownSpace, ...spaces.slice(1)],
          recent_materials: deleted
            ? recentMaterials.slice(2)
            : recentMaterials,
        },
      })
    }

    if (path === '/api/v1/materials') {
      const item = recentMaterials.find(
        (entry) =>
          entry.is_public && entry.title === url.searchParams.get('search')
      )
      expect(item).toBeDefined()
      return route.fulfill({
        headers,
        json: {
          items: [
            {
              ...item,
              additions_count: [48, 36, 52][recentMaterials.indexOf(item!)],
            },
          ],
          total: 1,
        },
      })
    }

    if (path === '/spaces/space-0' && request.method() === 'PATCH') {
      ownSpace = { ...ownSpace, title: request.postDataJSON().title }
      return route.fulfill({ headers, json: ownSpace })
    }
    if (path === '/spaces/space-0' && request.method() === 'DELETE') {
      expect(hasOriginalFiles).toBe(false)
      deleted = true
      return route.fulfill({ status: 204, headers })
    }
    if (path === '/subjects') {
      return route.fulfill({
        headers,
        json: spaces.map((space) => ({
          id: space.subject_id,
          name: space.subject_name,
        })),
      })
    }
    if (path === '/spaces') {
      return route.fulfill({ headers, json: [ownSpace] })
    }
    if (path === '/materials') {
      const source = url.searchParams.get('space_id')
      return route.fulfill({
        headers,
        json: hasOriginalFiles && source === ownSpace.id ? [material] : [],
      })
    }
    if (
      path === '/spaces/space-0' ||
      path === '/api/v1/spaces/public/space-1/preview'
    ) {
      const space = path === '/spaces/space-0' ? ownSpace : spaces[1]
      return route.fulfill({
        headers,
        json: {
          ...space,
          materials: {
            items: [],
            total: path === '/spaces/space-0' ? 12 : 0,
            limit: 10,
            offset: 0,
          },
          tests:
            path === '/spaces/space-0'
              ? Array.from({ length: 4 }, (_, index) => ({
                  id: `test-${index}`,
                  title: `Тест ${index + 1}`,
                  questions_count: 7,
                  difficulty: 'easy',
                }))
              : [],
          space_summary: null,
        },
      })
    }
    if (path === '/api/v1/catalog/materials/algorithms/preview') {
      return route.fulfill({
        headers,
        contentType: 'text/plain',
        body: 'Текст конспекта',
      })
    }
    if (path === '/materials/algorithms/preview') {
      return route.fulfill({ headers, json: { text: 'Текст конспекта' } })
    }
    return route.fulfill({ headers, json: [] })
  })

  await page.goto('/')
  await expect(page.getByText('Загрузка дашборда…')).toBeVisible()
  await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  release()

  const table = page.getByRole('table', {
    name: 'Последние учебные материалы',
  })
  await expect(
    page
      .getByRole('button', { name: 'Открыть пространство: Математика' })
      .locator('svg.lucide-percent')
  ).toBeVisible()
  await expect(table.getByRole('columnheader')).toHaveCount(8)
  await expect(table.getByRole('row')).toHaveCount(4)
  const row = table.getByRole('row').filter({ hasText: material.title })
  await expect(row.getByText('24 стр.', { exact: true })).toHaveAttribute(
    'title',
    '4 КБ'
  )
  await expect(row.locator('time')).toHaveAttribute(
    'datetime',
    material.created_at
  )
  await expect(row.locator('time')).toContainText('Сегодня')
  await expect(row.locator('time')).toHaveAttribute(
    'title',
    'Добавлен в пространство: Сегодня, 15:00'
  )
  await expect(row.getByText('48', { exact: true })).toBeVisible()
  await expect(
    table.getByRole('row').nth(2).getByText('36', { exact: true })
  ).toBeVisible()
  const algorithms = table.getByRole('row').last()
  await expect(algorithms.getByText('52', { exact: true })).toBeVisible()
  await expect(row.getByRole('button', { name: /^Поделиться/ })).toHaveCSS(
    'opacity',
    '0'
  )
  await expect(page.getByText('34 файла', { exact: true })).toHaveCount(2)
  expect(requests.toSorted()).toEqual([
    '/api/v1/dashboard',
    '/api/v1/materials',
    '/api/v1/materials',
    '/api/v1/materials',
  ])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1920
  )
  await expectBounds(page.getByRole('article').first(), {
    x: 290,
    y: 145,
    width: 298,
    height: 175,
  })
  await expectBounds(table, { x: 290, y: 399, width: 1554, height: 244 })
  // Keep approved offsets in the other columns; author has a shared text center.
  const columnOffsets = await table.evaluate((element) => {
    const header = element.querySelector('thead tr')!
    const body = element.querySelector('tbody tr')!
    const start = (cell: Element) => {
      if (cell.firstElementChild)
        return cell.firstElementChild.getBoundingClientRect().left
      const range = document.createRange()
      range.selectNodeContents(cell)
      return range.getBoundingClientRect().left
    }
    return Array.from(
      header.children,
      (cell, index) => start(cell) - start(body.children[index])
    )
  })
  const expectedOffsets = [0, 0, 0, 16, 29, 0, 0, 0]
  for (const [index, offset] of columnOffsets.entries()) {
    if (index === 2) continue
    expect(Math.abs(offset - expectedOffsets[index])).toBeLessThanOrEqual(1)
  }
  await expectBounds(page.getByRole('searchbox').locator('..'), {
    x: 290,
    y: 33,
    width: 520,
    height: 44,
  })
  await expect(
    page.getByRole('columnheader', { name: 'Дата загрузки' })
  ).toHaveAttribute('aria-sort', 'descending')
  await page.screenshot({ path: testInfo.outputPath('04-dashboard.png') })
  await page.getByRole('button', { name: 'Действия для Математика' }).click()
  const renameAction = page.getByRole('button', { name: 'Переименовать' })
  await expect(renameAction).toBeVisible()
  await expectBounds(renameAction.locator('..'), {
    x: 439,
    y: 311,
    width: 192,
    height: 90,
  })
  await page.mouse.move(0, 0)
  await page.screenshot({ path: testInfo.outputPath('04.1-menu.png') })
  await renameAction.click()
  const rename = page.getByRole('dialog', {
    name: 'Переименовать пространство',
  })
  await expect(rename).toBeVisible()
  await expect(rename.getByRole('textbox')).toBeFocused()
  await expectBounds(rename, { x: 699, y: 339, width: 522, height: 298 })
  await page.screenshot({ path: testInfo.outputPath('04.3-rename.png') })
  await rename.getByRole('button', { name: 'Отмена' }).click()
  hasOriginalFiles = false
  await page.getByRole('button', { name: 'Действия для Математика' }).click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  const confirmation = page.getByRole('dialog', {
    name: 'Удалить пространство?',
  })
  await expect(confirmation.locator('svg.lucide-percent')).toBeVisible()
  await expect(confirmation).toContainText('12 материалов • 4 теста')
  await expectBounds(confirmation, { x: 675, y: 309, width: 570, height: 400 })
  await page.mouse.move(0, 0)
  await page.screenshot({ path: testInfo.outputPath('04.4-delete.png') })
  await confirmation.getByRole('button', { name: 'Отмена' }).click()
  hasOriginalFiles = true
  const sortByAdditions = table.getByRole('button', { name: 'Добавления' })
  await sortByAdditions.click()
  await expect(table.getByRole('row').nth(1)).toContainText(
    'Алгоритмы и структуры данных'
  )
  await sortByAdditions.click()
  await expect(table.getByRole('row').nth(1)).toContainText(
    'Дифференциальные уравнения (лекция 3)'
  )
  await table.getByRole('button', { name: 'Дата загрузки' }).click()
  await row.hover()
  await expect(row.getByRole('button', { name: /^Поделиться/ })).toHaveCSS(
    'opacity',
    '1'
  )

  const search = page.getByRole('searchbox')
  await search.fill('несуществующий материал')
  await expect(
    page.getByText('По вашему запросу ничего не найдено')
  ).toHaveCount(2)
  await search.clear()

  await algorithms.getByText('Михаил С.').click()
  await expect(page.getByRole('dialog')).toContainText('Текст конспекта')
  await page.keyboard.press('Escape')
  const previewButton = algorithms.getByRole('button', {
    name: 'Алгоритмы и структуры данных (семестр 3)',
    exact: true,
  })
  await expect(previewButton).toBeFocused()
  await previewButton.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Действия для Математика' }).click()
  await renameAction.click()
  const name = rename.getByRole('textbox')
  await name.fill('Я')
  await expect(rename.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  await name.fill('Высшая математика')
  await rename.getByRole('button', { name: 'Сохранить' }).click()
  await page
    .getByRole('button', {
      name: 'Закрыть уведомление «Название пространства изменено»',
    })
    .click()
  await page
    .getByRole('button', { name: 'Открыть пространство: Высшая математика' })
    .click()
  await expect(page).toHaveURL(/\/spaces\/space-0$/)
  await expect(
    page.getByRole('heading', { name: 'Высшая математика' })
  ).toBeVisible()
  await expect(page.locator('main svg.lucide-percent')).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('button', { name: 'Пространства', exact: true })
    .click()
  await expect(
    page
      .getByRole('button', { name: 'Открыть пространство: Высшая математика' })
      .locator('svg.lucide-percent')
  ).toBeVisible()

  await page.getByRole('button', { name: 'Главная', exact: true }).click()
  await page
    .getByRole('button', { name: 'Открыть пространство: Компьютерные науки' })
    .click()
  await expect(page).toHaveURL(/\/spaces\/space-1\?view=public$/)
  await expect(
    page.getByRole('heading', { name: 'Компьютерные науки' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Удалить пространство' })
  ).toHaveCount(0)

  await page.getByRole('button', { name: 'Главная', exact: true }).click()
  await expect(
    page.getByRole('button', { name: /^Открыть пространство:/ }).first()
  ).toHaveAccessibleName('Открыть пространство: Компьютерные науки')
  await page
    .getByRole('button', { name: 'Действия для Высшая математика' })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(confirmation).toContainText('Последствия удаления')
  await expect(confirmation).toContainText('12 материалов • 4 теста')
  const deleteAction = confirmation.getByRole('button', {
    name: 'Удалить пространство',
  })
  await expect(deleteAction).toBeDisabled()
  await expect(confirmation).toContainText('Удаление недоступно')
  await confirmation.getByRole('button', { name: 'Отмена' }).click()
  expect(deleted).toBe(false)

  hasOriginalFiles = false
  await page
    .getByRole('button', { name: 'Действия для Высшая математика' })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(confirmation).toContainText('Загруженные вами файлы сохранятся')
  await expect(deleteAction).toBeEnabled()
  await confirmation.getByRole('button', { name: 'Отмена' }).click()
  expect(deleted).toBe(false)
  await page
    .getByRole('button', { name: 'Действия для Высшая математика' })
    .click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await deleteAction.click()
  await expect(
    page.getByRole('button', {
      name: 'Открыть пространство: Высшая математика',
    })
  ).toHaveCount(0)
  expect(deleted).toBe(true)
})

test('recent materials scroll inside the table and keep the columns visible', async ({
  page,
}) => {
  const entries = Array.from({ length: 20 }, (_, index) => ({
    ...material,
    id: `notes-${index}`,
    title: `Конспект ${index + 1}`,
    is_public: false,
  }))
  await page.route(`${backend}/**`, async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    const url = new URL(route.request().url())
    if (url.pathname !== '/api/v1/dashboard')
      return route.fulfill({ headers, json: [] })

    const limit = Number(url.searchParams.get('materials_limit') ?? 5)
    return route.fulfill({
      headers,
      json: { spaces, recent_materials: entries.slice(0, limit) },
    })
  })

  await page.goto('/')
  const list = page.getByRole('region', {
    name: 'Список последних учебных материалов',
  })
  const first = list.getByRole('button', { name: 'Конспект 1', exact: true })
  const last = list.getByRole('button', { name: 'Конспект 20', exact: true })
  const column = list.getByRole('columnheader', { name: 'Формат' })
  const spaceHeading = page.getByRole('heading', {
    name: 'Ваши предметные пространства',
  })
  await expect(first).toBeInViewport()
  await expect(last).not.toBeInViewport()
  const initialColumn = await column.boundingBox()
  const initialSpaceHeading = await spaceHeading.boundingBox()
  await list.focus()
  await page.keyboard.press('End')
  await expect(last).toBeInViewport()
  await expect(first).not.toBeInViewport()
  expect((await column.boundingBox())?.y).toBe(initialColumn?.y)
  expect((await spaceHeading.boundingBox())?.y).toBe(initialSpaceHeading?.y)
})

test('author values stay centered under the unchanged heading without title overlap', async ({
  page,
}) => {
  const entries = [
    {
      ...material,
      title: 'Очень длинное название учебного материала '.repeat(4),
      authors:
        'Александр Александрович Александров, Николай Николаевич Николаев',
    },
    {
      ...material,
      id: 'short-author',
      title: 'Короткое название',
      authors: 'А. П.',
    },
    {
      ...material,
      id: 'no-author',
      title: 'Без автора',
      authors: null,
      space_id: null,
    },
  ]
  await page.route(`${backend}/**`, async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    const path = new URL(route.request().url()).pathname
    const json =
      path === '/api/v1/dashboard'
        ? { spaces, recent_materials: entries }
        : path === '/api/v1/materials'
          ? { items: [], total: 0 }
          : []
    await route.fulfill({ headers, json })
  })
  await page.goto('/')
  const table = page.getByRole('table', { name: 'Последние учебные материалы' })
  await expect(table.getByRole('row')).toHaveCount(4)
  for (const width of [1920, 1366, 1024]) {
    await page.setViewportSize({ width, height: 1080 })
    const layout = await table.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element.querySelector('thead th:nth-child(3)')!)
      const label = range.getBoundingClientRect()
      const center = label.left + label.width / 2
      return {
        center,
        rows: Array.from(element.querySelectorAll('tbody tr'), (row) => {
          const title = row.children[1].querySelector('button')!
          const titleBounds = title.getBoundingClientRect()
          const titleStyle = getComputedStyle(row.children[1])
          const titleCell = row.children[1].getBoundingClientRect()
          const titleBaseWidth =
            titleCell.width -
            parseFloat(titleStyle.paddingLeft) -
            parseFloat(titleStyle.paddingRight)
          const authorCell = row.children[2].getBoundingClientRect()
          const children = Array.from(
            row.children[2].firstElementChild!.children,
            (child) => child.getBoundingClientRect()
          )
          const authorLeft = Math.min(...children.map((child) => child.left))
          const authorRight = Math.max(...children.map((child) => child.right))
          return {
            centerError: Math.abs((authorLeft + authorRight) / 2 - center),
            titleRight: titleBounds.right,
            titleWidthRatio: titleBounds.width / titleBaseWidth,
            authorCellLeft: authorCell.left,
            authorLeft,
            authorRight,
            authorCellRight: authorCell.right,
            clipped: title.scrollWidth > title.clientWidth,
            overflow: getComputedStyle(title).textOverflow,
          }
        }),
      }
    })
    if (width === 1920)
      expect(Math.abs(layout.center - 737.54)).toBeLessThanOrEqual(1)
    for (const row of layout.rows) {
      expect(row.centerError).toBeLessThanOrEqual(1)
      expect(row.titleRight).toBeLessThanOrEqual(row.authorLeft - 14)
      expect(Math.abs(row.titleWidthRatio - 1.25)).toBeLessThan(0.01)
      expect(row.authorLeft).toBeGreaterThanOrEqual(row.authorCellLeft + 14)
      expect(row.authorRight).toBeLessThanOrEqual(row.authorCellRight - 14)
    }
    expect(layout.rows[0].clipped).toBe(true)
    expect(layout.rows[0].overflow).toBe('ellipsis')
    const spaceCenters = await table.evaluate((element) => {
      const cells = element.querySelectorAll('tbody td:nth-child(5)')
      const badge = cells[0].firstElementChild!.getBoundingClientRect()
      const placeholder = cells[2].firstElementChild!
      const range = document.createRange()
      range.selectNodeContents(placeholder)
      const dash = range.getBoundingClientRect()
      return {
        badge: badge.left + badge.width / 2,
        dash: dash.left + dash.width / 2,
      }
    })
    expect(
      Math.abs(spaceCenters.badge - spaceCenters.dash)
    ).toBeLessThanOrEqual(1)
  }
})

test('recovers from API errors and shows empty sections with working actions', async ({
  page,
}, testInfo) => {
  let attempts = 0
  await page.route(`${backend}/**`, (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    if (new URL(request.url()).pathname === '/api/v1/dashboard') {
      return attempts++ === 0
        ? route.fulfill({
            status: 503,
            headers,
            json: { detail: 'Не удалось получить данные главного экрана' },
          })
        : route.fulfill({ headers, json: { spaces: [], recent_materials: [] } })
    }
    return route.fulfill({ headers, json: [] })
  })

  await page.goto('/')
  const notice = page.locator('[data-tone="error"]').filter({
    hasText: 'Не удалось загрузить главную страницу',
  })
  await expect(notice).toContainText(
    'Не удалось получить данные главного экрана'
  )
  await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  await page.getByRole('button', { name: 'Повторить' }).click()
  await notice.getByRole('button', { name: /Закрыть уведомление/ }).click()
  await expect(page.getByText('У вас пока нет пространств')).toBeVisible()
  await expect(
    page.getByText('Здесь появятся ваши недавние материалы')
  ).toBeVisible()
  const createAction = page.getByRole('button', {
    name: 'Создать пространство',
    exact: true,
  })
  const browseAction = page.getByRole('button', { name: 'Добавить публичное' })
  const uploadAction = page
    .getByRole('main')
    .getByRole('button', { name: 'Загрузить материал', exact: true })
  const catalogAction = page.getByRole('button', { name: 'Перейти в каталог' })
  const [createBox, browseBox, uploadBox, catalogBox] = await Promise.all([
    createAction.boundingBox(),
    browseAction.boundingBox(),
    uploadAction.boundingBox(),
    catalogAction.boundingBox(),
  ])
  expect(createBox?.y).toBe(browseBox?.y)
  expect(uploadBox?.y).toBe(catalogBox?.y)
  await expectBounds(
    page.getByText('У вас пока нет пространств').locator('..'),
    {
      x: 290,
      y: 145,
      width: 1554,
      height: 175,
    }
  )
  await expectBounds(
    page.getByText('Здесь появятся ваши недавние материалы').locator('..'),
    {
      x: 290,
      y: 399,
      width: 1554,
      height: 446,
    }
  )
  await page.mouse.move(0, 0)
  await page.screenshot({ path: testInfo.outputPath('04.2-empty.png') })

  await createAction.click()
  const create = page.getByRole('dialog', { name: 'Создание пространства' })
  await expect(create).toBeVisible()
  await create.getByRole('button', { name: 'Закрыть' }).click()

  await browseAction.click()
  const browse = page.getByRole('dialog', {
    name: 'Добавление публичного пространства',
  })
  await expect(browse).toBeVisible()
  await browse.getByRole('button', { name: 'Закрыть' }).click()

  await uploadAction.click()
  const upload = page.getByRole('dialog', { name: 'Загрузка материалов' })
  await expect(upload).toBeVisible()
  await page.keyboard.press('Escape')

  await catalogAction.click()
  await expect(page).toHaveURL(/\/catalog$/)
})

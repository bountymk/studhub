import { expect, test, type Locator, type Page } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:5173/backend'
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
const materials = Array.from({ length: 18 }, (_, index) => ({
  id: `file-${index + 1}`,
  space_id: space.id,
  subject_id: subject.id,
  subject_name: subject.name,
  user_id: userId,
  title: `Лекция ${index + 1} — ${'Термодинамика и статистическая физика '.repeat(3)}`,
  authors: 'Александр Александрович Александров, Николай Николаевич Николаев',
  file_type: 'docx',
  is_public: true,
  created_at: date,
  added_at: date,
  additions_count: 12,
}))
const quiz = {
  id: 'physics-test',
  space_id: space.id,
  title: 'Тест по физике',
  questions: [
    {
      id: 'question',
      type: 'single',
      prompt: 'Что измеряется в джоулях?',
      options: [{ id: 'energy', text: 'Энергия' }],
    },
  ],
}

async function mockWorkspace(page: Page) {
  await page.addInitScript((id) => {
    localStorage.setItem(
      'studyhub-auth-session',
      JSON.stringify({
        access_token: 'desktop-test-token',
        refresh_token: 'desktop-test-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: 'desktop@example.test', user_metadata: {} },
      })
    )
    localStorage.setItem(`studyhub:user-name:${id}`, 'Александр'.repeat(20))
  }, userId)

  const responses: Record<string, unknown> = {
    '/subjects': [subject],
    '/spaces': [space],
    '/spaces/public': [space],
    '/spaces/subscribed': [],
    [`/spaces/${space.id}`]: { ...space, tests: [], space_summary: null },
    '/materials': materials,
    '/api/v1/materials': { items: materials, total: materials.length },
    '/api/v1/users/me/materials': {
      items: materials,
      has_more: false,
      next_cursor: null,
    },
    '/materials/file-5/preview': { text: 'Текст учебного материала' },
    '/api/v1/catalog/materials/file-5/preview-structure': {
      status: 'ready',
      page_count: 1,
      sections: [],
    },
    '/materials/upload-options': {
      max_size_bytes: 20 * 1024 * 1024,
      allowed_extensions: ['pdf', 'docx', 'txt'],
    },
    '/api/v1/dashboard': {
      spaces: [
        {
          ...space,
          is_own: true,
          subject_name: subject.name,
          materials_count: materials.length,
          last_activity_at: date,
        },
      ],
      recent_materials: materials,
    },
    [`/api/v1/tests/${quiz.id}`]: quiz,
    '/api/v1/test-attempts/attempt': {
      id: 'attempt',
      test_id: quiz.id,
      result: { fraction: 1, points: 1, max_points: 1, review: [] },
    },
  }
  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
    }
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers })
    }
    const path = new URL(request.url()).pathname.replace(/^\/backend/, '')
    await route.fulfill({ headers, json: responses[path] ?? [] })
  })
}

async function expectNoHorizontalScroll(element: Locator) {
  await expect(element).toBeVisible()
  await expect
    .poll(() => element.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThanOrEqual(1)
}

async function openScreen(page: Page, path: string, ready: Locator) {
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await expect(ready).toBeVisible()
  await expectNoHorizontalScroll(page.locator('html'))
}

async function expectDialogFits(page: Page, dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 0.99 })
  await expectNoHorizontalScroll(dialog)
  await expect
    .poll(() =>
      page.locator('html').evaluate((node) => getComputedStyle(node).overflowY)
    )
    .toBe('hidden')
}

async function expectMaterialColumns(table: Locator, inventory = false) {
  await expect(table.getByRole('columnheader')).toHaveText([
    'Формат',
    'Название материала',
    'Автор',
    'Предмет / раздел',
    'Пространство',
    'Дата загрузки',
    'Объём',
    'Добавления',
    ...(inventory ? ['Доступ'] : []),
    'Действия',
  ])
  const spaceHeading = table.getByRole('columnheader', { name: 'Пространство' })
  expect(
    await spaceHeading.evaluate((element) => {
      const text = document.createRange()
      text.selectNodeContents(element)
      return (
        text.getBoundingClientRect().right -
        element.getBoundingClientRect().right
      )
    })
  ).toBeLessThanOrEqual(1)
}

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })
    test.describe.configure({ timeout: 60_000 })
    test.beforeEach(async ({ page }) => {
      await mockWorkspace(page)
    })

    test('dashboard and material inventory keep the table actions reachable', async ({ page }, testInfo) => {
      const root = page.locator('html')
      await page.goto('/')
      const table = page.getByRole('table', {
        name: 'Последние учебные материалы',
      })
      await expectMaterialColumns(table)
      await expectNoHorizontalScroll(table.locator('..'))
      await expectNoHorizontalScroll(root)
      await page.mouse.move(700, 600)
      await page.mouse.wheel(0, 360)
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(0)
      const material = table.getByRole('button', { name: /^Лекция 5 —/ })
      await material.scrollIntoViewIfNeeded()
      const background = await table.boundingBox()
      const scrollY = await page.evaluate(() => window.scrollY)
      await material.click()
      const preview = page.getByRole('dialog')
      await expectDialogFits(page, preview)
      expect((await table.boundingBox())?.width).toBe(background?.width)
      await page.mouse.move(20, 600)
      await page.mouse.wheel(0, 300)
      await page.keyboard.press('Escape')
      await expect(preview).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY)

      await page.goto('/my-materials')
      const inventory = page.getByRole('region', {
        name: 'Список моих материалов',
      })
      await expectMaterialColumns(
        inventory.getByRole('table', { name: 'Мои материалы' }),
        true
      )
      const edit = inventory.getByRole('button', {
        name: /^Редактировать Лекция 1 —/,
      })
      await expect(edit).toBeVisible()
      await expectNoHorizontalScroll(inventory)
      await expectNoHorizontalScroll(root)
      await expect(edit).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: testInfo.outputPath('my-materials.png') })
      await edit.click()
      const editDialog = page.getByRole('dialog')
      await expectDialogFits(page, editDialog)
      const closeEdit = editDialog.getByRole('button', {
        name: 'Закрыть редактирование',
      })
      await expect(closeEdit).toHaveCSS('width', '37px')
      await closeEdit.click()
      const deleteLast = inventory.getByRole('button', {
        name: /^Удалить Лекция 18 —/,
      })
      await deleteLast.scrollIntoViewIfNeeded()
      await expect(deleteLast).toBeInViewport({ ratio: 1 })
      await deleteLast.click()
      await expectDialogFits(page, page.getByRole('alertdialog'))
    })

    test('authentication and recovery screens fit the viewport', async ({
      page,
    }) => {
      await openScreen(
        page,
        '/auth',
        page.getByRole('button', { name: 'Войти', exact: true }).first()
      )
      await openScreen(
        page,
        '/auth/forgot-password',
        page.getByRole('heading', { name: 'Восстановление доступа' })
      )
      await openScreen(page, '/auth/reset-password', page.getByRole('alert'))
    })

    test('catalog and workspace screens and dialogs fit the viewport', async ({
      page,
    }) => {
      const search = page.getByRole('searchbox', {
        name: 'Поиск по документам и предметам',
      })
      const searchField = search.locator('..')
      const navigation = page.getByRole('navigation', {
        name: 'Основная навигация',
      })
      async function expectHeader() {
        await expect(searchField).toHaveCSS('width', '580px')
        await expect(searchField).toHaveCSS('border-radius', '25px')
        await expect(searchField.locator('svg')).toHaveCSS('width', '18px')
        for (const button of await navigation.getByRole('button').all()) {
          await expect(button.locator('svg')).toHaveCSS('width', '18px')
        }
      }

      await openScreen(
        page,
        '/',
        page.getByRole('heading', { name: 'Ваши предметные пространства' })
      )
      await expectHeader()
      await openScreen(
        page,
        '/catalog',
        page.getByRole('heading', { name: 'Общий каталог' })
      )
      await expectHeader()
      await expectMaterialColumns(
        page.getByRole('table', { name: 'Материалы общего каталога' })
      )
      await openScreen(
        page,
        `/catalog?space_id=${space.id}`,
        page.getByRole('button', { name: /^Лекция 1 —/ })
      )
      await openScreen(
        page,
        '/spaces',
        page.getByRole('heading', { name: 'Ваши предметные пространства' })
      )
      await expectHeader()
      await page
        .getByRole('button', { name: 'Создать новое пространство' })
        .click()
      await expectDialogFits(page, page.getByRole('dialog'))
      await page.keyboard.press('Escape')
      await page
        .getByRole('button', { name: 'Добавить публичное пространство' })
        .click()
      const publicSpaces = page.getByRole('dialog')
      await expectDialogFits(page, publicSpaces)
      await publicSpaces.getByRole('button', { name: 'Закрыть' }).click()

      await openScreen(
        page,
        `/spaces/${space.id}`,
        page.getByRole('heading', { name: space.title })
      )
      await page.getByRole('button', { name: '+ Сгенерировать тест' }).click()
      const generation = page.getByRole('dialog', { name: 'Генерация теста' })
      await expectDialogFits(page, generation)
      await expect(
        generation.getByRole('button', {
          name: 'Сгенерировать тест',
          exact: true,
        })
      ).toBeInViewport()
      if (viewport.height < 1000) {
        const bounds = await generation.boundingBox()
        expect(bounds!.y + bounds!.height / 2).toBeCloseTo(
          viewport.height / 2,
          0
        )
      }
    })

    test('test and result screens fit the viewport', async ({ page }) => {
      const finish = page
        .getByRole('button', { name: 'Завершить тест' })
        .first()
      await openScreen(page, `/tests/${quiz.id}`, finish)
      await finish.click()
      await expectDialogFits(page, page.getByRole('dialog'))
      await openScreen(
        page,
        '/test-attempts/attempt',
        page.getByText('Хороший результат!')
      )
    })
  })
}


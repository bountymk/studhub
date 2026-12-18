import { expect, test, type Locator, type Page } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const subject = { id: 'physics', name: 'Физика' }
const tagNames = [
  'Математика',
  'Программирование',
  'Физика',
  'Биология',
  'Иностранные языки',
  'Химия',
  'Инженерия и электроника',
  'Экономика и финансы',
  'Менеджмент и бизнес',
  'Право и юриспруденция',
  'История и политология',
  'Философия и социология',
  'Психология и педагогика',
  'Медицина и анатомия',
  'Другое',
]
const allSubjects = tagNames.map((name, index) =>
  name === subject.name ? subject : { id: 'subject-' + index, name }
)
const date = '2026-12-01T10:00:00Z'
const space = {
  id: 'physics-space',
  title: 'Квантовая физика',
  subject_id: subject.id,
  user_id: userId,
  is_public: true,
  created_at: date,
}
const destinationSpace = {
  ...space,
  id: 'math-space',
  title: 'Математика для зачёта',
  subject_id: allSubjects[0].id,
  is_public: false,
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
    '/subjects': allSubjects,
    '/spaces': [space, destinationSpace],
    '/spaces/public': [
      space,
      ...allSubjects.slice(0, 5).map((tag, index) => ({
        ...space,
        id: 'public-space-' + index,
        user_id: 'another-student',
        title: 'Публичное пространство ' + tag.name,
        subject_id: tag.id,
      })),
    ],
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
    const path = new URL(request.url()).pathname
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
  const firstMaterial = table.getByRole('row').nth(1)
  await expect(
    firstMaterial.locator('[data-column="subject"] svg')
  ).toHaveCount(0)
  await expect(firstMaterial.locator('[data-column="space"] svg')).toHaveCount(
    1
  )
  await expect(
    firstMaterial.locator('[data-column="space"] [data-subject]')
  ).toHaveCSS('color', 'rgb(96, 165, 250)')
  const authorWidth = await table
    .getByRole('columnheader', { name: 'Автор' })
    .boundingBox()
  const subjectWidth = await table
    .getByRole('columnheader', { name: 'Предмет / раздел' })
    .boundingBox()
  expect(authorWidth!.width).toBeLessThan(subjectWidth!.width)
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

    test('dashboard and material inventory keep the table actions reachable', async ({
      page,
    }, testInfo) => {
      const root = page.locator('html')
      await page.goto('/')
      const table = page.getByRole('table', {
        name: 'Последние учебные материалы',
      })
      await expectMaterialColumns(table)
      await expectNoHorizontalScroll(table.locator('..'))
      await expectNoHorizontalScroll(root)
      const recentList = page.getByRole('region', {
        name: 'Список последних учебных материалов',
      })
      await recentList.hover()
      await page.mouse.wheel(0, 360)
      await expect
        .poll(() => recentList.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0)
      const material = table.getByRole('button', { name: /^Лекция 5 —/ })
      await material.scrollIntoViewIfNeeded()
      const background = await table.boundingBox()
      // Playwright may scroll again to expose a button under the sticky header.
      // Capture the position at the actual click, after that automatic scrolling.
      await material.evaluate((element) => {
        element.addEventListener(
          'pointerdown',
          () => {
            element.dataset.scrollBeforePreview = String(window.scrollY)
          },
          { once: true }
        )
      })
      await material.click()
      const scrollY = Number(
        await material.getAttribute('data-scroll-before-preview')
      )
      const preview = page.getByRole('dialog')
      await expectDialogFits(page, preview)
      expect((await table.boundingBox())?.width).toBe(background?.width)
      await page.mouse.move(20, 600)
      await page.mouse.wheel(0, 300)
      await page.keyboard.press('Escape')
      await expect(preview).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollY)

      await page.goto('/my-materials')
      await expect(
        page.getByPlaceholder('Поиск по моим материалам, автору, тегам...')
      ).toBeVisible()
      const filters = page.getByRole('group', { name: 'Предметы' })
      await expect(filters.getByRole('button')).toHaveText(['Все', ...tagNames])
      const colors = await filters
        .locator('button[data-subject]')
        .evaluateAll((buttons) =>
          buttons.map((button) => getComputedStyle(button).color)
        )
      expect(new Set(colors).size).toBe(tagNames.length)
      await expect(filters.locator('button[data-subject] svg')).toHaveCount(
        tagNames.length
      )
      await filters.getByRole('button', { name: 'Химия', exact: true }).click()
      await expect(
        filters.getByRole('button', { name: 'Химия', exact: true })
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(
        page
          .getByRole('region', { name: 'Список моих материалов' })
          .getByRole('button', { name: /^Редактировать Лекция/ })
      ).toHaveCount(0)
      await filters.getByRole('button', { name: 'Все', exact: true }).click()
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
      await edit.click()
      const editDialog = page.getByRole('dialog')
      await expectDialogFits(page, editDialog)
      const targetSpace = editDialog.getByLabel('Целевое пространство')
      await expect(targetSpace).toHaveCSS('color', 'rgb(96, 165, 250)')
      await expect(targetSpace.locator('..').locator('svg')).toHaveCount(2)
      await targetSpace.selectOption(destinationSpace.id)
      await expect(targetSpace).toHaveValue(destinationSpace.id)
      await expect(targetSpace).toHaveCSS('color', 'rgb(196, 162, 255)')
      await expect(editDialog.getByLabel('Предмет / раздел')).toHaveValue(
        subject.id
      )
      await expect(
        editDialog.getByRole('button', { name: 'Сохранить' })
      ).toBeEnabled()
      await expect(
        editDialog.getByLabel('Предмет / раздел').locator('..').locator('svg')
      ).toHaveCount(1)
      const closeEdit = editDialog.getByRole('button', {
        name: 'Закрыть редактирование',
      })
      await expect(closeEdit).toHaveCSS('width', '37px')
      await expect(closeEdit).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      const editVisibility = editDialog.getByRole('switch', {
        name: 'Публичность материала',
      })
      await expect(editVisibility).toBeChecked()
      await editVisibility.click()
      await expect(editVisibility).not.toBeChecked()
      await expect(
        editDialog.getByRole('button', { name: 'Сохранить' })
      ).toBeEnabled()
      await page.screenshot({ path: testInfo.outputPath('edit-material.png') })
      let savedDestination: string | undefined
      await page.route('**/api/v1/materials/file-1', async (route) => {
        const headers = {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-allow-methods': 'PATCH, OPTIONS',
        }
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({ status: 204, headers })
        }
        expect(route.request().method()).toBe('PATCH')
        const changes = route.request().postDataJSON()
        savedDestination = changes.space_id
        expect(changes).toEqual({
          space_id: destinationSpace.id,
          is_public: false,
        })
        return route.fulfill({ headers, json: { ...materials[0], ...changes } })
      })
      await editDialog.getByRole('button', { name: 'Сохранить' }).click()
      await expect(editDialog).toHaveCount(0)
      expect(savedDestination).toBe(destinationSpace.id)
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
    }, testInfo) => {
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
      await expect(
        page.getByRole('group', { name: 'Предметы' }).getByRole('button')
      ).toHaveText(['Все', ...tagNames])
      await expectMaterialColumns(
        page.getByRole('table', { name: 'Материалы общего каталога' })
      )
      const catalogTitle = page.getByRole('heading', { name: 'Общий каталог' })
      const catalogBounds = await catalogTitle.boundingBox()
      await openScreen(
        page,
        '/my-materials',
        page.getByRole('heading', { name: 'Мои материалы' })
      )
      const inventoryTitle = page.getByRole('heading', {
        name: 'Мои материалы',
      })
      const inventoryBounds = await inventoryTitle.boundingBox()
      expect(inventoryBounds?.x).toBe(catalogBounds?.x)
      expect(inventoryBounds?.y).toBe(catalogBounds?.y)
      await expect(inventoryTitle).toHaveCSS('font-size', '26px')
      await expect(inventoryTitle).toHaveCSS('line-height', '36px')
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
      const create = page.getByRole('dialog', { name: 'Создание пространства' })
      await expectDialogFits(page, create)
      await expect(create.getByRole('button', { name: 'Закрыть' })).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)'
      )
      await create.getByLabel('Название пространства').fill('Физика для зачета')
      await create.getByLabel('Тег предмета').selectOption(subject.id)
      const createVisibility = create.getByRole('switch', {
        name: 'Переключить видимость',
      })
      await createVisibility.click()
      await expect(createVisibility).toBeChecked()
      await page.screenshot({ path: testInfo.outputPath('create-space.png') })
      await page.keyboard.press('Escape')
      await page
        .getByRole('button', { name: 'Добавить публичное пространство' })
        .click()
      const publicSpaces = page.getByRole('dialog')
      await expectDialogFits(page, publicSpaces)
      const chooserBounds = await publicSpaces.boundingBox()
      const publicFilters = publicSpaces.getByRole('group', {
        name: 'Предметы',
      })
      const publicList = publicSpaces.getByRole('region', {
        name: 'Список публичных пространств',
      })
      const previewButtons = publicList.getByRole('button', {
        name: /^Предпросмотр пространства /,
      })
      await expect(previewButtons).toHaveCount(5)
      await expect(previewButtons.first().locator('..')).toHaveCSS(
        'border-right-width',
        '0px'
      )
      await page.screenshot({
        path: testInfo.outputPath('public-space-chooser.png'),
      })
      await publicFilters
        .getByRole('button', { name: 'Физика', exact: true })
        .click()
      await expect(previewButtons).toHaveCount(1)
      expect(await publicSpaces.boundingBox()).toEqual(chooserBounds)
      await publicFilters
        .getByRole('button', { name: 'Химия', exact: true })
        .click()
      await expect(
        publicList.getByText('По вашему запросу ничего не найдено')
      ).toBeVisible()
      expect(await publicSpaces.boundingBox()).toEqual(chooserBounds)
      await page.screenshot({
        path: testInfo.outputPath('public-space-chooser-empty.png'),
      })
      await publicFilters
        .getByRole('button', { name: 'Все', exact: true })
        .click()
      await expect(previewButtons).toHaveCount(5)
      const chooserSearch = publicSpaces.getByPlaceholder(
        'Поиск по названию пространства или предмету...'
      )
      await chooserSearch.fill('нет совпадений')
      await expect(
        publicList.getByText('По вашему запросу ничего не найдено')
      ).toBeVisible()
      expect(await publicSpaces.boundingBox()).toEqual(chooserBounds)
      await chooserSearch.clear()
      await expect(previewButtons).toHaveCount(5)
      await publicSpaces.getByRole('button', { name: 'Закрыть' }).click()

      const borrowed = {
        ...materials[0],
        user_id: 'another-student',
        space_id: 'borrowed-source',
      }
      await page.route('**/materials?space_id=' + space.id, (route) =>
        route.fulfill({
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'authorization, content-type',
            'access-control-allow-methods': 'GET, OPTIONS',
          },
          ...(route.request().method() === 'OPTIONS'
            ? { status: 204 }
            : { json: [borrowed, ...materials.slice(1)] }),
        })
      )
      await openScreen(
        page,
        `/spaces/${space.id}`,
        page.getByRole('heading', { name: space.title })
      )
      await page
        .getByRole('button', { name: 'Меню материала ' + borrowed.title })
        .click()
      await page
        .getByRole('button', { name: 'Убрать из пространства', exact: true })
        .click()
      const detach = page.getByRole('dialog', {
        name: 'Убрать материал из пространства?',
      })
      await expectDialogFits(page, detach)
      await expect(detach.getByRole('button', { name: 'Закрыть' })).toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)'
      )
      await page.screenshot({
        path: testInfo.outputPath('detach-material.png'),
      })
      await detach.getByRole('button', { name: 'Закрыть' }).click()
      await page.getByRole('button', { name: '+ Сгенерировать тест' }).click()
      const generation = page.getByRole('dialog', { name: 'Генерация теста' })
      await expectDialogFits(page, generation)
      await expect(
        generation.getByRole('button', { name: 'Закрыть окно' })
      ).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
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

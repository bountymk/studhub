import { expect, test, type Page } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const createdAt = '2026-12-01T10:00:00Z'
const space = {
  id: 'my-space',
  user_id: userId,
  subject_id: 'math',
  title: 'Лекции',
  is_public: true,
  created_at: createdAt,
}
const file = {
  id: 'private',
  title: 'Личный конспект',
  space_id: space.id,
  subject_id: space.subject_id,
  user_id: userId,
  is_public: false,
  file_type: 'txt',
  created_at: createdAt,
}
const testData = {
  id: 'quiz',
  space_id: space.id,
  title: 'Проверочный тест',
  questions: [
    {
      id: 'q1',
      type: 'single',
      prompt: 'Сколько будет два плюс два?',
      options: [{ id: 'a', text: 'Четыре' }],
    },
  ],
}

async function setup(page: Page) {
  await page.addInitScript((id) => {
    if (!sessionStorage.getItem('toast-test-session-initialized')) {
      sessionStorage.setItem('toast-test-session-initialized', '1')
      localStorage.setItem(
        'studyhub-auth-session',
        JSON.stringify({
          access_token: 'toast-test-token',
          refresh_token: 'toast-test-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id, email: 'toast@example.test', user_metadata: {} },
        })
      )
    }
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) =>
          sessionStorage.setItem('toast-test-clipboard', value),
      },
    })
  }, userId)

  const requests = {
    privacy: [] as boolean[],
    submissions: 0,
    creations: 0,
    deletions: 0,
    signOuts: 0,
  }
  const materials = [
    { ...file },
    { ...file, id: 'public', title: 'Открытый конспект', is_public: true },
    { ...file, id: 'missing', title: 'Устаревший конспект', is_public: true },
  ]
  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers':
        'authorization, content-type, apikey, x-client-info',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    }
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    const reply = (json: unknown, status = 200) =>
      route.fulfill({ status, headers, json })

    switch (pathname) {
      case '/auth/me':
        return reply({ user_id: userId, email: 'toast@example.test' })
      case '/auth/v1/logout':
        requests.signOuts++
        return route.fulfill({ status: 204, headers })
      case '/spaces':
        if (request.method() === 'POST') {
          requests.creations++
          if (requests.creations === 1)
            return reply({ detail: 'Попробуйте ещё раз' }, 503)
          return reply({ ...space, ...request.postDataJSON() }, 201)
        }
        return reply([space])
      case '/spaces/my-space/preview':
        return reply({
          ...space,
          materials: { items: [], total: 0 },
          tests: [],
        })
      case '/subjects':
        return reply([{ id: 'math', name: 'Математика' }])
      case '/api/v1/dashboard':
        return reply({
          spaces: [],
          recent_materials: materials.map((material) => ({
            ...material,
            subject_name: 'Математика',
            added_at: createdAt,
          })),
        })
      case '/api/v1/users/me/materials':
        return reply({
          items: materials,
          has_more: false,
          next_cursor: null,
          limit: 100,
        })
      case '/api/v1/materials':
        return reply({ items: [], total: 0, offset: 0, limit: 100 })
      case '/materials/upload-options':
        return reply({
          max_size_bytes: 20 * 1024 * 1024,
          allowed_extensions: ['pdf', 'docx', 'txt'],
        })
      case '/api/v1/materials/public/download-link':
        return reply({
          url: `${backend}/file?signature=toast-test`,
          expires_at: createdAt,
        })
      case '/api/v1/materials/missing/download-link':
        return reply({ detail: 'Ссылка недоступна' }, 503)
      case '/api/v1/materials/private/privacy': {
        requests.privacy.push(request.postDataJSON().is_public)
        if (requests.privacy.length === 1) return route.abort('failed')
        materials[0].is_public = requests.privacy.at(-1)!
        return reply(materials[0])
      }
      case '/materials/private':
        requests.deletions++
        if (requests.deletions === 1)
          return reply({ detail: 'Попробуйте ещё раз' }, 503)
        materials.splice(0, 1)
        return route.fulfill({ status: 204, headers })
      case '/api/v1/tests/quiz':
        return reply(testData)
      case '/api/v1/tests/quiz/submit':
        requests.submissions++
        if (requests.submissions === 1)
          return reply({ detail: 'Не удалось сохранить ответы' }, 503)
        return reply(
          {
            id: 'attempt',
            test_id: 'quiz',
            result: { fraction: 1, points: 1, max_points: 1, review: [] },
          },
          201
        )
      default:
        return reply([])
    }
  })

  return requests
}

async function shareFromPreview(page: Page, title: string) {
  await page
    .getByRole('table')
    .getByRole('button', { name: title, exact: true })
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Поделиться', exact: true })
    .click()
  await page.keyboard.press('Escape')
}

for (const height of [1080, 1200]) {
  test(`desktop 1920×${height} shows a three-toast FIFO stack with hover pause`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height })
    await setup(page)
    await page.goto('/')
    await page.clock.install()
    const cards = page.locator('[data-toast-id]')
    const info = cards.filter({ hasText: 'Материал приватный' })
    const success = cards.filter({ hasText: 'Ссылка скопирована' })
    const error = cards.filter({
      hasText: 'Не удалось получить ссылку на материал',
    })
    const warning = cards.filter({
      hasText: 'Поддерживаются только PDF, DOCX и TXT',
    })

    await shareFromPreview(page, file.title)
    await expect(info).toHaveAttribute('data-tone', 'info')
    await shareFromPreview(page, 'Открытый конспект')
    await expect(success).toHaveAttribute('data-tone', 'success')
    expect(
      await page.evaluate(() => sessionStorage.getItem('toast-test-clipboard'))
    ).toContain('signature=toast-test')
    await shareFromPreview(page, 'Устаревший конспект')
    await expect(error).toHaveAttribute('data-tone', 'error')

    await page
      .getByRole('complementary')
      .getByRole('button', { name: 'Загрузить материал', exact: true })
      .click()
    const upload = page.getByRole('dialog', { name: 'Загрузка материала' })
    const input = upload.locator('input[type="file"]')
    await expect(input).toBeEnabled()
    await input.setInputFiles({
      name: 'wrong.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('archive'),
    })
    await expect(cards).toHaveCount(3)
    await expect(warning).toHaveCount(0)
    const viewport = page.locator(':popover-open').filter({ has: info })
    await expect(viewport).toHaveCSS('gap', '12px')
    await expect(viewport).toHaveCSS('right', '24px')
    await expect(viewport).toHaveCSS('bottom', '24px')
    await expect(viewport).toHaveCSS('width', '420px')
    await expect(info).toHaveCSS('--toast-duration', '4000ms')
    await expect(success).toHaveCSS('--toast-duration', '4000ms')
    await expect(error).toHaveCSS('--toast-duration', '8000ms')

    await info.getByRole('button', { name: /Закрыть уведомление/ }).click()
    await expect(info).toHaveCount(0)
    await expect(warning).toHaveAttribute('data-tone', 'warning')
    await expect(warning).toHaveCSS('--toast-duration', '6000ms')
    await expect(upload).toBeVisible()
    await page.mouse.move(20, 20)
    await page.clock.fastForward(4100)
    await expect(success).toHaveCount(0)
    await expect(error).toBeVisible()

    const bounds = await warning.boundingBox()
    expect(bounds).not.toBeNull()
    await page.mouse.move(bounds!.x + 80, bounds!.y + 22)
    await expect(warning).toHaveAttribute('data-paused', 'true')
    await page.clock.fastForward(6100)
    await expect(error).toHaveCount(0)
    await expect(warning).toBeVisible()
    await page.mouse.move(20, 20)
    await page.clock.fastForward(6100)
    await expect(warning).toHaveCount(0)
  })
}

test('a network error preserves material visibility and retries the requested change', async ({
  page,
}) => {
  const requests = await setup(page)
  await page.goto('/my-materials')
  const visibility = page.getByRole('switch', {
    name: `Публичность материала «${file.title}»`,
  })
  await expect(visibility).not.toBeChecked()
  await visibility.click()
  const error = page
    .getByRole('alert')
    .filter({ hasText: 'Ошибка сети: не удалось обновить приватность' })
  await expect(error).toBeVisible()
  await expect(visibility).not.toBeChecked()
  await page
    .locator('[data-tone="error"]')
    .getByRole('button', { name: 'Повторить' })
    .click()
  await expect(error).toHaveCount(0)
  await expect(
    page.getByText('Видимость материала изменена', { exact: true })
  ).toBeVisible()
  await expect(visibility).toBeChecked()
  expect(requests.privacy).toEqual([true, true])
})

test('test confirmation reports the result of submitting and cancel leaves answers intact', async ({
  page,
}) => {
  const requests = await setup(page)
  await page.goto('/tests/quiz')
  await page.getByText('Четыре', { exact: true }).click()
  const finish = page.locator('header').getByRole('button', {
    name: 'Завершить тест',
    exact: true,
  })
  const dialog = page.getByRole('dialog', { name: 'Завершить тест?' })
  await finish.click()
  await dialog.getByRole('button', { name: 'Продолжить тест' }).click()
  expect(requests.submissions).toBe(0)
  await finish.click()
  const submit = dialog.getByRole('button', {
    name: 'Отправить ответы',
    exact: true,
  })
  await submit.click()
  await expect(
    page.getByText('Не удалось отправить ответы', { exact: true })
  ).toBeVisible()
  await finish.click()
  await submit.click()
  await expect(page.getByText('Тест завершён', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/test-attempts\/attempt$/)
  expect(requests.submissions).toBe(2)
})

test('creating a space and deleting a material report failures and confirmed changes', async ({
  page,
}) => {
  const requests = await setup(page)
  await page.goto('/')
  await page
    .getByRole('button', { name: 'Создать пространство', exact: true })
    .click()
  const create = page.getByRole('dialog', { name: 'Создание пространства' })
  await create.getByLabel('Название пространства').fill('Подготовка к зачёту')
  const createButton = create.getByRole('button', {
    name: 'Создать пространство',
  })
  await createButton.click()
  const creationError = page.locator('[data-tone="error"]').filter({
    hasText: 'Не удалось создать пространство',
  })
  await expect(creationError).toBeVisible()
  await createButton.click()
  await expect(page.locator('[data-tone="success"]')).toContainText(
    'Пространство создано'
  )
  await expect(create).toHaveCount(0)
  expect(requests.creations).toBe(2)

  await page.goto('/my-materials')
  const remove = page.getByRole('button', { name: `Удалить ${file.title}` })
  await remove.click()
  const deletion = page.getByRole('alertdialog', { name: 'Удалить материал?' })
  await deletion.getByRole('button', { name: 'Отмена' }).click()
  expect(requests.deletions).toBe(0)
  await remove.click()
  const deleteButton = deletion.getByRole('button', {
    name: 'Удалить материал',
    exact: true,
  })
  await deleteButton.click()
  await expect(page.locator('[data-tone="error"]')).toContainText(
    'Не удалось удалить материал'
  )
  await deleteButton.click()
  await expect(page.locator('[data-tone="success"]')).toContainText(
    'Материал удалён'
  )
  await expect(remove).toHaveCount(0)
  expect(requests.deletions).toBe(2)
})

test('signing out shows confirmation once on the login screen', async ({
  page,
}) => {
  const requests = await setup(page)
  await page.goto('/')
  await page.getByRole('button', { name: /Профиль пользователя/ }).click()
  await page
    .getByRole('button', { name: 'Выйти из аккаунта', exact: true })
    .click()
  const confirmation = page.getByRole('dialog', { name: 'Выйти из аккаунта?' })
  await confirmation.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL(/\/auth$/)
  const notice = page.locator('[data-tone="success"]')
  await expect(notice).toContainText('Вы вышли из аккаунта')
  expect(requests.signOuts).toBe(1)
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Войти', exact: true })
  ).toBeVisible()
  await expect(notice).toHaveCount(0)
})

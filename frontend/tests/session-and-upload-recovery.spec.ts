import { expect, test, type Page } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
type TestSession = {
  access_token: string
  refresh_token: string
  user: { id: string; email: string }
}

async function setSession(page: Page, session: TestSession) {
  await page.evaluate(
    async ({ session, modulePath }) => {
      const { supabase } = await import(/* @vite-ignore */ modulePath)
      const { error } = await supabase.auth.setSession(session)
      if (error) throw new Error('Test session was not accepted')
    },
    { session, modulePath: '/src/shared/api/supabase.ts' }
  )
}

test.beforeEach(async ({ page, request }) => {
  const account = (await (
    await request.get(`${backend}/__test__/session`)
  ).json()) as TestSession
  await page.route(`${backend}/auth/v1/user`, (route) =>
    route.fulfill({
      json: account.user,
      headers: { 'access-control-allow-origin': '*' },
    })
  )
  await page.goto('/auth')
  await setSession(page, account)
  await page.goto('/')
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя owner',
      exact: true,
    })
  ).toBeVisible()
})

for (const initial of ['previous-account', 'anonymous'] as const) {
  test(`a late 401 from ${initial} keeps the new account signed in`, async ({
    page,
    request,
  }) => {
    const next = (await (
      await request.get(`${backend}/__test__/session?other_user=true`)
    ).json()) as TestSession
    let release!: () => void
    let started!: () => void
    const ready = new Promise<void>((resolve) => {
      started = resolve
    })
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const logoutScopes: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/auth/v1/logout'))
        logoutScopes.push(
          new URL(request.url()).searchParams.get('scope') ?? ''
        )
    })
    await page.route(`${backend}/auth/me?delayed=1`, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': 'authorization',
          },
        })
        return
      }
      started()
      await gate
      await route.fulfill({
        status: 401,
        json: { detail: 'Expired session' },
        headers: { 'access-control-allow-origin': '*' },
      })
    })
    await page.evaluate(
      async ({ modulePath, anonymous }) => {
        const { api } = await import(/* @vite-ignore */ modulePath)
        const state = window as Window & { pendingRequest?: Promise<unknown> }
        state.pendingRequest = api(
          '/auth/me?delayed=1',
          anonymous ? { headers: { Authorization: '' } } : {}
        ).catch(() => undefined)
      },
      {
        modulePath: '/src/shared/api/http.ts',
        anonymous: initial === 'anonymous',
      }
    )
    await ready
    await page.route(`${backend}/auth/v1/user`, (route) =>
      route.fulfill({
        json: next.user,
        headers: { 'access-control-allow-origin': '*' },
      })
    )
    try {
      await setSession(page, next)
      await expect(
        page.getByRole('button', {
          name: 'Профиль пользователя other',
          exact: true,
        })
      ).toBeVisible()
    } finally {
      release()
    }
    await page.evaluate(async () => {
      await (window as Window & { pendingRequest?: Promise<unknown> })
        .pendingRequest
    })
    const userId = await page.evaluate(async (modulePath) => {
      const { supabase } = await import(/* @vite-ignore */ modulePath)
      return (await supabase.auth.getSession()).data.session?.user.id
    }, '/src/shared/api/supabase.ts')
    expect(userId).toBe(next.user.id)
    expect(logoutScopes).toEqual([])
    await expect(page).not.toHaveURL(/\/auth(?:$|\?)/)
  })
}

test('a current 401 signs out only the local session', async ({ page }) => {
  const logoutScopes: string[] = []
  await page.route(`${backend}/auth/v1/logout**`, (route) => {
    if (route.request().method() !== 'OPTIONS')
      logoutScopes.push(
        new URL(route.request().url()).searchParams.get('scope') ?? ''
      )
    return route.fulfill({
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers':
          'authorization,apikey,content-type,x-client-info',
      },
    })
  })
  await page.route(`${backend}/auth/me?expired=1`, (route) =>
    route.fulfill({
      status: 401,
      json: { detail: 'Expired session' },
      headers: { 'access-control-allow-origin': '*' },
    })
  )
  await page.evaluate(async (modulePath) => {
    const { api } = await import(/* @vite-ignore */ modulePath)
    void api('/auth/me?expired=1').catch(() => undefined)
  }, '/src/shared/api/http.ts')
  await expect(page).toHaveURL(/\/auth(?:$|\?)/)
  expect(logoutScopes).toEqual(['local'])
})

for (const action of ['retry', 'replace-file'] as const) {
  test(`duplicate check recovers after a network failure: ${action}`, async ({
    page,
  }) => {
    const checkedNames: string[] = []
    await page.route(`${backend}/materials/duplicates/check`, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.continue()
        return
      }
      checkedNames.push(
        route
          .request()
          .postDataBuffer()
          ?.toString()
          .includes('retry-original.txt')
          ? 'original'
          : 'replacement'
      )
      if (checkedNames.length === 1) await route.abort('failed')
      else await route.continue()
    })
    await page
      .getByRole('complementary')
      .getByRole('button', { name: 'Загрузить материал', exact: true })
      .click()
    const dialog = page.getByRole('dialog', {
      name: 'Загрузка материала',
      exact: true,
    })
    await expect(dialog.locator('input[type="file"]')).toBeEnabled()
    await dialog
      .getByLabel('Целевое пространство')
      .selectOption({ label: 'Личные материалы' })
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'retry-original.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Synthetic unique content for retry'),
    })
    const retry = page.getByRole('button', { name: 'Повторить', exact: true })
    await expect(retry).toBeVisible()
    const submit = dialog.getByRole('button', {
      name: 'Загрузить материал',
      exact: true,
    })
    await expect(submit).toBeDisabled()
    if (action === 'replace-file') {
      await dialog
        .getByRole('button', {
          name: 'Убрать файл retry-original.txt',
          exact: true,
        })
        .click()
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'retry-replacement.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Different unique synthetic retry file'),
      })
      await expect(submit).toBeEnabled()
      await retry.click()
      // The old notification must not restart a check for a different file.
      await expect(submit).toBeEnabled()
      expect(checkedNames).toEqual(['original', 'replacement'])
    } else {
      await retry.click()
      await expect(submit).toBeEnabled()
      expect(checkedNames).toEqual(['original', 'original'])
      await expect(
        dialog.getByText('retry-original.txt', { exact: true })
      ).toBeVisible()
      await expect(
        dialog.getByText('Сервер недоступен, попробуйте позже', { exact: true })
      ).toHaveCount(0)
    }
  })
}

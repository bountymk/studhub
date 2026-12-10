import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
type TestSession = {
  access_token: string
  refresh_token: string
  user: { id: string; email: string }
}

async function sessions(request: APIRequestContext) {
  return Promise.all(
    [false, true].map(
      async (other) =>
        (
          await request.get(`${backend}/__test__/session?other_user=${other}`)
        ).json() as Promise<TestSession>
    )
  )
}

async function setSession(page: Page, session: TestSession) {
  await page.evaluate(
    async ({ session, modulePath }) => {
      const { supabase } = await import(/* @vite-ignore */ modulePath)
      const { error } = await supabase.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      })
      if (error) throw new Error('Test session was not accepted')
    },
    { session, modulePath: '/src/shared/api/supabase.ts' }
  )
}

test('profile follows account changes in the same page and another tab', async ({
  page,
  context,
  request,
}) => {
  const accounts = await sessions(request)
  await context.route(`${backend}/auth/v1/user`, async (route) => {
    const token = route
      .request()
      .headers()
      .authorization?.replace('Bearer ', '')
    const account = accounts.find((item) => item.access_token === token)
    expect(account).toBeDefined()
    await route.fulfill({
      json: account!.user,
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await page.goto('/auth')
  await setSession(page, accounts[0])
  await page.goto('/')
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя owner',
      exact: true,
    })
  ).toBeVisible()
  await setSession(page, accounts[1])
  const otherProfile = page.getByRole('button', {
    name: 'Профиль пользователя other',
    exact: true,
  })
  await expect(otherProfile).toBeVisible()
  await otherProfile.click()
  await expect(
    page.getByText('other@example.test', { exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('owner@example.test', { exact: true })
  ).toHaveCount(0)
  const otherTab = await context.newPage()
  await otherTab.goto('/auth')
  await setSession(otherTab, accounts[0])
  const ownerProfile = page.getByRole('button', {
    name: 'Профиль пользователя owner',
    exact: true,
  })
  await expect(ownerProfile).toBeVisible()
  await page.reload()
  await ownerProfile.click()
  await expect(
    page.getByText('owner@example.test', { exact: true })
  ).toBeVisible()
  await expect(
    page.getByText('other@example.test', { exact: true })
  ).toHaveCount(0)
})

test('profile names belong to individual users and ignore the old shared name', async ({
  page,
  context,
  request,
}) => {
  const accounts = await sessions(request)
  await context.route(`${backend}/auth/v1/user`, async (route) => {
    const token = route
      .request()
      .headers()
      .authorization?.replace('Bearer ', '')
    const account = accounts.find((item) => item.access_token === token)
    expect(account).toBeDefined()
    await route.fulfill({
      json: account!.user,
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await page.goto('/auth')
  await page.evaluate(
    ([firstId, secondId]) => {
      localStorage.setItem('userName', 'Чужое старое имя')
      localStorage.setItem(`studyhub:user-name:${firstId}`, 'Максим Уколов')
      localStorage.setItem(`studyhub:user-name:${secondId}`, 'Роман Лихачев')
    },
    accounts.map((item) => item.user.id)
  )
  await setSession(page, accounts[0])
  await page.goto('/')
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя Максим Уколов',
      exact: true,
    })
  ).toBeVisible()
  await setSession(page, accounts[1])
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя Роман Лихачев',
      exact: true,
    })
  ).toBeVisible()
  await setSession(page, accounts[0])
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя Максим Уколов',
      exact: true,
    })
  ).toBeVisible()
})

test('registration saves the chosen name only for its own account', async ({
  page,
  request,
}) => {
  const [account] = await sessions(request)
  // Only the external provider is stubbed: no real account or email is created.
  await page.route(`${backend}/auth/v1/signup**`, async (route) => {
    await route.fulfill({
      json: account,
      headers: { 'access-control-allow-origin': '*' },
    })
  })
  await page.goto('/auth')
  await page.getByRole('button', { name: 'Регистрация', exact: true }).click()
  await page.getByPlaceholder('Электронная почта').fill(account.user.email)
  await page
    .getByPlaceholder('Пароль', { exact: true })
    .fill('TestPassword123!')
  await page.getByPlaceholder('Повторите пароль').fill('TestPassword123!')
  await page
    .getByRole('button', { name: 'Зарегистрироваться', exact: true })
    .click()
  const nameDialog = page.getByRole('dialog', {
    name: 'Как вас зовут?',
    exact: true,
  })
  await nameDialog.getByPlaceholder('Ваше имя').fill('Максим Уколов')
  await nameDialog
    .getByRole('button', { name: 'Сохранить', exact: true })
    .click()
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя Максим Уколов',
      exact: true,
    })
  ).toBeVisible()
  expect(
    await page.evaluate(
      (id) => localStorage.getItem(`studyhub:user-name:${id}`),
      account.user.id
    )
  ).toBe('Максим Уколов')
  expect(await page.evaluate(() => localStorage.getItem('userName'))).toBeNull()
  await page.reload()
  await expect(
    page.getByRole('button', {
      name: 'Профиль пользователя Максим Уколов',
      exact: true,
    })
  ).toBeVisible()
})

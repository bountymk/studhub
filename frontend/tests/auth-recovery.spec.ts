import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
const user = {
  id: '084b2804-5c45-461f-af6d-2dfb6b846247',
  email: 'student@example.test',
  aud: 'authenticated',
  user_metadata: {},
}
const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

test('asks for a reset email without disclosing whether the account exists', async ({
  page,
}) => {
  let requests = 0
  await page.route(`${backend}/auth/password/reset-request`, async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual({ email: user.email })
    requests++
    if (requests === 1) {
      return route.fulfill({
        status: 429,
        headers,
        json: { detail: 'Попробуйте позже' },
      })
    }
    return route.fulfill({
      status: 202,
      headers,
      json: {
        message:
          'Если аккаунт с такой почтой существует, на неё придёт письмо с инструкцией.',
      },
    })
  })
  await page.goto('/auth')
  await page.getByRole('link', { name: 'Забыли пароль?' }).click()
  await expect(
    page.getByRole('heading', { name: 'Восстановление доступа' })
  ).toBeVisible()
  const send = page.getByRole('button', { name: 'Отправить инструкции' })
  await page.getByRole('textbox', { name: 'Электронная почта' }).fill('invalid')
  await send.click()
  await expect(page.getByText('Некорректная почта')).toBeVisible()
  expect(requests).toBe(0)
  await page
    .getByRole('textbox', { name: 'Электронная почта' })
    .fill(` ${user.email} `)
  await send.click()
  await expect(page.getByRole('alert')).toContainText('Попробуйте позже')
  await send.click()
  await expect(page.getByRole('status')).toContainText(
    'Если аккаунт с такой почтой существует'
  )
  expect(requests).toBe(2)
})

test('accepts a Supabase recovery session, saves a password and returns to a signed-out login', async ({
  page,
}) => {
  const token = 'test-recovery-token'
  let confirmed = 0
  let expired = true
  await page.route(`${backend}/auth/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    expect(await request.headerValue('authorization')).toBe(`Bearer ${token}`)
    switch (new URL(request.url()).pathname) {
      case '/auth/v1/user':
        return route.fulfill({ headers, json: user })
      case '/auth/password/reset-confirm':
        expect(request.postDataJSON()).toEqual({
          new_password: 'ResetPassword!18',
          confirm_password: 'ResetPassword!18',
        })
        confirmed++
        if (expired)
          return route.fulfill({
            status: 401,
            headers,
            json: { detail: 'Сессия истекла' },
          })
        return route.fulfill({ headers, json: { message: 'Пароль изменён' } })
      case '/auth/v1/logout':
        expect(new URL(request.url()).searchParams.get('scope')).toBe('local')
        return route.fulfill({ status: 204, headers })
      default:
        return route.fulfill({ status: 404, headers })
    }
  })

  await page.goto(
    '/auth/reset-password#error=access_denied&error_code=otp_expired'
  )
  await expect(page.getByRole('alert')).toContainText(
    'Ссылка уже использована или срок её действия истёк'
  )
  await expect(
    page.getByRole('link', { name: 'Запросить новое письмо' })
  ).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/reset-password$/)

  const fragment = new URLSearchParams({
    access_token: token,
    refresh_token: 'test-recovery-refresh-token',
    expires_in: '3600',
    token_type: 'bearer',
    type: 'recovery',
  })
  const recoveryUrl = `/auth/reset-password#${fragment}`
  const save = page.getByRole('button', { name: 'Сохранить пароль' })
  const newPassword = page.getByLabel('Новый пароль', { exact: true })
  const repeatedPassword = page.getByLabel('Повторите пароль', { exact: true })
  // A link in an email opens a new document.
  await page.goto('/auth')
  await page.goto(recoveryUrl)
  await expect(newPassword).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/reset-password$/)
  await newPassword.fill('ResetPassword!18')
  await repeatedPassword.fill('Mismatch!18')
  await save.click()
  await expect(page.getByText('Пароли не совпадают')).toBeVisible()
  expect(confirmed).toBe(0)
  await repeatedPassword.fill('ResetPassword!18')
  await save.click()
  await expect(page.getByRole('alert')).toContainText(
    'Сессия восстановления истекла'
  )
  await expect(page).toHaveURL(/\/auth\/reset-password$/)

  expired = false
  await page.goto('/auth')
  await page.goto(recoveryUrl)
  await newPassword.fill('ResetPassword!18')
  await repeatedPassword.fill('ResetPassword!18')
  await save.click()
  await expect(page.locator('[data-tone="success"]')).toContainText(
    'Пароль изменён'
  )
  expect(confirmed).toBe(2)
  expect(
    await page.evaluate(() => localStorage.getItem('studyhub-auth-session'))
  ).toBeNull()
  await page.goto('/')
  await expect(page).toHaveURL(/\/auth$/)
})

test('accepts a recovery callback with type in the query and keeps the session on reload', async ({
  page,
}) => {
  const claims = Buffer.from(
    JSON.stringify({ session_id: 'test-recovery-session' })
  ).toString('base64url')
  const token = `e30.${claims}.test`
  let requests = 0
  await page.route(`${backend}/auth/v1/user`, async (route) => {
    if (route.request().method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    requests++
    expect(await route.request().headerValue('authorization')).toBe(
      `Bearer ${token}`
    )
    return route.fulfill({ headers, json: user })
  })
  const fragment = new URLSearchParams({
    access_token: token,
    refresh_token: 'test-recovery-refresh-token',
    expires_in: '3600',
    token_type: 'bearer',
  })
  await page.goto(`/auth/reset-password/?type=recovery#${fragment}`)
  await expect(page.getByLabel('Новый пароль', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/auth\/reset-password$/)
  await page.reload()
  await expect(page.getByLabel('Новый пароль', { exact: true })).toBeVisible()
  expect(requests).toBe(1)
})

test('distinguishes login service errors and shows registration confirmation', async ({
  page,
}) => {
  let loginAvailable = false
  await page.route(`${backend}/auth/v1/**`, async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    if (new URL(request.url()).pathname.endsWith('/signup')) {
      return route.fulfill({ headers, json: { ...user, identities: [] } })
    }
    return loginAvailable
      ? route.fulfill({
          status: 400,
          headers,
          json: {
            error_code: 'email_not_confirmed',
            msg: 'Email not confirmed',
          },
        })
      : route.fulfill({
          status: 503,
          headers,
          json: { detail: 'Сервис входа недоступен' },
        })
  })
  await page.goto('/auth')
  const email = page.getByPlaceholder('Электронная почта')
  const password = page.getByPlaceholder('Пароль', { exact: true })
  const login = page.getByRole('button', { name: 'Войти', exact: true })
  await email.fill(user.email)
  await password.fill('TestPassword!18')
  await login.click()
  await expect(page.getByRole('alert')).toContainText(
    'Сервис авторизации недоступен'
  )
  loginAvailable = true
  await login.click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'Подтвердите почту' })
  ).toBeVisible()

  await page.getByRole('button', { name: 'Регистрация' }).click()
  await email.fill(user.email)
  await password.fill('TestPassword!18')
  await page.getByPlaceholder('Повторите пароль').fill('TestPassword!18')
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  await expect(page.getByRole('status')).toContainText('Подтвердите почту')
})

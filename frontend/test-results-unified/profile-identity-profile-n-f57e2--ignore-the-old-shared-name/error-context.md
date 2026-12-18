# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: profile-identity.spec.ts >> profile names belong to individual users and ignore the old shared name
- Location: tests\profile-identity.spec.ts:98:1

# Error details

```
Error: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:8786
Call log:
  - → GET http://127.0.0.1:8786/__test__/session?other_user=false
    - user-agent: Playwright/1.65.0 (x64; windows 10.0) node/22.14
    - accept: */*
    - accept-encoding: gzip,deflate,br

```

# Test source

```ts
  1   | import {
  2   |   expect,
  3   |   test,
  4   |   type Page,
  5   |   type APIRequestContext,
  6   | } from '@playwright/test'
  7   | 
  8   | const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786'
  9   | type TestSession = {
  10  |   access_token: string
  11  |   refresh_token: string
  12  |   user: { id: string; email: string }
  13  | }
  14  | 
  15  | async function sessions(request: APIRequestContext) {
  16  |   return Promise.all(
  17  |     [false, true].map(
  18  |       async (other) =>
  19  |         (
> 20  |           await request.get(`${backend}/__test__/session?other_user=${other}`)
      |                         ^ Error: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:8786
  21  |         ).json() as Promise<TestSession>
  22  |     )
  23  |   )
  24  | }
  25  | 
  26  | async function setSession(page: Page, session: TestSession) {
  27  |   await page.evaluate(
  28  |     async ({ session, modulePath }) => {
  29  |       const { supabase } = await import(/* @vite-ignore */ modulePath)
  30  |       const { error } = await supabase.auth.setSession({
  31  |         access_token: session.access_token,
  32  |         refresh_token: session.refresh_token,
  33  |       })
  34  |       if (error) throw new Error('Test session was not accepted')
  35  |     },
  36  |     { session, modulePath: '/src/shared/api/supabase.ts' }
  37  |   )
  38  | }
  39  | 
  40  | test('profile follows account changes in the same page and another tab', async ({
  41  |   page,
  42  |   context,
  43  |   request,
  44  | }) => {
  45  |   const accounts = await sessions(request)
  46  |   await context.route(`${backend}/auth/v1/user`, async (route) => {
  47  |     const token = route
  48  |       .request()
  49  |       .headers()
  50  |       .authorization?.replace('Bearer ', '')
  51  |     const account = accounts.find((item) => item.access_token === token)
  52  |     expect(account).toBeDefined()
  53  |     await route.fulfill({
  54  |       json: account!.user,
  55  |       headers: { 'access-control-allow-origin': '*' },
  56  |     })
  57  |   })
  58  |   await page.goto('/auth')
  59  |   await setSession(page, accounts[0])
  60  |   await page.goto('/')
  61  |   await expect(
  62  |     page.getByRole('button', {
  63  |       name: 'Профиль пользователя owner',
  64  |       exact: true,
  65  |     })
  66  |   ).toBeVisible()
  67  |   await setSession(page, accounts[1])
  68  |   const otherProfile = page.getByRole('button', {
  69  |     name: 'Профиль пользователя other',
  70  |     exact: true,
  71  |   })
  72  |   await expect(otherProfile).toBeVisible()
  73  |   await otherProfile.click()
  74  |   await expect(
  75  |     page.getByText('other@example.test', { exact: true })
  76  |   ).toBeVisible()
  77  |   await expect(
  78  |     page.getByText('owner@example.test', { exact: true })
  79  |   ).toHaveCount(0)
  80  |   const otherTab = await context.newPage()
  81  |   await otherTab.goto('/auth')
  82  |   await setSession(otherTab, accounts[0])
  83  |   const ownerProfile = page.getByRole('button', {
  84  |     name: 'Профиль пользователя owner',
  85  |     exact: true,
  86  |   })
  87  |   await expect(ownerProfile).toBeVisible()
  88  |   await page.reload()
  89  |   await ownerProfile.click()
  90  |   await expect(
  91  |     page.getByText('owner@example.test', { exact: true })
  92  |   ).toBeVisible()
  93  |   await expect(
  94  |     page.getByText('other@example.test', { exact: true })
  95  |   ).toHaveCount(0)
  96  | })
  97  | 
  98  | test('profile names belong to individual users and ignore the old shared name', async ({
  99  |   page,
  100 |   context,
  101 |   request,
  102 | }) => {
  103 |   const accounts = await sessions(request)
  104 |   await context.route(`${backend}/auth/v1/user`, async (route) => {
  105 |     const token = route
  106 |       .request()
  107 |       .headers()
  108 |       .authorization?.replace('Bearer ', '')
  109 |     const account = accounts.find((item) => item.access_token === token)
  110 |     expect(account).toBeDefined()
  111 |     await route.fulfill({
  112 |       json: account!.user,
  113 |       headers: { 'access-control-allow-origin': '*' },
  114 |     })
  115 |   })
  116 |   await page.goto('/auth')
  117 |   await page.evaluate(
  118 |     ([firstId, secondId]) => {
  119 |       localStorage.setItem('userName', 'Чужое старое имя')
  120 |       localStorage.setItem(`studyhub:user-name:${firstId}`, 'Максим Уколов')
```
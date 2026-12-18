# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> long material titles stay within their column without author overlap
- Location: tests\dashboard.spec.ts:468:1

# Error details

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row')
Expected: 4
Received: 0
Timeout:  5000ms

Call log:
  - Expect "toHaveCount" getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row') with timeout 5000ms
  - waiting for getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row')
    14 × locator resolved to 0 elements
       - unexpected value "0"

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]: "[plugin:vite:css] [sass] expected end of rule. ╷ 342 │ } │ ^ ╵ src\\pages\\spaces\\SpaceDetailPage\\TestGenerationModal.module.scss 342:6 root stylesheet"
  - generic [ref=e5]: C:/Users/W/Documents/ChatGPT/ТП/studhub-desktop-fix/frontend/src/pages/spaces/SpaceDetailPage/TestGenerationModal.module.scss:342:6
  - generic [ref=e6]: at Object.wrapException (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:2317:47) at SpanScanner.error$3$length$position (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:88111:15) at SpanScanner.error$1 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:88114:19) at ScssParser0._stylesheet0$_styleRule$2 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:125431:27) at ScssParser0._stylesheet0$_styleRule$0 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:125439:19) at ScssParser0._stylesheet0$_variableDeclarationOrStyleRule$0 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:125247:22) at ScssParser0._stylesheet0$_statement$1$root (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:125183:211) at ScssParser0._stylesheet0$_statement$0 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:125186:19) at tear_off.call$0 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:2670:45) at ScssParser0.children$1 (C:\Users\W\Documents\ChatGPT\ТП\studhub-desktop-fix\frontend\node_modules\sass\sass.dart.js:120595:33)
  - generic [ref=e7]:
    - text: Click outside, press Esc key, or fix the code to dismiss.You can also disable this overlay by setting
    - code [ref=e8]: server.hmr.overlay
    - text: to
    - code [ref=e9]: "false"
    - text: in
    - code [ref=e10]: vite.config.ts
    - text: .
```

# Test source

```ts
  406 |   await page
  407 |     .getByRole('navigation', { name: 'Основная навигация' })
  408 |     .getByRole('button', { name: 'Пространства', exact: true })
  409 |     .click()
  410 |   await expect(
  411 |     page
  412 |       .getByRole('button', { name: 'Открыть пространство: Высшая математика' })
  413 |       .locator('svg.lucide-percent')
  414 |   ).toBeVisible()
  415 | 
  416 |   await page.getByRole('button', { name: 'Главная', exact: true }).click()
  417 |   await page
  418 |     .getByRole('button', { name: 'Открыть пространство: Компьютерные науки' })
  419 |     .click()
  420 |   await expect(page).toHaveURL(/\/spaces\/space-1\?view=public$/)
  421 |   await expect(
  422 |     page.getByRole('heading', { name: 'Компьютерные науки' })
  423 |   ).toBeVisible()
  424 |   await expect(
  425 |     page.getByRole('button', { name: 'Удалить пространство' })
  426 |   ).toHaveCount(0)
  427 | 
  428 |   await page.getByRole('button', { name: 'Главная', exact: true }).click()
  429 |   await expect(
  430 |     page.getByRole('button', { name: /^Открыть пространство:/ }).first()
  431 |   ).toHaveAccessibleName('Открыть пространство: Компьютерные науки')
  432 |   await page
  433 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  434 |     .click()
  435 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  436 |   await expect(confirmation).toContainText('Последствия удаления')
  437 |   await expect(confirmation).toContainText('12 материалов • 4 теста')
  438 |   const deleteAction = confirmation.getByRole('button', {
  439 |     name: 'Удалить пространство',
  440 |   })
  441 |   await expect(deleteAction).toBeDisabled()
  442 |   await expect(confirmation).toContainText('Удаление недоступно')
  443 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  444 |   expect(deleted).toBe(false)
  445 | 
  446 |   hasOriginalFiles = false
  447 |   await page
  448 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  449 |     .click()
  450 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  451 |   await expect(confirmation).toContainText('Загруженные вами файлы сохранятся')
  452 |   await expect(deleteAction).toBeEnabled()
  453 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  454 |   expect(deleted).toBe(false)
  455 |   await page
  456 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  457 |     .click()
  458 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  459 |   await deleteAction.click()
  460 |   await expect(
  461 |     page.getByRole('button', {
  462 |       name: 'Открыть пространство: Высшая математика',
  463 |     })
  464 |   ).toHaveCount(0)
  465 |   expect(deleted).toBe(true)
  466 | })
  467 | 
  468 | test('long material titles stay within their column without author overlap', async ({
  469 |   page,
  470 | }) => {
  471 |   const entries = [
  472 |     {
  473 |       ...material,
  474 |       title: 'Очень длинное название учебного материала '.repeat(4),
  475 |       authors:
  476 |         'Александр Александрович Александров, Николай Николаевич Николаев',
  477 |     },
  478 |     {
  479 |       ...material,
  480 |       id: 'short-author',
  481 |       title: 'Короткое название',
  482 |       authors: 'А. П.',
  483 |     },
  484 |     {
  485 |       ...material,
  486 |       id: 'no-author',
  487 |       title: 'Без автора',
  488 |       authors: null,
  489 |       space_id: null,
  490 |     },
  491 |   ]
  492 |   await page.route(`${backend}/**`, async (route) => {
  493 |     if (route.request().method() === 'OPTIONS')
  494 |       return route.fulfill({ status: 204, headers })
  495 |     const path = new URL(route.request().url()).pathname
  496 |     const json =
  497 |       path === '/api/v1/dashboard'
  498 |         ? { spaces, recent_materials: entries }
  499 |         : path === '/api/v1/materials'
  500 |           ? { items: [], total: 0 }
  501 |           : []
  502 |     await route.fulfill({ headers, json })
  503 |   })
  504 |   await page.goto('/')
  505 |   const table = page.getByRole('table', { name: 'Последние учебные материалы' })
> 506 |   await expect(table.getByRole('row')).toHaveCount(4)
      |                                        ^ Error: expect(locator).toHaveCount(expected) failed
  507 |   for (const width of [1920, 1366, 1024]) {
  508 |     await page.setViewportSize({ width, height: 1080 })
  509 |     const layout = await table.evaluate((element) => {
  510 |       return {
  511 |         rows: Array.from(element.querySelectorAll('tbody tr'), (row) => {
  512 |           const title = row.children[1].querySelector('button')!
  513 |           const titleBounds = title.getBoundingClientRect()
  514 |           const nextCell = Array.from(row.children)
  515 |             .slice(2)
  516 |             .find((cell) => cell.getClientRects().length)!
  517 |           const authorCell = row.children[2].getBoundingClientRect()
  518 |           const children = Array.from(
  519 |             row.children[2].firstElementChild!.children,
  520 |             (child) => child.getBoundingClientRect()
  521 |           )
  522 |           const authorLeft = Math.min(...children.map((child) => child.left))
  523 |           const authorRight = Math.max(...children.map((child) => child.right))
  524 |           return {
  525 |             titleRight: titleBounds.right,
  526 |             nextCellLeft: nextCell.getBoundingClientRect().left,
  527 |             authorVisible: authorCell.width > 0,
  528 |             authorCellLeft: authorCell.left,
  529 |             authorLeft,
  530 |             authorRight,
  531 |             authorCellRight: authorCell.right,
  532 |             clipped: title.scrollWidth > title.clientWidth,
  533 |             overflow: getComputedStyle(title).textOverflow,
  534 |           }
  535 |         }),
  536 |       }
  537 |     })
  538 |     for (const row of layout.rows) {
  539 |       expect(row.titleRight).toBeLessThanOrEqual(row.nextCellLeft)
  540 |       if (row.authorVisible) {
  541 |         expect(row.authorLeft).toBeGreaterThanOrEqual(row.authorCellLeft)
  542 |         expect(row.authorRight).toBeLessThanOrEqual(row.authorCellRight + 1)
  543 |       }
  544 |     }
  545 |     expect(layout.rows[0].clipped).toBe(true)
  546 |     expect(layout.rows[0].overflow).toBe('ellipsis')
  547 |     const spaceStarts = await table.evaluate((element) => {
  548 |       const cells = element.querySelectorAll('tbody td:nth-child(5)')
  549 |       const badge = cells[0].firstElementChild!.getBoundingClientRect()
  550 |       const placeholder = cells[2].firstElementChild!.getBoundingClientRect()
  551 |       return {
  552 |         badge: badge.left,
  553 |         placeholder: placeholder.left,
  554 |       }
  555 |     })
  556 |     expect(
  557 |       Math.abs(spaceStarts.badge - spaceStarts.placeholder)
  558 |     ).toBeLessThanOrEqual(1)
  559 |   }
  560 | })
  561 | 
  562 | test('recovers from API errors and shows empty sections with working actions', async ({
  563 |   page,
  564 | }, testInfo) => {
  565 |   let attempts = 0
  566 |   await page.route(`${backend}/**`, (route) => {
  567 |     const request = route.request()
  568 |     if (request.method() === 'OPTIONS')
  569 |       return route.fulfill({ status: 204, headers })
  570 |     if (new URL(request.url()).pathname === '/api/v1/dashboard') {
  571 |       return attempts++ === 0
  572 |         ? route.fulfill({
  573 |             status: 503,
  574 |             headers,
  575 |             json: { detail: 'Не удалось получить данные главного экрана' },
  576 |           })
  577 |         : route.fulfill({ headers, json: { spaces: [], recent_materials: [] } })
  578 |     }
  579 |     return route.fulfill({ headers, json: [] })
  580 |   })
  581 | 
  582 |   await page.goto('/')
  583 |   await expect(page.getByRole('alert')).toHaveText(
  584 |     'Не удалось получить данные главного экрана'
  585 |   )
  586 |   await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  587 |   await page.getByRole('button', { name: 'Повторить' }).click()
  588 |   await expect(page.getByText('У вас пока нет пространств')).toBeVisible()
  589 |   await expect(
  590 |     page.getByText('Здесь появятся ваши недавние материалы')
  591 |   ).toBeVisible()
  592 |   const createAction = page.getByRole('button', {
  593 |     name: 'Создать пространство',
  594 |     exact: true,
  595 |   })
  596 |   const browseAction = page.getByRole('button', { name: 'Добавить публичное' })
  597 |   const uploadAction = page
  598 |     .getByRole('main')
  599 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  600 |   const catalogAction = page.getByRole('button', { name: 'Перейти в каталог' })
  601 |   const [createBox, browseBox, uploadBox, catalogBox] = await Promise.all([
  602 |     createAction.boundingBox(),
  603 |     browseAction.boundingBox(),
  604 |     uploadAction.boundingBox(),
  605 |     catalogAction.boundingBox(),
  606 |   ])
```
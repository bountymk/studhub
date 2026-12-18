# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> recovers from API errors and shows empty sections with working actions
- Location: tests\dashboard.spec.ts:562:1

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator: getByRole('alert')
Expected: "Не удалось получить данные главного экрана"
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toHaveText" getByRole('alert') with timeout 5000ms
  - waiting for getByRole('alert')

```

```yaml
- text: "[plugin:vite:css] [sass] expected end of rule. ╷ 342 │ } │ ^ ╵ src\\pages\\spaces\\SpaceDetailPage\\TestGenerationModal.module.scss 342:6 root stylesheet C:/Users/W/Documents/ChatGPT/ТП/studhub-desktop-fix/frontend/src/pages/spaces/SpaceDetailPage/TestGenerationModal.module.scss:342:6 at Object.wrapException (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:2317:47) at SpanScanner.error$3$length$position (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:88111:15) at SpanScanner.error$1 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:88114:19) at ScssParser0._stylesheet0$_styleRule$2 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125431:27) at ScssParser0._stylesheet0$_styleRule$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125439:19) at ScssParser0._stylesheet0$_variableDeclarationOrStyleRule$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125247:22) at ScssParser0._stylesheet0$_statement$1$root (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125183:211) at ScssParser0._stylesheet0$_statement$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:125186:19) at tear_off.call$0 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:2670:45) at ScssParser0.children$1 (C:\\Users\\W\\Documents\\ChatGPT\\ТП\\studhub-desktop-fix\\frontend\\node_modules\\sass\\sass.dart.js:120595:33) Click outside, press Esc key, or fix the code to dismiss. You can also disable this overlay by setting"
- code: server.hmr.overlay
- text: to
- code: "false"
- text: in
- code: vite.config.ts
- text: .
```

# Test source

```ts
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
  506 |   await expect(table.getByRole('row')).toHaveCount(4)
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
> 583 |   await expect(page.getByRole('alert')).toHaveText(
      |                                         ^ Error: expect(locator).toHaveText(expected) failed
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
  607 |   expect(createBox?.y).toBe(browseBox?.y)
  608 |   expect(uploadBox?.y).toBe(catalogBox?.y)
  609 |   await expectBounds(
  610 |     page.getByText('У вас пока нет пространств').locator('..'),
  611 |     {
  612 |       x: 284,
  613 |       y: 145,
  614 |       width: 1612,
  615 |       height: 175,
  616 |     }
  617 |   )
  618 |   await expectBounds(
  619 |     page.getByText('Здесь появятся ваши недавние материалы').locator('..'),
  620 |     {
  621 |       x: 284,
  622 |       y: 399,
  623 |       width: 1612,
  624 |       height: 446,
  625 |     }
  626 |   )
  627 |   await page.mouse.move(0, 0)
  628 |   await page.screenshot({ path: testInfo.outputPath('04.2-empty.png') })
  629 | 
  630 |   await createAction.click()
  631 |   const create = page.getByRole('dialog', { name: 'Создание пространства' })
  632 |   await expect(create).toBeVisible()
  633 |   await create.getByRole('button', { name: 'Закрыть' }).click()
  634 | 
  635 |   await browseAction.click()
  636 |   const browse = page.getByRole('dialog', {
  637 |     name: 'Добавление публичного пространства',
  638 |   })
  639 |   await expect(browse).toBeVisible()
  640 |   await browse.getByRole('button', { name: 'Закрыть' }).click()
  641 | 
  642 |   await uploadAction.click()
  643 |   const upload = page.getByRole('dialog', { name: 'Загрузка материалов' })
  644 |   await expect(upload).toBeVisible()
  645 |   await page.keyboard.press('Escape')
  646 | 
  647 |   await catalogAction.click()
  648 |   await expect(page).toHaveURL(/\/catalog$/)
  649 | })
  650 | 
```
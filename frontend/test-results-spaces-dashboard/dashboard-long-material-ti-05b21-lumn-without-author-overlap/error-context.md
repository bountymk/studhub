# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> long material titles stay within their column without author overlap
- Location: docker-smoke\dashboard.spec.ts:475:1

# Error details

```
Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/
Call log:
  - navigating to "http://127.0.0.1:5173/", waiting until "load"

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e6]:
    - heading "Не удается получить доступ к сайту" [level=1] [ref=e7]
    - paragraph [ref=e8]:
      - text: Превышено время ожидания ответа от сайта
      - strong [ref=e9]: 127.0.0.1
      - text: .
    - generic [ref=e10]:
      - paragraph [ref=e11]: "Попробуйте сделать следующее:"
      - list [ref=e12]:
        - listitem [ref=e13]: Проверьте подключение к интернету.
        - listitem [ref=e14]:
          - link "Проверьте настройки прокси-сервера и брандмауэра" [ref=e15] [cursor=pointer]:
            - /url: "#buttons"
          - text: .
        - listitem [ref=e16]:
          - link "Выполните диагностику сети в Windows" [ref=e17] [cursor=pointer]:
            - /url: javascript:diagnoseErrors()
    - generic [ref=e18]: ERR_CONNECTION_TIMED_OUT
  - generic [ref=e19]:
    - button "Перезагрузить" [ref=e21] [cursor=pointer]
    - button "Сведения" [ref=e22] [cursor=pointer]
```

# Test source

```ts
  411 |   ).toBeVisible()
  412 |   await expect(page.locator('main svg.lucide-percent')).toBeVisible()
  413 |   await page
  414 |     .getByRole('navigation', { name: 'Основная навигация' })
  415 |     .getByRole('button', { name: 'Пространства', exact: true })
  416 |     .click()
  417 |   await expect(
  418 |     page
  419 |       .getByRole('button', { name: 'Открыть пространство: Высшая математика' })
  420 |       .locator('svg.lucide-percent')
  421 |   ).toBeVisible()
  422 | 
  423 |   await page.getByRole('button', { name: 'Главная', exact: true }).click()
  424 |   await page
  425 |     .getByRole('button', { name: 'Открыть пространство: Компьютерные науки' })
  426 |     .click()
  427 |   await expect(page).toHaveURL(/\/spaces\/space-1\?view=public$/)
  428 |   await expect(
  429 |     page.getByRole('heading', { name: 'Компьютерные науки' })
  430 |   ).toBeVisible()
  431 |   await expect(
  432 |     page.getByRole('button', { name: 'Удалить пространство' })
  433 |   ).toHaveCount(0)
  434 | 
  435 |   await page.getByRole('button', { name: 'Главная', exact: true }).click()
  436 |   await expect(
  437 |     page.getByRole('button', { name: /^Открыть пространство:/ }).first()
  438 |   ).toHaveAccessibleName('Открыть пространство: Компьютерные науки')
  439 |   await page
  440 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  441 |     .click()
  442 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  443 |   await expect(confirmation).toContainText('Последствия удаления')
  444 |   await expect(confirmation).toContainText('12 материалов • 4 теста')
  445 |   const deleteAction = confirmation.getByRole('button', {
  446 |     name: 'Удалить пространство',
  447 |   })
  448 |   await expect(deleteAction).toBeDisabled()
  449 |   await expect(confirmation).toContainText('Удаление недоступно')
  450 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  451 |   expect(deleted).toBe(false)
  452 | 
  453 |   hasOriginalFiles = false
  454 |   await page
  455 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  456 |     .click()
  457 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  458 |   await expect(confirmation).toContainText('Загруженные вами файлы сохранятся')
  459 |   await expect(deleteAction).toBeEnabled()
  460 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  461 |   expect(deleted).toBe(false)
  462 |   await page
  463 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  464 |     .click()
  465 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  466 |   await deleteAction.click()
  467 |   await expect(
  468 |     page.getByRole('button', {
  469 |       name: 'Открыть пространство: Высшая математика',
  470 |     })
  471 |   ).toHaveCount(0)
  472 |   expect(deleted).toBe(true)
  473 | })
  474 | 
  475 | test('long material titles stay within their column without author overlap', async ({
  476 |   page,
  477 | }) => {
  478 |   const entries = [
  479 |     {
  480 |       ...material,
  481 |       title: 'Очень длинное название учебного материала '.repeat(4),
  482 |       authors:
  483 |         'Александр Александрович Александров, Николай Николаевич Николаев',
  484 |     },
  485 |     {
  486 |       ...material,
  487 |       id: 'short-author',
  488 |       title: 'Короткое название',
  489 |       authors: 'А. П.',
  490 |     },
  491 |     {
  492 |       ...material,
  493 |       id: 'no-author',
  494 |       title: 'Без автора',
  495 |       authors: null,
  496 |       space_id: null,
  497 |     },
  498 |   ]
  499 |   await page.route(`${backend}/**`, async (route) => {
  500 |     if (route.request().method() === 'OPTIONS')
  501 |       return route.fulfill({ status: 204, headers })
  502 |     const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '')
  503 |     const json =
  504 |       path === '/api/v1/dashboard'
  505 |         ? { spaces, recent_materials: entries }
  506 |         : path === '/api/v1/materials'
  507 |           ? { items: [], total: 0 }
  508 |           : []
  509 |     await route.fulfill({ headers, json })
  510 |   })
> 511 |   await page.goto('/')
      |              ^ Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/
  512 |   const table = page.getByRole('table', { name: 'Последние учебные материалы' })
  513 |   await expect(table.getByRole('row')).toHaveCount(4)
  514 |   for (const width of [1920, 1366, 1024]) {
  515 |     await page.setViewportSize({ width, height: 1080 })
  516 |     const layout = await table.evaluate((element) => {
  517 |       return {
  518 |         rows: Array.from(element.querySelectorAll('tbody tr'), (row) => {
  519 |           const title = row.children[1].querySelector('button')!
  520 |           const titleBounds = title.getBoundingClientRect()
  521 |           const authorCell = row.children[2].getBoundingClientRect()
  522 |           const children = Array.from(
  523 |             row.children[2].firstElementChild!.children,
  524 |             (child) => child.getBoundingClientRect()
  525 |           )
  526 |           const authorLeft = Math.min(...children.map((child) => child.left))
  527 |           const authorRight = Math.max(...children.map((child) => child.right))
  528 |           return {
  529 |             titleRight: titleBounds.right,
  530 |             authorCellLeft: authorCell.left,
  531 |             authorLeft,
  532 |             authorRight,
  533 |             authorCellRight: authorCell.right,
  534 |             clipped: title.scrollWidth > title.clientWidth,
  535 |             overflow: getComputedStyle(title).textOverflow,
  536 |           }
  537 |         }),
  538 |       }
  539 |     })
  540 |     for (const row of layout.rows) {
  541 |       expect(row.titleRight).toBeLessThanOrEqual(row.authorLeft)
  542 |       expect(row.authorLeft).toBeGreaterThanOrEqual(row.authorCellLeft)
  543 |       expect(row.authorRight).toBeLessThanOrEqual(row.authorCellRight + 1)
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
  570 |     if (new URL(request.url()).pathname.replace(/^\/backend/, '') === '/api/v1/dashboard') {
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
  607 |   expect(createBox?.y).toBe(browseBox?.y)
  608 |   expect(uploadBox?.y).toBe(catalogBox?.y)
  609 |   await expectBounds(
  610 |     page.getByText('У вас пока нет пространств').locator('..'),
  611 |     {
```
# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> long material titles stay within their column without author overlap
- Location: tests\dashboard.spec.ts:475:1

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 1
Received:    18.03125
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - complementary [ref=e4]:
    - button "STUDHUB — главная" [ref=e5] [cursor=pointer]: STUDHUB
    - navigation "Основная навигация" [ref=e6]:
      - button "Главная" [ref=e7] [cursor=pointer]
      - button "Каталог" [ref=e9] [cursor=pointer]
      - button "Пространства" [ref=e16] [cursor=pointer]
    - button "Загрузить материал" [ref=e21] [cursor=pointer]
  - main [ref=e24]:
    - generic [ref=e25]:
      - searchbox "Поиск по документам и предметам" [ref=e30]
      - button "Профиль пользователя Иван Иванов" [ref=e32] [cursor=pointer]:
        - generic [ref=e33]: Привет, Иван 👋
        - generic [ref=e34]: ИИ
    - generic [ref=e35]:
      - region "Ваши предметные пространства" [ref=e36]:
        - heading "Ваши предметные пространства" [level=1] [ref=e37]
        - generic [ref=e38]:
          - article [ref=e39]:
            - 'button "Открыть пространство: Математика" [ref=e40] [cursor=pointer]':
              - generic "Математика" [ref=e47]
            - generic [ref=e48]:
              - generic [ref=e49]: 34 файла
              - button "Действия для Математика" [ref=e52] [cursor=pointer]
          - article [ref=e57]:
            - 'button "Открыть пространство: Компьютерные науки" [ref=e58] [cursor=pointer]':
              - generic "Компьютерные науки" [ref=e62]
            - generic [ref=e63]:
              - generic [ref=e64]: 34 файла
              - button "Действия для Компьютерные науки" [ref=e67] [cursor=pointer]
          - article [ref=e72]:
            - 'button "Открыть пространство: Биология" [ref=e73] [cursor=pointer]':
              - generic "Биология" [ref=e88]
            - generic [ref=e89]:
              - generic [ref=e90]: 46 файлов
              - button "Действия для Биология" [ref=e93] [cursor=pointer]
          - article [ref=e98]:
            - 'button "Открыть пространство: Физика" [ref=e99] [cursor=pointer]':
              - generic "Физика" [ref=e106]
            - generic [ref=e107]:
              - generic [ref=e108]: 33 файла
              - button "Действия для Физика" [ref=e111] [cursor=pointer]
          - article [ref=e116]:
            - 'button "Открыть пространство: Английский язык" [ref=e117] [cursor=pointer]':
              - generic [ref=e119]: A B
              - generic "Английский язык" [ref=e121]
            - generic [ref=e122]:
              - generic [ref=e123]: 28 файлов
              - button "Действия для Английский язык" [ref=e126] [cursor=pointer]
      - region "Последние учебные материалы" [ref=e131]:
        - heading "Последние учебные материалы" [level=2] [ref=e132]
        - table "Последние учебные материалы" [ref=e134]:
          - rowgroup [ref=e135]:
            - row [ref=e136]:
              - columnheader "Формат" [ref=e137]
              - columnheader "Название материала" [ref=e138]
              - columnheader "Автор" [ref=e139]
              - columnheader "Предмет / раздел" [ref=e140]
              - columnheader "Пространство" [ref=e141]
              - columnheader "Дата загрузки" [ref=e142]:
                - button "Дата загрузки" [ref=e143] [cursor=pointer]
              - columnheader "Объём" [ref=e146]:
                - button "Объём" [ref=e147] [cursor=pointer]
              - columnheader "Добавления" [ref=e150]:
                - button "Добавления" [disabled] [ref=e151]
          - rowgroup [ref=e154]:
            - row [ref=e155] [cursor=pointer]:
              - cell "PDF" [ref=e156]
              - cell "Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Линейные неоднородные ДУ 2-го порядка" [ref=e158]:
                - button "Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала" [ref=e159]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e160]
              - cell "Александр Александрович Александров, Николай Николаевич Николаев" [ref=e161]:
                - generic [ref=e162]:
                  - generic [aria-hidden] [ref=e163]: Ал
                  - generic "Александр Александрович Александров, Николай Николаевич Николаев" [ref=e164]
              - cell "Математика" [ref=e165]
              - cell "Математика" [ref=e167]
              - cell [ref=e174]:
                - time [ref=e175]: 01.12.2026
              - cell "24 стр." [ref=e178]
              - cell [ref=e179]:
                - generic [ref=e180]:
                  - generic "Нет данных о количестве добавлений" [ref=e181]: —
                  - 'button "Добавить в пространство: Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала" [ref=e187]'
            - row [ref=e189] [cursor=pointer]:
              - cell "PDF" [ref=e190]
              - cell "Короткое название Линейные неоднородные ДУ 2-го порядка" [ref=e192]:
                - button "Короткое название" [ref=e193]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e194]
              - cell "А. П." [ref=e195]:
                - generic [ref=e196]:
                  - generic [aria-hidden] [ref=e197]: А.
                  - generic "А. П." [ref=e198]
              - cell "Математика" [ref=e199]
              - cell "Математика" [ref=e201]
              - cell [ref=e208]:
                - time [ref=e209]: 01.12.2026
              - cell "24 стр." [ref=e212]
              - cell [ref=e213]:
                - generic [ref=e214]:
                  - generic "Нет данных о количестве добавлений" [ref=e215]: —
                  - 'button "Добавить в пространство: Короткое название" [ref=e221]'
            - row [ref=e223] [cursor=pointer]:
              - cell "PDF" [ref=e224]
              - cell "Без автора Линейные неоднородные ДУ 2-го порядка" [ref=e226]:
                - button "Без автора" [ref=e227]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e228]
              - cell "—" [ref=e229]
              - cell "Математика" [ref=e232]
              - cell "—" [ref=e234]
              - cell [ref=e236]:
                - time [ref=e237]: 01.12.2026
              - cell "24 стр." [ref=e240]
              - cell [ref=e241]:
                - generic [ref=e242]:
                  - generic "Нет данных о количестве добавлений" [ref=e243]: —
                  - 'button "Добавить в пространство: Без автора" [ref=e249]'
```

# Test source

```ts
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
  502 |     const path = new URL(route.request().url()).pathname
  503 |     const json =
  504 |       path === '/api/v1/dashboard'
  505 |         ? { spaces, recent_materials: entries }
  506 |         : path === '/api/v1/materials'
  507 |           ? { items: [], total: 0 }
  508 |           : []
  509 |     await route.fulfill({ headers, json })
  510 |   })
  511 |   await page.goto('/')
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
  547 |     const spaceCenters = await table.evaluate((element) => {
  548 |       const cells = element.querySelectorAll('tbody td:nth-child(5)')
  549 |       const badge = cells[0].firstElementChild!.getBoundingClientRect()
  550 |       const placeholder = cells[2].firstElementChild!
  551 |       const range = document.createRange()
  552 |       range.selectNodeContents(placeholder)
  553 |       const dash = range.getBoundingClientRect()
  554 |       return {
  555 |         badge: badge.left + badge.width / 2,
  556 |         dash: dash.left + dash.width / 2,
  557 |       }
  558 |     })
  559 |     expect(
  560 |       Math.abs(spaceCenters.badge - spaceCenters.dash)
> 561 |     ).toBeLessThanOrEqual(1)
      |       ^ Error: expect(received).toBeLessThanOrEqual(expected)
  562 |   }
  563 | })
  564 | 
  565 | test('recovers from API errors and shows empty sections with working actions', async ({
  566 |   page,
  567 | }, testInfo) => {
  568 |   let attempts = 0
  569 |   await page.route(`${backend}/**`, (route) => {
  570 |     const request = route.request()
  571 |     if (request.method() === 'OPTIONS')
  572 |       return route.fulfill({ status: 204, headers })
  573 |     if (new URL(request.url()).pathname === '/api/v1/dashboard') {
  574 |       return attempts++ === 0
  575 |         ? route.fulfill({
  576 |             status: 503,
  577 |             headers,
  578 |             json: { detail: 'Не удалось получить данные главного экрана' },
  579 |           })
  580 |         : route.fulfill({ headers, json: { spaces: [], recent_materials: [] } })
  581 |     }
  582 |     return route.fulfill({ headers, json: [] })
  583 |   })
  584 | 
  585 |   await page.goto('/')
  586 |   await expect(page.getByRole('alert')).toHaveText(
  587 |     'Не удалось получить данные главного экрана'
  588 |   )
  589 |   await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  590 |   await page.getByRole('button', { name: 'Повторить' }).click()
  591 |   await expect(page.getByText('У вас пока нет пространств')).toBeVisible()
  592 |   await expect(
  593 |     page.getByText('Здесь появятся ваши недавние материалы')
  594 |   ).toBeVisible()
  595 |   const createAction = page.getByRole('button', {
  596 |     name: 'Создать пространство',
  597 |     exact: true,
  598 |   })
  599 |   const browseAction = page.getByRole('button', { name: 'Добавить публичное' })
  600 |   const uploadAction = page
  601 |     .getByRole('main')
  602 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  603 |   const catalogAction = page.getByRole('button', { name: 'Перейти в каталог' })
  604 |   const [createBox, browseBox, uploadBox, catalogBox] = await Promise.all([
  605 |     createAction.boundingBox(),
  606 |     browseAction.boundingBox(),
  607 |     uploadAction.boundingBox(),
  608 |     catalogAction.boundingBox(),
  609 |   ])
  610 |   expect(createBox?.y).toBe(browseBox?.y)
  611 |   expect(uploadBox?.y).toBe(catalogBox?.y)
  612 |   await expectBounds(
  613 |     page.getByText('У вас пока нет пространств').locator('..'),
  614 |     {
  615 |       x: 284,
  616 |       y: 145,
  617 |       width: 1612,
  618 |       height: 175,
  619 |     }
  620 |   )
  621 |   await expectBounds(
  622 |     page.getByText('Здесь появятся ваши недавние материалы').locator('..'),
  623 |     {
  624 |       x: 284,
  625 |       y: 399,
  626 |       width: 1612,
  627 |       height: 446,
  628 |     }
  629 |   )
  630 |   await page.mouse.move(0, 0)
  631 |   await page.screenshot({ path: testInfo.outputPath('04.2-empty.png') })
  632 | 
  633 |   await createAction.click()
  634 |   const create = page.getByRole('dialog', { name: 'Создание пространства' })
  635 |   await expect(create).toBeVisible()
  636 |   await create.getByRole('button', { name: 'Закрыть' }).click()
  637 | 
  638 |   await browseAction.click()
  639 |   const browse = page.getByRole('dialog', {
  640 |     name: 'Добавление публичного пространства',
  641 |   })
  642 |   await expect(browse).toBeVisible()
  643 |   await browse.getByRole('button', { name: 'Закрыть' }).click()
  644 | 
  645 |   await uploadAction.click()
  646 |   const upload = page.getByRole('dialog', { name: 'Загрузка материалов' })
  647 |   await expect(upload).toBeVisible()
  648 |   await page.keyboard.press('Escape')
  649 | 
  650 |   await catalogAction.click()
  651 |   await expect(page).toHaveURL(/\/catalog$/)
  652 | })
  653 | 
```
# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> author values stay centered under the unchanged heading without title overlap
- Location: tests\dashboard.spec.ts:467:1

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 1
Received:    4.344687499999964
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
              - columnheader "Добавления" [ref=e151]:
                - button "Добавления" [disabled] [ref=e152]
          - rowgroup [ref=e156]:
            - row [ref=e157] [cursor=pointer]:
              - cell "PDF" [ref=e158]
              - cell "Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Линейные неоднородные ДУ 2-го порядка" [ref=e160]:
                - button "Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала" [ref=e161]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e162]
              - cell "Александр Александрович Александров, Николай Николаевич Николаев" [ref=e163]:
                - generic [ref=e164]:
                  - generic [aria-hidden] [ref=e165]: Ал
                  - generic "Александр Александрович Александров, Николай Николаевич Николаев" [ref=e166]
              - cell "Математика" [ref=e167]
              - cell "Математика" [ref=e169]:
                - generic "Математика" [ref=e170]:
                  - generic [aria-hidden] [ref=e171]: "%"
              - cell [ref=e173]:
                - time [ref=e174]: 01 дек 2026
              - cell "24 стр." [ref=e177]
              - cell [ref=e178]:
                - generic [ref=e179]:
                  - generic "Нет данных о количестве добавлений" [ref=e180]: —
                  - button "Поделиться Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала Очень длинное название учебного материала" [ref=e184]
            - row [ref=e191] [cursor=pointer]:
              - cell "PDF" [ref=e192]
              - cell "Короткое название Линейные неоднородные ДУ 2-го порядка" [ref=e194]:
                - button "Короткое название" [ref=e195]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e196]
              - cell "А. П." [ref=e197]:
                - generic [ref=e198]:
                  - generic [aria-hidden] [ref=e199]: А.
                  - generic "А. П." [ref=e200]
              - cell "Математика" [ref=e201]
              - cell "Математика" [ref=e203]:
                - generic "Математика" [ref=e204]:
                  - generic [aria-hidden] [ref=e205]: "%"
              - cell [ref=e207]:
                - time [ref=e208]: 01 дек 2026
              - cell "24 стр." [ref=e211]
              - cell [ref=e212]:
                - generic [ref=e213]:
                  - generic "Нет данных о количестве добавлений" [ref=e214]: —
                  - button "Поделиться Короткое название" [ref=e218]
            - row [ref=e225] [cursor=pointer]:
              - cell "PDF" [ref=e226]
              - cell "Без автора Линейные неоднородные ДУ 2-го порядка" [ref=e228]:
                - button "Без автора" [ref=e229]
                - generic "Линейные неоднородные ДУ 2-го порядка" [ref=e230]
              - cell "—" [ref=e231]
              - cell "Математика" [ref=e234]
              - cell "—" [ref=e236]
              - cell [ref=e238]:
                - time [ref=e239]: 01 дек 2026
              - cell "24 стр." [ref=e242]
              - cell [ref=e243]:
                - generic [ref=e244]:
                  - generic "Нет данных о количестве добавлений" [ref=e245]: —
                  - button "Поделиться Без автора" [ref=e249]
```

# Test source

```ts
  446 |   await page
  447 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  448 |     .click()
  449 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  450 |   await expect(confirmation).toContainText('Загруженные вами файлы сохранятся')
  451 |   await expect(deleteAction).toBeEnabled()
  452 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  453 |   expect(deleted).toBe(false)
  454 |   await page
  455 |     .getByRole('button', { name: 'Действия для Высшая математика' })
  456 |     .click()
  457 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  458 |   await deleteAction.click()
  459 |   await expect(
  460 |     page.getByRole('button', {
  461 |       name: 'Открыть пространство: Высшая математика',
  462 |     })
  463 |   ).toHaveCount(0)
  464 |   expect(deleted).toBe(true)
  465 | })
  466 | 
  467 | test('author values stay centered under the unchanged heading without title overlap', async ({
  468 |   page,
  469 | }) => {
  470 |   const entries = [
  471 |     {
  472 |       ...material,
  473 |       title: 'Очень длинное название учебного материала '.repeat(4),
  474 |       authors:
  475 |         'Александр Александрович Александров, Николай Николаевич Николаев',
  476 |     },
  477 |     {
  478 |       ...material,
  479 |       id: 'short-author',
  480 |       title: 'Короткое название',
  481 |       authors: 'А. П.',
  482 |     },
  483 |     {
  484 |       ...material,
  485 |       id: 'no-author',
  486 |       title: 'Без автора',
  487 |       authors: null,
  488 |       space_id: null,
  489 |     },
  490 |   ]
  491 |   await page.route(`${backend}/**`, async (route) => {
  492 |     if (route.request().method() === 'OPTIONS')
  493 |       return route.fulfill({ status: 204, headers })
  494 |     const path = new URL(route.request().url()).pathname
  495 |     const json =
  496 |       path === '/api/v1/dashboard'
  497 |         ? { spaces, recent_materials: entries }
  498 |         : path === '/api/v1/materials'
  499 |           ? { items: [], total: 0 }
  500 |           : []
  501 |     await route.fulfill({ headers, json })
  502 |   })
  503 |   await page.goto('/')
  504 |   const table = page.getByRole('table', { name: 'Последние учебные материалы' })
  505 |   await expect(table.getByRole('row')).toHaveCount(4)
  506 |   for (const width of [1920, 1366, 1024]) {
  507 |     await page.setViewportSize({ width, height: 1080 })
  508 |     const layout = await table.evaluate((element) => {
  509 |       const range = document.createRange()
  510 |       range.selectNodeContents(element.querySelector('thead th:nth-child(3)')!)
  511 |       const label = range.getBoundingClientRect()
  512 |       const center = label.left + label.width / 2
  513 |       return {
  514 |         center,
  515 |         rows: Array.from(element.querySelectorAll('tbody tr'), (row) => {
  516 |           const title = row.children[1].querySelector('button')!
  517 |           const titleBounds = title.getBoundingClientRect()
  518 |           const titleStyle = getComputedStyle(row.children[1])
  519 |           const titleCell = row.children[1].getBoundingClientRect()
  520 |           const titleBaseWidth =
  521 |             titleCell.width -
  522 |             parseFloat(titleStyle.paddingLeft) -
  523 |             parseFloat(titleStyle.paddingRight)
  524 |           const authorCell = row.children[2].getBoundingClientRect()
  525 |           const children = Array.from(
  526 |             row.children[2].firstElementChild!.children,
  527 |             (child) => child.getBoundingClientRect()
  528 |           )
  529 |           const authorLeft = Math.min(...children.map((child) => child.left))
  530 |           const authorRight = Math.max(...children.map((child) => child.right))
  531 |           return {
  532 |             centerError: Math.abs((authorLeft + authorRight) / 2 - center),
  533 |             titleRight: titleBounds.right,
  534 |             titleWidthRatio: titleBounds.width / titleBaseWidth,
  535 |             authorCellLeft: authorCell.left,
  536 |             authorLeft,
  537 |             authorRight,
  538 |             authorCellRight: authorCell.right,
  539 |             clipped: title.scrollWidth > title.clientWidth,
  540 |             overflow: getComputedStyle(title).textOverflow,
  541 |           }
  542 |         }),
  543 |       }
  544 |     })
  545 |     if (width === 1920)
> 546 |       expect(Math.abs(layout.center - 737.54)).toBeLessThanOrEqual(1)
      |                                                ^ Error: expect(received).toBeLessThanOrEqual(expected)
  547 |     for (const row of layout.rows) {
  548 |       expect(row.centerError).toBeLessThanOrEqual(1)
  549 |       expect(row.titleRight).toBeLessThanOrEqual(row.authorLeft - 14)
  550 |       expect(Math.abs(row.titleWidthRatio - 1.25)).toBeLessThan(0.01)
  551 |       expect(row.authorLeft).toBeGreaterThanOrEqual(row.authorCellLeft + 14)
  552 |       expect(row.authorRight).toBeLessThanOrEqual(row.authorCellRight - 14)
  553 |     }
  554 |     expect(layout.rows[0].clipped).toBe(true)
  555 |     expect(layout.rows[0].overflow).toBe('ellipsis')
  556 |     const spaceCenters = await table.evaluate((element) => {
  557 |       const cells = element.querySelectorAll('tbody td:nth-child(5)')
  558 |       const badge = cells[0].firstElementChild!.getBoundingClientRect()
  559 |       const placeholder = cells[2].firstElementChild!
  560 |       const range = document.createRange()
  561 |       range.selectNodeContents(placeholder)
  562 |       const dash = range.getBoundingClientRect()
  563 |       return {
  564 |         badge: badge.left + badge.width / 2,
  565 |         dash: dash.left + dash.width / 2,
  566 |       }
  567 |     })
  568 |     expect(
  569 |       Math.abs(spaceCenters.badge - spaceCenters.dash)
  570 |     ).toBeLessThanOrEqual(1)
  571 |   }
  572 | })
  573 | 
  574 | test('recovers from API errors and shows empty sections with working actions', async ({
  575 |   page,
  576 | }, testInfo) => {
  577 |   let attempts = 0
  578 |   await page.route(`${backend}/**`, (route) => {
  579 |     const request = route.request()
  580 |     if (request.method() === 'OPTIONS')
  581 |       return route.fulfill({ status: 204, headers })
  582 |     if (new URL(request.url()).pathname === '/api/v1/dashboard') {
  583 |       return attempts++ === 0
  584 |         ? route.fulfill({
  585 |             status: 503,
  586 |             headers,
  587 |             json: { detail: 'Не удалось получить данные главного экрана' },
  588 |           })
  589 |         : route.fulfill({ headers, json: { spaces: [], recent_materials: [] } })
  590 |     }
  591 |     return route.fulfill({ headers, json: [] })
  592 |   })
  593 | 
  594 |   await page.goto('/')
  595 |   await expect(page.getByRole('alert')).toHaveText(
  596 |     'Не удалось получить данные главного экрана'
  597 |   )
  598 |   await expect(page.getByText('У вас пока нет пространств')).toHaveCount(0)
  599 |   await page.getByRole('button', { name: 'Повторить' }).click()
  600 |   await expect(page.getByText('У вас пока нет пространств')).toBeVisible()
  601 |   await expect(
  602 |     page.getByText('Здесь появятся ваши недавние материалы')
  603 |   ).toBeVisible()
  604 |   const createAction = page.getByRole('button', {
  605 |     name: 'Создать пространство',
  606 |     exact: true,
  607 |   })
  608 |   const browseAction = page.getByRole('button', { name: 'Добавить публичное' })
  609 |   const uploadAction = page
  610 |     .getByRole('main')
  611 |     .getByRole('button', { name: 'Загрузить материал', exact: true })
  612 |   const catalogAction = page.getByRole('button', { name: 'Перейти в каталог' })
  613 |   const [createBox, browseBox, uploadBox, catalogBox] = await Promise.all([
  614 |     createAction.boundingBox(),
  615 |     browseAction.boundingBox(),
  616 |     uploadAction.boundingBox(),
  617 |     catalogAction.boundingBox(),
  618 |   ])
  619 |   expect(createBox?.y).toBe(browseBox?.y)
  620 |   expect(uploadBox?.y).toBe(catalogBox?.y)
  621 |   await expectBounds(
  622 |     page.getByText('У вас пока нет пространств').locator('..'),
  623 |     {
  624 |       x: 290,
  625 |       y: 145,
  626 |       width: 1554,
  627 |       height: 175,
  628 |     }
  629 |   )
  630 |   await expectBounds(
  631 |     page.getByText('Здесь появятся ваши недавние материалы').locator('..'),
  632 |     {
  633 |       x: 290,
  634 |       y: 399,
  635 |       width: 1554,
  636 |       height: 446,
  637 |     }
  638 |   )
  639 |   await page.mouse.move(0, 0)
  640 |   await page.screenshot({ path: testInfo.outputPath('04.2-empty.png') })
  641 | 
  642 |   await createAction.click()
  643 |   const create = page.getByRole('dialog', { name: 'Создание пространства' })
  644 |   await expect(create).toBeVisible()
  645 |   await create.getByRole('button', { name: 'Закрыть' }).click()
  646 | 
```
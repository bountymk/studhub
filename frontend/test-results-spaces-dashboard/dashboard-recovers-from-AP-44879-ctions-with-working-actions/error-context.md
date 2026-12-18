# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> recovers from API errors and shows empty sections with working actions
- Location: docker-smoke\dashboard.spec.ts:562:1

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
> 582 |   await page.goto('/')
      |              ^ Error: page.goto: net::ERR_CONNECTION_TIMED_OUT at http://127.0.0.1:5173/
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
  651 | 
```
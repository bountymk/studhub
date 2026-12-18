# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-space-preview.spec.ts >> public space preview paginates API materials and supports file preview, copying and subscribing
- Location: tests\public-space-preview.spec.ts:49:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).getByText('Общая выжимка ещё не создана')
Expected: visible
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).getByText('Общая выжимка ещё не создана') with timeout 5000ms
  - waiting for getByRole('dialog', { name: 'Предпросмотр: Высшая математика' }).getByText('Общая выжимка ещё не создана')
  - Test timeout of 30000ms exceeded.

```

```yaml
- complementary:
  - button "STUDHUB — главная": STUDHUB
  - navigation "Основная навигация":
    - button "Главная"
    - button "Каталог"
    - button "Пространства"
  - button "Загрузить материал"
- main:
  - searchbox "Поиск по документам и предметам"
  - button "Профиль пользователя preview": PR
  - heading "Публичные материалы пространства «Высшая математика»" [level=1]
  - group "Предметы":
    - button "Все" [pressed]
    - button "Математика"
  - 'button "Сортировка: По дате загрузки"':
    - text: "Сортировка:"
    - strong: По дате загрузки
  - region "Список материалов каталога":
    - table "Материалы общего каталога":
      - rowgroup:
        - row "Формат Название материала Автор Предмет / раздел Пространство Дата загрузки Объём Добавления Действия":
          - columnheader "Формат"
          - columnheader "Название материала"
          - columnheader "Автор"
          - columnheader "Предмет / раздел"
          - columnheader "Пространство"
          - columnheader "Дата загрузки":
            - button "Дата загрузки" [pressed]
          - columnheader "Объём":
            - button "Объём"
          - columnheader "Добавления":
            - button "Добавления"
          - columnheader "Действия"
      - rowgroup:
        - 'row "Предпросмотр материала: Лекция 1.pdf Лекция 1.pdf — Математика Высшая математика 01.12.2026 — 0 Добавить материал в пространство"':
          - 'cell "Предпросмотр материала: Лекция 1.pdf"':
            - 'button "Предпросмотр материала: Лекция 1.pdf"': PDF
          - cell "Лекция 1.pdf":
            - button "Лекция 1.pdf"
          - cell "—"
          - cell "Математика"
          - cell "Высшая математика":
            - button "Высшая математика"
          - cell "01.12.2026":
            - time: 01.12.2026
          - cell "—"
          - cell "0"
          - cell "Добавить материал в пространство":
            - button "Добавить материал в пространство"
        - 'row "Предпросмотр материала: Лекция 2.docx Лекция 2.docx — Математика Высшая математика 01.12.2026 — 0 Добавить материал в пространство"':
          - 'cell "Предпросмотр материала: Лекция 2.docx"':
            - 'button "Предпросмотр материала: Лекция 2.docx"': DOCX
          - cell "Лекция 2.docx":
            - button "Лекция 2.docx"
          - cell "—"
          - cell "Математика"
          - cell "Высшая математика":
            - button "Высшая математика"
          - cell "01.12.2026":
            - time: 01.12.2026
          - cell "—"
          - cell "0"
          - cell "Добавить материал в пространство":
            - button "Добавить материал в пространство"
        - 'row "Предпросмотр материала: Лекция 3.txt Лекция 3.txt — Математика Высшая математика 01.12.2026 — 0 Добавить материал в пространство"':
          - 'cell "Предпросмотр материала: Лекция 3.txt"':
            - 'button "Предпросмотр материала: Лекция 3.txt"': TXT
          - cell "Лекция 3.txt":
            - button "Лекция 3.txt"
          - cell "—"
          - cell "Математика"
          - cell "Высшая математика":
            - button "Высшая математика"
          - cell "01.12.2026":
            - time: 01.12.2026
          - cell "—"
          - cell "0"
          - cell "Добавить материал в пространство":
            - button "Добавить материал в пространство"
- 'dialog "Предпросмотр: Высшая математика"':
  - banner:
    - button "Назад"
    - 'heading "Предпросмотр: Высшая математика" [level=2]'
    - button "Закрыть предпросмотр пространства"
  - strong: Высшая математика
  - text: Автор не указан Математика
  - button "Добавить пространство" [disabled]
  - status: Загрузка предпросмотра…
  - button "Закрыть"
```

# Test source

```ts
  291 |   const copied = page
  292 |     .locator('[data-tone="success"]')
  293 |     .filter({ hasText: 'Тест скопирован в ваше пространство' })
  294 |   await expect(copied.getByText(destination.title)).toBeVisible()
  295 | 
  296 |   const copySummaryButton = dialog
  297 |     .getByRole('button', { name: 'Скопировать себе' })
  298 |     .first()
  299 |   await copySummaryButton.click()
  300 |   await expect(picker.getByRole('button')).toHaveCount(2)
  301 |   await picker.getByRole('button', { name: summaryDestination.title }).click()
  302 |   await expect(
  303 |     page
  304 |       .locator('[data-tone="success"]')
  305 |       .filter({ hasText: 'Выжимка скопирована в ваше пространство' })
  306 |   ).toContainText(summaryDestination.title)
  307 |   expect(summaryUploaded).toBe(true)
  308 |   await expect(picker).toHaveCount(0)
  309 |   await copySummaryButton.click()
  310 |   await picker.getByRole('button', { name: summaryDestination.title }).click()
  311 |   const duplicate = page
  312 |     .locator('[data-tone="warning"]')
  313 |     .filter({ hasText: 'Выжимка уже есть в этом пространстве' })
  314 |   await expect(duplicate).toContainText(summaryDestination.title)
  315 |   await page.keyboard.press('Escape')
  316 |   await add.click()
  317 |   await expect(page.getByText('Не удалось добавить пространство')).toBeVisible()
  318 |   await expect(add).toBeEnabled()
  319 |   await add.click()
  320 |   await expect(
  321 |     page.getByText('Пространство добавлено', { exact: true }).last()
  322 |   ).toBeVisible()
  323 |   await expect(add).toHaveCount(0)
  324 |   expect(subscribed).toBe(true)
  325 | 
  326 |   await page.setViewportSize({ width: 390, height: 720 })
  327 |   await expect(dialog).toBeVisible()
  328 |   expect(await dialog.boundingBox()).toEqual({
  329 |     x: 24,
  330 |     y: 24,
  331 |     width: 342,
  332 |     height: 672,
  333 |   })
  334 |   expect(await dialog.evaluate((element) => element.scrollWidth)).toBe(
  335 |     await dialog.evaluate((element) => element.clientWidth)
  336 |   )
  337 |   await page.screenshot({
  338 |     path: testInfo.outputPath('public-space-mobile.png'),
  339 |   })
  340 |   await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  341 |   await expect(dialog).toHaveCount(0)
  342 |   await expect(page).not.toHaveURL(/preview=space/)
  343 | 
  344 |   subscribed = false
  345 |   await page.setViewportSize({ width: 1920, height: 1080 })
  346 |   await page
  347 |     .getByRole('button', { name: 'Добавить материал в пространство' })
  348 |     .first()
  349 |     .click()
  350 |   await expect(
  351 |     page
  352 |       .getByRole('form', { name: 'Добавить в пространство' })
  353 |       .locator('label', { hasText: destination.title })
  354 |       .locator('svg.lucide-folder')
  355 |   ).toBeVisible()
  356 |   await page.goto('/spaces')
  357 |   await page
  358 |     .getByRole('button', { name: 'Добавить публичное пространство' })
  359 |     .click()
  360 |   const chooser = page.getByRole('dialog', {
  361 |     name: 'Добавление публичного пространства',
  362 |   })
  363 |   const openPreview = chooser.getByRole('button', {
  364 |     name: `Предпросмотр пространства ${space.title}`,
  365 |   })
  366 |   await openPreview.click()
  367 |   await expect(chooser).toBeHidden()
  368 |   await expect(dialog.getByRole('button', { name: 'Назад' })).toBeFocused()
  369 |   expect(await dialog.boundingBox()).toEqual(desktopBounds)
  370 |   await expect(
  371 |     dialog.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  372 |   ).toBeVisible()
  373 |   await page.screenshot({
  374 |     path: testInfo.outputPath('public-space-desktop.png'),
  375 |   })
  376 |   await dialog.getByRole('button', { name: 'Назад' }).click()
  377 |   await expect(chooser).toBeVisible()
  378 |   await openPreview.click()
  379 |   await dialog
  380 |     .getByRole('button', { name: 'Закрыть предпросмотр пространства' })
  381 |     .click()
  382 |   await expect(chooser).toHaveCount(0)
  383 |   await expect(dialog).toHaveCount(0)
  384 | 
  385 |   emptyPreview = true
  386 |   await page.goto('/catalog?space_id=public-space&preview=space')
  387 |   const summaryStatus = dialog.getByText('Общая выжимка ещё не создана')
  388 |   const emptyTests = dialog.getByText('Готовых тестов пока нет', {
  389 |     exact: true,
  390 |   })
> 391 |   await expect(summaryStatus).toBeVisible()
      |                               ^ Error: expect(locator).toBeVisible() failed
  392 |   await expect(emptyTests).toBeVisible()
  393 |   for (const property of ['color', 'font-size', 'margin-bottom']) {
  394 |     const value = await summaryStatus.evaluate(
  395 |       (element, css) => getComputedStyle(element).getPropertyValue(css),
  396 |       property
  397 |     )
  398 |     await expect(emptyTests).toHaveCSS(property, value)
  399 |   }
  400 | })
  401 | 
```
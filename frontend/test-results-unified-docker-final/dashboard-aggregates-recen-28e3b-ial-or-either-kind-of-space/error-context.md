# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> aggregates recent data and opens a material or either kind of space
- Location: docker-smoke\dashboard.spec.ts:106:1

# Error details

```
Error: expect(locator).toBeFocused() failed

Locator:  getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row').last().getByRole('button', { name: 'Алгоритмы и структуры данных (семестр 3)', exact: true })
Expected: focused
Received: inactive
Timeout:  5000ms

Call log:
  - Expect "toBeFocused" getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row').last().getByRole('button', { name: 'Алгоритмы и структуры данных (семестр 3)', exact: true }) with timeout 5000ms
  - waiting for getByRole('table', { name: 'Последние учебные материалы' }).getByRole('row').last().getByRole('button', { name: 'Алгоритмы и структуры данных (семестр 3)', exact: true })
    14 × locator resolved to <button type="button" class="_title_i1l07_129" title="Алгоритмы и структуры данных (семестр 3)">Алгоритмы и структуры данных (семестр 3)</button>
       - unexpected value "inactive"

```

```yaml
- button "Алгоритмы и структуры данных (семестр 3)"
```

# Test source

```ts
  281 |     y: 145,
  282 |     width: 309,
  283 |     height: 175,
  284 |   })
  285 |   await expectBounds(table, { x: 284, y: 395, width: 1612, height: 263 })
  286 |   await expect(table.locator('thead .lucide-arrow-down')).toHaveCount(3)
  287 |   // Match the table's column starts to the reference.
  288 |   const columnOffsets = await table.evaluate((element) => {
  289 |     const header = element.querySelector('thead tr')!
  290 |     const body = element.querySelector('tbody tr')!
  291 |     return Array.from(
  292 |       header.children,
  293 |       (cell, index) =>
  294 |         cell.getBoundingClientRect().left -
  295 |         body.children[index].getBoundingClientRect().left
  296 |     )
  297 |   })
  298 |   for (const offset of columnOffsets)
  299 |     expect(Math.abs(offset)).toBeLessThanOrEqual(1)
  300 |   await expectBounds(page.getByRole('searchbox').locator('..'), {
  301 |     x: 284,
  302 |     y: 30,
  303 |     width: 580,
  304 |     height: 48,
  305 |   })
  306 |   await expect(
  307 |     page.getByRole('columnheader', { name: 'Дата загрузки' })
  308 |   ).toHaveAttribute('aria-sort', 'descending')
  309 |   await page.screenshot({ path: testInfo.outputPath('04-dashboard.png') })
  310 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  311 |   const renameAction = page.getByRole('button', { name: 'Переименовать' })
  312 |   await expect(renameAction).toBeVisible()
  313 |   await expectBounds(renameAction.locator('..'), {
  314 |     x: 439,
  315 |     y: 311,
  316 |     width: 192,
  317 |     height: 90,
  318 |   })
  319 |   await page.mouse.move(0, 0)
  320 |   await page.screenshot({ path: testInfo.outputPath('04.1-menu.png') })
  321 |   await renameAction.click()
  322 |   const rename = page.getByRole('dialog', {
  323 |     name: 'Переименовать пространство',
  324 |   })
  325 |   await expect(rename).toBeVisible()
  326 |   await expect(rename.getByRole('textbox')).toBeFocused()
  327 |   await expectBounds(rename, { x: 699, y: 339, width: 522, height: 298 })
  328 |   await page.screenshot({ path: testInfo.outputPath('04.3-rename.png') })
  329 |   await rename.getByRole('button', { name: 'Отмена' }).click()
  330 |   hasOriginalFiles = false
  331 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  332 |   await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  333 |   const confirmation = page.getByRole('dialog', {
  334 |     name: 'Удалить пространство?',
  335 |   })
  336 |   await expect(confirmation.getByText('М', { exact: true })).toBeVisible()
  337 |   await expect(confirmation).toContainText('12 материалов • 4 теста')
  338 |   await expectBounds(confirmation, { x: 675, y: 309, width: 570, height: 400 })
  339 |   await page.mouse.move(0, 0)
  340 |   await page.screenshot({ path: testInfo.outputPath('04.4-delete.png') })
  341 |   await confirmation.getByRole('button', { name: 'Отмена' }).click()
  342 |   hasOriginalFiles = true
  343 |   const sortByAdditions = table.getByRole('button', { name: 'Добавления' })
  344 |   await sortByAdditions.click()
  345 |   await expect(table.getByRole('row').nth(1)).toContainText(
  346 |     'Алгоритмы и структуры данных'
  347 |   )
  348 |   await sortByAdditions.click()
  349 |   await expect(table.getByRole('row').nth(1)).toContainText(
  350 |     'Дифференциальные уравнения (лекция 3)'
  351 |   )
  352 |   await table.getByRole('button', { name: 'Дата загрузки' }).click()
  353 |   await addMaterial.click()
  354 |   const materialDialog = page.getByRole('dialog', {
  355 |     name: /Предпросмотр материала/,
  356 |   })
  357 |   await expect(
  358 |     materialDialog.getByRole('group', { name: 'Личные пространства' })
  359 |   ).toBeVisible()
  360 |   await expect(
  361 |     materialDialog.getByRole('button', { name: 'Поделиться' })
  362 |   ).toBeVisible()
  363 |   await materialDialog
  364 |     .getByRole('button', { name: 'Закрыть предпросмотр материала' })
  365 |     .click()
  366 | 
  367 |   const search = page.getByRole('searchbox')
  368 |   await search.fill('несуществующий материал')
  369 |   await expect(
  370 |     page.getByText('По вашему запросу ничего не найдено')
  371 |   ).toHaveCount(2)
  372 |   await search.clear()
  373 | 
  374 |   await algorithms.getByText('Михаил С.').click()
  375 |   await expect(page.getByRole('dialog')).toContainText('Текст конспекта')
  376 |   await page.keyboard.press('Escape')
  377 |   const previewButton = algorithms.getByRole('button', {
  378 |     name: 'Алгоритмы и структуры данных (семестр 3)',
  379 |     exact: true,
  380 |   })
> 381 |   await expect(previewButton).toBeFocused()
      |                               ^ Error: expect(locator).toBeFocused() failed
  382 |   await previewButton.press('Enter')
  383 |   await expect(page.getByRole('dialog')).toBeVisible()
  384 |   await page.keyboard.press('Escape')
  385 | 
  386 |   await page.getByRole('button', { name: 'Действия для Математика' }).click()
  387 |   await renameAction.click()
  388 |   const name = rename.getByRole('textbox')
  389 |   await name.fill('Я')
  390 |   await expect(rename.getByRole('button', { name: 'Сохранить' })).toBeDisabled()
  391 |   await name.fill('Высшая математика')
  392 |   await rename.getByRole('button', { name: 'Сохранить' }).click()
  393 |   await page
  394 |     .getByRole('button', {
  395 |       name: 'Закрыть уведомление «Название пространства изменено»',
  396 |     })
  397 |     .click()
  398 |   await page
  399 |     .getByRole('button', { name: 'Открыть пространство: Высшая математика' })
  400 |     .click()
  401 |   await expect(page).toHaveURL(/\/spaces\/space-0$/)
  402 |   await expect(
  403 |     page.getByRole('heading', { name: 'Высшая математика' })
  404 |   ).toBeVisible()
  405 |   await expect(page.locator('main svg.lucide-percent')).toBeVisible()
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
```
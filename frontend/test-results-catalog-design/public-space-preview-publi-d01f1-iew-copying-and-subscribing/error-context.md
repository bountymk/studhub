# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: public-space-preview.spec.ts >> public space preview paginates API materials and supports file preview, copying and subscribing
- Location: tests\public-space-preview.spec.ts:49:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: 'Высшая математика' }).first().locator('svg.lucide-folder')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('button', { name: 'Высшая математика' }).first().locator('svg.lucide-folder') with timeout 5000ms
  - waiting for getByRole('button', { name: 'Высшая математика' }).first().locator('svg.lucide-folder')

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
  - button "Все" [pressed]
  - button "Математика"
  - 'button "Сортировка: По дате загрузки"':
    - text: "Сортировка:"
    - strong: По дате загрузки
  - text: ФОРМАТ НАЗВАНИЕ МАТЕРИАЛА АВТОР ПРЕДМЕТ / РАЗДЕЛ ПРОСТРАНСТВО
  - button "Дата загрузки" [pressed]
  - button "Объём"
  - button "Добавления"
  - 'button "Предпросмотр материала: Лекция 1.pdf"': PDF
  - button "Лекция 1.pdf"
  - text: — — — Математика
  - button "Высшая математика"
  - text: 01.12.2026 — 0
  - button "Добавить материал в пространство"
  - 'button "Предпросмотр материала: Лекция 2.docx"': DOCX
  - button "Лекция 2.docx"
  - text: — — — Математика
  - button "Высшая математика"
  - text: 01.12.2026 — 0
  - button "Добавить материал в пространство"
  - 'button "Предпросмотр материала: Лекция 3.txt"': TXT
  - button "Лекция 3.txt"
  - text: — — — Математика
  - button "Высшая математика"
  - text: 01.12.2026 — 0
  - button "Добавить материал в пространство"
- 'dialog "Предпросмотр: Высшая математика"':
  - banner:
    - button "Назад"
    - 'heading "Предпросмотр: Высшая математика" [level=2]'
    - button "Закрыть предпросмотр пространства"
  - strong: Высшая математика
  - text: Автор не указан Математика
  - button "Добавить к себе в пространство"
  - heading "Прикреплённые файлы (12)" [level=3]
  - button "Предыдущие файлы" [disabled]
  - list:
    - listitem:
      - button "PDF Лекция 1.pdf Просмотр":
        - text: PDF
        - strong: Лекция 1.pdf
        - text: Просмотр
    - listitem:
      - button "DOCX Лекция 2.docx Просмотр":
        - text: DOCX
        - strong: Лекция 2.docx
        - text: Просмотр
    - listitem:
      - button "TXT Лекция 3.txt Просмотр":
        - text: TXT
        - strong: Лекция 3.txt
        - text: Просмотр
  - button "Следующие файлы"
  - heading "ИИ-Выжимки (2)" [level=3]
  - paragraph: Общая выжимка устарела
  - list:
    - listitem:
      - group: Лекция 1.pdf
      - button "Скопировать себе"
    - listitem:
      - group: Лекция 2.docx
      - button "Скопировать себе"
  - heading "Тесты для тренировки (3)" [level=3]
  - list:
    - listitem:
      - 'link "Тест: Вводная тема (10 вопр.)"':
        - /url: /tests/test-1
      - button "Скопировать тест"
    - listitem:
      - 'link "Тест: Волновые свойства (11 вопр.)"':
        - /url: /tests/test-2
      - button "Скопировать тест"
    - listitem:
      - 'link "Тест: Квантование (12 вопр.)"':
        - /url: /tests/test-3
      - button "Скопировать тест"
  - button "Закрыть"
```

# Test source

```ts
  126 |             materials: {
  127 |               items: files.slice(offset, offset + 10),
  128 |               limit: 10,
  129 |               total: files.length,
  130 |               offset,
  131 |             },
  132 |             summary_status: 'outdated',
  133 |             space_summary: null,
  134 |             summaries: [
  135 |               {
  136 |                 id: 'first-summary',
  137 |                 material_id: 'file-1',
  138 |                 content: 'Подробный конспект семестра',
  139 |               },
  140 |               {
  141 |                 id: 'second-summary',
  142 |                 material_id: 'file-2',
  143 |                 content: 'Краткая выжимка по темам лекций',
  144 |               },
  145 |             ],
  146 |             tests: ['Вводная тема', 'Волновые свойства', 'Квантование'].map(
  147 |               (topic, index) => ({
  148 |                 id: `test-${index + 1}`,
  149 |                 title: `Тест: ${topic}`,
  150 |                 questions_count: 10 + index,
  151 |               })
  152 |             ),
  153 |           },
  154 |         })
  155 |       }
  156 |       case '/api/v1/catalog/materials/file-12/preview':
  157 |         return route.fulfill({
  158 |           headers,
  159 |           contentType: 'text/plain',
  160 |           body: 'Содержимое последней лекции',
  161 |         })
  162 |       case '/api/v1/tests/test-1/copy':
  163 |         expect(request.method()).toBe('POST')
  164 |         expect(request.postDataJSON()).toEqual({ space_id: destination.id })
  165 |         return route.fulfill({ headers, status: 201, json: {} })
  166 |       case '/spaces/my-second-space/materials':
  167 |         expect(request.method()).toBe('POST')
  168 |         expect(request.postDataBuffer()?.toString('utf8')).toContain(
  169 |           'Подробный конспект семестра\n\nКопия сохранена в пространстве /spaces/my-second-space'
  170 |         )
  171 |         if (summaryUploaded) {
  172 |           return route.fulfill({ headers, status: 409, json: {} })
  173 |         }
  174 |         summaryUploaded = true
  175 |         return route.fulfill({ headers, status: 201, json: {} })
  176 |       case '/spaces/public-space/subscription':
  177 |         expect(request.method()).toBe('POST')
  178 |         if (failSubscription) {
  179 |           failSubscription = false
  180 |           return route.fulfill({
  181 |             headers,
  182 |             status: 503,
  183 |             json: { detail: 'Попробуйте ещё раз' },
  184 |           })
  185 |         }
  186 |         subscribed = true
  187 |         return route.fulfill({ headers, status: 201, json: {} })
  188 |       default:
  189 |         return route.fulfill({ headers, json: [] })
  190 |     }
  191 |   })
  192 | 
  193 |   await page.setViewportSize({ width: 1920, height: 1080 })
  194 |   await page.goto('/catalog?space_id=public-space&preview=space')
  195 |   const dialog = page.getByRole('dialog', {
  196 |     name: `Предпросмотр: ${space.title}`,
  197 |   })
  198 |   const add = dialog.getByRole('button', {
  199 |     name: 'Добавить к себе в пространство',
  200 |   })
  201 |   const next = dialog.getByRole('button', { name: 'Следующие файлы' })
  202 |   const previous = dialog.getByRole('button', { name: 'Предыдущие файлы' })
  203 | 
  204 |   await expect(
  205 |     dialog.getByRole('heading', { name: 'Прикреплённые файлы (12)' })
  206 |   ).toBeVisible()
  207 |   await expect(dialog.getByText('Общая выжимка устарела')).toBeVisible()
  208 |   await expect(
  209 |     dialog.getByRole('heading', { name: 'Тесты для тренировки (3)' })
  210 |   ).toBeVisible()
  211 |   await expect(dialog.locator('..')).toHaveCSS(
  212 |     'background-color',
  213 |     'rgba(0, 0, 0, 0.6)'
  214 |   )
  215 |   expect(await dialog.boundingBox()).toEqual(desktopBounds)
  216 |   const subject = '[data-subject="math"]'
  217 |   await expect(page.locator(`main span${subject}`).first()).toBeVisible()
  218 |   const subjectTag = dialog.locator(subject).filter({ hasText: 'Математика' })
  219 |   const spaceIcon = dialog.locator(subject).filter({ has: page.locator('svg') })
  220 |   await expect(spaceIcon.locator('svg.lucide-percent')).toBeVisible()
  221 |   await expect(
  222 |     page
  223 |       .getByRole('button', { name: space.title })
  224 |       .first()
  225 |       .locator('svg.lucide-folder')
> 226 |   ).toBeVisible()
      |     ^ Error: expect(locator).toBeVisible() failed
  227 |   const subjectColors = await subjectTag.evaluate(tagColors)
  228 |   expect(subjectColors).toEqual(
  229 |     await page.locator(`main span${subject}`).first().evaluate(tagColors)
  230 |   )
  231 |   await expect(spaceIcon).toHaveCSS('color', subjectColors.color)
  232 |   await expect(spaceIcon).toHaveCSS(
  233 |     'background-color',
  234 |     subjectColors.backgroundColor
  235 |   )
  236 |   for (const format of ['pdf', 'docx', 'txt']) {
  237 |     const tag = `[data-format="${format}"]`
  238 |     const colorAttributes = (element: Element) => {
  239 |       const { color, backgroundColor } = getComputedStyle(element)
  240 |       return { color, backgroundColor }
  241 |     }
  242 |     expect(await dialog.locator(tag).evaluate(colorAttributes)).toEqual(
  243 |       await page.locator(`main button${tag}`).evaluate(colorAttributes)
  244 |     )
  245 |   }
  246 |   await page.screenshot({
  247 |     path: testInfo.outputPath('public-space-catalog.png'),
  248 |   })
  249 | 
  250 |   await next.click()
  251 |   await next.click()
  252 |   await next.click()
  253 |   await expect(dialog.getByRole('alert')).toContainText(
  254 |     'Не удалось загрузить следующие файлы'
  255 |   )
  256 |   await expect(
  257 |     dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  258 |   ).toBeVisible()
  259 |   await next.click()
  260 |   expect(offsets).toEqual([0, 10, 10])
  261 |   await expect(next).toBeDisabled()
  262 |   await dialog.getByRole('button', { name: /Лекция 12\.txt/ }).click()
  263 |   const material = page.getByRole('dialog', { name: /Предпросмотр материала/ })
  264 |   await expect(material.getByText('Содержимое последней лекции')).toBeVisible()
  265 |   await page.keyboard.press('Escape')
  266 |   await expect(material).toHaveCount(0)
  267 |   await expect(dialog).toBeVisible()
  268 |   await previous.click()
  269 |   await expect(
  270 |     dialog.getByRole('button', { name: /Лекция 7\.txt/ })
  271 |   ).toBeVisible()
  272 | 
  273 |   const copyTestButton = dialog
  274 |     .getByRole('button', { name: 'Скопировать тест' })
  275 |     .first()
  276 |   const picker = dialog.getByRole('group', { name: 'Личные пространства' })
  277 |   const testRow = dialog
  278 |     .getByRole('listitem')
  279 |     .filter({ has: page.getByRole('button', { name: 'Скопировать тест' }) })
  280 |     .first()
  281 |   const rowBefore = await testRow.boundingBox()
  282 |   await copyTestButton.click()
  283 |   await expect(picker).toBeVisible()
  284 |   expect(await testRow.boundingBox()).toEqual(rowBefore)
  285 |   await page.keyboard.press('Escape')
  286 |   await expect(picker).toHaveCount(0)
  287 |   await expect(copyTestButton).toBeFocused()
  288 |   await expect(dialog).toBeVisible()
  289 |   await copyTestButton.click()
  290 |   await picker.getByRole('button', { name: destination.title }).click()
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
```
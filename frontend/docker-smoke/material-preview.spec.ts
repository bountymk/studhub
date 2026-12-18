import { expect, test } from '@playwright/test'

const backend = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:5173/backend'
const userId = '084b2804-5c45-461f-af6d-2dfb6b846247'
const destination = { id: 'target', title: 'Математика', user_id: userId }
const ownSpace = { id: 'saved', title: 'Физика', user_id: userId }
const publicSpace = {
  id: 'other',
  title: 'Чужое пространство',
  user_id: 'author',
}
const txtContent = 'Текст для предпросмотра\f## Примеры\nВторая страница'
const docxContent =
  'ЛЕКЦИЯ 1. ВВЕДЕНИЕ\n\n1. Основные понятия\nТекст из DOCX\n\n    value = 1'
const longSectionTitle = 'Вторая глава PDF '.repeat(20).trim()
const material = {
  id: 'preview-fixture',
  title: 'Материал для предпросмотра.pdf',
  authors: 'Алексей П.',
  file_type: 'pdf',
  file_url: '/materials/preview-fixture/file',
  space_id: 'source',
  subject_id: 'subject',
  user_id: 'author',
  is_public: true,
  created_at: '2026-12-01T10:00:00Z',
  page_count: null,
  additions_count: 0,
}

function twoPagePdf() {
  const stripe = '0 0 0 rg 0 0 306 792 re f'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    `<< /Length ${stripe.length} >>\nstream\n${stripe}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return String(offset).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.join('')}`
  return Buffer.from(
    `${pdf}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  )
}

test('material preview opens from the catalog, renders pages and handles access and space changes', async ({
  page,
}, testInfo) => {
  let available = 200
  let linked = false
  let pdfStructureRequests = 0
  let current = material
  const binary = twoPagePdf()
  await page.addInitScript(
    ({ userId }) => {
      localStorage.setItem(
        'studyhub-auth-session',
        JSON.stringify({
          access_token: 'preview-test-token',
          refresh_token: 'preview-test-refresh',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: {
            id: userId,
            email: 'preview@example.test',
            user_metadata: {},
          },
        })
      )
    },
    { userId }
  )

  await page.route(`${backend}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type, range',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers })
    switch (url.pathname.replace(/^\/backend/, '')) {
      case '/api/v1/materials':
        return route.fulfill({ headers, json: { items: [current], total: 1 } })
      case '/spaces':
        return route.fulfill({ headers, json: [ownSpace, destination] })
      case '/spaces/public':
        return route.fulfill({ headers, json: [publicSpace] })
      case '/materials':
        return route.fulfill({
          headers,
          json:
            linked || url.searchParams.get('space_id') === ownSpace.id
              ? [material]
              : [],
        })
      case '/spaces/target/materials/preview-fixture':
        expect(request.postData()).toBe(null)
        linked = true
        return route.fulfill({ status: 201, headers, json: {} })
      case '/api/v1/catalog/materials/preview-fixture/preview-structure': {
        expect(await request.headerValue('authorization')).toBe(
          'Bearer preview-test-token'
        )
        if (current.file_type === 'pdf' && pdfStructureRequests++ === 0)
          return route.fulfill({ headers, json: { status: 'pending' } })
        const section = {
          pdf: { title: longSectionTitle, page: 2, level: 1 },
          docx: {
            title: 'Основные понятия',
            page: 1,
            level: 2,
            offset: docxContent.indexOf('1. Основные'),
          },
          txt: {
            title: 'Примеры',
            page: 2,
            level: 2,
            offset: txtContent.indexOf('##'),
          },
        }[current.file_type as 'pdf' | 'docx' | 'txt']
        return route.fulfill({
          headers,
          json: {
            status: 'ready',
            page_count: current.file_type === 'docx' ? 1 : 2,
            page_starts:
              current.file_type === 'txt'
                ? [0, txtContent.indexOf('##')]
                : undefined,
            sections: [section],
          },
        })
      }
      case '/api/v1/catalog/materials/preview-fixture/preview':
        expect(await request.headerValue('authorization')).toBe(
          'Bearer preview-test-token'
        )
        if (available !== 200)
          return route.fulfill({ status: available, headers, json: {} })
        if (current.file_type === 'docx') {
          expect(request.headers().range).toBe('bytes=0-0')
          return route.fulfill({ status: 206, headers, body: 'P' })
        }
        return route.fulfill(
          current.file_type === 'pdf'
            ? { headers, contentType: 'application/pdf', body: binary }
            : {
                headers,
                contentType: 'text/plain',
                body: txtContent,
              }
        )
      case '/materials/preview-fixture/preview':
        return route.fulfill({ headers, json: { text: docxContent } })
      case '/materials/preview-fixture/file':
        return route.fulfill({
          headers,
          contentType: 'application/pdf',
          body: binary,
        })
      default:
        return route.fulfill({ headers, json: [] })
    }
  })

  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/catalog')
  const icon = page.getByRole('button', {
    name: `Предпросмотр материала: ${material.title}`,
  })
  const dialog = page.getByRole('dialog')
  await icon.click()
  await expect(dialog).toBeVisible()
  expect(await dialog.boundingBox()).toEqual({
    x: 489,
    y: 79,
    width: 942,
    height: 922,
  })
  await expect(dialog.getByText('PDF', { exact: true })).toHaveCSS(
    'color',
    'rgb(239, 68, 68)'
  )
  const pageNumber = dialog.getByRole('textbox', { name: 'Номер страницы' })
  const canvas = dialog.locator('canvas')
  const renderedPixel = () =>
    canvas.evaluate((element: HTMLCanvasElement) =>
      element.getContext('2d')?.getImageData(10, 10, 1, 1).data.join(',')
    )

  await expect(pageNumber).toHaveValue('1')
  await expect(dialog.getByText('из 2')).toBeVisible()
  await expect(
    dialog.getByRole('button', { name: 'Предыдущая страница' })
  ).toBeDisabled()
  await expect.poll(renderedPixel).toBe('0,0,0,255')
  await expect(dialog.getByText('Готовим оглавление…')).toBeVisible()
  const outline = dialog.getByRole('combobox', { name: 'Перейти к разделу' })
  await outline.selectOption({ label: `${longSectionTitle} · стр. 2` })
  await expect(pageNumber).toHaveValue('2')
  await expect.poll(renderedPixel).toBe('255,255,255,255')
  await page.screenshot({ path: testInfo.outputPath('preview-pdf.png') })
  await pageNumber.fill('1')
  await pageNumber.press('Enter')
  await expect(pageNumber).toHaveValue('1')
  await expect.poll(renderedPixel).toBe('0,0,0,255')
  const width = await canvas.evaluate(
    (element) => element.getBoundingClientRect().width
  )
  await dialog.getByRole('button', { name: 'Увеличить масштаб' }).click()
  await expect(dialog.getByRole('combobox', { name: 'Масштаб' })).toHaveValue(
    '125'
  )
  await expect
    .poll(async () =>
      canvas.evaluate((element) => element.getBoundingClientRect().width)
    )
    .toBeGreaterThan(width)

  const add = dialog.getByRole('button', { name: 'Добавить в пространство' })
  const menu = dialog.getByRole('group', { name: 'Личные пространства' })
  const close = dialog.getByRole('button', {
    name: 'Закрыть предпросмотр материала',
  })
  await expect(menu).toBeHidden()
  await add.click()
  await expect(menu).toBeVisible()
  const buttonBox = await add.boundingBox()
  expect(await menu.boundingBox()).toMatchObject({
    width: 277,
    y: (buttonBox?.y ?? 0) + (buttonBox?.height ?? 0) + 6,
  })
  await expect(
    menu.getByRole('button', { name: /^Физика/ }).getByLabel('Добавлено')
  ).toBeVisible()
  await expect(menu.getByText(publicSpace.title)).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('preview-spaces.png') })
  const space = menu.getByRole('button', { name: /^Математика/ })
  await expect(space).not.toHaveAttribute('aria-disabled', 'true')
  await space.click()
  await expect(space.getByLabel('Добавлено')).toBeVisible()
  await expect(
    page.getByText('Материал успешно добавлен в пространство «Математика»', {
      exact: true,
    })
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(add).toHaveAttribute('aria-expanded', 'false')
  await expect(dialog).toBeVisible()

  const scale = dialog.getByRole('combobox', { name: 'Масштаб' })
  const reduce = dialog.getByRole('button', { name: 'Уменьшить масштаб' })
  const enlarge = dialog.getByRole('button', { name: 'Увеличить масштаб' })
  const viewer = dialog.getByLabel('Область просмотра PDF')
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport)
    const dialogBox = (await dialog.boundingBox())!
    const closeBox = (await close.boundingBox())!
    expect(closeBox.x + closeBox.width).toBeLessThan(
      dialogBox.x + dialogBox.width
    )
    expect(await dialog.evaluate((element) => element.scrollWidth)).toBe(
      await dialog.evaluate((element) => element.clientWidth)
    )
    await scale.selectOption('100')
    const viewerBox = (await viewer.boundingBox())!
    const baseWidth = Math.min(
      620,
      viewerBox.width,
      (viewerBox.height * 612) / 792
    )
    const canvasWidth = () =>
      canvas.evaluate((element) => element.getBoundingClientRect().width)
    await expect
      .poll(async () => Math.abs((await canvasWidth()) - baseWidth))
      .toBeLessThan(1)
    await expect
      .poll(() =>
        viewer.evaluate((element) => element.scrollWidth <= element.clientWidth)
      )
      .toBe(true)
    await scale.selectOption('200')
    await expect(enlarge).toBeDisabled()
    await expect
      .poll(async () => Math.abs((await canvasWidth()) - baseWidth * 2))
      .toBeLessThan(1)
    await expect
      .poll(() =>
        viewer.evaluate(
          (element) => element.scrollHeight > element.clientHeight
        )
      )
      .toBe(true)
    await close.click({ trial: true })
    await reduce.click()
    await expect(scale).toHaveValue('150')
    await scale.selectOption('50')
    await expect(reduce).toBeDisabled()
    await enlarge.click()
    await expect(scale).toHaveValue('75')
  }
  await page.setViewportSize({ width: 1920, height: 1080 })

  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Скачать' }).click()
  expect((await download).suggestedFilename()).toBe(material.title)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(icon).toBeFocused()

  for (const status of [403, 404]) {
    available = status
    await page
      .getByRole('button', { name: material.title, exact: true })
      .click()
    await expect(dialog.getByRole('alert')).toHaveText(
      `Нет доступа к материалу (${status})`
    )
    await expect(dialog.getByRole('button', { name: 'Скачать' })).toHaveCount(0)
    if (status === 403)
      await page.screenshot({
        path: testInfo.outputPath('preview-forbidden.png'),
      })
    await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click()
  }

  available = 200
  for (const [fileType, text] of [
    ['txt', 'Текст для предпросмотра'],
    ['docx', 'Текст из DOCX'],
  ]) {
    current = {
      ...material,
      file_type: fileType,
      title: `Материал.${fileType}`,
    }
    await page.reload()
    await page.getByRole('button', { name: current.title, exact: true }).click()
    const content = dialog.getByLabel('Текст материала')
    await expect(content).toBeVisible()
    await expect(content).toContainText(text)
    if (fileType === 'docx') {
      await expect(dialog.getByText(/1 из 1/)).toBeVisible()
    } else {
      await expect(pageNumber).toHaveValue('1')
      await expect(dialog.getByText('из 2')).toBeVisible()
    }
    await expect(content).toHaveCSS('font-family', /Consolas/)
    await expect(content).toHaveCSS('background-color', 'rgb(18, 18, 22)')
    await expect(content).toHaveCSS('color', 'rgb(156, 163, 175)')
    await expect(content).toHaveCSS('font-size', '12px')
    await expect(content).toHaveCSS('line-height', '22px')
    if (fileType === 'docx') {
      await expect(dialog.getByText('DOCX', { exact: true })).toHaveCSS(
        'color',
        'rgb(96, 165, 250)'
      )
      await expect(content.getByText('ЛЕКЦИЯ 1. ВВЕДЕНИЕ')).toHaveCSS(
        'color',
        'rgb(255, 255, 255)'
      )
      await expect(content.getByText('1. Основные понятия')).toHaveCSS(
        'color',
        'rgb(209, 213, 219)'
      )
      await expect(content.locator('code')).toHaveCSS(
        'color',
        'rgb(96, 165, 250)'
      )
    }
    await outline.selectOption('0')
    await expect(content.locator('mark')).toContainText(
      fileType === 'docx' ? 'Основные понятия' : 'Примеры'
    )
    if (fileType === 'txt') await expect(pageNumber).toHaveValue('2')
    await page.screenshot({
      path: testInfo.outputPath(`preview-${fileType}.png`),
    })
    await dialog.getByRole('button', { name: 'Увеличить шрифт' }).click()
    await expect(content).toHaveCSS('font-size', '15px')
    await dialog.getByRole('button', { name: 'Уменьшить шрифт' }).click()
    await expect(content).toHaveCSS('font-size', '12px')
    await page.keyboard.press('Escape')
  }

  await page.setViewportSize({ width: 1704, height: 824 })
  await page.getByRole('button', { name: current.title, exact: true }).click()
  await expect(dialog.getByLabel('Текст материала')).toBeVisible()
  const compact = await dialog.boundingBox()
  expect(compact).not.toBeNull()
  expect(compact!.width).toBeCloseTo(942, 0)
  expect(compact!.height).toBeCloseTo((824 * 922) / 1080, 0)
  expect(compact!.x).toBeCloseTo((1704 - compact!.width) / 2, 0)
  expect(compact!.y).toBeCloseTo((824 - compact!.height) / 2, 0)
  await page.screenshot({ path: testInfo.outputPath('preview-compact.png') })
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: current.title, exact: true }).click()
  await expect(dialog.getByLabel('Текст материала')).toBeVisible()
  await add.click()
  await expect(menu.getByRole('button', { name: /^Физика/ })).toBeVisible()
  const mobileDialog = await dialog.boundingBox()
  const mobileMenu = await menu.boundingBox()
  expect(mobileDialog?.x).toBeGreaterThan(0)
  expect((mobileMenu?.x ?? 0) + (mobileMenu?.width ?? 0)).toBeLessThan(390)
  await page.screenshot({ path: testInfo.outputPath('preview-mobile.png') })
})


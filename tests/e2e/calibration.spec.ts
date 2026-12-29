import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { replayCamera, setReplaySeal } from './replay'
import { isCalibrationReport } from '../../app/domain/calibration-review'
import { CALIBRATION_JUTSUS, summarizeCalibration } from '../../app/domain/calibration'
import { SEAL_IDS } from '../../app/domain/types'
import { JUTSUS } from '../../supabase/seed/catalog'

test('calibration replays all fifteen trials through the real model without granting mastery', async ({
  page,
  backend,
}) => {
  test.setTimeout(180000)
  await backend.signIn()
  await replayCamera(page)
  await page.setViewportSize({ width: 375, height: 840 })
  await page.goto('/')
  await page.getByRole('link', { name: '识别校准' }).click()
  await expect(page.getByRole('link', { name: '汇总多份报告' })).toHaveAttribute(
    'href',
    '/calibration-report',
  )
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  expect(await fits()).toBe(true)
  await page.screenshot({ path: 'docs/validation/calibration-setup-375.png', fullPage: true })
  const camera = page.getByRole('button', { name: '开启摄像头' })
  await expect(camera).toBeDisabled()
  await page.getByRole('combobox').selectOption('03')
  await page.getByLabel('手机').check()
  await page.getByLabel('偏暗').check()
  await camera.click()
  const start = page.getByRole('button', { name: '开始本项' })
  await expect(start).toBeEnabled({ timeout: 30000 })
  expect(await fits()).toBe(true)
  await page.screenshot({ path: 'docs/validation/calibration-camera-375.png', fullPage: true })
  await start.click()
  await page.getByRole('button', { name: '暂停' }).click()
  await expect(page.getByText(/本项已中断/)).toBeVisible()
  await page.getByRole('button', { name: '继续校准' }).click()
  for (const [index, id] of SEAL_IDS.entries()) {
    await expect(page.locator('.session-label')).toHaveText(`第 ${index + 1} / 15 项`)
    await setReplaySeal(page, id)
    await start.click()
  }
  for (const id of CALIBRATION_JUTSUS) {
    const sequence = JUTSUS.find((entry) => entry.id === id)!.sequence
    await expect(start).toBeVisible()
    await setReplaySeal(page, sequence[0]!)
    await start.click()
    for (let i = 1; i < sequence.length; i++) {
      await expect(page.locator('.guide .eyebrow')).toContainText(`${i + 1} / ${sequence.length}`)
      await setReplaySeal(page, sequence[i]!)
    }
  }
  await expect(page.getByRole('heading', { name: '本轮报告' })).toBeVisible()
  const track = () =>
    page.evaluate(
      () => (window as unknown as { __replayTrack: MediaStreamTrack }).__replayTrack.readyState,
    )
  expect(await track()).toBe('ended')
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 840 })
    expect(await fits()).toBe(true)
    await page.screenshot({
      path: `docs/validation/calibration-report-${width}.png`,
      fullPage: true,
    })
  }
  async function exported() {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出统计 JSON' }).click()
    return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as unknown
  }
  const result = await exported()
  if (!isCalibrationReport(result)) throw Error('Invalid report')
  expect(result).toEqual(await exported())
  expect(Object.keys(result).sort()).toEqual([
    'device',
    'jutsus',
    'lighting',
    'player',
    'runId',
    'seals',
    'version',
  ])
  expect(result).toMatchObject({ device: 'phone', lighting: 'dim', player: '03' })
  expect(summarizeCalibration(result)).toMatchObject({
    sealSuccessRate: 1,
    completionRate: 1,
    confusionRate: 0,
  })
  expect(summarizeCalibration(result).fps).toBeGreaterThan(0)
  expect(backend.requests).toEqual([])
  expect((await backend.state()).mastery).toEqual({})
})

test('leaving calibration releases a running camera and never exports a partial round', async ({
  page,
}) => {
  await replayCamera(page)
  await page.goto('/calibration')
  await page.getByLabel('电脑').check()
  await page.getByLabel('明亮').check()
  await page.getByRole('button', { name: '开启摄像头' }).click()
  await page.getByRole('button', { name: '开始本项' }).click({ timeout: 30000 })
  await expect(page.getByRole('button', { name: '导出统计 JSON' })).toHaveCount(0)
  await page.getByRole('link', { name: '汇总多份报告' }).click()
  await expect(page).toHaveURL(/calibration-report$/)
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __replayTrack: MediaStreamTrack }).__replayTrack.readyState,
      ),
    )
    .toBe('ended')
})

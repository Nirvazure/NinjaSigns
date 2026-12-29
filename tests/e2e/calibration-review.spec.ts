import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import { CALIBRATION_JUTSUS } from '../../app/domain/calibration'
import { SEAL_IDS } from '../../app/domain/types'

test('review imports only complete reports locally, skips duplicates and exports aggregate data', async ({
  page,
  backend,
}) => {
  const run = {
    version: 1,
    player: '01',
    runId: crypto.randomUUID(),
    device: 'desktop',
    lighting: 'bright',
    seals: SEAL_IDS.map((id) => ({ id, detected: id, frames: 10, durationMs: 1000 })),
    jutsus: CALIBRATION_JUTSUS.map((id) => ({ id, completed: true, frames: 50, durationMs: 5000 })),
  }
  function file(data: unknown) {
    return {
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    }
  }
  const leaks: string[] = []
  page.on('request', (req) => {
    if ((req.postData() ?? '').includes(run.runId) || req.url().includes(run.runId))
      leaks.push(req.method())
  })
  await page.setViewportSize({ width: 375, height: 840 })
  await page.goto('/calibration-report')
  const input = page.getByLabel('选择单轮报告')
  await input.setInputFiles([file(run), file(run), file({ version: 1 })])
  await expect(
    page.getByText('新增 1 轮，跳过 1 份重复报告，忽略 1 份无效或不完整的报告'),
  ).toBeVisible()
  await expect(page.getByText(/再测 2 位玩家/)).toBeVisible()
  await input.setInputFiles([
    file({ ...run, runId: crypto.randomUUID(), player: '02', device: 'phone' }),
    file({ ...run, runId: crypto.randomUUID(), player: '03', lighting: 'dim' }),
  ])
  await expect(page.getByText(/已覆盖至少 3 位玩家/)).toBeVisible()
  await expect(page.getByRole('table', { name: '单印识别结果' }).locator('tbody tr')).toHaveCount(
    12,
  )
  await expect(page.getByRole('table', { name: '忍术完成率' }).locator('tbody tr')).toHaveCount(3)
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 840 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出汇总' }).click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(JSON.parse(text)).toMatchObject({
    players: 3,
    runs: 3,
    missing: [],
    metrics: { sealSuccessRate: 1, fps: 10 },
  })
  expect(text).not.toContain(run.runId)
  expect(text).not.toContain('"player"')
  expect(leaks).toEqual([])
  expect(backend.requests).toEqual([])
  await page.getByRole('button', { name: '清空本页' }).click()
  await expect(page.getByRole('table')).toHaveCount(0)
})

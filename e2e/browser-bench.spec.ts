// Run with `bun run bench:browser`. See bench-page.ts for what is measured.
import { expect, test } from '@playwright/test'

const RUNS = 5
const FRAMES = 60
const CASES = [
  { mode: 'drag', count: 200, libs: ['pointrix', 'interact.js', 'dnd-kit'] },
  { mode: 'sort', count: 100, libs: ['pointrix', 'SortableJS', 'dnd-kit'] },
  { mode: 'sort', count: 1000, libs: ['pointrix', 'SortableJS', 'dnd-kit'] },
]
const median = (n: number[]) => n.sort((a, b) => a - b)[n.length >> 1]
const rows: string[] = []

for (const { mode, count, libs } of CASES) {
  for (const lib of libs) {
    test(`${mode} ${count} ${lib}`, async ({ browser }) => {
      const setup: number[] = []
      const script: number[] = []
      const total: number[] = []
      for (let i = 0; i < RUNS; i++) {
        // A fresh page each time: compiled code and caches start equal.
        const page = await browser.newPage()
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
        const read = async () => {
          const { metrics } = await cdp.send('Performance.getMetrics')
          const get = (name: string) => metrics.find((m) => m.name === name)!.value * 1000
          return { script: get('ScriptDuration'), total: get('TaskDuration') }
        }
        await page.goto(`/e2e/bench-page.html?lib=${lib}&mode=${mode}&count=${count}`)
        await page.waitForFunction(() => (window as any).benchReady)
        const start = await page.evaluate(() => (window as any).bench.grab())
        const run = async (idle: boolean) => {
          const a = await read()
          await page.evaluate(([from, n, still]) => (window as any).bench.move(from, n, still), [
            start,
            FRAMES,
            idle,
          ] as const)
          const b = await read()
          return { script: (b.script - a.script) / FRAMES, total: (b.total - a.total) / FRAMES }
        }
        const idle = await run(true)
        const busy = await run(false)
        const end = await page.evaluate((s) => (window as any).bench.drop(s), start)
        // A library that did nothing would look very fast.
        if (mode === 'drag') expect(end.travelled).toBeGreaterThan(350)
        else expect(end.place).toBeGreaterThan(10)
        setup.push(await page.evaluate(() => (window as any).bench.setup))
        script.push(busy.script - idle.script)
        total.push(busy.total - idle.total)
        await page.close()
      }
      const cell = (n: number[]) => median(n).toFixed(2).padStart(10)
      rows.push(`${mode} ${String(count).padEnd(7)}${lib.padEnd(12)}${cell(setup)}${cell(script)}${cell(total)}`)
    })
  }
}

test('report', () => {
  console.log(
    [
      '',
      'Milliseconds of main thread per frame, 4 pointer events each',
      'case        library          setup    script     total',
      ...rows,
      '',
    ].join('\n'),
  )
})

import { describe, expect, it, vi } from 'vitest'
import type { Product } from '../data/survey-domain'
import { getPanelistSampleOrder } from './blind-study'
import { launchSurveyBatch } from './launch-survey-batch'
import {
  balance,
  batchSamples,
  blockSize,
  designRow,
  makeDesign,
  orderedTasks,
  triangleSamples,
  williamsRow,
  withTriangleDesign,
} from './serving-order'

const ids = ['one', 'two', 'three', 'four', 'five', 'six']
const products: Product[] = ['A', 'B', 'C', 'D'].map((id) => ({
  id,
  name: id,
  category: 'Bread',
  status: 'draft',
  createdDate: '',
  assignedPanelistIds: ids,
}))
const design = makeDesign('set', 4, ids, 'williams')
const samples = batchSamples(products, design)
const set = products.map((p, i) => ({ ...p, samples: samples[i] }))
const triangle: Product = {
  ...products[0],
  isMultiSample: true,
  blinded: true,
  samples: ['142', '263', '893'].map((code, i) => ({ id: code, code, label: i === 1 ? 'B' : 'A' })),
}

describe('Williams presentation order', () => {
  it('matches StatPages orientation and mirrors odd designs', () => {
    expect(williamsRow(4, 0)).toEqual([0, 1, 3, 2])
    expect(williamsRow(4, 3)).toEqual([3, 0, 2, 1])
    expect(williamsRow(7, 0)).toEqual([0, 1, 6, 2, 5, 3, 4])
    expect(williamsRow(7, 7)).toEqual([4, 3, 5, 2, 6, 1, 0])
    expect(() => blockSize(1)).toThrow()
    expect(() => williamsRow(3, -1)).toThrow()
  })

  for (let n = 2; n <= 26; n++)
    it('balances every position and ordered pair for ' + n + ' samples', () => {
      const size = n % 2 ? 2 * n : n
      const rows = Array.from({ length: size }, (_, i) => williamsRow(n, i))
      const expected = Array.from({ length: n }, (_, i) => i)
      for (const row of rows) expect([...row].sort((a, b) => a - b)).toEqual(expected)
      expect(new Set(rows.map((row) => row.join(','))).size).toBe(size)
      expect(williamsRow(n, size)).toEqual(rows[0])
      const count = String(size / n)
      expect(balance(rows, n)).toEqual({ balanced: true, position: count, carryover: count })
    })

  it('reports partial blocks without pretending they are balanced', () => {
    const stats = balance(
      Array.from({ length: 36 }, (_, i) => williamsRow(7, i)),
      7,
    )
    expect(stats).toEqual({ balanced: false, position: '5–6', carryover: '4–6' })
    expect(balance([], 3).balanced).toBe(false)
  })

  it('reserves the original rows after a withdrawal and keeps later claims stable', () => {
    const reordered = [...set].reverse().map((p) => ({ ...p, assignedPanelistIds: ['four', 'two'] }))
    const task = orderedTasks(reordered, 'two', new Set(['B']))
    expect(task.ordered.map((p) => p.id)).toEqual(['B', 'C', 'A', 'D'])
    expect(task.positions.get('C')).toEqual({ position: 2, codes: ['B', 'C', 'A', 'D'] })
    expect(task.positions.get('A')?.blocked).toContain('C first')
    expect(task.positions.get('B')?.blocked).toContain('C first')
    expect(designRow(design, 'new')).toEqual(designRow(JSON.parse(JSON.stringify(design)), 'new'))
  })

  it('isolates separate sets and blocks partial or inconsistent activation', () => {
    const other = { ...products[0], id: 'standalone' }
    const tasks = orderedTasks([set[0], other, set[1]], 'two', new Set())
    expect(tasks.positions.get('A')?.blocked).toContain('incomplete')
    expect(tasks.positions.has(other.id)).toBe(false)
    const wrong = { ...set[1], sourceSampleId: 'changed' }
    expect(
      orderedTasks([set[0], wrong, ...set.slice(2)], 'two', new Set()).positions.get('A')?.blocked,
    ).toBeTruthy()
  })

  it('preserves legacy triangle orders, and uses serving codes rather than formula labels', () => {
    expect(triangleSamples(triangle, 'one')).toEqual(getPanelistSampleOrder('A', 'one', triangle.samples!))
    expect(triangleSamples({ ...triangle, blinded: false }, 'one')).toEqual(triangle.samples)
    const plan = makeDesign('A', 3, ids, 'williams')
    const p = { ...triangle, samples: withTriangleDesign(triangle, plan) }
    expect(triangleSamples(p, 'four').map((s) => s.code)).toEqual(['893', '263', '142'])
    expect(triangleSamples({ ...p, samples: [] }, 'one')).toEqual([])
    expect(triangleSamples(products[0], 'one')).toEqual([])
    expect(
      batchSamples(
        products.map((p, i) => ({ ...p, blinded: true, blindCode: String(100 + i) })),
        design,
      )[0][0].label,
    ).toBe('100')
    expect(() => batchSamples([products[0], ...products.slice(0, 3)], design)).toThrow()
  })

  it('saves identical assignments and distinct treatment indices before activating a set', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    const activateSet = vi.fn().mockResolvedValue(undefined)
    await launchSurveyBatch({
      products,
      design,
      activateSet,
      sections: ['comments'],
      panelistIds: ids,
      sentIds: new Set(),
      assign: vi.fn(),
      onActivated: vi.fn(),
      update,
    })
    expect(update.mock.calls.slice(0, 4).map(([, patch]) => patch.samples)).toEqual(samples)
    expect(update).toHaveBeenCalledTimes(4)
    expect(activateSet).toHaveBeenCalledWith(['A', 'B', 'C', 'D'], 'set')
  })

  it('keeps fixed and random orders stable without changing sample identities', () => {
    for (const method of ['fixed', 'random'] as const) {
      const plan = makeDesign('sample', 4, ids, method)
      const row = designRow(plan, 'two')
      expect(row).toEqual(designRow(plan, 'two'))
      if (method === 'fixed') expect(row).toEqual([0, 1, 2, 3])
      expect([...row].sort()).toEqual([0, 1, 2, 3])
    }
  })
})

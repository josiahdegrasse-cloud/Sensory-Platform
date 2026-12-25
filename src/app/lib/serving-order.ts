import type { Product } from '../data/survey-domain'
import { getPanelistSampleOrder, hashString } from './blind-study'

export type OrderMethod = 'williams' | 'fixed' | 'random'
export type ServingDesign = {
  version: 1
  method: OrderMethod
  group: string
  size: number
  index: number
  seats: string[]
}

export function blockSize(n: number) {
  if (!Number.isSafeInteger(n) || n < 2) throw new Error('Choose at least two samples.')
  return n % 2 ? 2 * n : n
}

// Williams (1949). Alternate low and high offsets, rotate, and for odd
// treatment counts append the mirror of each row in the same row order.
export function williamsRow(n: number, seat: number) {
  const block = blockSize(n)
  if (!Number.isSafeInteger(seat) || seat < 0) throw new Error('Invalid panelist position.')
  const row = Array.from({ length: n }, (_, i) => ((seat % n) + (i % 2 ? (i + 1) / 2 : n - i / 2)) % n)
  return seat % block >= n ? row.reverse() : row
}

export const designOf = (p?: Product | null) => p?.samples?.[0]?.design
export const servingCode = (p: Product) =>
  (p.blinded ? p.blindCode : p.sourceSampleId || p.name)?.trim() || ''

// Stable lookup only. These fingerprints are not an authorization mechanism.
// Keep assignment/eligibility in the existing server-managed assignment list.
function seatKey(group: string, id: string) {
  return hashString(group + '/' + id).toString(36) + '-' + hashString(id + '/' + group).toString(36)
}

export function makeDesign(group: string, size: number, ids: string[], method: OrderMethod): ServingDesign {
  blockSize(size)
  const keys = [...new Set(ids)].map((id) => seatKey(group, id))
  if (new Set(keys).size !== keys.length) throw new Error('Unable to allocate distinct panel positions.')
  return { version: 1, group, size, index: 0, method, seats: keys }
}

export function designRow(design: ServingDesign, userId: string) {
  const { group, size, method, seats } = design
  const key = seatKey(group, userId)
  const seat = seats.indexOf(key)
  // Box claims can add eligible accounts after launch. Give them a stable
  // row without shifting the prepared roster, then measure actual balance.
  if (method === 'williams') return williamsRow(size, seat < 0 ? hashString(key) : seat)
  const indices = Array.from({ length: size }, (_, i) => i)
  if (method === 'fixed') return indices
  // Stable Fisher-Yates permutation for the optional independent-random mode.
  for (let i = size - 1; i > 0; i--) {
    const j = hashString(i + '/' + key) % (i + 1)
    const swap = indices[i]
    indices[i] = indices[j]
    indices[j] = swap
  }
  return indices
}

export function triangleSamples(product: Product, userId: string) {
  const samples = product.samples ?? []
  if (!product.isMultiSample || samples.length !== 3 || new Set(samples.map((s) => s.code)).size !== 3)
    return []
  const design = designOf(product)
  if (!design) return product.blinded ? getPanelistSampleOrder(product.id, userId, samples) : samples
  if (design.size !== samples.length || design.group !== product.id) return []
  return designRow(design, userId).map((i) => samples[i])
}

export function withTriangleDesign(product: Product, design: ServingDesign) {
  return product.samples?.map((sample, index) => (index ? sample : { ...sample, design }))
}

export function batchSamples(products: Product[], design: ServingDesign) {
  const codes = products.map(servingCode)
  if (
    products.length !== design.size ||
    products.some((p) => p.isMultiSample || p.isCalibration) ||
    codes.includes('') ||
    new Set(codes).size !== products.length
  ) {
    throw new Error(
      'Each survey needs a distinct sample identifier. Keep triangle tests and calibration separate.',
    )
  }
  return products.map((p, index) => [
    {
      id: p.id,
      code: codes[index],
      label: codes[index],
      design: { ...design, index },
    },
  ])
}

export type TaskPosition = { position: number; codes: string[]; blocked?: string }

// Resolve the full row before filtering completed tasks. A partial launch or
// revoked assignment must never silently shorten or reshuffle a tasting.
export function orderedTasks(products: Product[], userId: string, completed: Set<string>) {
  const positions = new Map<string, TaskPosition>()
  const groups = new Map<string, Product[]>()
  const tasks: Product[] = []
  for (const p of products) {
    const design = designOf(p)
    if (!design || p.isMultiSample) {
      tasks.push(p)
      continue
    }
    if (!groups.has(design.group)) {
      groups.set(design.group, [])
      tasks.push(p)
    }
    groups.get(design.group)!.push(p)
  }
  const ordered = tasks.flatMap((p) => {
    const d = designOf(p)
    if (!d || p.isMultiSample) return [p]
    const group = groups.get(d.group)!.sort((a, b) => designOf(a)!.index - designOf(b)!.index)
    const complete =
      group.length === d.size &&
      d.size >= 2 &&
      group.every((item, i) => {
        const other = designOf(item)!
        return (
          other.index === i &&
          other.size === d.size &&
          other.method === d.method &&
          other.seats.join(',') === d.seats.join(',') &&
          item.samples?.[0].code === servingCode(item)
        )
      })
    if (!complete) {
      for (const item of group)
        positions.set(item.id, {
          position: 0,
          codes: [],
          blocked: 'The tasting set is incomplete. Check with the study team before tasting.',
        })
      return group
    }
    const row = designRow(d, userId).map((i) => group[i])
    const codes = row.map(servingCode)
    const next = row.findIndex((item) => !completed.has(item.id))
    row.forEach((item, i) => {
      positions.set(item.id, {
        position: i + 1,
        codes,
        blocked: next >= 0 && next !== i ? 'Complete sample ' + codes[next] + ' first.' : undefined,
      })
    })
    return row
  })
  return { ordered, positions }
}

export function balance(rows: number[][], n: number) {
  const positions = Array(n * n).fill(0) as number[]
  const pairs = Array(n * n).fill(0) as number[]
  for (const row of rows)
    row.forEach((value, i) => {
      positions[i * n + value]++
      if (i) pairs[row[i - 1] * n + value]++
    })
  function range(counts: number[]) {
    const lo = counts.reduce((a, b) => Math.min(a, b))
    const hi = counts.reduce((a, b) => Math.max(a, b))
    return lo === hi ? String(lo) : lo + '–' + hi
  }
  const position = range(positions)
  const carryover = range(pairs.filter((_, i) => i % (n + 1) !== 0))
  return {
    position,
    carryover,
    balanced: rows.length > 0 && !position.includes('–') && !carryover.includes('–'),
  }
}

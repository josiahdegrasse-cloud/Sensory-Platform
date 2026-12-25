import { balance, blockSize, designRow, type ServingDesign, type OrderMethod } from '../lib/serving-order'
import { downloadPanelistDirectoryCsv, panelistDirectoryCsvCell } from '../lib/panelist-directory-export'

type Props = {
  design: ServingDesign
  codes: string[]
  ids: string[]
  panelists: { id: string; panelistId?: string | null; name: string }[]
  onChange?: (method: OrderMethod) => void
  completed?: Set<string>
  triangle?: boolean
}

export function ServingPlan({ design, codes, ids, panelists, onChange, completed, triangle }: Props) {
  const n = design.size
  const people = new Map(panelists.map((p) => [p.id, p.panelistId || p.name]))
  const rows = ids.map((id) => designRow(design, id))
  const block = blockSize(n)
  const stats = balance(rows, n)
  const finished = rows.filter((_, i) => completed?.has(ids[i]))
  const actual = balance(finished, n)
  const records = rows.map((row, i) => [people.get(ids[i]) || 'Unlisted', ...row.map((j) => codes[j])])
  const invalid = codes.length !== n || codes.some((code) => !code) || new Set(codes).size !== n
  const download = () => {
    const headings = ['Panelist', ...codes.map((_, i) => 'Serving ' + (i + 1))]
    const csv = [headings, ...records].map((row) => row.map(panelistDirectoryCsvCell).join(',')).join('\r\n')
    downloadPanelistDirectoryCsv(csv, 'serving-order-' + design.method + '.csv')
  }
  return (
    <section className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
      <label className="block font-semibold text-slate-950">
        Sample presentation order
        <select
          className="mt-2 block w-full rounded-md border border-slate-300 bg-white p-2 font-normal"
          value={design.method}
          disabled={!onChange}
          onChange={(e) => onChange?.(e.target.value as OrderMethod)}
        >
          <option value="williams">Williams Latin square</option>
          <option value="fixed">Fixed order</option>
          <option value="random">Randomized per panelist</option>
        </select>
      </label>
      {triangle && <p>Order applies to the three coded servings. The duplicated product stays the same.</p>}
      {invalid ? (
        <p role="alert">Check the sample list. Every serving needs a unique code or name.</p>
      ) : (
        <>
          <p>
            {n} samples · {ids.length} panelists
            {design.method === 'williams' && <> · {block} per complete block</>}
          </p>
          {design.method === 'williams' && ids.length % block !== 0 && (
            <p className="text-amber-900">
              {Math.floor(ids.length / block)} full blocks by headcount, {ids.length % block} additional
              panelists. The next full block ends at {Math.ceil(ids.length / block) * block}.
            </p>
          )}
          {ids.length > 0 && (
            <>
              <div className="rounded-md border border-slate-200 bg-white p-3 text-xs leading-5">
                <strong>{stats.balanced ? 'Balanced assignments' : 'Uneven assignments'}</strong>
                <p>
                  Each sample appears {stats.position} times per position. Each ordered pair occurs{' '}
                  {stats.carryover} times.
                </p>
                {completed && (
                  <p>
                    {finished.length} complete sets
                    {finished.length > 0 &&
                      ' · Per position ' + actual.position + ' · Per ordered pair ' + actual.carryover}
                  </p>
                )}
              </div>
              <details>
                <summary className="cursor-pointer font-medium">Preview serving orders</summary>
                <ol className="my-2 max-h-60 divide-y overflow-auto">
                  {records.map(([person, ...codes], i) => (
                    <li className="break-words py-2" key={ids[i]}>
                      <strong>{person}</strong> · <span className="font-mono">{codes.join(' → ')}</span>
                    </li>
                  ))}
                </ol>
              </details>
              <button type="button" className="font-semibold text-blue-800 underline" onClick={download}>
                Download preparation sheet (CSV)
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}

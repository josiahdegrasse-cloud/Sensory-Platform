// Isolated UI regression. Real React routes and forms with an in-memory panel.
// No network accounts, surveys, kit claims or email.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import console from 'node:console'
import { createServer } from 'vite'
import { chromium, expect } from '@playwright/test'

const pageModule = `
import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter,Routes,Route} from 'react-router'
import {QueryClientProvider} from '@tanstack/react-query'
import {queryClient} from '/src/app/lib/query-client'
import {makeDesign, batchSamples, withTriangleDesign} from '/src/app/lib/serving-order'
import {ServingPlan} from '/src/app/components/serving-plan'
import {PanelistDashboard} from '/src/app/components/panelist-dashboard'
import {QuestionnaireDescription} from '/src/app/components/questionnaire-description'
import {QuestionnaireForm} from '/src/app/components/questionnaire-form'
import {MultiSampleDescription} from '/src/app/components/multi-sample-description'
import {MultiSampleQuestionnaire} from '/src/app/components/multi-sample-questionnaire'
import '/src/styles/index.css'
const ids=['a','b','c','d','e','f']
const defaults={category:'Test',name:'Hidden control',status:'active',assignedPanelistIds:ids,blinded:true,surveySections:['hedonic']}
const singles=['101','202','303','404'].map(id=>({...defaults,id,blindCode:id}))
const plan=makeDesign('set',4,ids.slice(0,4),'williams')
const samples=batchSamples(singles,plan)
const t={...defaults,id:'t',isMultiSample:true,samples:['111','222','333'].map((code,i)=>({id:code,code,label:i===2?'B':'A'}))}
t.samples=withTriangleDesign(t,makeDesign('t',3,ids,'williams'))
window.items=[...singles.map((p,i)=>({...p,samples:samples[i]})).reverse(),t]
window.saved=JSON.parse(sessionStorage.getItem('answers')||'[]')
const path=location.search.slice(1)||'/panelist'
createRoot(document.getElementById('panel')).render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/plan" element={<ServingPlan design={plan} codes={singles.map(p=>p.id)} ids={ids.slice(0,4)} panelists={ids.map(id=>({name:id,id}))}/>}/>
  <Route path="/panelist" element={<PanelistDashboard/>}/>
  <Route path="/questionnaire-info/:productId" element={<QuestionnaireDescription/>}/>
  <Route path="/questionnaire/:productId" element={<QuestionnaireForm/>}/>
  <Route path="/multi-sample-info/:productId" element={<MultiSampleDescription/>}/>
  <Route path="/multi-sample/:productId" element={<MultiSampleQuestionnaire/>}/>
</Routes></MemoryRouter></QueryClientProvider>)
`
const server = await createServer({
  server: { host: '127.0.0.1', port: 5289, strictPort: true },
  plugins: [
    {
      name: 'serving-order-test',
      enforce: 'pre',
      configureServer(vite) {
        vite.middlewares.use('/test-order.html', async (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end(
            await vite.transformIndexHtml(
              '/test-order.html',
              '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="panel"></div><script type="module" src="/order-test.jsx"></script>',
            ),
          )
        })
      },
      resolveId(id) {
        if (id === '/order-test.jsx') return id
      },
      load(id) {
        if (id === '/order-test.jsx') return pageModule
        if (id.endsWith('/lib/hooks.ts'))
          return `
      export const useActiveProducts=()=>({data:window.items}), useUserResponses=()=>({data:window.saved}),
        useConceptTestsForPanelist=()=>({data:[]}), useConceptResponses=()=>({data:[]}),
        queryKeys={userResponses:()=>['responses'],allResponses:['all']}
    `
        if (id.endsWith('/contexts/auth-context.tsx'))
          return "export const useAuth=()=>({user:{id:'b',name:'Tester',role:'panelist'}})"
        if (id.endsWith('/lib/supabase.ts'))
          return 'export const supabase={functions:{invoke:async()=>({data:null})}}'
        if (id.endsWith('/lib/database.ts'))
          return `
      export const fetchProduct=async id=>window.items.find(p=>p.id===id),
        fetchLatestUserResponse=async (_,id)=>window.saved.find(r=>r.productId===id),
        fetchUserResponseAtRun=fetchLatestUserResponse, markPanelistKitSubmitted=async()=>{},
        insertResponse=async answer=>{window.saved.push({...answer,runNumber:1,timestamp:new Date().toISOString()});sessionStorage.setItem('answers',JSON.stringify(window.saved))},
        insertResponseBatch=async answers=>Promise.all(answers.map(insertResponse))
    `
      },
    },
  ],
})
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } })
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    await page.route('**/*', (route) =>
      new globalThis.URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
    )
    page.setDefaultTimeout(6000)
    const visit = (path) => page.goto('http://127.0.0.1:5289/test-order.html?' + path)
    const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
    const fits = async () =>
      assert.ok(
        await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
        'Horizontal overflow',
      )
    await visit('/plan')
    await page.getByText('Preview serving orders').click()
    await expect(page.getByText('202 → 303 → 101 → 404')).toBeVisible()
    const download = page.waitForEvent('download')
    await button(/Download preparation/).click()
    assert.match(await readFile(await (await download).path(), 'utf8'), /"b","202","303","101","404"/)
    await visit('/questionnaire/303')
    await expect(page.getByText('Complete sample 202 first.')).toBeVisible()
    await visit('/panelist')
    await expect(page.getByText(/Hidden control/)).toHaveCount(0)
    await expect(page.getByText('Score in order · 222 → 333 → 111')).toBeVisible()
    await fits()
    await page.getByRole('link', { name: 'Start this task' }).click()
    await expect(page.getByText('Overall liking', { exact: true })).toBeVisible()
    await expect(page.getByText(/Intensity ratings/)).toHaveCount(0)
    await fits()
    await button('Start Questionnaire').click()
    await button(/Begin Evaluation/).click()
    await button('overall 5').click()
    await expect(button('overall 5')).toHaveAttribute('aria-pressed', 'true')
    await fits()
    await button('Next').click()
    await button('Submit Questionnaire').click()
    await expect(page.getByText('Response submitted', { exact: true })).toBeVisible()
    const saved = await page.evaluate(() => globalThis.saved[0])
    assert.deepEqual(saved.hedonicScores, { overall: 5 })
    assert.deepEqual(saved.presentationOrder, ['202', '303', '101', '404'])
    assert.equal(saved.sampleCode, '202')
    await visit('/panelist')
    await expect(page.getByRole('link', { name: 'Start this task' })).toHaveAttribute(
      'href',
      '/questionnaire-info/303',
    )
    await page.clock.install()
    await page.locator('a[href="/multi-sample-info/t"]').click()
    await button('Begin Triangle Test').click()
    await button('Begin Evaluation').click()
    for (const [i, code] of ['222', '333', '111'].entries()) {
      await expect(page.getByText('Evaluating Sample: ' + code)).toBeVisible()
      await button('overall ' + (i + 5)).click()
      await fits()
      if (i < 2) {
        await button('Continue to Next Sample').click()
        await page.clock.runFor(21000)
        await button(/Continue to Sample/).click()
      }
    }
    await button('Continue to Discrimination Test').click()
    await button('333').click()
    await button('Review & Confirm').click()
    await button('Submit Final Questionnaire').click()
    await expect(page.getByText('Triangle test submitted', { exact: true })).toBeVisible()
    const triangle = await page.evaluate(() => globalThis.saved.slice(1))
    assert.deepEqual(
      triangle.map((s) => s.sampleCode),
      ['222', '333', '111'],
    )
    assert.deepEqual(
      triangle.map((s) => s.hedonicScores.overall),
      [5, 6, 7],
    )
    assert.deepEqual(errors, [])
    console.log(width, 'px: preparation sheet, task order, direct link guard, scoring and submissions passed')
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}

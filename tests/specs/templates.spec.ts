// @ts-nocheck

import { test, expect } from './fixtures.js'

const plain = (text) => [{ text, bold: false }]

async function render(serviceWorker, template, values) {
  return serviceWorker.evaluate(({ template, values }) => {
    const helper = self.valueOfFromObject(values)
    const runs = self.renderTemplate(template, helper.valueOf)

    return { runs, text: self.runsText(runs), calls: helper.calls }
  }, { template, values })
}

test.describe('Template rendering', () => {
  test('fills tokens', async ({ serviceWorker }) => {
    const result = await render(serviceWorker, '{{a}} - {{b}}', { a: plain('Name'), b: plain('Park') })

    expect(result.text).toEqual('Name - Park')
  })

  test('drops the separator after an empty token', async ({ serviceWorker }) => {
    const result = await render(serviceWorker, '{{address}}. {{hours}}', { address: [], hours: plain('Hours') })

    expect(result.text).toEqual('Hours')
  })

  test('drops the separator before an empty last token', async ({ serviceWorker }) => {
    const addressOnly = await render(serviceWorker, '{{address}}. {{hours}}', { address: plain('Address'), hours: plain('  ') })
    const nameOnly = await render(serviceWorker, '{{name}} - {{subtitle}}', { name: plain('Name'), subtitle: [] })

    expect(addressOnly.text).toEqual('Address')
    expect(nameOnly.text).toEqual('Name')
  })

  test('drops separators before several empty tokens at the end', async ({ serviceWorker }) => {
    const result = await render(serviceWorker, '{{a}}. {{b}}. {{c}}', { a: plain('A'), b: [], c: [] })

    expect(result.text).toEqual('A')
  })

  test('keeps bold runs', async ({ serviceWorker }) => {
    const result = await render(serviceWorker, '{{a}}', { a: [{ text: 'A', bold: true }, { text: '. 4.5', bold: false }] })

    expect(result.runs.filter((run) => run.bold).map((run) => run.text)).toEqual(['A'])
    expect(result.text).toEqual('A. 4.5')
  })

  test('passes the argument', async ({ serviceWorker }) => {
    const result = await render(serviceWorker, '{{query:upper}}', { query: plain('pizza') })

    expect(result.calls).toEqual([['query', 'upper']])
  })
})

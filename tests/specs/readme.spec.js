import { readFile } from 'node:fs/promises'

import { test, expect } from './fixtures.js'
import { TAG_ELEMENTS, TREAT_ELEMENTS } from './deck-helpers.js'

const README_URL = new URL('../../README.md', import.meta.url)

const JSON_BLOCK = /```json\n([\s\S]*?)\n```/g

async function readmeJsonBlocks() {
  const readme = await readFile(README_URL, 'utf8')

  return [...readme.matchAll(JSON_BLOCK)].map((match) => {
    const text = match[1].trim()

    if (text.startsWith('"')) {
      return JSON.parse(`{${text}}`)
    }

    return JSON.parse(text)
  })
}

function actionsWithClass(actions, className) {
  return actions.filter((action) => action.class_name === className)
}

test('the README\'s add_class rules are the ones the tests configure', async () => {
  const blocks = await readmeJsonBlocks()
  const panels = blocks.find((block) => block.page_manipulation !== undefined)
  const hotels = blocks.find((block) => block.class_name === 'rex-serp-hotel-pack')
  const readmeActions = [...panels.page_manipulation.page_elements[0].actions, hotels]

  for (const testAction of TAG_ELEMENTS.actions) {
    expect(actionsWithClass(readmeActions, testAction.class_name)).toEqual([testAction])
  }
})

test('the README\'s panel actions are the ones the tests configure', async () => {
  const blocks = await readmeJsonBlocks()
  const panels = blocks.find((block) => block.page_manipulation !== undefined)
  const panelActions = TREAT_ELEMENTS.actions.filter((action) => action.kind !== 'hotels')

  expect(panels.local_search.page_elements[0].actions).toEqual(panelActions)
  expect(panels.page_manipulation.page_elements[0].base_url).toBe(TAG_ELEMENTS.base_url)
})

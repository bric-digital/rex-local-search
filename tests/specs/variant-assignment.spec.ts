// @ts-nocheck

import { test, expect } from './fixtures.js'

const evenSplit = [{ id: 'a', weight: 1 }, { id: 'b', weight: 1 }]
const quarterSplit = [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }]

test.describe('Variant assignment', () => {
  test('same key gives the same variant', async ({ serviceWorker }) => {
    const variants = await serviceWorker.evaluate(async (split) => {
      const first = await self.assignVariant('id-1|pizza', split)
      const second = await self.assignVariant('id-1|pizza', split)

      return [first, second]
    }, evenSplit)

    expect(variants[0]).toEqual(variants[1])
  })

  test('pickWeighted follows the weights', async ({ serviceWorker }) => {
    const picks = await serviceWorker.evaluate((split) => {
      return [0, 0.24, 0.25, 0.99].map((fraction) => self.pickWeighted(fraction, split))
    }, quarterSplit)

    expect(picks).toEqual(['a', 'a', 'b', 'b'])
  })

  test('fractionFromHash maps the first 32 bits into [0, 1)', async ({ serviceWorker }) => {
    const fractions = await serviceWorker.evaluate(() => {
      return [
        self.fractionFromHash('0'.repeat(64)),
        self.fractionFromHash('f'.repeat(64))
      ]
    })

    expect(fractions[0]).toEqual(0)
    expect(fractions[1]).toEqual(4294967295 / 4294967296)
  })

  test('a 50/50 split is close to even', async ({ serviceWorker }) => {
    const countA = await serviceWorker.evaluate(async (split) => {
      let count = 0

      for (let index = 0; index < 2000; index++) {
        const variant = await self.assignVariant(`id-1|query-${index}`, split)

        if (variant === 'a') {
          count++
        }
      }

      return count
    }, evenSplit)

    expect(countA).toBeGreaterThan(900)
    expect(countA).toBeLessThan(1100)
  })

  test('validVariants accepts only well-formed lists', async ({ serviceWorker }) => {
    const results = await serviceWorker.evaluate(() => {
      return {
        empty: self.validVariants([]),
        zeroWeight: self.validVariants([{ id: 'a', weight: 0 }]),
        missingId: self.validVariants([{ weight: 1 }]),
        undefinedInput: self.validVariants(undefined),
        valid: self.validVariants([{ id: 'a', weight: 1 }])
      }
    })

    expect(results.empty).toEqual(false)
    expect(results.zeroWeight).toEqual(false)
    expect(results.missingId).toEqual(false)
    expect(results.undefinedInput).toEqual(false)
    expect(results.valid).toEqual(true)
  })
})

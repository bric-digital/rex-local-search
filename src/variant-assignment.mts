import { sha256 } from '@bric/rex-core/common'

export interface REXWeightedVariant {
  id: string
  weight: number
}

export function fractionFromHash(hexHash: string): number {
  return parseInt(hexHash.slice(0, 8), 16) / 4294967296
}

export function pickWeighted(fraction: number, variants: REXWeightedVariant[]): string {
  const totalWeight = variants.reduce((total, variant) => total + variant.weight, 0)

  let runningTotal = 0

  for (const variant of variants) {
    runningTotal += variant.weight

    if (fraction < runningTotal / totalWeight) {
      return variant.id
    }
  }

  return variants[variants.length - 1].id
}

export function assignVariant(key: string, variants: REXWeightedVariant[]): Promise<string> {
  return sha256(key).then((hash) => {
    return pickWeighted(fractionFromHash(hash), variants)
  })
}

function isValidVariant(variant: unknown): boolean {
  if (typeof variant !== 'object' || variant === null) {
    return false
  }

  const { id, weight } = variant as { id?: unknown, weight?: unknown }

  if (typeof id !== 'string' || id === '') {
    return false
  }

  return typeof weight === 'number' && Number.isFinite(weight) && weight > 0
}

export function validVariants(variants: unknown): boolean {
  if (Array.isArray(variants) === false || variants.length === 0) {
    return false
  }

  return variants.every(isValidVariant)
}

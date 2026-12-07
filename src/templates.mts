import { TextRun } from './types.mjs'

const TOKEN_PATTERN = /\{\{\s*([^}]+?)\s*\}\}/

export type TemplateValueSource = (name: string, argument: string | undefined) => TextRun[]

export function runsText(runs: TextRun[]): string {
  return runs.map((run) => run.text).join('')
}

function isEmptyValue(runs: TextRun[]): boolean {
  return runsText(runs).trim() === ''
}

function literalRun(text: string): TextRun[] {
  if (text === '') {
    return []
  }

  return [{ text, bold: false }]
}

function valueForToken(token: string, valueOf: TemplateValueSource): TextRun[] {
  const separatorIndex = token.indexOf(':')

  if (separatorIndex === -1) {
    return valueOf(token, undefined)
  }

  return valueOf(token.slice(0, separatorIndex), token.slice(separatorIndex + 1))
}

export function renderTemplate(template: string, valueOf: TemplateValueSource): TextRun[] {
  // split with a capture group alternates literal, token, literal, ..., literal
  const parts = template.split(new RegExp(TOKEN_PATTERN.source, 'g'))
  const literals: string[] = []
  const values: TextRun[][] = []

  for (let index = 0; index < parts.length; index += 2) {
    literals.push(parts[index])
  }

  for (let index = 1; index < parts.length; index += 2) {
    values.push(valueForToken(parts[index], valueOf))
  }

  const literalKept = literals.map(() => true)

  values.forEach((value, tokenIndex) => {
    if (isEmptyValue(value) === false) {
      return
    }

    const laterValues = values.slice(tokenIndex + 1)

    if (laterValues.some((later) => isEmptyValue(later) === false)) {
      literalKept[tokenIndex + 1] = false
    } else {
      literalKept[tokenIndex] = false
    }
  })

  const runs: TextRun[] = []

  literals.forEach((literal, literalIndex) => {
    if (literalKept[literalIndex]) {
      runs.push(...literalRun(literal))
    }

    const value = values[literalIndex]

    if (value !== undefined && isEmptyValue(value) === false) {
      runs.push(...value)
    }
  })

  return runs
}

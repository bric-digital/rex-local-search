import { TextRun } from './types.mjs'

const TOKEN_PATTERN = /\{\{\s*([^}]+?)\s*\}\}/

export type TemplateValueSource = (name: string, argument: string | undefined) => TextRun[]

export function runsText(runs: TextRun[]): string {
  return runs.map((run) => run.text).join('')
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
  const lastTokenIndex = values.length - 1

  values.forEach((value, tokenIndex) => {
    if (runsText(value).trim() !== '') {
      return
    }

    if (tokenIndex === lastTokenIndex) {
      literalKept[tokenIndex] = false
    } else {
      literalKept[tokenIndex + 1] = false
    }
  })

  const runs: TextRun[] = []

  literals.forEach((literal, literalIndex) => {
    if (literalKept[literalIndex]) {
      runs.push(...literalRun(literal))
    }

    const value = values[literalIndex]

    if (value !== undefined && runsText(value).trim() !== '') {
      runs.push(...value)
    }
  })

  return runs
}

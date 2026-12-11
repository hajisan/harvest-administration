// @vitest-environment node
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
 * Rules from the design system that a reviewer would otherwise have to catch by eye
 * (docs/design/ui-text.md and the design system section in CLAUDE.md).
 */

const SRC = fileURLToPath(new URL('.', import.meta.url))

/**
 * Every source file in apps/web/src as text, keyed by its path from src. Read from disk, because
 * Vitest hands CSS to tests as empty modules, even with `?raw`.
 */
const sources: Record<string, string> = Object.fromEntries(
  filesIn(SRC).map((path) => [relative(SRC, path), readFileSync(path, 'utf8')]),
)

function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return filesIn(path)
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : []
  })
}

/** Only the tokens hold colour values. Everything else uses the roles in styles/tokens.css. */
const COLOUR_FILES_ALLOWED = ['styles/tokens.css']

// Written as a code so this file does not contain the character it looks for.
const MIDDLE_DOT = String.fromCharCode(0xb7)
const CSS_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/i
const TS_COLOUR = /['"`]\s*#[0-9a-f]{3,8}\s*['"`]|\b(?:rgba?|hsla?)\(/i

function filesWhere(test: (path: string, text: string) => boolean): string[] {
  return Object.entries(sources)
    .filter(([path, text]) => test(path, text))
    .map(([path]) => path)
}

describe('design rules in apps/web/src', () => {
  it('reads the source files', () => {
    expect(Object.keys(sources)).toContain('App.tsx')
    expect(sources['index.css']).toContain('.app-shell')
  })

  it('never uses the middle dot as a separator', () => {
    expect(filesWhere((_, text) => text.includes(MIDDLE_DOT))).toEqual([])
  })

  it('uses colour tokens instead of colour values outside the tokens', () => {
    const offenders = filesWhere((path, text) => {
      if (COLOUR_FILES_ALLOWED.includes(path)) return false
      return (path.endsWith('.css') ? CSS_COLOUR : TS_COLOUR).test(text)
    })
    expect(offenders).toEqual([])
  })
})

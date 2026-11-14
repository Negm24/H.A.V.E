import { describe, expect, it } from 'vitest'

const resources = import.meta.glob<Record<string, unknown>>(
  '../../../{hub,kiosk,advisor}/src/**/locales/{en,ar}.json',
  { eager: true, import: 'default' },
)

function flatten(resource: Record<string, unknown>, prefix = ''): Record<string, string> {
  return Object.fromEntries(Object.entries(resource).flatMap(([key, value]) => {
    const path = `${prefix}${key}`
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return Object.entries(flatten(value as Record<string, unknown>, `${path}.`))
    }
    expect(typeof value, path).toBe('string')
    return [[path, value as string]]
  }))
}

const placeholders = (text: string) => [...text.matchAll(/{{\s*([^}]+?)\s*}}/g)]
  .map(match => match[1]).sort()

describe('bilingual feature resources', () => {
  const englishPaths = Object.keys(resources).filter(path => path.endsWith('/en.json'))

  it('discovers feature resources for every bilingual app', () => {
    for (const app of ['hub', 'kiosk', 'advisor']) {
      expect(englishPaths.some(path => path.includes(`/${app}/`)), app).toBe(true)
    }
    for (const path of Object.keys(resources)) {
      expect(resources[path.replace(/\/(en|ar)\.json$/, '/en.json')], path).toBeDefined()
    }
  })

  for (const path of englishPaths) {
    it(`preserves keys, nonempty text and interpolation in ${path}`, () => {
      const arabic = resources[path.replace(/en\.json$/, 'ar.json')]
      expect(arabic).toBeDefined()
      const en = flatten(resources[path]), ar = flatten(arabic)
      expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort())
      for (const [key, text] of Object.entries(en)) {
        expect(text.trim(), `${key}: English`).not.toBe('')
        expect(ar[key].trim(), `${key}: Arabic`).not.toBe('')
        expect(placeholders(ar[key]), key).toEqual(placeholders(text))
      }
    })
  }
})

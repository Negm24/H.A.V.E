import { describe, expect, it } from 'vitest'

const resources = import.meta.glob<Record<string, unknown>>(
  ['../../../{hub,kiosk,advisor}/src/**/locales/{en,ar}.json', '../../../kiosk/src/features/prescriptions/{en,ar}.json'],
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

const pluralKey = /_(zero|one|two|few|many|other)$/
const baseKey = (key: string) => key.replace(pluralKey, '')
const normalizedKeys = (entries: Record<string, string>) => [...new Set(Object.keys(entries).map(baseKey))].sort()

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
      const keys = normalizedKeys(en)
      expect(normalizedKeys(ar)).toEqual(keys)
      for (const key of keys) {
        const plural = Object.keys(en).some(name => name !== key && baseKey(name) === key)
          || Object.keys(ar).some(name => name !== key && baseKey(name) === key)
        const expected = placeholders(en[key] ?? en[`${key}_other`])
        for (const [locale, entries] of [['en', en], ['ar', ar]] as const) {
          if (plural && !entries[key]) {
            for (const category of new Intl.PluralRules(locale).resolvedOptions().pluralCategories) {
              expect(entries[`${key}_${category}`], `${key}: ${locale} ${category}`).toBeDefined()
            }
          }
          for (const [name, text] of Object.entries(entries).filter(([name]) => baseKey(name) === key)) {
            expect(text.trim(), `${name}: ${locale}`).not.toBe('')
            const actual = placeholders(text)
            // Some plural forms express the quantity in words.
            expect(plural ? actual.filter(value => value !== 'count') : actual, name)
              .toEqual(plural ? expected.filter(value => value !== 'count') : expected)
          }
        }
      }
    })
  }
})

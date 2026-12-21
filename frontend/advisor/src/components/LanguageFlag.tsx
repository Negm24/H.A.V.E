import { LanguageFlag as SharedLanguageFlag } from '@have/shared/ui/controls'

export function LanguageFlag({country}:{country:'US'|'EG'}) {
  return <SharedLanguageFlag country={country} className="advisor-language-flag"/>
}

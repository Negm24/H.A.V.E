import { copyFile, mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url))
const classic = process.argv.includes('--classic')
const source = classic ? path.join(root, 'classic') : root
const { render } = classic ? await import('./classic/render.mjs') : await import('./render.mjs')
const out = path.join(root, 'dist')
const base = (process.argv.find(arg => arg.startsWith('--base='))?.slice(7) || '').replace(/\/$/, '')
if (base && !/^\/[A-Za-z0-9_./-]+$/.test(base)) throw new Error('Invalid static site base path')
const brandDir = path.join(root, '../shared/src/brand')
const kitDir = path.join(root, '../../docs/Logos/have-brand-kit')
const withBase = html => html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`)
const page = lang => withBase(render(lang, Boolean(rules), revealMark))

async function demoMark(name, size) {
  const demo = await readFile(path.join(kitDir, 'demos', name + '.html'), 'utf8')
  const mark = demo.match(/<svg\b[\s\S]*?<\/svg>/)?.[0]
  if (!mark) throw new Error(`Brand kit is missing the ${name} mark`)
  return mark.replace(/<svg[^>]*viewBox="([^"]+)"[^>]*>/,
    `<svg class="corporate-mark" width="${size}" height="${size}" viewBox="$1" aria-hidden="true">`)
}

const [revealMark, errorMark] = await Promise.all([demoMark('reveal', 42), demoMark('error', 142)])
const errorPage = lang => {
  const ar = lang === 'ar'
  const title = ar ? 'الصفحة غير موجودة' : 'Page not found'
  const description = ar ? 'هذا الرابط لا يؤدي إلى صفحة في موقع أوتوفارم.' : 'This link doesn’t lead to a page on the AutoPharm website.'
  const action = ar ? 'الانتقال إلى الصفحة الرئيسية' : 'Go to homepage'
  return withBase(`<!doctype html>
<html lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} | AutoPharm</title><meta name="robots" content="noindex">
  <link rel="icon" type="image/svg+xml" href="/app-icon.svg">
  <link rel="stylesheet" href="/fonts.css"><link rel="stylesheet" href="/brand-error.css">
</head>
<body><main class="have-error-page"><section class="have-error-card">
  <div class="have-error-art have-logo-animation">${errorMark}</div>
  <span class="have-error-code" dir="ltr">404</span>
  <h1>${title}</h1><p>${description}</p>
  <a class="have-error-action" href="${ar ? '/ar/' : '/'}">${action}</a>
</section></main></body></html>`)
}
await mkdir(path.join(out, 'ar'), {recursive:true})
const fontDir = path.join(root,'../shared/node_modules/@fontsource-variable')
const fonts = [
  ['inter','latin','Inter'],
  ['plus-jakarta-sans','latin','Plus Jakarta Sans Variable'],
  ['noto-sans-arabic','arabic','Noto Sans Arabic']
]
let rules = ''
for (const [pkg,subset,family] of fonts) {
  const filename = pkg+'-'+subset+'-wght-normal.woff2'
  const src = path.join(fontDir,pkg,'files',filename)
  try { await access(src) } catch (error) { if (error.code === 'ENOENT') continue; throw error }
  await copyFile(src,path.join(out,filename))
  await copyFile(path.join(fontDir,pkg,'LICENSE'),path.join(out,pkg+'-LICENSE.txt'))
  rules += `@font-face{font-family:"${family}";font-style:normal;font-weight:100 900;font-display:swap;src:url("${base}/${filename}") format("woff2")}\n`
}
await writeFile(path.join(out,'fonts.css'),rules)
const stylesheets = classic ? ['site.css', 'forest-sand.css'] : ['site.css']
const css = await Promise.all(stylesheets.map(name => readFile(path.join(source, name), 'utf8')))
const animations = await readFile(path.join(brandDir, 'logo-animations.css'), 'utf8')
const errorStyles = await readFile(path.join(brandDir, 'error-page.css'), 'utf8')
css.push(animations, `
  .corporate-lockup { display:inline-flex; align-items:center; gap:8px; }
  .brand .corporate-mark { display:block; width:42px; height:42px; flex:none; }
  .corporate-wordmark { font-family:"Plus Jakarta Sans Variable",Inter,sans-serif; font-weight:800; color:#232136; }
  .corporate-wordmark span { font-weight:500; color:#5d5296; }
`)
const scripts = classic ? ['site.js'] : ['site.js']
const js = await Promise.all(scripts.map(name => readFile(path.join(source, name), 'utf8')))
await Promise.all([
  writeFile(path.join(out,'index.html'),page('en')),
  writeFile(path.join(out,'404.html'),errorPage('en')),
  writeFile(path.join(out,'ar/404.html'),errorPage('ar')),
  writeFile(path.join(out,'brand-error.css'),animations + '\n' + errorStyles +
    '\nbody { margin:0; font-family:Inter,sans-serif; } [lang=ar] body { font-family:"Noto Sans Arabic",sans-serif; }'),
  copyFile(path.join(brandDir,'mark-light.svg'),path.join(out,'mark-light.svg')),
  copyFile(path.join(brandDir,'app-icon.svg'),path.join(out,'app-icon.svg')),
  writeFile(path.join(out,'ar/index.html'),page('ar')),
  writeFile(path.join(out,'site.css'),css.join('\n')),
  writeFile(path.join(out,'site.js'),js.join('\n')),
  copyFile(path.join(root,'hub-screen.png'),path.join(out,'hub-screen.png')),
  copyFile(path.join(root,'../../docs/AutoPharm-Kiosk-Machine-v1.4.jpeg'),path.join(out,'kiosk.jpeg'))
])

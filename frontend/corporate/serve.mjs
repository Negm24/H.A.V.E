import './build.mjs'
import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
const out = new URL('./dist/',import.meta.url)
const files = new Set((await readdir(out,{withFileTypes:true})).filter(item=>item.isFile()).map(item=>'/'+item.name))
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',jpeg:'image/jpeg',woff2:'font/woff2',txt:'text/plain'}
const port=Number(process.env.PORT || 5177)
createServer(async(req,res)=>{
  const pathname=req.url.split('?')[0]
  const file = pathname==='/' ? '/index.html' : pathname==='/ar/' || pathname==='/ar' ? '/ar/index.html' : pathname
  if ((!files.has(file) && file !== '/ar/index.html') || file.endsWith('/404.html')) {
    const fallback = pathname.startsWith('/ar/') ? 'ar/404.html' : '404.html'
    const body = await readFile(new URL(fallback,out))
    res.writeHead(404,{'Content-Type':types.html})
    res.end(body)
    return
  }
  try {
    const body=await readFile(new URL(file.slice(1),out))
    res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)]})
    res.end(body)
  } catch { res.writeHead(500); res.end() }
}).listen(port,'127.0.0.1',()=>console.log('AutoPharm preview at http://127.0.0.1:'+port))

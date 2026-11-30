// Reproducible local rendering; no network assets and no third-party models.
// node scripts/build-program-artwork.mjs [--brand] [slug ...]
import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';

const brand=process.argv.includes('--brand'),folder=brand?'brand':'programs';
const root=resolve('.'),work=join(root,brand?'storage/app/brand-artwork-build':'storage/app/program-artwork-build'),output=join(root,'resources/img',folder);
mkdirSync(work,{recursive:true});mkdirSync(output,{recursive:true});
const php=spawnSync('php',['-r',brand?"$data = require 'config/brand-artwork.php'; echo json_encode($data, JSON_UNESCAPED_UNICODE);":"require 'vendor/autoload.php'; $catalog = require 'config/showcase.php'; $artwork = require 'config/program-artwork.php'; foreach ($catalog['products'] as $slug => &$product) { $product['artwork'] = $artwork[$slug] ?? null; } echo json_encode($catalog['products'], JSON_UNESCAPED_UNICODE);"],{encoding:'utf8',windowsHide:true});
if(php.status!==0)throw Error(php.stderr);
const products=JSON.parse(php.stdout),requested=process.argv.slice(2).filter(arg=>arg!=='--brand'),slugs=requested.length?requested:Object.keys(products);
for(const slug of slugs)if(!products[slug]?.artwork)throw Error('Missing definition: '+slug);
const html='<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#0d2032}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/vendor/three.module.js"}}</script><script type="module" src="/scenes.mjs"></script>';
const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
    if(url.pathname==='/data.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(products));}
    if(url.pathname==='/contact-sheet'){
        res.setHeader('Content-Type','text/html');
        return res.end('<!doctype html><meta charset="utf-8"><style>body{margin:0;display:grid;grid-template-columns:repeat(4,1fr);background:#0d2032;gap:4px}img{display:block;width:100%}</style>'+Object.keys(products).map(slug=>'<img src="/preview/'+slug+'.webp">').join(''));
    }
    const preview=url.pathname.match(/^\/preview\/([a-z0-9-]+)\.webp$/);
    if(preview&&products[preview[1]]&&existsSync(join(output,preview[1]+'.webp'))){res.setHeader('Content-Type','image/webp');return res.end(readFileSync(join(output,preview[1]+'.webp')));}
    const allowed={'/scenes.mjs':'scripts/artwork/scenes.mjs','/vendor/three.module.js':'node_modules/three/build/three.module.js','/vendor/three.core.js':'node_modules/three/build/three.core.js'};
    const file=allowed[url.pathname];if(!file){res.statusCode=404;return res.end();}
    res.setHeader('Content-Type','text/javascript');res.end(readFileSync(join(root,file)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=join(work,'chrome-'+Date.now()),chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=spawn(chrome,['--headless','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try {
    for(let i=0;i<150&&!existsSync(join(profile,'DevToolsActivePort'));i++)await delay(100);
    const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
    const pages=await(await fetch('http://127.0.0.1:'+port+'/json')).json();
    ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
    await new Promise(r=>ws.addEventListener('open',r,{once:true}));let seq=0;const pending=new Map();
    ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')process.stderr.write(JSON.stringify(m.params.exceptionDetails)+'\n');});
    const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
    await send('Runtime.enable');await send('Page.enable');
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
    let ready=false;
    for(let i=0;i<100;i++){await delay(150);const r=await send('Runtime.evaluate',{expression:'window.artworkReady===true',returnByValue:true});if(r.result.value){ready=true;break;}}
    if(!ready)throw Error('Renderer did not initialize.');
    const provenancePath=join(root,brand?'docs/artwork/brand-provenance.json':'docs/artwork/provenance.json');
    mkdirSync(join(root,'docs/artwork'),{recursive:true});
    const records=existsSync(provenancePath)?JSON.parse(readFileSync(provenancePath,'utf8')).images:{};
    for(const slug of slugs){
        const result=await send('Runtime.evaluate',{expression:'window.renderProgram('+JSON.stringify(slug)+')',awaitPromise:true,returnByValue:true});
        if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
        const data=result.result.value;if(!data?.startsWith('data:image/webp;base64,'))throw Error('Invalid render: '+slug);
        const bytes=Buffer.from(data.split(',')[1],'base64');
        writeFileSync(join(output,slug+'.webp'),bytes);
        records[slug]={file:'resources/img/'+folder+'/'+slug+'.webp',sha256:createHash('sha256').update(bytes).digest('hex'),width:1600,height:900,scene:products[slug].artwork};
        console.log('Rendered '+slug);
    }
    writeFileSync(provenancePath,JSON.stringify({collection:'Rizabal — visualizaciones técnicas originales',source:'scripts/artwork/scenes.mjs',definitions:brand?'config/brand-artwork.php':'config/program-artwork.php',license:'docs/artwork/LICENCIA.md',externalModels:false,externalTextures:false,images:records},null,2)+'\n');
    await send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/contact-sheet'});
    await delay(300);
    await send('Runtime.evaluate',{expression:'Promise.all([...document.images].map(i=>i.decode()))',awaitPromise:true});
    const metrics=await send('Page.getLayoutMetrics');
    const sheet=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1600,height:metrics.cssContentSize.height,scale:1}});
    writeFileSync(join(work,'contact-sheet.png'),Buffer.from(sheet.data,'base64'));
    await send('Browser.close');
} finally {if(ws?.readyState===WebSocket.OPEN)ws.close();browser.kill();server.close();}
console.log('Original artwork saved to resources/img/'+folder+'/');

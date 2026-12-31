import {chromium} from "playwright"
import {createServer} from "node:http"
import {mkdirSync,readFileSync} from "node:fs"
import {resolve} from "node:path"
import {createRequire} from "node:module"
import {execFileSync} from "node:child_process"
import assert from "node:assert/strict"
import {demo,direct,drift,blocked,example} from "../cases.mjs"

const dir=resolve(process.env.CAPTURE||"dist/shots")
mkdirSync(dir,{recursive:true})
const root=resolve(process.env.STATIC_ROOT||".")
const files=["index.html","style.css","app.mjs","engine.mjs","cases.mjs","parse.mjs","LICENSE"]
const disk=f=>readFileSync(resolve(root,f))
const prefix="/tackreach/"
let url=process.argv[2], server
if(!url){
  server=createServer((req,res)=>{
    const f=req.url.slice(prefix.length)||"index.html"
    if(!req.url.startsWith(prefix)||!files.includes(f))return res.writeHead(404).end()
    const mime=f.endsWith(".json")?"application/json":f.endsWith(".mjs")?"text/javascript":f==="LICENSE"?"text/plain":f.endsWith(".css")?"text/css":"text/html"
    res.writeHead(200,{"Content-Type":mime+";charset=utf-8"}).end(disk(f))
  })
  await new Promise(done=>server.listen(0,"127.0.0.1",done))
  url="http://127.0.0.1:"+server.address().port+prefix
}
assert.equal(new URL(url).pathname,prefix)
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"})
console.log("Chromium", browser.version(),process.argv[2]||prefix)
try{
 await Promise.all([1280,390,320].map(async width=>{
  const page=await browser.newPage({viewport:{width,height:width>500?950:844},isMobile:width<500,hasTouch:width<500})
  const errors=[],seen=new Set(), checks=[]
  page.setDefaultTimeout(45000)
  page.on("pageerror",e=>errors.push(e.message))
  page.on("console",m=>{if(["error","warning"].includes(m.type()))errors.push(m.text())})
  page.on("requestfailed",r=>errors.push(r.url()))
  page.on("response",r=>{
    if(r.url().startsWith("blob:"+new URL(url).origin+"/"))return
    const name=r.url().slice(url.length)||"index.html"
    if(!r.ok()||!r.url().startsWith(url)||!files.includes(name))errors.push(r.url())
    else{
      seen.add(name)
      checks.push(r.body().then(b=>b.equals(disk(name))||name).catch(e=>e.message))
    }
  })
  const get=id=>page.locator("#"+id)
  const shot=async label=>page.screenshot({path:resolve(dir,width+"-"+label+".png"),fullPage:true})
  let scans=0,replays=0
  async function audit(){
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    const violations=await page.evaluate(async()=>(await axe.run()).violations.map(v=>[v.id,v.impact,v.nodes.map(n=>n.target)]))
    assert.deepEqual(violations,[])
    scans++
  }
  async function save(id){
    const [dl]=await Promise.all([page.waitForEvent("download"),get(id).click()])
    return dl
  }
  async function download(label,expected){
    const file=resolve(dir,width+"-"+label+".json")
    await (await save("json")).saveAs(file)
    const data=JSON.parse(readFileSync(file))
    assert.deepEqual(data.input,expected)
    assert.equal(execFileSync(process.execPath,["cli.mjs","--verify",file],{encoding:"utf8"}).trim(),"Verified")
    replays++
    return data
  }
  const value=id=>get(id).textContent()
  const load=async()=>{
    await page.locator("#arrival",{hasText:"1158.59"}).waitFor()
    await page.addScriptTag({path:createRequire(import.meta.url).resolve("axe-core/axe.min.js")})
    assert.equal(await page.locator("html").getAttribute("lang"),"en")
    assert.equal(await value("peak"),"270.80 m")
    assert.equal(await value("tag"),"M1 → M4")
    assert.equal(await value("count"),"2 feasible")
  }
  await page.goto(url)
  await load();await audit();await shot("demo")
  await download("demo",demo)
  const csv=await save("csv")
  assert(readFileSync(await csv.path()).equals(execFileSync(process.execPath,["cli.mjs","--csv","-"],{input:JSON.stringify(demo)})))
  await get("method").press("Enter")
  await get("guide").waitFor();await audit();await page.keyboard.press("Escape")
  await get("change").click()
  assert.equal(await value("leg"),"Drift")
  assert.equal(await value("clock"),"355.62 s")
  await get("timeline").press("End")
  assert.equal(await value("along"),"1800.00 m")
  assert.equal(await value("right"),"0.00 m")
  await get("route").selectOption("free")
  assert.equal(await value("arrival"),"1031.43 s")
  assert.equal(await value("peak"),"474.93 m")
  await shot("free")
  await get("width").fill("475");await get("solve").click()
  assert.equal(await value("tag"),"M1 → M2")
  await get("reset").click()
  for(const seconds of ["158","164"]){
    await get("turn").fill(seconds);await get("solve").click()
    assert.deepEqual(await page.locator("#events tr td:last-child").allTextContents(),
      ["M1","Drift","Drift","M4","M4","Finish"])
    assert.equal(await page.locator('#map line[stroke="#ffb284"]').count(),2)
    await get("timeline").press("End")
    assert.equal(await value("leg"),"Finish")
  }
  for(const [name,input] of Object.entries({direct,drift,example,blocked})){
    await get("example").selectOption(name)
    await audit();await shot(name);await download(name,input)
    if(name==="direct")assert(await get("change").isDisabled())
    if(name==="drift")assert.equal(await value("arrival"),"590.00 s")
    if(name==="blocked"){
      assert.equal(await get("route").inputValue(),"free")
      assert.match(await value("status"),/No crossing/)
    }
    if(name==="example"){
      assert.match(await value("origin"),/NOAA/)
      assert.equal(await value("arrival"),"3009.81 s")
    }
  }
  await get("edit").click();await audit()
  await get("source").fill(JSON.stringify({...demo,modes:[[1,1],[1,1]]}))
  await get("apply").click();await get("invalid").waitFor()
  await get("source").fill(JSON.stringify({...direct,distance:90000}));await get("apply").click()
  assert(await get("timeline").isDisabled());assert.equal(await value("arrival"),"—")
  await audit()
  await get("import").setInputFiles({name:"bad.json",mimeType:"application/json",buffer:Buffer.from("{}")})
  await get("notice").waitFor()
  assert.equal(await value("arrival"),"—")
  await get("import").setInputFiles(resolve(dir,width+"-demo.json"))
  await get("notice").waitFor({state:"hidden"})
  assert.equal(await value("arrival"),"1158.59 s")
  await get("example").selectOption("demo")
  await get("lang").click()
  assert.equal(await page.locator("html").getAttribute("lang"),"zh-CN")
  await audit();await shot("zh")
  await get("edit").click();await audit();await page.keyboard.press("Escape")
  await page.reload()
  await load()
  const license=await page.locator('a[download="LICENSE.txt"]').evaluate(async a=>{
    const response=await fetch(a.href)
    return response.ok ? Array.from(new Uint8Array(await response.arrayBuffer())) : []
  })
  assert(Buffer.from(license).equals(disk("LICENSE")))
  assert.deepEqual(seen,new Set(files))
  assert.deepEqual((await Promise.all(checks)).filter(x=>x!==true),[])
  assert.deepEqual(errors,[])
  console.log({width,scans,replays,files:files.length,errors})
  await page.close()
 }))
} finally {await browser.close();server?.close()}

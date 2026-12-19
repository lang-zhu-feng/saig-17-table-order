// Windows 发布目录复验。临时服务、数据库和凭据均在本题的随机子目录中。
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process')
const assert=require('node:assert/strict'),{chromium}=require('playwright')
const record=false
const port=+(process.env.TEST_PORT||(record?29119:29117))
assert(Number.isInteger(port)&&port>=1024&&port<=65535&&port!==8617)
const base='http://127.0.0.1:'+port+'/'
const root=fs.mkdtempSync(path.join(__dirname,'.test17-')), data=path.join(root,'shop')
const output=path.join(__dirname,'验证','09-'+(record?'录制-':'')+new Date().toISOString().replace(/[:.]/g,'-'))
fs.mkdirSync(output,{recursive:true})
const python=process.env.PYTHON_EXE||'python'
const env={...process.env,PYTHONUTF8:'1',SAIG_HEADLESS:'1',SAIG_DATA:data,LOCAL_ONLY:'',PUBLIC_HOST:'',SAIG_HTTPS_ORIGIN:'',PORT:String(port)}
const files='启动.cmd 账号与协作.cmd number launch.py config.py base.py server.py table_png.py index.html app.js core.js pickup.js style.css vendor/qrcode vendor/qrcode-8.3.1.dist-info'.split(' ')
const wait=t=>new Promise(r=>setTimeout(r,t))
let server,browser
const report={port,files,tests:[],errors:[]}
async function stop(){
 if(!server||server.exitCode!==null)return
 const exited=new Promise(r=>server.once('exit',r))
 server.kill();await exited
}
async function start(){
 await new Promise((resolve,reject)=>{
  const probe=require('node:net').createServer()
  probe.on('error',reject).listen(port,'127.0.0.1',()=>probe.close(resolve))
 })
 server=cp.spawn(python,['-S','-B','-u','launch.py'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','inherit']})
 let ready=''
 server.stdout.on('data',b=>ready+=b)
 for(let i=0;i<120;i++){
  if(server.exitCode!==null)throw Error('启动失败')
  if(ready.includes('SAIG 17')){
   assert.deepEqual(await (await fetch(base+'health')).json(),{project:17,ok:true})
   assert(ready.includes('仅本机访问'))
   return
  }
  await wait(100)
 }
 throw Error('等待超时')
}
function local(code){
 const r=cp.spawnSync(python,['-S','-B','-c',code],{env,cwd:root,encoding:'utf8',windowsHide:true})
 assert.equal(r.status,0,r.stderr)
 return r.stdout.trim()
}
function audit(n){
 const a=JSON.parse(local([
 'import sqlite3,json,os,pathlib',
 'db=sqlite3.connect((pathlib.Path(os.environ["SAIG_DATA"])/"store.sqlite").as_uri()+"?mode=ro",uri=True)',
 'assert db.execute("pragma integrity_check").fetchone()[0]=="ok"',
 'rows=[]',
 'for no,total,status,items in db.execute("select no,total,status,items from orders order by no"):',
 ' assert sum(d["price"]*d["n"] for d in json.loads(items))==total',
 ' steps=[r[0] for r in db.execute("select action from events where ord=? order by id",(no,))]',
 ' rows.append(dict(no=no,total=total,status=status,steps=steps))',
 'print(json.dumps(rows))'].join('\n')))
 assert.equal(a.length,n)
 for(const r of a){
  assert.equal(r.status,3)
  assert.equal(r.total,record?2900:1350)
  assert.deepEqual(r.steps,['顾客下单','后厨屏显示','后厨接单','开始制作','出餐完成'])
 }
 report.orders=a
}
async function open(url,width,height,colorScheme){
 const mobile=width<600
 const p=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,colorScheme})
 p.setDefaultTimeout(12000)
 p.on('pageerror',()=>report.errors.push('页面异常'))
 await p.route('**/*',route=>route.request().url().startsWith(base)?route.continue():route.abort())
 await p.goto(url)
 return p
}
async function staff(role,width,height,theme){
 const p=await open(base+'?view='+role,width,height,theme)
 await p.fill('#code',fs.readFileSync(path.join(data,role+'.key'),'ascii').trim())
 await p.press('#code','Enter')
 await p.waitForSelector(role==='owner'?'#new':'#feed')
 return p
}
async function check(p,selector,file){
 const el=p.locator(selector)
 await el.waitFor()
 await el.scrollIntoViewIfNeeded()
 const result=await el.evaluate(e=>{
  const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
  return {width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
   reachable:e===hit||e.contains(hit),height:r.height,theme:getComputedStyle(document.documentElement).colorScheme}
 })
 assert(result.overflow<=1&&result.reachable&&result.height>=43,selector+' '+JSON.stringify(result))
 if(file)await p.screenshot({path:path.join(output,file+'.png'),mask:[p.locator('#qr,.qrPanel .wrap')],maskColor:'#675850'})
 return result
}
async function create(owner,name,price,taste,specs='',kind='主食'){
 await owner.click('#new')
 for(const [k,v] of Object.entries({name,price,taste,specs,kind}))await owner.fill('#'+k,v)
 await owner.click('#save')
 await owner.locator('#dishes b').filter({hasText:name}).waitFor()
}
async function matrix(owner,chef,url){
 const blocked=await owner.evaluate(async()=>{try{await api('board')}catch(e){return e.status}})
 assert.equal(blocked,403)
 assert.equal(await chef.evaluate(async()=>{try{await api('qr')}catch(e){return e.status}}),403)
 assert.equal((await fetch(base+'shop/owner.key')).status,404)
 assert.equal((await fetch(base+'shop/store.sqlite')).status,404)
 for(const file of ['启动.cmd','账号与协作.cmd']){
  const run=cp.spawnSync('cmd.exe',['/d','/c',file],{env,cwd:root,encoding:'utf8',windowsHide:true,timeout:12000})
  assert(run.status===0&&run.stdout.includes('已核对入口数量 2'))
 }
 const wrong=cp.spawnSync(python,['-B','-S','launch.py'],{env:{...env,SAIG_DATA:path.join(root,'unused')},cwd:root,encoding:'utf8',windowsHide:true,timeout:8000})
 assert(wrong.status===1&&wrong.stderr.includes('数据目录')&&!fs.existsSync(path.join(root,'unused')))
 report.mismatch='同端口不同数据目录拒绝复用'
 assert(await owner.locator('#qr').evaluate(e=>e.complete&&e.naturalWidth>200))
 if(process.env.CHECK_QR==='1'){
  // 可选独立解码。只走管道传图与预期值，凭据和图片均不落盘。
  const png=await owner.locator('#qr').evaluate(e=>e.src.split(',')[1])
  const decoder=cp.spawnSync(python,['-B','-c',[
   'import sys,cv2,numpy as np,json,base64',
   'url,png=json.load(sys.stdin)',
   'image=cv2.imdecode(np.frombuffer(base64.b64decode(png),np.uint8),0)',
   'assert cv2.QRCodeDetector().detectAndDecode(image)[0]==url',
   'print(cv2.__version__)'].join('\n')],{input:JSON.stringify([url,png]),cwd:root,env,encoding:'utf8',windowsHide:true})
  assert.equal(decoder.status,0,'桌码解码核对失败')
  report.qr='OpenCV '+decoder.stdout.trim()+' 独立解码与顾客入口逐字一致'
 }
 report.access='错角色 403，库及工作凭据文件 404，两个本机启动入口复用，PNG 加载成功'
 let no=0,last
 for(const theme of ['light','dark']){
  for(const p of [owner,chef])await p.emulateMedia({colorScheme:theme})
  await owner.setViewportSize({width:320,height:568})
  await check(owner,'#new')
  await owner.click('#new');await owner.click('#save');await owner.waitForSelector('#price-issue')
  assert(await owner.evaluate(()=>document.activeElement.id==='name'))
  await check(owner,'#name',theme+'-店主纠错')
  await owner.keyboard.press('Escape')
  await owner.setViewportSize({width:1280,height:800})
  await check(owner,'#e1',theme+'-店主')
  await owner.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}))
  await owner.click('#setPoint');await owner.click('#pickMap')
  await owner.waitForFunction(()=>document.querySelector('.mapState').textContent==='')
  await owner.press('.mapCanvas','ArrowRight')
  await owner.waitForFunction(()=>document.querySelector('.mapState').textContent==='')
  await owner.press('.mapCanvas','Enter')
  assert(+await owner.inputValue('#lng')>104)
  await check(owner,'.plus',theme+'-地图键盘')
  await owner.click('#closePoint')
  for(const [width,height] of [[320,568],[390,844],[1280,800]]){
   no++
   const p=await open(url,width,height,theme),id=theme+'-'+width
   const press=async sel=>width<600?p.tap(sel):p.press(sel,'Enter')
   await p.waitForSelector('#p1')
   await p.fill('#question','20元内不辣的主食');await p.press('#question','Enter')
   await p.waitForFunction(()=>document.querySelector('#answer').textContent.includes('鱼籽炸酱面'))
   await check(p,'#p1')
   await press('#p1')
   if(width>=600)assert.equal(await p.evaluate(()=>document.activeElement.id),'p1')
   const result=await check(p,'#jump',id+'-选菜')
   assert.equal(result.theme,theme)
   if(width>=600){
    await p.keyboard.press('Tab')
    assert.equal(await p.evaluate(()=>document.activeElement.id),'jump')
   }
   await press('#jump')
   await p.waitForSelector('#review')
   await p.fill('#note','酱料另装')
   await press('#submit')
   await p.waitForSelector('#spec1-issue')
   assert.equal(await p.evaluate(()=>document.activeElement.id),'spec1')
   await check(p,'#spec1',id+'-纠错')
   await p.selectOption('#spec1','宽面')
   assert.equal(await p.locator('#spec1-issue').count(),0)
   await p.reload();await p.waitForSelector('#spec1')
   assert.equal(await p.inputValue('#spec1'),'宽面')
   assert.equal(await p.inputValue('#note'),'酱料另装')
   await check(p,'#submit',id+'-核单')
   await press('#submit')
   await p.waitForSelector('#progress')
   await p.getByText('后厨屏已收到，等待接单').waitFor()
   await chef.waitForSelector('#o'+no+':enabled')
   await check(chef,'#o'+no,id+'-后厨')
   for(const label of ['后厨已接单','正在制作','已出餐']){
    await chef.waitForSelector('#o'+no+':enabled')
    await chef.press('#o'+no,'Enter')
    await p.locator('#progress').filter({hasText:label}).waitFor()
   }
   await p.reload()
   await p.locator('#progress').filter({hasText:'已出餐'}).waitFor()
   await check(p,'#sync',id+'-恢复')
   assert.match(await p.textContent('#track'),/宽面/)
   report.tests.push({no,...result,restored:true})
   console.log('OK',id,no)
   if(last)await last.close()
   last=p
  }
 }
 await stop();await start()
 await owner.reload();await owner.waitForSelector('#e1')
 assert((await owner.getAttribute('.qrPanel .btn','href'))===url)
 await chef.reload();await chef.click('[data-state="3"]');await chef.waitForSelector('[data-no="6"]')
 await last.reload();await last.locator('#progress').filter({hasText:'已出餐'}).waitFor()
 assert.match(await last.textContent('#track'),/#6/)
 audit(6)
 report.restart='桌码、菜单、员工会话、后厨近期出餐、顾客第 6 单重启后可读'
}
async function main(){
 try{
  for(const file of files)fs.cpSync(path.join(__dirname,file),path.join(root,file),{recursive:true,filter:s=>!s.includes('__pycache__')})
  await start()
  report.runtime=local('import sys,sqlite3;print(sys.version.split()[0],sqlite3.sqlite_version)')
  browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel:process.env.BROWSER_CHANNEL||'msedge'}),headless:true,args:['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']})
  report.browser=browser.version()
  const owner=await staff('owner',1280,800,'light'),chef=await staff('kitchen',record?870:1280,record?720:800,'dark')
  assert.equal(await owner.locator('#dishes .dish').count(),0)
  await create(owner,'鱼籽炸酱面',record?'13.00':'13.50','酱香 · 不辣','细面，宽面')
  if(record){
   await create(owner,'卤蛋','2','不辣 · 咸香','','小食')
   await create(owner,'红油拌面','12','微辣 · 芝麻')
   await create(owner,'桂花米酿','6','清甜','','饮品')
  }
  const url=await owner.getAttribute('.qrPanel .btn','href')
  assert(url.startsWith(base+'?table='))
  await matrix(owner,chef,url)
  assert.deepEqual(report.errors,[])
  fs.writeFileSync(path.join(output,'实测.json'),JSON.stringify(report,null,2))
  console.log('通过',path.relative(__dirname,output))
 }finally{
  try{await browser?.close()}finally{await stop();fs.rmSync(root,{recursive:true,force:true,maxRetries:5})}
 }
}
main().catch(e=>{console.error(String(e.stack).replace(/table=[\w-]+/g,'table=…'));process.exitCode=1})


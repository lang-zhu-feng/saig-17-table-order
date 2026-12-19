const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const python=process.env.PYTHON_EXE||'python', n=+fs.readFileSync(path.join(__dirname,'number'),'utf8').trim(), dir=fs.mkdtempSync(path.join(__dirname,'.test17-')),port=process.env.TEST_PORT||28100+n,base='http://127.0.0.1:'+port+'/',log=[],errors=[];
const outdir=path.join(__dirname,'验证','08-'+new Date().toISOString().replace(/[:.]/g,'-')),shotdir=path.join(outdir,'截图')
console.log(path.relative(__dirname,outdir))
for(const d of [outdir,shotdir])fs.mkdirSync(d,{recursive:true});
let proc,browser
const sleep=t=>new Promise(r=>setTimeout(r,t))
async function stop(){if(!proc||proc.exitCode!==null)return;const done=new Promise(r=>proc.on('exit',r));proc.kill();await done}
async function start(){
 assert(Number(port)>=1024&&Number(port)<=65535&&Number(port)!==8617)
 await new Promise((resolve,reject)=>{
  const check=require('node:net').createServer()
  check.on('error',reject).listen(+port,'127.0.0.1',()=>check.close(resolve))
 })
 let output=''
 proc=cp.spawn(python,['-B','-S','-u','launch.py'],{cwd:__dirname,env:{...process.env,SAIG_HTTPS_ORIGIN:'',SAIG_HEADLESS:'1',SAIG_DATA:dir,LOCAL_ONLY:'1',PYTHONUTF8:'1',PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','inherit']})
 proc.stdout.on('data',s=>{output=(output+s.toString()).slice(-2000)})
 for(let i=0;i<100;i++){
 if(proc.exitCode!==null)throw Error('启动程序提前退出')
 if(!output.includes('SAIG 17')){await sleep(150);continue}
 try{const r=await fetch(base+'health');if((await r.json()).project===n)return}catch{}await sleep(180)}throw Error(output.includes('SAIG 17')?'健康检查超时':'未收到启动就绪标记')}
async function api(op,data={},token='',status=200){
 const r=await fetch(base+'api/'+op,{method:'POST',headers:{'Content-Type':'application/json','X-Session':token},body:JSON.stringify(data)}),a=await r.json();
 assert.equal(r.status,status,op+' HTTP '+r.status);return a
}
const login=async name=>(await api('login',{role:name,code:fs.readFileSync(path.join(dir,name+'.key'),'ascii')})).token
async function page(url='',name='',width=1366){
 const p=await browser.newPage({viewport:{width,height:width<600?865:930},isMobile:width<600,hasTouch:width<600});p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(9000)
 if(name)await p.addInitScript(([k,v])=>{sessionStorage.setItem(k,v)},['s'+port+(new URL(base+url).searchParams.get('view')||'home'),await login(name)])
 await p.goto(base+url);await p.waitForFunction(()=>!document.querySelector('#main').textContent.includes('正在连接'));return p
}
async function shot(p,s){
 await p.waitForTimeout(350);await p.evaluate(()=>{document.querySelector('#toast').hidden=true;window.scrollTo(0,0)})
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),s+' 超宽')
 await p.screenshot({path:path.join(shotdir,s+'.png'),fullPage:true,mask:[p.locator('#qr,.qrPanel .wrap')],maskColor:'#e6decd'})
}
function save(s,data){fs.writeFileSync(path.join(outdir,s),JSON.stringify(data,null,2))}
function ok(name,info=''){log.push({name,info});console.log('✓',name,info)}
async function run(fn){
 try{
  const migration=cp.spawnSync(python,['-B','-c',`
import sqlite3,server
db=sqlite3.connect(':memory:')
db.row_factory=sqlite3.Row
db.executescript("""
create table tables(code text primary key,seat text unique);
insert into tables values('old','06');
create table menu(id integer primary key,name text unique,price integer,taste text,kind text,active int,sold int,rev int);
insert into menu values(1,'old',1350,'plain','food',1,0,1);
create table orders(no integer primary key autoincrement,proof text unique,seat text,mode text,items text,total int,note text,status int,placed text,shown text,accepted text);
insert into orders values(1,'old','06','in','[]',1350,'',3,'','','');
""")
server.init(db)
server.init(db)
assert server.getmenu(db)[0]['specs']==[]
assert server.desk(db,{'code':'old'})=='06'
assert db.execute('select total from orders where pickup is null').fetchone()[0]==1350
`],{cwd:__dirname,windowsHide:true,env:{...process.env,SAIG_DATA:dir}})
 assert.equal(migration.status,0,'旧结构迁移失败')
 ok('内存旧结构重复初始化保留桌码、菜单、历史金额')
 await start();browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{channel:process.env.BROWSER_CHANNEL||'msedge'}),headless:true,args:['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']});
  await fn()
  assert.deepEqual(errors,[]);save('08-实测记录.json',{n,at:new Date().toISOString(),mode:'本机独立临时 SQLite 库 · Chromium 内核 · 模拟业务数据',tests:log})
 }catch(e){console.error(String(e.stack).replace(/table=[\w-]+/g,'table=…'),errors);process.exitCode=1}
 finally{try{if(browser)await browser.close()}finally{await stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})}}
}
run(async()=>{
 const o=await login('owner'),k=await login('kitchen')
 const cleanStart=await api('qr',{},o)
 assert(!cleanStart.menu.length&&!cleanStart.pickup.point)
 assert.equal((await api('board',{},k)).length,0)
 const initial=await page('?view=owner')
 await initial.click('#signin');await initial.waitForSelector('#code-issue')
 await initial.fill('#code',fs.readFileSync(path.join(dir,'kitchen.key'),'ascii').trim())
 await initial.click('#signin');await initial.getByText(/凭据与当前工作台不匹配/).waitFor()
 assert.equal(await initial.inputValue('#code'),'')
 await initial.fill('#code',fs.readFileSync(path.join(dir,'owner.key'),'ascii').trim())
 await initial.press('#code','Enter')
 await initial.waitForSelector('#new')
 await initial.reload();await initial.waitForSelector('#new')
 await initial.click('#new')
 await initial.fill('#kind','');await initial.fill('#specs','粗面，粗面');await initial.click('#save')
 await initial.waitForSelector('#price-issue')
 assert.equal(await initial.locator('#edit .issue').count(),5)
 assert(await initial.evaluate(()=>document.activeElement.id==='name'))
 await shot(initial,'16-首次新增逐项纠错')
 await initial.fill('#name','鱼籽炸酱面')
 assert.equal(await initial.locator('#edit .issue').count(),4)
 await initial.fill('#kind','主食');await initial.fill('#specs','')
 await initial.fill('#price','13.50');await initial.fill('#taste','不辣 · 浓郁酱香')
 await initial.click('#save');await initial.waitForSelector('#e1')
 await initial.reload();await initial.waitForSelector('#e1')
 await initial.click('#logout');await initial.waitForSelector('#signin')
 await initial.close()
 // 仅测试库写入验收组合。
 for(const [name,price,taste,kind] of [['卤蛋',200,'不辣 · 咸香','小食'],['红油拌面',1200,'微辣 · 红油芝麻','主食'],['葱油拌面',1100,'不辣 · 葱香','主食'],['酸辣藕片',500,'酸辣 · 爽脆','小食'],['桂花米酿',600,'不辣 · 清甜','饮品']]){
  await api('edit',{name,price,taste,kind,active:1,sold:0},o)
 }
 ok('新库无菜单、订单与地址，错角色拒绝后登录，5 处错误并列，逐项纠正后首菜上架，刷新和退出通过')
 const q=await api('qr',{seat:'06'},o),c=new URL(q.url).searchParams.get('table');
 await api('qr',{},'',403);await api('menu',{code:'nothing'},'',403);await api('board',{},o,403);
 const owner=await page('?view=owner','owner');await owner.waitForSelector('#qr');await shot(owner,'01-门店桌码')
 const kitchen=await page('?view=kitchen','kitchen');await kitchen.waitForSelector('h1')
 const begin=Date.now()
 const p=await page('?table='+c,'',390);await p.fill('#question','20 元内有不辣的吗');await p.click('#ask');await p.waitForFunction(()=>document.querySelector('#answer').textContent.includes('鱼籽炸酱面'));assert(!(await p.textContent('#answer')).includes('红油拌面'));await shot(p,'02-手机问菜单')
 await p.tap('#p1');await p.tap('#p1');await p.tap('#p2');await p.tap('#jump');await p.tap('#rm1');assert.match(await p.textContent('#sum'),/15.50/);await p.tap('#rp1');await p.fill('#note','酱料另装');await p.click('#large');assert.match(await p.textContent('#sum'),/29.00/);await shot(p,'03-大字核价')
 await p.tap('#submit');await kitchen.waitForSelector('#o1')
 await p.waitForFunction(()=>document.querySelector('#track').textContent.includes('后厨屏显示'))
 const elapsed=(Date.now()-begin)/1000;assert(elapsed<60)
 const proof=await p.evaluate(()=>localStorage.getItem('order'+code)),t=await api('ticket',{proof,code:c})
 assert.equal(t.total,2900);assert.equal(t.seat,'06');assert(t.shown)
 await p.getByText('后厨屏已收到，等待接单').waitFor();await shot(p,'06-后厨屏回执')
 await kitchen.click('#o1');await p.waitForFunction(()=>document.querySelector('#track').textContent.includes('后厨已接单'));await shot(kitchen,'04-厨房收单')
 await api('next',{no:1,status:0},k,409)
 await kitchen.click('#o1');await p.getByText('正在制作',{exact:true}).waitFor()
 await kitchen.click('#o1');await p.getByText('已出餐',{exact:true}).waitFor()
 await kitchen.click('[data-state="3"]');await kitchen.getByText('#1 · 06 桌').waitFor()
 assert.equal((await api('ticket',{proof,code:c})).status,3)
 ok('独立手机宽度页面至厨房屏显示，顾客随后收到接单状态',{elapsed,unit:'秒，含自动化截图，不含微信识码',total:t.total,order:t.no,events:(await api('ticket',{proof,code:c})).events})
 const d=q.menu[0];const stale={proof:'a'.repeat(32),code:c,items:[{id:1,n:2,rev:1},{id:2,n:1,rev:1}],total:2900,mode:'打包'};
 await api('buy',{...stale,total:1},'',409)
 await p.tap('#again');await p.tap('#p1');await p.tap('#p1');await p.tap('#p2');await p.tap('#jump')
 await owner.click('#e1');await owner.fill('#price','14');await owner.click('#save')
 await p.waitForFunction(()=>document.querySelector('#sum').textContent.includes('30.00'));await api('buy',stale,'',409)
 stale.items[0].rev=2;stale.total=3000
 const [a,b]=await Promise.all([api('buy',stale),api('buy',stale)]);assert.equal(a.no,b.no);assert.equal(a.total,3000)
 await owner.click('#sell1');await p.waitForFunction(()=>!document.querySelector('#p1'));assert.match(await p.textContent('#change'),/不可售/);assert.match(await p.textContent('#sum'),/2.00/);await p.waitForTimeout(450);await shot(p,'05-售罄与重算')
 assert(!(await api('ask',{code:c,q:'鱼籽炸酱面'})).ids.length);await api('buy',{...stale,proof:'b'.repeat(32)},'',409)
 await api('edit',{...d,name:'第一名'},o,400)
 const touch=await page('?table='+c,'',320)
 await touch.tap('#jump');await touch.waitForSelector('#empty')
 await touch.tap('#choose');await touch.tap('#p2');await touch.tap('#jump')
 await touch.selectOption('#mode','打包');await touch.fill('#note','分开装');await touch.tap('#back')
 await touch.tap('#question');await touch.tap('#jump')
 assert(await touch.isVisible('#review'));assert(!await touch.isVisible('#select'))
 await touch.reload();await touch.waitForSelector('#review')
 assert.equal(await touch.inputValue('#mode'),'打包');assert.equal(await touch.inputValue('#note'),'分开装')
 assert.match(await touch.textContent('#sum'),/2.00/)
 await touch.screenshot({path:path.join(outdir,'触屏核对.png'),fullPage:true})
 const egg=q.menu[1]
 await api('edit',{...egg,price:250},o)
 await touch.waitForFunction(()=>document.querySelector('#sum').textContent.includes('2.50'))
 await touch.tap('#submit');assert.equal((await api('board',{},k)).length,2)
 let seen=[]
 await touch.route('**/api/buy',async route=>{
  seen.push(route.request().postDataJSON().proof)
  if(seen.length===1){
   const response=await route.fetch()
   assert.equal(response.status(),200)
   return route.abort('failed')
  }
  return route.continue()
 })
 await touch.tap('#submit');await touch.getByText('重试原订单',{exact:true}).waitFor()
 await touch.waitForTimeout(350);await touch.screenshot({path:path.join(outdir,'回执丢失.png'),fullPage:true})
 await touch.reload();await touch.getByText('重试原订单',{exact:true}).waitFor()
 await touch.tap('#submit');await touch.waitForSelector('#receipt')
 await touch.waitForFunction(()=>document.querySelector('#track').textContent.includes('顾客下单'))
 assert.equal(seen.length,2);assert.equal(seen[0],seen[1])
 const ticket=await api('ticket',{proof:seen[0],code:c})
 assert.equal(ticket.mode,'打包');assert.equal(ticket.note,'分开装');assert.equal(ticket.total,250)
 assert.equal((await api('board',{},k)).length,3)
 await touch.screenshot({path:path.join(outdir,'下单凭证.png'),fullPage:true})
 await touch.tap('#again');await touch.tap('#p2');await touch.tap('#jump')
 await api('edit',{...egg,rev:2,sold:1},o);await touch.waitForSelector('#drop2');assert(!await touch.isVisible('#submit'));await touch.tap('#drop2');await touch.waitForSelector('#empty')
 await touch.tap('#back');await touch.tap('#latest');await touch.waitForSelector('#receipt')
 await touch.close()
 ok('320 像素触屏，空车指引、输入框焦点切换、返回与刷新保留购物车、改价二次确认、售罄阻止提交、凭证回看',{receiptLoss:'服务已落单后截断首次响应，刷新后重试 1 次，同一凭据只新增 1 笔订单',no:ticket.no,total:ticket.total,mode:ticket.mode})
 await kitchen.close();await owner.close();await p.close();await stop();await start()
 assert.equal((await api('ticket',{proof,code:c})).total,2900);assert.equal((await api('board',{},k)).length,3)
 ok('改价、停供、越权、并发防重、价格快照和服务重启读回','新单 30 元，历史单 29 元，加触屏测试单共 3 笔唯一订单')
 const small=await page('?table='+c,'',320)
 await small.tap('[data-q="20元内不辣的主食"]')
 await small.getByText(/葱油拌面 11 元/).waitFor()
 await small.tap('[data-kind="1"]');await small.tap('#p4');await small.tap('#jump')
 await small.tap('#rp4');await small.selectOption('#mode','打包')
 await small.tap('#submit');await small.getByText('已提交，等待后厨屏显示').waitFor()
 await shot(small,'07-等待厨房联机');assert.equal((await api('board',{},k)).find(r=>r.no===4).shown,null)
 const live=await page('?view=kitchen','kitchen',375)
 await live.waitForSelector('#unseen')
 await sleep(1150)
 assert.equal((await api('board',{},k)).find(r=>r.no===4).shown,null)
 await live.tap('#unseen')
 await small.getByText('后厨屏已收到，等待接单').waitFor()
 await live.click('[data-state="0"]');await shot(live,'08-后厨待接')
 await live.click('#o4');await small.getByText('后厨已接单',{exact:true}).waitFor()
 await live.click('[data-state="1"]');await live.click('#o4');await small.getByText('正在制作',{exact:true}).waitFor()
 await live.click('[data-state="2"]');await live.click('#o4');await small.getByText('已出餐',{exact:true}).waitFor()
 assert.match(await small.textContent('#track'),/22.00/)
 await shot(small,'09-打包出餐')
 ok('320px 快问、分类和核对页加减。厨房离线时无回执，375px 厨房上线后逐栏接单、制作、出餐。顾客看到真实进度与打包取餐提示。',{order:4,total:2200})
 await small.close();await live.close()
 // 真实登录页分开登录，顾客从店主页生成的桌码地址进入。
 async function staffPage(role){
  const p=await page('?view='+role)
  await p.fill('#code',fs.readFileSync(path.join(dir,role+'.key'),'ascii').trim())
  await p.click('#signin');await p.waitForSelector('#logout')
  return p
 }
 const manager=await staffPage('owner'),chef=await staffPage('kitchen')
 await manager.getByText(/后厨屏在线/).waitFor()
 const repeat=cp.spawnSync('cmd.exe',['/d','/c','启动.cmd'],{cwd:__dirname,encoding:'utf8',timeout:7000,windowsHide:true,env:{...process.env,LOCAL_ONLY:'1',SAIG_HTTPS_ORIGIN:'',SAIG_HEADLESS:'1',PORT:String(port),SAIG_DATA:dir}})
 assert(repeat.status===0&&repeat.stdout.includes('已核对入口数量 2'),'启动.cmd 复用同一临时实例失败')
 ok('启动.cmd 无界面复用隔离服务并确认两处入口')
 await manager.selectOption('#seat','08')
 await manager.waitForSelector('img[alt$="08 桌"]')
 const otherCode=new URL(await manager.getAttribute('.qrPanel .btn','href')).searchParams.get('table')
 await manager.selectOption('#seat','06')
 await manager.waitForSelector('img[alt$="06 桌"]')
 const link=await manager.getAttribute('.qrPanel .btn','href')
 assert(new URL(link).searchParams.get('table')===c&&!new URL(link).hash)
 await manager.click('#e4');await manager.fill('#price','11.001');await manager.click('#save')
 await manager.getByText(/最多两位小数/).waitFor();await manager.click('#cancel')
 await api('login',{role:'kitchen',code:fs.readFileSync(path.join(dir,'owner.key'),'ascii')},'',403)
 await api('board',{},'',403);await api('edit',d,k,403);await api('qr',{},k,403)
 await api('monitor',{},k,403);await api('next',{no:2,status:0},o,403)
 await api('shown',{no:2},'',403);await api('ticket',{proof},o,403)
 await api('ticket',{proof},'',403);await api('ticket',{proof,code:otherCode},'',404);await api('ticket',{proof:'0'.repeat(32),code:c},'',404)
 await api('buy',{...stale,note:'不是原备注'},'',409)
 assert((await api('board',{},k)).every(row=>!('proof' in row)))
 await chef.context().setOffline(true)
 await chef.getByText(/连接中断/).waitFor()
 const phone=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true})
 let guestHeaders=0
 phone.on('request',r=>{if(r.headers()['x-session'])guestHeaders++})
 async function scan(){
  const p=await phone.newPage()
  p.on('pageerror',e=>errors.push(String(e)));p.setDefaultTimeout(12000)
  await p.goto(link);await p.waitForSelector('.diner')
  return p
 }
 const g=await scan()
 await g.tap('#p4');await g.tap('#question')
 assert(await g.evaluate(()=>document.querySelector('#select').getBoundingClientRect().bottom<=document.querySelector('#jump').getBoundingClientRect().top),'核单按钮不得遮挡可滚动区域')
 await g.screenshot({path:path.join(shotdir,'15-小屏触控.png')})
 await g.tap('#jump')
 await g.waitForSelector('#review');await g.selectOption('#mode','打包')
 await g.fill('#note','葱花另装');await g.goBack()
 await g.waitForSelector('#select')
 await g.goForward();await g.waitForSelector('#review')
 await g.reload();await g.waitForSelector('#review')
 assert.equal(await g.inputValue('#note'),'葱花另装')
 await g.waitForSelector('#signal')
 await manager.getByText(/未检测到前台后厨屏/).waitFor()
 assert(await g.evaluate(()=>{
  const sig=document.querySelector('#signal').getBoundingClientRect()
  const submit=document.querySelector('#submit').getBoundingClientRect()
  return sig.top>0&&sig.bottom<=innerHeight&&submit.top>=sig.bottom
 }),'后厨离线提示必须可见且不被提交键覆盖')
 await shot(g,'10-断线核单')
 let sent=0
 await g.route('**/api/buy',async route=>{
  sent++
  const response=await route.fetch()
  assert.equal(response.status(),200)
  await sleep(1200);await route.abort('failed')
 })
 await g.tap('#submit')
 assert(await g.isDisabled('#submit'))
 const pos=await g.locator('#submit').boundingBox()
 await g.touchscreen.tap(pos.x+pos.width/2,pos.y+pos.height/2)
 await g.getByText('重试原订单',{exact:true}).waitFor()
 assert.equal(sent,1);await g.close()
 const back=await scan()
 await back.getByText('已提交，等待后厨屏显示').waitFor()
 assert.match(await back.textContent('#track'),/#5/)
 assert.match(await back.textContent('#track'),/葱花另装/)
 const fifth=(await api('board',{},k)).find(x=>x.no===5)
 assert(!fifth.shown&&!fifth.accepted);await api('next',{no:5,status:0},k,409)
 await shot(back,'11-重扫找回未显示')
 const neighbor=await page('?table='+c,'',375)
 await neighbor.waitForSelector('#select');assert(!await neighbor.isVisible('#latest'))
 assert(!await neighbor.locator('saig-collaboration').count())
 await neighbor.close()
 await chef.context().setOffline(false)
 await back.getByText('后厨屏已收到，等待接单').waitFor()
 await chef.locator('#o5:enabled').waitFor()
 await shot(chef,'12-后厨恢复补收')
 await chef.click('#o5')
 await back.getByText('后厨已接单',{exact:true}).waitFor()
 await phone.setOffline(true);await back.waitForSelector('#network')
 await chef.click('#o5')
 await chef.getByText('完成出餐',{exact:true}).waitFor()
 await phone.setOffline(false);await back.getByText('正在制作',{exact:true}).waitFor()
 await back.close();await chef.click('#o5')
 const reopened=await scan()
 await reopened.getByText('已出餐',{exact:true}).waitFor()
 assert.match(await reopened.textContent('#track'),/柜台取餐/)
 await shot(reopened,'13-重扫打包取餐')
 await reopened.tap('#again');await reopened.tap('#p5');await reopened.tap('#jump')
 await reopened.selectOption('#mode','堂食')
 await reopened.route('**/api/buy',r=>r.abort('failed'))
 await reopened.tap('#submit');await reopened.getByText('重试原订单',{exact:true}).waitFor()
 assert.equal((await api('board',{},k)).length,5)
 await reopened.close()
 const retry=await scan()
 await retry.getByText('重试原订单',{exact:true}).waitFor()
 await retry.tap('#submit');await retry.getByText('后厨屏已收到，等待接单').waitFor()
 assert.match(await retry.textContent('#track'),/#6/)
 await retry.tap('#totalOrders');await shot(retry,'14-本桌多单')
 await retry.tap('[data-order="0"]')
 await retry.getByText('已出餐',{exact:true}).waitFor()
 assert.match(await retry.textContent('#track'),/#5/)
 assert.equal(guestHeaders,0)
 retry.once('dialog',d=>d.accept())
 await retry.tap('#forget');await retry.waitForSelector('#select');await retry.close()
 const clean=await scan();await clean.waitForSelector('#select')
 assert(!await clean.isVisible('#latest'))
 await phone.close()
 ok('独立登录、同桌顾客隔离、错角色与错桌拒绝、错金额精度拦截、同凭据改备注拒绝、顾客无工作令牌','桌码来自店主页，顾客匿名，厨房与店主使用各自登录页')
 ok('320×568 浏览器返回前进和刷新，厨房离线，慢响应连点后丢回执，关页重扫找回；厨房恢复，顾客断线重连，再重扫取餐',{order:5,requests:sent,total:1100})
 ok('未送达请求重扫后重试，查看本桌两单并清除入口',{order:6,total:500})
 await verifyPickup({o,k,c,manager,chef,link})
 await manager.close();await chef.close()
 const dbRows=JSON.parse(cp.execFileSync(python,['-B','-c',`
import sqlite3,json,sys
con=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True)
con.row_factory=sqlite3.Row
assert con.execute("pragma integrity_check").fetchone()[0]=='ok'
assert con.execute('select count(distinct proof) from orders').fetchone()[0]==7
rows=[]
for o in con.execute('select no,seat,mode,total,items,status from orders order by no'):
 d=dict(o)
 assert d['total']==sum(i['n']*i['price'] for i in json.loads(d.pop('items')))
 d['events']=[e[0] for e in con.execute('select action from events where ord=? order by id',(o['no'],))]
 rows.append(d)
print(json.dumps(rows))
`,path.join(dir,'store.sqlite').replaceAll('\\','/')],{encoding:'utf8',windowsHide:true}))
 assert.deepEqual(dbRows.map(r=>r.total),[2900,3000,250,2200,1100,500,2700])
 assert.deepEqual(dbRows[4].events,['顾客下单','后厨屏显示','后厨接单','开始制作','出餐完成'])
 assert.deepEqual(dbRows[5].events,['顾客下单','后厨屏显示'])
 ok('只读核验 SQLite 完整性、7 个唯一凭据、逐项重算及事件序列',dbRows)

})

// 地图外网请求全部在浏览器拦截，不提供或伪造设备坐标。
async function verifyPickup({o,k,c,manager,chef,link}){
 const guest=await page('?table='+c,'',320)
 await guest.setViewportSize({width:320,height:568})
 const browserSession=await guest.context().newCDPSession(guest)
 await browserSession.send('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:new URL(link).origin,browserContextId:(await browserSession.send('Target.getTargetInfo')).targetInfo.browserContextId})
 let tileRequests=0,bodyLeaks=0,external=0
 await guest.route(/^https:\/\//,r=>{
  if(r.request().url().startsWith('https://tile.openstreetmap.org/'))tileRequests++
  else external++
  return r.abort('failed')
 })
 guest.on('request',r=>{if(/(latitude|longitude|"lng"|"lat"|accuracy)/i.test(r.postData()||''))bodyLeaks++})
 await guest.tap('#p4');await guest.tap('#p4');await guest.tap('#p5');await guest.tap('#jump')
 await guest.selectOption('#mode','打包')
 await guest.getByText(/门店尚未设置公开取餐点/).waitFor()
 await guest.selectOption('#mode','堂食')
 assert(!await guest.isVisible('#takeout'))
 await api('setPickup',{},k,403);await api('setPickup',{},'',403)
 await manager.setViewportSize({width:375,height:720})
 await manager.click('#setPoint')
 await manager.fill('#lat','95');await manager.fill('#lng','-181')
 await manager.click('#savePoint');await manager.waitForSelector('#address-issue')
 assert.equal(await manager.locator('#edit .issue').count(),4)
 assert(await manager.evaluate(()=>document.activeElement.id==='address'))
 assert(await manager.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1))
 await shot(manager,'17-公开地址待校正')
 // 仅用于临时库坐标计算的公共地标，非商家地址。
 const landmark='埃菲尔铁塔（仅供坐标验收，非商户地址）'
 await manager.fill('#address',landmark);await manager.fill('#lng','2.2945')
 await manager.fill('#lat','48.8584');await manager.check('#verified')
 await manager.click('#savePoint');await manager.getByText(landmark,{exact:true}).waitFor()
 await manager.setViewportSize({width:1366,height:930})
 await manager.reload();await manager.getByText(landmark,{exact:true}).waitFor()
 const point=(await api('menu',{code:c})).pickup
 assert.equal(point.rev,1);assert.equal(point.point.address,landmark)
 await manager.click('#e4');await manager.fill('#specs','细面，宽面');await manager.click('#save')
 await guest.waitForSelector('#spec4')
 assert.match(await guest.textContent('#change'),/单价仍为/)
 assert.match(await guest.textContent('#sum'),/27.00/)
 assert.equal(tileRequests,0)
 assert(!await guest.isVisible('#takeout'))
 await guest.fill('#note','少'.repeat(81));await guest.tap('#submit')
 await guest.waitForSelector('#note-issue')
 assert.equal(await guest.locator('#review .issue').count(),2)
 assert(await guest.evaluate(()=>{
  const field=document.activeElement,r=field.getBoundingClientRect()
  return field.id==='spec4'&&r.top>=0&&r.bottom<=innerHeight
 }))
 await guest.screenshot({path:path.join(shotdir,'18-小屏聚焦缺规格.png')})
 const invalid=await api('buy',{proof:'7'.repeat(32),mode:'堂食',code:c,note:'长'.repeat(81),items:[{id:4,n:2,rev:2}],total:2200},'',400)
 assert.deepEqual(Object.keys(invalid.fields).sort(),['note','spec4'])
 await guest.selectOption('#spec4','宽面')
 assert(!await guest.isVisible('#spec4-issue')&&await guest.isVisible('#note-issue'))
 await guest.fill('#note','分装');await guest.selectOption('#mode','打包')
 await guest.waitForSelector('#takeout .route')
 const obsolete=await api('buy',{code:c,proof:'8'.repeat(32),mode:'打包',items:[{id:4,rev:2,n:1,spec:'宽面'}],total:1100,pickupRev:0},'',409)
 assert.match(obsolete.fields.mode,/取餐点/)
 await manager.click('#sell4');await guest.waitForSelector('#drop4')
 await guest.tap('#submit');await guest.waitForSelector('#drop4-issue')
 assert(await guest.evaluate(()=>document.activeElement.id==='drop4'))
 await guest.reload();await guest.waitForSelector('#drop4')
 assert.match(await guest.textContent('#sum'),/5.00/)
 assert.equal(await guest.inputValue('#note'),'分装')
 await manager.click('#sell4');await guest.waitForSelector('#spec4')
 assert.equal(await guest.inputValue('#spec4'),'宽面')
 assert.match(await guest.textContent('#sum'),/27.00/)
 assert.equal((await api('board',{},k)).length,6)
 ok('320×568 同价新增必选规格，缺规格及超长备注同时拦截，纠正一项保留另一项。售罄后重载保留两份、备注和其他菜，恢复后规格不丢',{before:2700,sold:500,restored:2700})
 const route=new URL(await guest.getAttribute('#takeout .route','href'))
 assert.equal(route.host,'uri.amap.com')
 assert(route.searchParams.get('to').startsWith('2.2945,48.8584,'))
 assert.equal(route.searchParams.get('coordinate'),'wgs84')
 assert(!route.searchParams.has('from')&&!route.href.includes(c))
 await guest.evaluate(()=>Object.defineProperty(window,'isSecureContext',{configurable:true,value:false}))
 await guest.tap('#takeout .locate')
 await guest.getByText(/当前连接不支持定位/).waitFor()
 await guest.reload();await guest.waitForSelector('#takeout .locate')
 assert(await guest.evaluate(()=>window.isSecureContext===true))
 await guest.tap('#takeout .locate')
 await guest.getByText(/未获定位许可/).waitFor();await guest.waitForTimeout(250)
 await guest.tap('#takeout .openMap')
 await guest.locator('#takeout .mapState').filter({hasText:/地图未能加载/}).waitFor({timeout:11500}).catch(async e=>{
   console.log('底图异常',tileRequests,external,await guest.locator('#takeout .mapState').allTextContents(),await guest.locator('#takeout .openMap').allTextContents())
   await shot(guest,'底图诊断')
   throw e
  })
 assert(tileRequests>0);assert(!await guest.isVisible('#takeout .mapCanvas'))
 await shot(guest,'19-定位拒绝与底图失败')
 await guest.context().setOffline(true)
 await guest.tap('#takeout .locate')
 await guest.getByText(/设备离线/).waitFor()
 await guest.context().setOffline(false)
 await guest.tap('#takeout .openMap')
 // 在不访问地图服务的情况下校验经纬度投影、点击换算和测距。
 const projection=await guest.evaluate(()=>{
  const p={lat:48.8584,lng:2.2945},[x,y]=project(p,17),q=unproject(x,y,17)
  return [metersBetween(p,q),metersBetween({lat:0,lng:0},{lat:0,lng:1})]
 })
 assert.deepEqual(projection,[0,111195])
 await guest.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}))
 await guest.tap('#takeout .openMap')
 await guest.waitForFunction(()=>document.querySelector('#takeout .mapState').textContent==='')
 await guest.locator('#takeout .mapCanvas').tap({position:{x:58,y:88}})
 await guest.getByText(/手选起点.*直线约/).waitFor()
 await guest.tap('#takeout .openMap')
 await manager.route(/^https:\/\//,r=>r.abort())
 await manager.route('https://tile.openstreetmap.org/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}))
 await manager.click('#setPoint');await manager.click('#pickMap')
 await manager.waitForFunction(()=>document.querySelector('#editorMap .mapState').textContent==='')
 await manager.locator('.mapCanvas').click({position:{x:90,y:100}})
 assert(+await manager.inputValue('#lng')!==2.2945)
 assert(!await manager.isChecked('#verified'))
 await manager.click('#closePoint')
 await guest.tap('#submit')
 assert.match(await guest.textContent('#change'),/已核对新金额/)
 await guest.tap('#submit')
 await guest.getByText('后厨屏已收到，等待接单').waitFor()
 await chef.locator('#o7:enabled').waitFor()
 assert.match(await chef.textContent('[data-no="7"]'),/宽面/)
 assert.match(await chef.textContent('[data-no="7"]'),/分装/)
 await shot(chef,'20-同价规格到后厨')
 for(const msg of ['后厨已接单','正在制作','已出餐']){
  await chef.click('#o7');await guest.getByText(msg,{exact:true}).waitFor()
 }
 await manager.click('#setPoint')
 manager.once('dialog',d=>d.accept())
 await manager.click('#clearPoint')
 await manager.locator('#pointState').filter({hasText:/尚未设置，打包/}).waitFor()
 await guest.reload();await guest.waitForSelector('#ticketPoint .route')
 assert.equal(await guest.textContent('#ticketPoint .address'),landmark)
 await shot(guest,'21-自提订单保留原入口')
 assert.equal(bodyLeaks,0);assert.equal(external,0)
 await guest.close()
 ok('取餐点仅店主可改，4 项校验、手填、取消地图改点、清除与历史快照通过。不安全上下文分支、拒绝定位、离线、瓦片失败、手选起点和导航终点已核对',{map:'拦截外网，以透明图块检查选点交互；未请求设备坐标或实际导航',projection,bodyLeaks})
 ok('规格和备注进入独立后厨屏，接单至出餐回传，刷新保留原自提地址',{order:7,total:2700})
}

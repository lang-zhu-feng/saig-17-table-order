const code=new URLSearchParams(location.search).get('table'),states=['等待接单','后厨已接单','制作中','已出餐'],main=$('#main')
let seat='06',menu=[],cart={},proof=uid(),dirty=false,question='',lastTicket=null,old='',timer
function content(d){return '<small>'+E(d.kind)+'</small><h3>'+E(d.name)+'</h3><p>'+E(d.taste)+(d.specs?.length?' · 核单选规格':'')+'</p><strong class="money">'+yuan(d.price)+'</strong>'}
async function monitor(){
 const el=$('#monitor')
 if(!el)return
 try{
  const a=await api('monitor')
  el.textContent=(a.recent?'后厨屏在线':'未检测到前台后厨屏，请打开收单页')+'　·　待接 '+a.waiting+' 单'
 }catch(e){el.textContent=e.status===403?'登录失效，请刷新重新登录':'连接中断，正在重试'}
}
async function owner(){
 const selected=seat,obj=await api('qr',{seat:selected})
 if(selected!==seat)return
 menu=obj.menu
 main.innerHTML='<div class="cols"><div class="stack"><section class="hero"><small>陶仙居鱼籽炸酱面　/　营业菜单</small><h1>在售 '+menu.filter(d=>d.active&&!d.sold).length+' 道 · 售罄 '+menu.filter(d=>d.active&&d.sold).length+' 道</h1><p id="monitor" role="status">正在核实后厨连接…</p></section><section class="box pickupSetup"><div><b>打包自提</b><p id="pointState"></p></div><button class="ghost" id="setPoint">设置取餐点</button></section><section class="box"><div class="spread"><h2>门店菜单</h2><button id="new">＋ 新增菜品</button></div><div id="dishes"></div></section></div><section class="box stack qrPanel"><div class="spread"><h2>扫码点单</h2><select aria-label="桌号" id="seat">'+Array.from({length:12},(_,i)=>{const n=String(i+1).padStart(2,'0');return '<option value="'+n+'" '+(n===seat?'selected':'')+'>'+n+' 桌</option>'}).join('')+'</select></div><img id="qr" alt="微信扫码进入 '+seat+' 桌" src="'+obj.image+'"><b>陶仙居 · '+seat+' 桌</b><small>'+ (obj.url.startsWith('http://127.')?'仅限本机 · 手机扫码请停服后用「局域网启动.cmd」':'同一可信网络下，使用微信扫一扫') +'</small><a class="btn" target="_blank" rel="noopener noreferrer" href="'+obj.url+'">打开本桌菜单</a><a href="'+obj.image+'" download="table-'+seat+'.png">下载桌码</a><small class="wrap">'+obj.url+'</small></section></div><dialog id="edit"></dialog>'
 $('#seat').onchange=async e=>{
  const previous=seat
  seat=e.target.value;e.target.disabled=true
  $('.qrPanel').classList.add('loading')
  try{await owner();$('#seat').focus({preventScroll:true})}catch{seat=previous;e.target.value=previous;e.target.disabled=false;$('.qrPanel').classList.remove('loading');say('切换失败，仍为 '+seat+' 桌，请重试',true)}
 }
 monitor();installPoint(obj.pickup)
 $('#dishes').innerHTML=menu.map(d=>'<div class="dish spread"><div><b>'+E(d.name)+'</b>　<span class="money">'+yuan(d.price)+'</span><div><small>'+E(d.taste)+(d.specs?.length?' · '+E(d.specs.join(' / ')):'')+'</small></div></div><div class="row"><span class="'+(d.sold||!d.active?'flag':'pill')+'">'+(!d.active?'已停用':d.sold?'售罄':'在售')+'</span><button class="ghost" id="sell'+d.id+'">'+(d.sold?'恢复':'售罄')+'</button><button id="e'+d.id+'">编辑</button></div></div>').join('')
 if(!menu.length)$('#dishes').innerHTML='<p class="firstDish">菜单为空。点「新增菜品」填写菜名、单价和口味，保存后即可扫码点菜。</p>'
 menu.forEach(d=>{click('#sell'+d.id,async()=>{await api('edit',{...d,sold:1-d.sold});await owner();say(d.name+(d.sold?' 已取消售罄':' 已售罄'))});click('#e'+d.id,()=>edit(d))});click('#new',()=>edit({active:1,kind:'主食',price:0}))
}
function edit(d){
 const dlg=$('#edit')
 dlg.innerHTML='<form class="stack" novalidate><h2>'+(d.id?'编辑菜品':'新增菜品')+'</h2>'+
 field('name','菜名',d.name)+
 '<div class="pair">'+field('kind','类别',d.kind)+field('price','单价（元）',d.price?yuan(d.price).slice(1):'','text','inputmode="decimal"')+'</div>'+
 field('taste','口味说明',d.taste)+field('specs','同价规格（选填）',(d.specs||[]).join('，'))+
 '<small>用逗号分隔，最多 8 个，每个限 12 字。填写后顾客核单时须选一种，同道菜共用该规格。</small>'+
 '<label>状态<select id="active"><option value="1">启用</option><option value="0">停用</option></select></label><span class="danger" role="alert" id="why"></span>'+
 '<div class="row"><button id="save">保存并同步</button><button type="button" class="ghost" id="cancel">取消</button></div></form>'
 $('#active').value=d.active;dlg.showModal()
 click('#cancel',()=>dlg.close())
 click('#save',async()=>{
  const raw=take('price')
  const price=/^\d+(\.\d{1,2})?$/.test(raw)?Math.round(+raw*100):null
  const specs=take('specs')?take('specs').split(/[,，、]/).map(s=>s.trim()):[]
  $('#why').textContent=''
  try{
   await api('edit',{...d,price,specs,name:take('name'),kind:take('kind'),active:+take('active'),taste:take('taste')})
  }catch(e){
   if(!markIssues(e.fields||{}))$('#why').textContent=e.message
   return
  }
  dlg.close()
  try{await owner();say('菜品已保存，顾客菜单将自动更新')}
  catch{say('已保存，列表加载失败，请刷新查看',true)}
 })
}

let serving='live',boardRows=[]
const stageLock=new Set()
function jumpUnseen(){
 const first=boardRows.filter(r=>!r.shown).sort((a,b)=>a.no-b.no)[0]
 if(!first)return
 serving='live'; board(boardRows)
 const card=$('#o'+first.no)?.closest('article')
 if(card)window.scrollTo(0,scrollY+card.getBoundingClientRect().top-80)
}
function cookTicket(r){
 return `<article class="box stack ticket stage${r.status}" data-no="${r.no}"><div class="spread"><h2>#${r.no} · ${r.seat} 桌</h2><span class="pill">${states[r.status]}</span></div>
 <div class="spread"><b>${r.mode}</b><small>下单 ${r.placed.slice(11,19)}${r.status===0?' · <span class="waitTime" data-placed="'+r.placed+'"></span>':''}</small></div>
 <div>${r.items.map(i=>'<div class="spread dish"><strong>'+E(i.name)+(i.spec?' · '+E(i.spec):'')+'</strong><b class="money">× '+i.n+'</b></div>').join('')}</div>
 ${r.note?'<strong class="light">备注　'+E(r.note)+'</strong>':''}
 <div class="spread"><small>合计</small><b>${yuan(r.total)}</b></div>
 ${r.status<3?'<button id="o'+r.no+'" '+(r.shown&&!stageLock.has(r.no)?'':'disabled')+'>'+['接单','开始制作','完成出餐'][r.status]+'</button>':''}
 <small>${r.shown?'屏幕收单 '+r.shown.slice(11,19):'正在确认显示'}${r.accepted?'　人工确认 '+r.accepted.slice(11,19):''}</small></article>`
}
function updateWait(){
 for(const el of all('[data-placed]')){
  const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(el.dataset.placed))/1000))
  el.textContent=seconds<60?'等待 '+seconds+' 秒':'等待 '+Math.floor(seconds/60)+' 分钟'
 }
}
function board(data){
 const active=document.activeElement
 const regain=active?.matches('[data-state]')?'[data-state="'+active.dataset.state+'"]':
  active?.closest('.ticket')?'#'+active.id:''
 boardRows=data
 const count=s=>data.filter(x=>s==='live'?x.status<3:x.status===+s).length
 const group=data.filter(x=>serving==='live'?x.status<3:x.status===+serving)
 if(serving!=='3')group.sort((a,b)=>a.no-b.no)
 main.innerHTML=`<section class="hero spread"><div><small>陶仙居　/　厨房出单台</small><h1>待接 ${count(0)} 单 · 制作队列 ${count(1)+count(2)} 单</h1></div><span class="pill" id="feed">自动收单中</span></section>
 <button id="unseen" class="spaced" ${data.some(r=>!r.shown)?'':'hidden'}>查看未读新单 · ${data.filter(r=>!r.shown).length} 单 ↓</button>
 <nav class="row spaced kitchenFilters">${['live','0','1','2','3'].map((s,i)=>'<button data-state="'+s+'" aria-pressed="'+(s===serving)+'" class="'+(s===serving?'':'ghost')+'">'+['未出餐','待接单','已接单','制作中','近期出餐'][i]+' '+count(s)+'</button>').join('')}</nav>
 <div class="grid spaced kitchenGrid">${group.map(cookTicket).join('')||'<section class="box">此栏暂无订单。新单将自动显示，断线可重新连接。</section>'}</div>`
 all('[data-state]').forEach(b=>b.onclick=()=>{serving=b.dataset.state;board(data)})
 updateWait();$('#unseen').onclick=jumpUnseen
 if(regain){
  const button=$(regain)
  if(button&&!button.disabled)button.focus({preventScroll:true})
  else if(!button)$('[data-state="'+serving+'"]')?.focus({preventScroll:true})
 }
 for(const r of group)click('#o'+r.no,async()=>{
  if(stageLock.has(r.no))return say('进度刚更新，请核对后继续')
  const hadFocus=document.activeElement===$('#o'+r.no)
  stageLock.add(r.no)
  try{
   await api('next',{no:r.no,status:r.status})
   say('#'+r.no+' · '+states[r.status+1]+'，已写入订单')
   await kitchen()
  }catch(e){old='';say(e.status===409?e.message:'操作结果待核实，重连后请查看订单进度',true)}
  finally{setTimeout(()=>{stageLock.delete(r.no);const b=$('#o'+r.no);if(b&&r.shown){b.disabled=false;if(hadFocus&&document.activeElement===document.body)b.focus({preventScroll:true})}},400)}
 })
}
let fetching=false
async function kitchen(){
 if(fetching)return
 fetching=true
 try{
  const data=await api('board',{visible:!document.hidden}),key=JSON.stringify(data)
  if(key!==old){
   if(data.some(r=>!r.shown))serving='live'
   board(data);old=key
  }
  if(document.hidden)return
  const fresh=data.filter(r=>!r.shown)
  if(!fresh.length)return
  if(!['live','0'].includes(serving))return
  await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
  for(const r of fresh){
   const card=$('#o'+r.no)?.closest('article')
   if(document.hidden||!card)continue
   const bounds=card.getBoundingClientRect()
   if(bounds.bottom<=0||bounds.top+Math.min(140,bounds.height)>innerHeight||bounds.top< -10)continue
   const head=card.querySelector('h2').getBoundingClientRect()
   if(!card.contains(document.elementFromPoint(head.left+10,head.top+10)))continue
   await api('shown',{no:r.no});old=''
  }
  if(!old){
   const updated=await api('board',{visible:!document.hidden})
   if(updated.some(r=>!r.shown&&!data.some(d=>d.no===r.no)))serving='live'
   board(updated);old=JSON.stringify(updated)
  }
 }finally{fetching=false}
}
const items=()=>menu.filter(d=>cart[d.id]>0&&!d.sold),total=()=>items().reduce((n,d)=>n+d.price*cart[d.id],0)
const draftKey='cart17-'+code, latestKey='order'+code, recentKey='tickets17-'+code, pendingKey='pending17-'+code
let pending=null,busy=false,confirmAfter=0,view='select',changes='',menuTop=0,recent=[],ticketData=null,storageOK=true
const read=(key,fallback=null)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function storeLocal(key,value){
 try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))}
 catch{storageOK=false}
}
function recentOrders(){
 const list=read(recentKey,[])
 return Array.isArray(list)?list.filter(x=>x&&/^[a-f0-9]{32}$/.test(x.proof)&&Date.now()-x.at<86400000).slice(0,8):[]
}
function remember(proof,r){
 recent=[{proof,no:r.no,total:r.total,at:Date.now(),mode:r.mode||pending?.mode},...recentOrders().filter(x=>x.proof!==proof)].slice(0,8)
 storeLocal(recentKey,recent)
 try{localStorage.setItem(latestKey,proof)}catch{storageOK=false}
}
function drawOrders(){
 const list=recent.filter(x=>x.proof!==lastTicket)
 $('#others').innerHTML=list.map((x,i)=>'<button class="ghost spread" data-order="'+i+'"><span>#'+x.no+'　'+E(x.mode)+' · '+yuan(x.total)+'</span><span>查看 ›</span></button>').join('')
 all('[data-order]').forEach(b=>b.onclick=()=>openTicket(list[+b.dataset.order].proof))
 $('#history').hidden=!list.length
 $('#totalOrders').textContent='本机本桌其他订单（'+list.length+'）'
}
function openTicket(id){
 if(!id||pending)return
 if(lastTicket!==id){
  lastTicket=id;receiptKey='';ticketData=null;$('#ticketPoint').hidden=true
  $('#track').textContent='正在核实订单进度…'
  $('#latest').textContent='查看订单 ›'
 }
 show('receipt')
 drawOrders()
 refreshTicket().catch(()=>setNetwork(false))
}
let picked={},held={},invalid={},collection={rev:0,point:null}
function displayPoint(){
 const root=$('#takeout')
 root.hidden=take('mode')!=='打包'
 if(!root.hidden)renderPickup(root,collection.point)
}
function updatePoint(next){
 if(!next||next.rev===collection.rev||pending)return
 const changed=take('mode')==='打包'&&total()>0
 collection=next
 displayPoint()
 if(changed){
  dirty=true;changes='取餐点已更新，请核对最新地址。'
  draw()
 }
}
function optionsFor(d){
 if(!d.specs?.length)return ''
 return '<label class="spec">'+E(d.name)+' · 规格（必选）<select id="spec'+d.id+'" '+(pending?'disabled':'')+'><option value="">请选择规格</option>'+
 d.specs.map(s=>'<option '+(picked[d.id]===s?'selected':'')+'>'+E(s)+'</option>').join('')+'</select></label>'
}
function validateOrder(){
 invalid={}
 for(const d of items()){
  if(d.specs?.length&&!d.specs.includes(picked[d.id]))invalid['spec'+d.id]='请选择'+d.name+'的规格'
 }
 for(const [key,d] of Object.entries(held))invalid['drop'+key]=d.name+'不可售，请移除此项或等待恢复'
 if(!['堂食','打包'].includes(take('mode')))invalid.mode='请选择堂食或打包'
 if([...take('note')].length>80)invalid.note='备注请缩短至 80 字以内'
 return !markIssues(invalid)
}
function renderHeld(){
 const entries=Object.entries(held)
 $('#held').hidden=!entries.length
 $('#held').innerHTML=entries.map(([key,d])=>'<div class="suspended"><b>'+E(d.name)+' × '+cart[key]+'</b><p>已售罄或停供 · 不计费，恢复供应时保留数量</p><button class="ghost" id="drop'+key+'">移除此项</button></div>').join('')
 for(const [key] of entries)click('#drop'+key,()=>{
  delete cart[key];delete picked[key];delete held[key];delete invalid['drop'+key]
  proof=uid();changes='已移除不可售菜品，请核对剩余菜品和金额。'
  if(!items().length&&!Object.keys(held).length){dirty=false;changes=''}
  draw()
 })
}
function snapshot(){
 return {menu,cart,picked,held,collection,proof,pending,view,dirty,changes,mode:take('mode'),note:$('#note').value,lastTicket}
}
function saveCart(){
 try{sessionStorage.setItem(draftKey,JSON.stringify(snapshot()))}
 catch{storageOK=false}
 $('#storageWarning').hidden=storageOK
}
function clearPending(id){
 if(read(pendingKey)?.pending?.proof===id)storeLocal(pendingKey,null)
}
function restore(s){
 if(!s||!Array.isArray(s.menu)||!s.cart)return
 ;({menu,cart,proof,pending,dirty,changes}=s)
 picked=s.picked||{};held=s.held||{};collection=s.collection||{rev:0,point:null}
 $('#note').value=s.note||'';$('#mode').value=s.mode||'堂食'
 if(pending)$('#problem').textContent='上次提交结果未确认。请重试原订单，无需重新选菜。'
}
function show(next,nav=true){
 const prev=view
 const narrow=matchMedia('(max-width:700px)').matches
 if(view==='select')menuTop=narrow?$('#select').scrollTop:window.scrollY
 document.activeElement?.blur()
 view=pending?'review':next
 for(const name of ['select','review','receipt'])$('#'+name).hidden=name!==view
 $('#jump').hidden=view!=='select'
 $('#toast').hidden=true
 document.body.dataset.view=view
 if(nav){
  const push=view!=='select'&&history.state?.step==='select'
  history[push?'pushState':'replaceState']({step:view},'',location.href)
 }
 saveCart()
 window.scrollTo(0,view==='select'&&!narrow?menuTop:0)
 if(narrow&&view==='select')$('#select').scrollTop=menuTop
 if(view==='review')$('#reviewTitle').focus({preventScroll:true})
 if(prev!=='select'&&view==='select')$('#jump').focus({preventScroll:true})
 if(view==='receipt')$('#again').focus({preventScroll:true})
}
function backToMenu(){
 if(pending)return say('请先核实上次提交结果')
 show('select')
}
function setNetwork(ok){
 const b=$('#network')
 if(!b)return
 b.hidden=ok
 if(!ok)$('#netText').textContent=pending?'网络中断，保留原单，切勿重复点餐。':'连接中断，正在重连。当前内容可能已过期。'
}
let screenRecent=false
function liveTip(){
 const el=$('#liveTip')
 if(!el||!ticketData)return
 el.textContent=ticketData.status===0&&!screenRecent?'后厨屏暂未联机，请向店员出示本单。':''
}
function signal(recent){
 screenRecent=recent
 liveTip()
 const tip=$('#signal')
 tip.hidden=recent
 tip.textContent='暂未检测到后厨屏。可先下单，提交后请向店员确认。'
}

let activeKind='',suggested=[],askId=0,receiptKey=''
function counters(d,prefix=''){
 const n=cart[d.id]||0
 return `<div class="stepper"><button class="ghost" aria-label="减少${E(d.name)}" id="${prefix}m${d.id}" ${n&&!pending?'':'disabled'}>−</button><b>${n}</b><button aria-label="增加${E(d.name)}" id="${prefix}p${d.id}" ${pending||n>=50?'disabled':''}>＋</button></div>`
}
function draw(){
 const focus=document.activeElement
 const focusId=focus?.id
 const kindFocus=focus?.dataset.kind
 const kinds=['',...new Set(menu.map(d=>d.kind))]
 if(!kinds.includes(activeKind))activeKind=''
 $('#kinds').innerHTML=kinds.map((k,i)=>'<button data-kind="'+i+'" aria-pressed="'+(k===activeKind)+'" class="'+(k===activeKind?'':'ghost')+'">'+E(k||'全部')+'</button>').join('')
 all('[data-kind]').forEach(b=>b.onclick=()=>{activeKind=kinds[+b.dataset.kind];draw()})
 const choices=menu.filter(d=>!activeKind||activeKind===d.kind)
 choices.sort((a,b)=>Number(suggested.includes(b.id))-Number(suggested.includes(a.id))||a.sold-b.sold)
 $('#food').innerHTML=choices.map(d=>'<article class="card spread '+(cart[d.id]?'chosen':'')+'"><div>'+content(d)+'</div>'+(d.sold?'<span class="flag">售罄</span>':counters(d))+'</article>').join('')||'<p class="light">暂无供应，请询问店员。</p>'
 const bill=items(),money=yuan(total()),qty=bill.reduce((v,d)=>v+cart[d.id],0)
 $('#bill').innerHTML=bill.map(d=>'<div class="dish"><div class="spread"><b>'+E(d.name)+'</b><b>'+yuan(d.price*cart[d.id])+'</b></div><div class="spread"><small>'+yuan(d.price)+' × '+cart[d.id]+'</small>'+counters(d,'r')+'</div>'+optionsFor(d)+'</div>').join('')
 renderHeld()
 for(const d of bill){
  const el=$('#spec'+d.id)
  if(el)el.onchange=()=>{picked[d.id]=el.value;delete invalid[el.id];proof=uid();saveCart()}
 }
 markIssues(invalid,false)
 menu.forEach(d=>{for(const prefix of ['','r'])for(const [k,x] of [['m',-1],['p',1]])click('#'+prefix+k+d.id,()=>{
  if(pending)return
  cart[d.id]=Math.min(50,Math.max(0,(cart[d.id]||0)+x))
  if(!cart[d.id]){delete picked[d.id];delete invalid['spec'+d.id]}
  if(!items().length&&!Object.keys(held).length){changes='';dirty=false}
  proof=uid();draw()
 })})
 $('#empty').hidden=!!bill.length||!!Object.keys(held).length;$('#details').hidden=!bill.length
 $('#change').textContent=changes
 $('#change').hidden=!!pending||!changes;$('#menuChange').textContent=changes
 $('#jump').classList.toggle('filled',qty>0)
 $('#jump').textContent=qty?'核对订单 · '+qty+' 份　'+money:Object.keys(held).length?'核对订单 · 有停供菜品':'核对订单 · 请先点 ＋ 选菜';$('#sum').textContent=money
 $('#submit').disabled=busy||!bill.length||Date.now()<confirmAfter
 $('#submit').textContent=busy?'正在提交…':pending?'重试原订单':Object.keys(held).length?'处理停供菜品':dirty?'确认调整后的金额　'+money:'确认下单　'+money
 for(const id of ['back','mode','note'])$('#'+id).disabled=!!pending
 if(focus&&!focus.isConnected){
  const next=kindFocus!==undefined?$('[data-kind="'+kindFocus+'"]'):document.getElementById(focusId)
  if(next&&!next.disabled)next.focus({preventScroll:true})
  else if(view==='select')$('#jump').focus({preventScroll:true})
  else if(view==='review')$('#reviewTitle').focus()
 }
 saveCart()
}
async function ask(){
 question=take('question');const id=++askId
 clearIssue($('#question'))
 if(!question||[...question].length>100)return markIssues({question:'请输入 1 至 100 字的菜名、口味或预算'})
 let a
 try{a=await api('ask',{code,q:question})}catch{if(id===askId)markIssues({question:'菜单查询失败，请联网后再点问菜单'});return}
 if(id!==askId||take('question')!==question)return
 suggested=a.ids;activeKind=''
 $('#answer').textContent=a.answer
 draw()
}
function updateMenu(fresh){
 if(pending||JSON.stringify(fresh)===JSON.stringify(menu))return false
 const lines=[],before=total()
 for(const key of Object.keys(cart)){
  if(!cart[key])continue
  const d=held[key]||menu.find(x=>x.id===+key)
  const m=fresh.find(v=>v.id===+key)
  if(!d)continue
  if(!m||m.sold){
   if(!held[key])lines.push(d.name+' 不可售，暂不计费')
   held[key]=d;delete invalid['spec'+key]
   continue
  }
  if(held[key]){
   lines.push(m.name+' 已恢复，保留 '+cart[key]+' 份')
   delete held[key];delete invalid['drop'+key]
  }
  if(d.rev!==m.rev){
   if(m.price!==d.price)lines.push(d.name+' '+yuan(d.price)+' → '+yuan(m.price))
   else lines.push(m.name+' 信息已更新，单价仍为 '+yuan(m.price))
   if(!m.specs?.includes(picked[key])){
    delete picked[key]
    if(m.specs?.length)invalid['spec'+key]=m.name+'规格已更新，请选择'
    else delete invalid['spec'+key]
   }
  }
 }
 menu=fresh
 if(lines.length){
  const delta=total()-before
  dirty=true;changes=lines.join('，')+'。'+(delta?'合计'+(delta>0?'增加':'减少')+yuan(Math.abs(delta))+'。':'')+'请重新核对。'
  $('#problem').textContent=''
 }
 draw();return true
}
let menuRequest=0,ticketRequest=0
async function pollMenu(){
 const request=++menuRequest
 const a=await api('menu',{code})
 if(request!==menuRequest)return
 signal(a.recent);updatePoint(a.pickup)
 if(updateMenu(a.menu)&&question&&take('question'))await ask()
 await refreshTicket()
}
async function refreshTicket(){
 if(lastTicket){
  const id=lastTicket,request=++ticketRequest
  let r
  try{r=await api('ticket',{code,proof:id})}
  catch(e){
   if(e.status!==404)throw e
   if(id!==lastTicket)return
   $('#track').textContent='本桌找不到这张订单，请核对桌码并联系店员。'
   $('#latest').hidden=true
   return
  }
  if(lastTicket!==id||request!==ticketRequest)return
  ticketData=r

  if(JSON.stringify(r)===receiptKey)return
  receiptKey=JSON.stringify(r)
  const stage=r.status?r.status+1:r.shown?1:0
  const headline=['已提交，等待后厨屏显示','后厨屏已收到，等待接单','后厨已接单','正在制作','已出餐'][stage]
  const next=['请保留单号。若长时间没有更新，请向店员确认。','后厨屏已显示这张单，店员尚未确认。','店员已确认菜品与备注，请稍候。','请留意出餐通知。',r.mode==='打包'?'请凭订单号到柜台取餐。':'请留意桌号，如未收到请询问店员。'][stage]
  $('#track').innerHTML=`<div class="spread"><b class="metric">#${r.no}</b><b>${r.seat} 桌 · ${r.mode}</b></div>
   <div class="light"><small>下单成功 · 无需重复提交</small><h2 id="progress">${headline}</h2><p>${next}</p><small id="liveTip"></small></div>
   <div class="steps">${['下单','收到','接单','制作','出餐'].map((x,i)=>'<span class="'+(i<=stage?'done':'')+'">'+x+'</span>').join('')}</div>
   ${r.items.map(i=>'<div class="spread"><b>'+E(i.name)+(i.spec?' · '+E(i.spec):'')+' × '+i.n+'</b><span>'+yuan(i.price*i.n)+'</span></div>').join('')}
   <div class="spread"><b>合计</b><b class="money">${yuan(r.total)}</b></div>
   ${r.note?'<p class="light">备注　'+E(r.note)+'</p>':''}
   <div class="timeline">${r.events.map(e=>'<div class="spread"><span>'+E(e.action)+'</span><time>'+e.at.slice(11,19)+'</time></div>').join('')}</div>`
  $('#ticketPoint').hidden=r.mode!=='打包'
  if(r.mode==='打包')renderPickup($('#ticketPoint'),r.pickup)
  $('#latest').hidden=false;$('#latest').textContent='查看订单 #'+r.no+' · '+['待显示','等待接单','已接单','制作中','已出餐'][stage]+' ›'
  liveTip()
  if(view==='select'&&stage>=2)say('#'+r.no+' '+headline)
  drawOrders()
 }
}
async function submit(){
 if(busy||!total())return
 const unresolved=read(pendingKey)
 if(!pending&&unresolved?.pending?.code===code){
  restore(unresolved);show('review');draw();return
 }
 if(!pending){
  for(const el of all('#review [aria-invalid]'))clearIssue(el)
  if(!validateOrder())return
 }
 if(!pending&&items().length>40)return say('每单最多 40 种菜，请分单提交',true)
 document.activeElement?.blur()
 if(Date.now()<confirmAfter)return
 if(!pending&&dirty){
  clearIssue($('#mode'));invalid={}
  dirty=false;changes='已核对新金额。请再次点「确认下单」。'
  confirmAfter=Date.now()+550
  draw();setTimeout(draw,580);return
 }
 busy=true;$('#problem').textContent=''
 pending=pending||{code,proof,pickupRev:collection.rev,items:items().map(d=>({id:d.id,rev:d.rev,n:cart[d.id],...(d.specs?.length?{spec:picked[d.id]}:{})})),total:total(),mode:take('mode'),note:take('note')}
 storeLocal(pendingKey,snapshot())
 draw()
 let r
 try{r=await api('buy',pending)}
 catch(e){
  busy=false
  if(e.status>=400&&e.status<500){
   clearPending(pending.proof);pending=null
   try{const current=await api('menu',{code});updatePoint(current.pickup);updateMenu(current.menu)}catch{}
   invalid={}
   for(const [k,v] of Object.entries(e.fields||{})){
    const key=k.replace(/^spec/,'')
    invalid[held[key]?'drop'+key:k.startsWith('spec')&&!$('#'+k)?'rp'+key:k]=v
   }
   $('#problem').textContent=Object.keys(invalid).length?'':e.message+'。请核对后再提交。'
  }else $('#problem').textContent='未收到回执，订单可能已送达。请检查网络，点「重试原订单」查询并重试，请勿另开新单。'
  draw()
  if(!markIssues(invalid)&&Object.keys(invalid).length){
   $('#problem').textContent=Object.values(invalid).join('。')
   $('#problem').scrollIntoView({block:'center'})
  }
  return
 }
 await finishOrder(r)
}
async function finishOrder(r){
 busy=false;lastTicket=pending.proof;receiptKey=''
 remember(lastTicket,r)
 clearPending(lastTicket)
 pending=null;proof=uid();cart={};dirty=false;changes='';held={};picked={};invalid={};$('#ticketPoint').hidden=true
 $('#note').value=''
 drawOrders()
 $('#track').textContent='订单 #'+r.no+'　'+r.seat+' 桌　'+yuan(r.total)+' · 正在获取进度'
 $('#latest').textContent='查看订单 #'+r.no+' ›';$('#latest').hidden=false
 show('receipt');draw()
 try{await pollMenu()}catch{say('下单成功，正在重新获取进度',true)}
}
async function diner(){
 const a=await api('menu',{code});seat=a.seat
 $('#status').innerHTML='<button class="ghost" id="large">大字模式</button>'
 click('#large',()=>{$('#large').textContent=document.body.classList.toggle('big')?'标准字号':'大字模式'})
 main.innerHTML='<div class="diner"><div class="warning" id="network" hidden role="alert"><span id="netText"></span><button id="retry">重连</button></div><p id="storageWarning" hidden class="warning">本机无法保存进度。请保留当前页，并记下单号。</p><div id="select" class="stack"><button id="latest" class="ghost" hidden></button><section class="hero"><div class="spread"><h1>'+seat+' 桌 · 选菜</h1><small>堂食 · 打包自提</small></div><div class="row quick"><button data-q="20元内不辣的主食">不辣主食</button><button data-q="推荐微辣的拌面">微辣拌面</button><button data-q="6元内的小食">小食 ≤6元</button></div><div class="row spaced"><input id="question" class="grow" placeholder="20 元内有不辣的吗？" aria-label="询问菜单"><button id="ask">问菜单</button></div><p id="answer" aria-live="polite"></p></section><div class="danger" id="menuChange" role="status"></div><nav id="kinds" class="row" aria-label="菜品分类"></nav><div id="food" class="stack"></div></div><button id="jump"></button>'+
 '<section class="box stack" id="review" hidden><div class="spread"><button id="back" class="ghost">‹ 返回选菜</button><span class="pill">'+seat+' 桌</span></div><div class="spread"><h1 id="reviewTitle" tabindex="-1">核对订单</h1><b id="sum" class="money metric"></b></div><div class="danger light" id="change" role="alert" hidden></div><div id="held" hidden></div><div id="empty" class="stack"><p>还没有选菜。点菜名旁的「＋」加入购物车。</p><button id="choose">去选菜</button></div><div id="details" class="stack"><div class="warning" id="signal" role="status" hidden></div><div id="bill"></div><label>用餐方式<select id="mode"><option>堂食</option><option>打包</option></select></label><div class="pickup" id="takeout" hidden></div>'+field('note','给后厨的备注','','text','enterkeyhint="done" placeholder="例如：酱料另装"')+'<small>确认后发送到后厨，本页不收款。</small><div id="problem" class="danger" role="alert"></div><button id="submit">确认下单</button></div></section>'+
 '<section class="stack" id="receipt" hidden><div class="spread"><button id="again" class="ghost">‹ 返回菜单</button><button id="sync" class="ghost">刷新进度</button></div><div id="track" class="box stack" aria-live="polite"></div><div class="pickup" id="ticketPoint" hidden></div><details id="history"><summary id="totalOrders"></summary><div class="stack" id="others"></div></details><small>同一浏览器重扫此桌码可找回近 24 小时内的 8 笔订单。请勿清除浏览器数据。</small><button class="ghost" id="forget">清除本机订单入口</button></section></div>'
 all('[data-q]').forEach(b=>click('[data-q="'+b.dataset.q+'"]',async()=>{$('#question').value=b.dataset.q;await ask()}))
 $('#question').oninput=()=>{askId++;suggested=[];question='';$('#answer').textContent='';draw()}
 click('#ask',ask);$('#question').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#ask').click()}
 $('#note').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
 $('#note').oninput=()=>{delete invalid.note;saveCart()}
 $('#mode').onchange=()=>{delete invalid.mode;displayPoint();saveCart()}
 function fitKeyboard(){
  const v=window.visualViewport
  if(!v)return
  if(document.activeElement===$('#question')&&v.scale===1){
   document.body.style.setProperty('--usable-height',Math.round(v.height)+'px')
   if(v.height<450)$('#question').scrollIntoView({block:'center'})
  }else document.body.style.removeProperty('--usable-height')
 }
 if(window.visualViewport){
  window.visualViewport.addEventListener('resize',fitKeyboard)
  window.visualViewport.addEventListener('scroll',fitKeyboard)
  $('#question').onfocus=fitKeyboard
  $('#question').onblur=()=>document.body.style.removeProperty('--usable-height')
 }
  // 在软键盘收起、可视高度改变之前响应轻触，拖动时保留正常滚动。
 const jump=$('#jump')
 let touchStart
 jump.addEventListener('touchstart',e=>{touchStart=e.touches.length===1?e.touches[0]:null},{passive:true})
 jump.addEventListener('touchend',e=>{
  const t=e.changedTouches[0]
  if(!touchStart||e.touches.length||Math.hypot(t.clientX-touchStart.clientX,t.clientY-touchStart.clientY)>12)return
  touchStart=null
  if(e.cancelable)e.preventDefault()
  show('review')
 },{passive:false})
 jump.onclick=()=>{if(view==='select')show('review')}
 $('#back').onclick=$('#choose').onclick=$('#again').onclick=backToMenu
 $('#latest').onclick=()=>openTicket(lastTicket)
 $('#submit').onclick=submit
 click('#retry',async()=>{try{await pollMenu();setNetwork(true);say('连接已恢复')}catch{setNetwork(false);say('仍未连接，请检查网络',true)}})
 click('#sync',async()=>{try{await refreshTicket();setNetwork(true);say('已核实订单进度')}catch{setNetwork(false)}})
 click('#forget',()=>{
  if(!confirm('清除本机本桌的订单入口？清除后无法通过重扫找回，已提交的订单仍会制作。'))return
  storeLocal(recentKey,null);storeLocal(latestKey,null)
  recent=[];lastTicket=null;receiptKey='';ticketData=null
  $('#latest').hidden=true;$('#track').textContent=''
  drawOrders();show('select');say('已清除本机订单入口')
 })
 let saved
 try{saved=JSON.parse(sessionStorage.getItem(draftKey))}catch{storageOK=false}
 recent=recentOrders()
 if(!read(recentKey)&&!recent.length){
  try{lastTicket=localStorage.getItem(latestKey)}catch{storageOK=false}
 }else{
  lastTicket=recent.find(x=>x.proof===saved?.lastTicket&&saved?.view==='receipt')?.proof||recent[0]?.proof
  storeLocal(recentKey,recent)
  if(!lastTicket)storeLocal(latestKey,null)
 }
 const lost=read(pendingKey)
 const recovered=lost?.pending?.code===code&&!saved?.pending
 restore(recovered?lost:saved)
 signal(a.recent);if(!saved&&!recovered)collection=a.pickup||collection;updatePoint(a.pickup);displayPoint();updateMenu(a.menu);draw();drawOrders()
 const initial=pending||saved?.view==='review'?'review':lastTicket&&(!saved||saved.view==='receipt')?'receipt':'select'
 if(!history.state?.step){
  history.replaceState({step:'select'},'',location.href)
  if(initial!=='select')history.pushState({step:initial},'',location.href)
 }
 history.scrollRestoration='manual'
 show(initial,false)
 if(lastTicket)$('#track').textContent='正在读取本桌订单…'
 window.addEventListener('popstate',e=>{
  if(pending){show('review');say('请先核实上次提交结果');return}
  const state=e.state?.step
  show(state==='receipt'&&lastTicket?'receipt':state==='review'&&total()?'review':'select',false)
 })
 if(recovered){
  busy=true;draw()
  try{
   const r=await api('ticket',{proof:pending.proof,code})
   await finishOrder(r)
  }catch(e){busy=false;draw();if(e.status!==404)setNetwork(false)}
 }
}
function retryScreen(error){
 main.innerHTML='<section class="box narrow stack"><h2>'+(error.status===403?'请核对入口':'暂时无法连接')+'</h2><p>'+(error.status===403?E(error.message):'请检查与门店的网络连接。重新连接后可继续核对原单。')+'</p><button id="reconnect">重新连接</button></section>'
 $('#reconnect').onclick=()=>location.reload()
 window.addEventListener('online',()=>location.reload(),{once:true})
}
boot(async()=>{
 let job
 document.body.dataset.area=staff?area:code?'diner':area
 if(staff&&who!==area)return login()
 if(staff){
  $('.title').textContent=area==='owner'?'陶仙居 · 店主管理':'陶仙居 · 后厨收单'
  // 工作台仅使用本店的身份和订单事件。
 }
 if(area==='owner'){await owner();setInterval(monitor,3000);return}
 if(area==='kitchen')job=kitchen
 else if(code){await diner();job=pollMenu}
 else{main.innerHTML='<section class="box narrow"><h2>微信扫一扫桌码，即可点菜</h2><p>顾客无需注册。请扫餐桌上的二维码，按桌号点菜。下方仅供工作人员登录。</p><div class="row"><a class="btn" href="?view=owner">店主后台</a><a class="btn ghost" href="?view=kitchen">后厨屏</a></div></section>';return}
 let running=false
 async function run(){
  if(running)return
  running=true
  clearTimeout(timer)
  let again=true
  try{
   await job();setNetwork(true)
   if($('#feed')){$('#feed').textContent='自动收单中';updateWait()}
  }catch(e){
   old=''
   if(e.status===403){
    again=false
    if(staff){sessionStorage.removeItem(sKey);location.reload();return}
    retryScreen(e);return
   }
   if(!staff)setNetwork(false)
   else if($('#feed'))$('#feed').textContent='连接中断 · 正在重连'
   else main.innerHTML='<section class="box">后厨屏正在重连，请保持前台。</section>'
  }finally{running=false;if(again)timer=setTimeout(run,900)}
 }
 window.addEventListener('online',run)
 window.addEventListener('offline',()=>setNetwork(false))
 window.addEventListener('pageshow',e=>{if(e.persisted)run()})
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()})
 run()
}).catch(retryScreen)



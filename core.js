const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q)),E=x=>String(x??'').replace(/[&<>"']/g,i=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[i])),yuan=v=>'¥'+(Number(v)/100).toFixed(2),uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join('');
let who='guest',tt;const area=new URLSearchParams(location.search).get('view')||'home',sKey='s'+location.port+area;
const staff=['owner','kitchen'].includes(area)
const token=()=>staff?sessionStorage.getItem(sKey)||'':'';
async function api(task,data={}){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000)
 try{
 const res=await fetch('/api/'+task,{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','X-Session':token()},body:JSON.stringify(data)});
 const a=await res.json();if(!res.ok)throw Object.assign(Error(a.error||'操作未成功'),{status:res.status,fields:a.fields||{}});return a
 }catch(e){if(e.status)throw e;throw Error('暂时无法连接，请检查网络后重试')}finally{clearTimeout(timeout)}
}
function say(s,error=false){let b=$('#toast');b.textContent=s;b.hidden=false;b.className=error?'bad':'';clearTimeout(tt);tt=setTimeout(()=>b.hidden=true,4500)}
function click(sel,fn){const b=$(sel);if(!b)return;b.onclick=async e=>{e.preventDefault();if(b.getAttribute('aria-busy')==='true')return;b.setAttribute('aria-busy','true');try{await fn(e)}catch(ex){say(ex.message,true)}finally{b.removeAttribute('aria-busy')}}}
function field(id,label,value='',type='text',attrs=''){return '<label>'+E(label)+'<input id="'+id+'" type="'+type+'" value="'+E(value)+'" '+attrs+'></label>'}
function take(id){return $('#'+id).value.trim()}
function blobSave(raw,filename,type='text/plain;charset=utf-8'){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([raw],{type}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function table(head,body){return '<div class="scroll"><table><thead><tr>'+head.map(h=>'<th>'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
function tabs(options,sel,fn){$('#tabs').innerHTML=Object.entries(options).map(([k,v])=>'<button data-tab="'+k+'" class="'+(sel===k?'active':'')+'">'+E(v)+'</button>').join('');all('[data-tab]').forEach(b=>b.onclick=()=>Promise.resolve(fn(b.dataset.tab)).catch(e=>say(e.message,true)))}
// 错误由对应控件持有，保留其他字段的内容与提示。
function clearIssue(el){
 if(!el)return
 const tag=document.getElementById(el.id+'-issue')
 if(tag)tag.remove()
 el.removeAttribute('aria-invalid');el.removeAttribute('aria-errormessage')
}
function markIssues(errors,focus=true){
 let first
 for(const [key,message] of Object.entries(errors)){
  const el=document.getElementById(key)
  if(!el)continue
  clearIssue(el)
  const tag=document.createElement('small')
  tag.id=key+'-issue';tag.className='issue';tag.setAttribute('role','alert');tag.textContent=message
  el.setAttribute('aria-invalid','true');el.setAttribute('aria-errormessage',tag.id)
  el.after(tag)
  if(!first||el.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_FOLLOWING)first=el
 }
 if(first&&focus){
  first.focus({preventScroll:true})
  first.scrollIntoView({block:'center',inline:'nearest'})
 }
 return !!first
}
for(const evt of ['input','change'])document.addEventListener(evt,e=>{
 if(e.target.getAttribute('aria-invalid'))clearIssue(e.target)
},true)
function login(message=''){
 const label=area==='kitchen'?'后厨':'店主'
 $('#main').innerHTML='<section class="box narrow stack"><small>陶仙居 · '+label+'工作台</small><h2>'+label+'登录</h2><p>请使用店主分配的'+label+'凭据。顾客扫桌码即可点菜，无需注册。</p>'+field('code',label+'工作凭据','','password','autocomplete="off"')+'<button id="signin">登录'+label+'工作台</button><a href="?view='+(area==='kitchen'?'owner':'kitchen')+'">切换到'+(area==='kitchen'?'店主':'后厨')+'登录</a></section>'
 if(message)markIssues({code:message})
 $('#code').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#signin').click()}
 click('#signin',async()=>{
  if(!take('code'))return markIssues({code:'请输入'+label+'工作凭据'})
  try{await enter(take('code'));location.reload()}
  catch(e){$('#code').value='';markIssues({code:e.message})}
 })
}
async function enter(code){const a=await api('login',{code,role:area});sessionStorage.setItem(sKey,a.token);who=a.role}
async function boot(start){
 if(!staff)return start()
 if(location.hash)history.replaceState(null,'',location.pathname+location.search)
 who=(await api('me')).role;
 if(who!==area){sessionStorage.removeItem(sKey);who='guest'}
 if(who!=='guest'){$('#logout').hidden=false;click('#logout',async()=>{await api('logout');sessionStorage.removeItem(sKey);location.reload()})}
 await start()
}
window.addEventListener('unhandledrejection',()=>say('操作未完成，请检查连接后重试',true))

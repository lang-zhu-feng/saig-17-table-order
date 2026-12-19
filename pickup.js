// WGS84 经纬度与 256 像素 Web Mercator 瓦片。仅用户主动打开地图后请求底图。
function project(point,z){
 const n=256*2**z
 return [n*(point.lng+180)/360,n*(1-Math.asinh(Math.tan(point.lat*Math.PI/180))/Math.PI)/2]
}
function unproject(x,y,z){
 const n=256*2**z
 return {lng:((x/n*360%360+360)%360)-180,lat:Math.max(-85,Math.min(85,Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI))}
}
function metersBetween(a,b){
 const rad=Math.PI/180
 const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2
 return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(h))))
}
function distanceText(from,to){
 const m=metersBetween(from,to)
 return '距取餐点直线约 '+(m<1000?m+' 米':(m/1000).toFixed(2)+' 公里')+'，实际步行距离以路线为准。'
}
function coordinateMap(container,point,onPick){
 const edit=!!onPick
 container.innerHTML='<div class="mapCanvas" tabindex="0" role="group" aria-label="取餐点地图，方向键平移，回车选择中心"><div class="tiles"></div><a target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></div>'+
 '<div class="row tools"><button type="button" class="ghost minus" aria-label="缩小地图">−</button><button type="button" class="ghost plus" aria-label="放大地图">＋</button><button type="button" class="ghost resetMap">回到中心</button></div>'+
 '<small class="scale"></small><p class="mapState" role="status"></p><button type="button" class="reloadTiles ghost" hidden>重试地图</button>'
 const el=s=>container.querySelector(s),canvas=el('.mapCanvas'),layer=el('.tiles'),status=el('.mapState')
 let center=point||{lng:104,lat:35},z=point?17:4,selected=edit?point:null,run=0
 function render(){
  const job=++run
  canvas.onclick=null;canvas.hidden=false;el('.tools').hidden=false;el('.scale').hidden=false
  const w=canvas.clientWidth,h=canvas.clientHeight
  const [cx,cy]=project(center,z),left=cx-w/2,top=cy-h/2
  layer.replaceChildren()
  el('.minus').disabled=z<=2;el('.plus').disabled=z>=19
  el('.scale').textContent='缩放 '+z+' 级 · '+(edit?'轻点选取公开入口，放大后核实':'红点为取餐点，轻点选出发点')
  el('.reloadTiles').hidden=true
  status.textContent='正在加载地图…'
  let pending=0,failed=false
  function fail(){
   if(job!==run||!canvas.isConnected||failed)return
   failed=true;canvas.hidden=true;el('.tools').hidden=true;el('.scale').hidden=true
   status.textContent='地图未能加载，请检查网络后重试。'+(edit?'也可手动输入 WGS84 坐标。':'可按公开地址找店或使用导航。')
   el('.reloadTiles').hidden=false
  }
  if(!navigator.onLine){fail();return}
  for(let x=Math.floor(left/256);x*256<left+w;x++){
   for(let y=Math.floor(top/256);y*256<top+h;y++){
    if(y<0||y>=2**z)continue
    const tile=new Image()
    tile.draggable=false;tile.alt='';tile.referrerPolicy='origin'
    tile.style.left=(x*256-left)+'px';tile.style.top=(y*256-top)+'px'
    pending++
    tile.onload=()=>{if(job===run&&!--pending&&!failed)status.textContent=''}
    tile.onerror=fail
    tile.src='https://tile.openstreetmap.org/'+z+'/'+((x+2**z)%2**z)+'/'+y+'.png'
    layer.append(tile)
   }
  }
  setTimeout(()=>{if(job===run&&pending&&!failed)fail()},10000)
  function pin(p,cls){
   if(!p)return
   const [x,y]=project(p,z),dot=document.createElement('span')
   dot.className='mapPin '+cls;dot.style.left=(x-left)+'px';dot.style.top=(y-top)+'px'
   layer.append(dot)
  }
  if(!edit)pin(point,'')
  pin(selected,edit?'':'origin')
  canvas.onkeydown=e=>{
   if(failed||pending)return
   const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
   if(e.target!==canvas||(!direction&&e.key!=='Enter'))return
   e.preventDefault()
   if(direction){
    center=unproject(cx+direction[0]*48,cy+direction[1]*48,z)
    render()
   }else selectAt(cx,cy)
  }
  function selectAt(x,y){
   selected=unproject(x,y,z)
   center=selected
   if(edit)onPick(selected)
   else container.parentNode.querySelector('.distance').textContent='手选起点 · '+distanceText(selected,point)
   render()
  }
  canvas.onclick=e=>{
   if(e.target.closest('a')||failed||pending)return
   const box=canvas.getBoundingClientRect()
   selectAt(e.clientX-box.left+left,e.clientY-box.top+top)
  }
 }
 el('.minus').onclick=()=>{z--;render()}
 el('.plus').onclick=()=>{z++;render()}
 el('.resetMap').onclick=()=>{center=point||{lng:104,lat:35};z=point?17:4;render()}
 el('.reloadTiles').onclick=render
 render()
}
function pickupEditor(config){
 const dialog=$('#edit'),p=config.point
 dialog.innerHTML='<form class="stack" novalidate><h2>打包自提 · 公开取餐点</h2><small>仅发布门店对外开放的入口。未设置时，顾客仍可下单。</small>'+
 field('address','取餐地址与入口',p?.address||'')+
 '<div class="pair">'+field('lng','经度（WGS84）',p?.lng??'')+field('lat','纬度（WGS84）',p?.lat??'')+'</div>'+
 '<button type="button" id="pickMap" class="ghost">打开地图选点</button><small>打开后由 OpenStreetMap 加载底图。也可直接填写经纬度。</small><div id="editorMap"></div>'+
 '<label class="check"><input id="verified" type="checkbox">我已核对入口和坐标，确认可对外公开</label>'+
 '<div id="pointProblem" role="alert" class="danger"></div><div class="row"><button id="savePoint">保存取餐点</button><button id="closePoint" class="ghost" type="button">取消</button></div>'+
 (p?'<button type="button" class="ghost" id="clearPoint">停止展示取餐点</button>':'')+'</form>'
 dialog.showModal()
 const coords=()=>{
  const data={}
  for(const k of ['lat','lng'])data[k]=/^-?\d+(?:\.\d+)?$/.test(take(k))?Number(take(k)):null
  return data
 }
 const reset=()=>{$('#verified').checked=false;$('#pointProblem').textContent=''}
 for(const key of ['address','lng','lat'])$('#'+key).oninput=()=>{reset();if(key!=='address')$('#editorMap').replaceChildren()}
 $('#pickMap').onclick=()=>{
  const c=coords()
  const valid=c.lat!==null&&c.lng!==null&&Math.abs(c.lat)<=85&&Math.abs(c.lng)<=180
  coordinateMap($('#editorMap'),valid?c:null,next=>{
   reset()
   for(const k of ['lng','lat']){$('#'+k).value=next[k].toFixed(6);clearIssue($('#'+k))}
  })
  $('#editorMap').scrollIntoView({block:'nearest'})
 }
 $('#closePoint').onclick=()=>dialog.close()
 async function save(clear=false){
  $('#pointProblem').textContent=''
  const data=clear?{clear:true}:{...coords(),address:take('address'),verified:$('#verified').checked}
  try{
   const saved=await api('setPickup',{...data,rev:config.rev})
   dialog.close()
   installPoint(saved)
   say(clear?'已停止展示，新订单不再使用此点':'已保存，顾客选择打包即可查看')
  }catch(e){
   if(!markIssues(e.fields||{}))$('#pointProblem').textContent=e.message
  }
 }
 click('#savePoint',()=>save())
 click('#clearPoint',()=>{if(confirm('停止在新订单展示此取餐点？已下单的凭证保留原地址。'))return save(true)})
}
function installPoint(config){
 $('#pointState').textContent=config.point?.address||'尚未设置，打包顾客需向店员询问'
 $('#setPoint').textContent=config.point?'修改取餐点':'设置取餐点'
 $('#setPoint').onclick=()=>pickupEditor(config)
}

function renderPickup(root,point){
 const signature=JSON.stringify(point||null)
 if(root.dataset.point===signature)return
 root.dataset.point=signature
 if(!point){
  root.innerHTML='<strong>打包自提</strong><p>门店尚未设置公开取餐点，请向店员确认取餐位置。</p>'
  return
 }
 const url='https://uri.amap.com/navigation?to='+point.lng+','+point.lat+',%E5%8F%96%E9%A4%90%E7%82%B9&mode=walk&coordinate=wgs84&callnative=0&src=taoxianju'
 root.innerHTML='<strong>取餐点 · 店主提供</strong><p class="address">'+E(point.address)+'</p>'+
 '<div class="row"><button class="locate ghost">定位算距离</button><button class="openMap ghost">地图选起点</button></div>'+
 '<p role="status" class="distance"></p><div class="pointMap"></div>'+
 '<a class="route btn" target="_blank" rel="noopener noreferrer" href="'+url+'">高德步行导航 ↗</a>'+
 '<small>定位只在本机计算。展开地图会加载 OpenStreetMap 底图。导航仅传门店终点，若微信无法打开，请长按复制地址到地图。</small>'
 const output=root.querySelector('.distance'),locate=root.querySelector('.locate')
 if(!window.isSecureContext)output.textContent='当前连接不支持设备定位。可以手选起点或复制地址。'
 root.querySelector('.openMap').onclick=e=>{
  const pane=root.querySelector('.pointMap')
  if(pane.childElementCount){pane.replaceChildren();e.currentTarget.textContent='地图选起点';return}
  coordinateMap(pane,point)
  e.currentTarget.textContent='收起地图'
  pane.scrollIntoView({block:'nearest'})
 }
 root.querySelector('.route').onclick=e=>{
  if(!navigator.onLine){e.preventDefault();output.textContent='网络已断开，请按地址找店或联网后重试导航。'}
 }
 locate.onclick=()=>{
  const unavailable=message=>{locate.disabled=false;output.textContent=message+'。可手选起点或复制地址找店。'}
  if(!navigator.onLine)return unavailable('设备离线，请联网重试')
  if(!window.isSecureContext)return unavailable('当前连接不支持定位，请使用安全连接')
  if(!navigator.geolocation)return unavailable('浏览器未提供定位')
  locate.disabled=true;output.textContent='正在请求本次定位…'
  try{
   navigator.geolocation.getCurrentPosition(({coords})=>{
    locate.disabled=false
    output.textContent='设备定位 · '+distanceText({lat:coords.latitude,lng:coords.longitude},point)+' 定位精度约 '+Math.ceil(coords.accuracy)+' 米。'
   },e=>unavailable(({1:'未获定位许可',2:'暂时无法获取位置',3:'定位超时，请重试'})[e.code]||'定位不可用'),{timeout:9000,maximumAge:0,enableHighAccuracy:false})
  }catch{unavailable('浏览器限制定位')}
 }
}

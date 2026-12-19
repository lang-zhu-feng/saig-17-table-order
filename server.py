from base import *
from table_png import table_image
ROLES={'owner':'店主','kitchen':'后厨'}
OPEN=[('?view=owner','owner'),('?view=kitchen','kitchen')]
READ=('menu','ticket','board','qr','ask','monitor')
BAD=r'第一|最正宗|最[好强佳]|顶级|国家级|全网首|治疗|疗效|功效|保健|养胃|减肥|降血压|治病|抗癌|祖传秘方|绝对|百分百'
# 只反映近期有前台工作屏轮询，不代替单据的可见回执或人工确认。
last_screen=None
def screen_recent():
    return last_screen is not None and time.monotonic()-last_screen<6

def init(db):
    db.executescript("""
    create table if not exists tables(code text primary key,seat text unique);
    create table if not exists menu(id integer primary key,name text unique,price integer,taste text,kind text,active int,sold int,rev int);
    create table if not exists orders(no integer primary key autoincrement,proof text unique,seat text,mode text,items text,total int,note text,status int,placed text,shown text,accepted text);
    create table if not exists events(id integer primary key,ord int references orders,action text,at text);
    """)
    if not one(db,'select * from tables'):
        db.executemany('insert into tables values (?,?)',[(uid(),str(i).zfill(2)) for i in range(1,13)])
    # 只扩展既有库，不写入预置营业数据。
    if 'specs' not in {r['name'] for r in rows(db,'pragma table_info(menu)')}:
        db.execute("alter table menu add column specs text not null default '[]'")
    if 'pickup' not in {r['name'] for r in rows(db,'pragma table_info(orders)')}:
        db.execute("alter table orders add column pickup text")
    db.execute("create table if not exists pickup(id integer primary key,rev integer,point text)")
    db.execute("insert or ignore into pickup values(1,0,null)")

def getmenu(db):
    dishes=rows(db,'select * from menu order by id')
    for d in dishes:d['specs']=json.loads(d['specs'])
    return dishes

def pickup(db):
    r=one(db,'select rev,point from pickup where id=1')
    return dict(rev=r['rev'],point=json.loads(r['point']) if r['point'] else None)

def check_fields(errors,status=400):
    if errors:raise Problem('请按标注修改后重试',status,errors)

def short(v,limit):
    return isinstance(v,str) and 0<len(v.strip())<=limit

def public_point(db,a):
    errors={}
    if a.get('clear') is True:
        point=None
    else:
        if not short(a.get('address'),96):errors['address']='请填公开取餐地址和入口，限 96 字'
        elif re.search(BAD,a['address']):errors['address']='请只填写地址和入口信息'
        for key,label,limit in [('lng','经度',180),('lat','纬度',85)]:
            v=a.get(key)
            if type(v) not in (float,int) or not -limit<=v<=limit:
                errors[key]=f'{label}须在 -{limit} 至 {limit} 之间'
        if a.get('lat')==0 and a.get('lng')==0:errors['lat']='请核实取餐位置，不能使用默认零点'
        if a.get('verified') is not True:errors['verified']='请核对坐标并确认该地点可公开'
        check_fields(errors)
        point=pack(dict(address=a['address'].strip(),lat=round(a['lat'],6),lng=round(a['lng'],6)))
    changed=db.execute('update pickup set point=?,rev=rev+1 where id=1 and rev=?',(point,a.get('rev')))
    need(changed.rowcount,'取餐点已被更新，请刷新后核对再保存',409)
    return pickup(db)

def edit_dish(db,a):
    errors={}
    for key,title,limit in [('name','菜名',28),('kind','类别',12),('taste','口味说明',50)]:
        if not short(a.get(key),limit):errors[key]=f'请填写{title}，限 {limit} 字'
        elif re.search(BAD,a[key]):errors[key]=f'{title}请去掉夸大或功效描述'
    if 'name' not in errors and one(db,'select id from menu where name=? and id<>?',a['name'].strip(),a.get('id') or 0):
        errors['name']='已有同名菜品，请换名或编辑原菜品'
    if type(a.get('price')) is not int or not 1<=a['price']<=200000:
        errors['price']='请输入 0.01 至 2000 元，最多两位小数'
    specs=a.get('specs',[])
    if not isinstance(specs,list) or len(specs)>8 or any(not short(s,12) or re.search(BAD,s) or re.search('[,，、]',s) for s in specs):
        errors['specs']='请用逗号分隔 1 至 8 个普通规格，每项 1 至 12 字'
    else:
        specs=[s.strip() for s in specs]
        if len(set(specs))!=len(specs):errors['specs']='请删除重复规格'
    for key in ['active','sold']:
        if type(a.get(key,0)) is not int or a.get(key,0) not in (0,1):errors[key]='请重新选择状态'
    check_fields(errors)
    vals=(a['name'].strip(),a['price'],a['taste'].strip(),a['kind'].strip(),a.get('active',1),a.get('sold',0),pack(specs))
    if a.get('id'):
        q=db.execute('update menu set name=?,price=?,taste=?,kind=?,active=?,sold=?,specs=?,rev=rev+1 where id=? and rev=?',vals+(a['id'],a['rev']))
        need(q.rowcount==1,'菜单已更新，请关闭并刷新，再核对修改',409)
    else:db.execute('insert into menu(name,price,taste,kind,active,sold,specs,rev) values(?,?,?,?,?,?,?,1)',vals)
    return getmenu(db)

def desk(db,a):
    seat=one(db,'select seat from tables where code=?',a.get('code','')).get('seat')
    need(seat,'请重新扫描店内桌码',403)
    return seat
def ack(db,no,act):
    db.execute('insert into events(ord,action,at) values(?,?,?)',(no,act,stamp()))
def unpack(r):
    r.pop('proof',None)
    r['items']=json.loads(r['items'])
    r['pickup']=json.loads(r['pickup']) if r.get('pickup') else None
    return r
def api(db,op,a,ctx):
    global last_screen
    if op=='monitor':
        role(ctx,'owner')
        return dict(recent=screen_recent(),waiting=one(db,'select count(*) as n from orders where status=0')['n'])
    if op in ('ticket','menu','ask','buy'):
        need(ctx['role']=='guest','请在独立的顾客页操作',403)
    if op=='qr':
        role(ctx,'owner')
        seat=str(a.get('seat','06'))
        code=one(db,'select code from tables where seat=?',seat).get('code')
        need(code)
        url=ctx['share']+'/?table='+code
        return dict(url=url,image=table_image(url),seat=seat,menu=getmenu(db),pickup=pickup(db))
    if op in ('edit','setPickup'):
        role(ctx,'owner')
        return edit_dish(db,a) if op=='edit' else public_point(db,a)
    if op in ('menu','ask','buy'):
        seat=desk(db,a)
        menu=[d for d in getmenu(db) if d['active']]
        if op=='menu':return dict(menu=menu,seat=seat,recent=screen_recent(),pickup=pickup(db))
        if op=='ask':
            q=text(a['q'],100)
            limit=re.search(r'(\d+(?:\.\d+)?)\s*(?:元|块|以内|以下|内)',q)
            selected=[x for x in menu if not x['sold'] and (not limit or x['price']<=float(limit[1])*100)]
            mentions=[x for x in menu if x['name'] in q]
            if mentions:selected=[x for x in selected if x in mentions]
            elif any(i in q for i in ['吃面','什么面','面条','主食','拌面']):selected=[x for x in selected if x['kind']=='主食']
            if re.search('不辣|别辣|不要辣|不能吃辣|不吃辣|清淡|免辣',q):selected=[x for x in selected if '不辣' in x['taste']]
            elif '辣' in q:selected=[x for x in selected if '辣' in x['taste'] and '不辣' not in x['taste']]
            for w in ['饮品','小食','酱香','葱香','清甜','酸辣','面食']:
                if w in q and w!='面食':selected=[x for x in selected if w in x['kind']+x['taste']]
            if re.search(r'过敏|功效|配料|能不能吃|血糖|忌口|减肥|素食|清真',q):return dict(answer='配料和特殊饮食需求请当面询问店员。',ids=[])
            if not mentions and not re.search(r'菜单|吃|面|推荐|辣|元|块|小食|价格|饮品|有啥|有什么|酱香|葱香|清甜|清淡|便宜',q):
                return dict(answer='可以问在售菜品、价格、口味或预算。其他信息请咨询店员。',ids=[])
            if '便宜' in q:selected.sort(key=lambda x:x['price'])
            return dict(answer='、'.join(f"{x['name']} {x['price']/100:g} 元（{x['taste']}）" for x in selected[:4]) or '暂无符合条件的在售菜品，可以换个预算或口味。',ids=[x['id'] for x in selected[:4]])
        proof=text(a['proof'],80)
        need(re.fullmatch(r'[a-f0-9]{32}',proof))
        mode=a.get('mode')
        errors={}
        if mode not in ('堂食','打包'):errors['mode']='请选择堂食或打包'
        note=a.get('note','')
        if not isinstance(note,str) or len(note.strip())>80:errors['note']='备注请缩短至 80 字以内'
        else:note=note.strip()
        integer(a['total'],1,400000000)
        parts=a['items']
        need(type(parts)==list and 1<=len(parts)<=40 and all(isinstance(z,dict) for z in parts))
        for z in parts:
            integer(z['id']);integer(z['n'],1,50);integer(z['rev'])
        need(len({z['id'] for z in parts})==len(parts))
        old=one(db,'select no,seat,total,items,mode,note from orders where proof=?',proof)
        if old:
            snapshot=[{k:item[k] for k in ('id','rev','n','spec') if k in item} for item in json.loads(old['items'])]
            need((old['seat'],old['total'],old['mode'],old['note'],snapshot)==(seat,a['total'],mode,note,parts),
                 '原单内容不同，请先查看订单',409)
            return {k:old[k] for k in ('no','seat','total')}
        items=[];total=0;conflict=False
        point=pickup(db) if mode=='打包' else None
        if point and a.get('pickupRev',0)!=point['rev']:
            errors['mode']='取餐点已更新，请核对取餐地址后重试'
            conflict=True
        for z in parts:
            d=next((x for x in menu if x['id']==z['id']),None)
            key='spec'+str(z['id'])
            if not d or d['sold']:
                errors[key]=(d['name'] if d else '该菜品')+'已停止供应，请移除或等待恢复'
                conflict=True
                continue
            if z['rev']!=d['rev']:
                errors[key]=d['name']+'已更新，现价 %.2f 元，请重新核对'%(d['price']/100)
                conflict=True
            if (d['specs'] and z.get('spec') not in d['specs']) or (not d['specs'] and 'spec' in z):
                errors[key]=d['name']+'的规格无效，请重新选择'
            n=z['n'];total+=n*d['price']
            item=dict(id=d['id'],name=d['name'],n=n,price=d['price'],rev=d['rev'])
            if d['specs']:item['spec']=z.get('spec')
            items.append(item)
        check_fields(errors,409 if conflict else 400)
        need(total==a['total'],'总价已变化，请核对',409)
        no=db.execute('insert into orders(proof,seat,mode,items,total,note,status,placed,pickup) values(?,?,?,?,?,?,0,?,?)',(proof,seat,mode,pack(items),total,note,stamp(),pack(point['point']) if point else None)).lastrowid
        ack(db,no,'顾客下单')
        return dict(no=no,seat=seat,total=total)
    if op=='ticket':
        seat=desk(db,a)
        r=one(db,'select * from orders where proof=? and seat=?',text(a['proof'],80),seat)
        need(r,'没有对应订单',404)
        r['events']=rows(db,'select action,at from events where ord=? order by id',r['no'])
        return unpack(r)
    if op in ['board','shown','next']:
        role(ctx,'kitchen')
        if op=='board':
            if a.get('visible') is True:last_screen=time.monotonic()
            return [unpack(r) for r in rows(db,'select * from orders where status<3 or no in (select no from orders where status=3 order by no desc limit 20) order by status,no desc')]
        no=integer(a['no'],1,10000000)
        if op=='shown':
            need(one(db,'select no from orders where no=?',no),'订单不存在',404)
            if db.execute('update orders set shown=? where no=? and shown is null',(stamp(),no)).rowcount:ack(db,no,'后厨屏显示')
        else:
            s=integer(a['status'],0,2)
            q=db.execute('update orders set status=status+1,accepted=coalesce(accepted,?) where no=? and status=? and shown is not null',(stamp(),no,s))
            need(q.rowcount,'订单进度已变化，请刷新',409);ack(db,no,['后厨接单','开始制作','出餐完成'][s])
        return dict(ok=True)
    raise Problem('无该操作',404)
if __name__=='__main__':run(sys.modules[__name__])

"""Local web runtime. Per-project copy, independent SQLite state and session keys."""
import sqlite3, sys, os, time, traceback, json, socket, secrets, hmac, webbrowser, threading, re, hashlib
from datetime import datetime,timezone,timedelta
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from http.cookies import SimpleCookie
from config import ROOT, N, PORT, STORE, network, instance_id
sys.path.insert(0,str(ROOT/'vendor'))
STORE.mkdir(exist_ok=True,parents=True)
DB=STORE/'store.sqlite'
CST=timezone(timedelta(hours=8))
def now():return datetime.now(CST)
def day():return now().date().isoformat()
def stamp():return now().isoformat(timespec='milliseconds')
def uid():return secrets.token_urlsafe(22)
def need(ok,msg='请检查输入',code=400):
    if not ok:raise Problem(msg,code)
def text(v,size=100,empty=False):
    need(isinstance(v,str) and len(v.strip())<=size and (empty or v.strip()),'请检查文字长度和必填字段')
    return v.strip()
def integer(v,lo=1,hi=999999):
    need(type(v) is int and lo<=v<=hi,f'请输入 {lo} 至 {hi} 的整数')
    return v
def pack(o):return json.dumps(o,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def rows(db,q,*args):return [dict(i) for i in db.execute(q,args)]
def one(db,q,*args):return next(iter(rows(db,q,*args)),{})
def lan():
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
            s.connect(('192.0.2.1',80));ip=s.getsockname()[0]
            if ip!='0.0.0.0':return ip
    except OSError:pass
    return '127.0.0.1'
def connect():
    db=sqlite3.connect(DB,timeout=15)
    db.row_factory=sqlite3.Row
    db.execute('pragma foreign_keys=ON')
    return db
class Problem(Exception):
    def __init__(self,msg,code=400,fields=None):self.msg=msg;self.code=code;self.fields=fields or {}
def role(ctx,*allow):
    need(ctx['role'] in allow,'请使用正确的工作凭据登录',403)
    return ctx['role']
def key(name):
    f=STORE/(name+'.key')
    if not f.exists(): f.write_text(uid(),encoding='ascii')
    return f.read_text(encoding='ascii').strip()
class Server(ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=False

def run(app):
    auth={k:key(k) for k in app.ROLES}
    if not all(auth.values()) or len(set(auth.values()))!=len(auth):
        raise ValueError('工作凭据为空或重复，请从备份恢复不同角色的凭据文件')
    # 仅供已经配置可信内网 HTTPS 反向代理的门店使用。
    secure=os.environ.get('SAIG_HTTPS_ORIGIN','').rstrip('/')
    if secure and not re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?',secure):
        raise ValueError('请填写完整的内网 HTTPS 来源，不要包含路径')
    listen,share=network(lan)
    with connect() as db:
        db.execute('pragma journal_mode=wal')
        db.executescript('create table if not exists sessions(token text primary key, role text not null, expires integer not null);pragma user_version=1;')
        app.init(db)
    db.close()
    failures={}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def send(self,data,ct='application/json; charset=utf-8',code=200):
            if not isinstance(data,bytes):data=pack(data).encode()
            self.send_response(code)
            for name,val in [('Content-Type',ct),('Content-Length',str(len(data))),('Cache-Control','no-store'),('X-Content-Type-Options','nosniff'),('Referrer-Policy','no-referrer'),('X-Frame-Options','DENY'),('Content-Security-Policy',"default-src 'self'; img-src data: blob: 'self' https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; script-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")]:
                self.send_header(name,val)
            self.end_headers()
            self.wfile.write(data)
        def valid(self):
            host=self.headers.get('Host','')
            if secure and self.client_address[0]=='127.0.0.1' and 'https://'+host==secure:
                return self.headers.get('Origin',secure)==secure
            return host in {f'{i}:{PORT}' for i in ['localhost','127.0.0.1',share]} and self.headers.get('Origin','http://'+host)=='http://'+host
        def do_GET(self):
            if not self.valid():return self.send({},code=403)
            path=urlsplit(self.path).path
            if path=='/health':return self.send(dict(project=N,ok=True))
            if path=='/instance' and self.client_address[0]=='127.0.0.1' and self.headers.get('Host')==f'127.0.0.1:{PORT}':
                return self.send(dict(id=instance_id()))
            static={'/pickup.js':('pickup.js','text/javascript; charset=utf-8'),'/':('index.html','text/html; charset=utf-8'),'/style.css':('style.css','text/css'),'/app.js':('app.js','text/javascript; charset=utf-8'),'/core.js':('core.js','text/javascript; charset=utf-8')}
            if path not in static:return self.send({},code=404)
            f,typ=static[path]
            self.send((ROOT/f).read_bytes(),typ)
        def do_POST(self):
            db=None
            try:
                need(self.valid() and self.headers.get_content_type()=='application/json','无效的来源',403)
                length=int(self.headers.get('Content-Length','0'))
                need(1<=length<=17000000,'请缩小文件至 12 MB 以内',413)
                a=json.loads(self.rfile.read(length))
                need(isinstance(a,dict))
                token=self.headers.get('X-Session','')[:200]
                db=connect()
                s=one(db,'select * from sessions where token=? and expires>?',token,int(time.time()))
                ctx={'role':s.get('role','guest'),'local':self.client_address[0]=='127.0.0.1','share':secure or f'http://{share}:{PORT}', 'token':token}
                action=self.path.removeprefix('/api/')
                if action=='login':
                    t=time.time();ip=self.client_address[0]
                    fails=failures[ip]=[z for z in failures.get(ip,[]) if t-z<45]
                    need(len(fails)<12,'请稍后再试',429)
                    who=next((k for k,v in auth.items() if hmac.compare_digest(v.encode(),str(a.get('code','')).strip().encode())),None)
                    if who is None or a.get('role')!=who:
                        fails.append(t)
                        raise Problem('凭据与当前工作台不匹配，请向店主核对后重试',403)
                    new=uid()
                    db.execute('delete from sessions where expires<?',(int(t),))
                    db.execute('insert into sessions values (?,?,?)',(new,who,int(t)+12*3600))
                    result=dict(role=who,token=new)
                elif action=='logout':
                    db.execute('delete from sessions where token=?',(token,));result={}
                elif action=='me':result={'role':ctx['role']}
                else:
                    if action not in getattr(app,'READ',()):db.execute('begin immediate')
                    result=app.api(db,action,a,ctx)
                db.commit()
                self.send(result)
            except Problem as e:self.send(dict(error=e.msg,fields=e.fields),code=e.code)
            except (ValueError,KeyError,TypeError,OverflowError,IndexError,sqlite3.IntegrityError) as e:
                self.send(dict(error='数据不合法或重复，请核对必填项和编号'),code=422)
            except (ConnectionResetError,ConnectionAbortedError,BrokenPipeError):pass
            except Exception as e:
                print('Request error',type(e).__name__,traceback.extract_tb(e.__traceback__)[-1].lineno,flush=True)
                self.send(dict(error='服务处理失败，未完成提交，请检查启动窗口'),code=500)
            finally:
                if db is not None:db.close()
    http=Server((listen,PORT),Handler)
    if hasattr(app,'worker'):threading.Thread(target=app.worker,daemon=True).start()
    url=f'http://127.0.0.1:{PORT}/'
    print('SAIG',N,url,'仅本机访问' if share=='127.0.0.1' and not secure else '已启用门店网络',flush=True)
    if '--open' in sys.argv:
        print('仅向相应工作人员提供本机数据目录中的 owner.key 或 kitchen.key。')
        print('请妥善保存工作凭据。关闭窗口停止服务。',flush=True)
        for path,r in app.OPEN:
            webbrowser.open_new_tab(url+path)
    try:http.serve_forever()
    except KeyboardInterrupt:pass
    finally:http.server_close()

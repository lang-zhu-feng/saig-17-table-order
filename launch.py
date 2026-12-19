# 双击启动。只在当前服务和当前目录匹配时复用。
import os,sys,webbrowser,http.client,json,runpy
from config import N as n, PORT as port, ROOT as root, STORE as store, instance_id
entry="server.py"
pages=[('?view=owner', 'owner'), ('?view=kitchen', 'kitchen')]

os.chdir(root)
base='http://127.0.0.1:'+str(port)+'/'
def request(path):
    c=http.client.HTTPConnection('127.0.0.1',port,timeout=3)
    try:
        c.request('GET','/'+path)
        r=c.getresponse()
        if r.status!=200:raise ValueError()
        return r.read()
    finally:c.close()
def start():
    headless=bool(os.getenv('SAIG_HEADLESS')) or os.getenv('SAIG_NO_OPEN')=='1'
    try:
        index=request('')
        if index!=(root/'index.html').read_bytes():raise ValueError()
        if entry=='server.py':
            data=json.loads(request('health'))
            if not data.get('ok') or data.get('project')!=n:raise ValueError()
            if json.loads(request('instance')).get('id')!=instance_id():
                sys.exit('端口正在使用其他工程目录、数据目录或网络设置。请先核对原窗口，或更换端口。')
    except ConnectionRefusedError:
        print(f'正在启动第 {n} 题，服务运行期间请保留此窗口。',flush=True)
        sys.argv=[entry]+([] if headless else ['--open'])
        try:runpy.run_path(str(root/entry),run_name='__main__')
        except ValueError as exc:sys.exit(str(exc))
        except OSError:sys.exit('启动失败，请核对端口、网络和数据目录访问权限。')
        return
    except Exception:
        sys.exit(f'端口 {port} 已有其他服务或服务无响应。请检查原窗口后再启动。')
    print(f'第 {n} 题已运行，正在复用 {base}',flush=True)
    for path,role in pages:
        url=base+path
        if role:
            f=store/(role+'.key')
            if not f.is_file():sys.exit('本目录缺少工作凭据，请从原项目目录启动。')
            # 登录仅在工作台进行，地址中不放入长期凭据。
        if not headless and not webbrowser.open_new_tab(url):
            sys.exit('浏览器未打开。请检查系统默认浏览器，再次双击启动。')
    print('已核对入口数量',len(pages))
if __name__=='__main__':start()

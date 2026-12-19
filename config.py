"""本店配置。默认只允许本机连接，显式选择局域网才开放。"""
import os
import hashlib
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path

ROOT = Path(__file__).resolve().parent
N = 17
PORT = int(os.getenv('PORT', '8617'))
STORE = Path(os.getenv('SAIG_DATA') or ROOT / 'runtime').resolve()
LOCAL = '127.0.0.1'
PRIVATE = tuple(map(IPv4Network, ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')))


def network(detect):
    """返回监听地址和桌码主机。回环模式优先于环境中残留的地址。"""
    if os.getenv('LOCAL_ONLY', '1') != '0' or os.getenv('SAIG_HTTPS_ORIGIN'):
        return LOCAL, LOCAL
    address = IPv4Address(os.getenv('PUBLIC_HOST') or detect())
    if not any(address in subnet for subnet in PRIVATE):
        raise ValueError('未找到门店内网 IPv4，请核对网络并设置 PUBLIC_HOST，或用启动.cmd 在本机运行。')
    return '0.0.0.0', str(address)


def instance_id():
    # 仅比较本机启动参数，避免把另一目录或另一接入方式误认成本次启动。
    fields = (str(ROOT), str(STORE), os.getenv('LOCAL_ONLY') == '0',
              os.getenv('PUBLIC_HOST', ''), os.getenv('SAIG_HTTPS_ORIGIN', ''))
    return hashlib.sha256(repr(fields).encode()).hexdigest()

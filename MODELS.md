# 模型、组件与数据边界

## 问菜单如何工作

本项目没有本地模型、生成式模型 API、语音模型或向量库，无需权重、下载地址、显卡或密钥。启动无需联网。server.py 中的 api 对 ask 请求按菜名、预算、分类和口味筛选当前在售菜单，最多列出四项。特殊饮食问题提示顾客核实，不能判断配料安全。无法识别时可改用菜品分类与加减按钮。下单金额和规格由服务端复核，问答结果不作为成交依据。

## 随工程提供的组件

| 组件 | 本次核对与安装 | 来源与许可 |
|---|---|---|
| python-qrcode 8.3.1 | 随附 vendor/qrcode 与 vendor/qrcode-8.3.1.dist-info。base.py 只将本项目 vendor 加到模块搜索路径，table_png.py 用 QRCode.get_matrix 取矩阵并以标准库 zlib、struct 编码灰度 PNG。无需 Pillow、命令行工具或模型文件。 | [上游仓库](https://github.com/lincolnloop/python-qrcode) · [发行页](https://pypi.org/project/qrcode/8.3.1/) · [本地版本元数据](vendor/qrcode-8.3.1.dist-info/METADATA) · [BSD-3-Clause 许可及附带声明](vendor/qrcode-8.3.1.dist-info/licenses/LICENSE) |

保留随包许可。若缺少依赖，优先还原以上两个目录。允许联网安装的环境也可在空的 vendor 下用 `python -m pip install --no-deps --target vendor qrcode==8.3.1` 恢复矩阵库。本项目不调用其终端入口。缺失时启动脚本明确提示，不会生成无效桌码。

## 运行环境与可选工具

- Windows 安装 [CPython](https://www.python.org/downloads/windows/) 3.10+，使用自带 sqlite3。实测 CPython 3.14.5 与 SQLite 3.50.4。[Python 许可](https://docs.python.org/3/license.html) · [SQLite 公有领域说明](https://www.sqlite.org/copyright.html)。无需独立数据库服务。
- 仅自动化复验使用 [Node.js](https://nodejs.org/) 24.22.3、[Playwright](https://github.com/microsoft/playwright) 1.62.1（Apache-2.0）和本机 [Microsoft Edge](https://www.microsoft.com/edge) 159.0.4402.55。可选独立解码使用 [OpenCV](https://opencv.org/license/) 5.1.0 与 NumPy。录制使用 [FFmpeg](https://ffmpeg.org/legal.html) 的 libx264 编码器。测试和编码工具由操作者自行准备，均不随点单工程分发，也不会在营业时启动。

## 可选地图服务

| 触发方式 | 服务与数据 | 不可用时 |
|---|---|---|
| 打包页主动点定位 | 浏览器 Geolocation。pickup.js 在设备端计算到门店的球面直线距离。设备定位结果不写库、不作为导航起点发送。浏览器或操作系统的定位提供方依设备而异。 | 非安全上下文、拒绝或离线时显示原因，可手选起点或按文字地址找店。 |
| 店主或顾客主动打开地图 | [OpenStreetMap 标准瓦片](https://operations.osmfoundation.org/policies/tiles/) 提供底图，对方可见所浏览区域、来源站点和网络信息。地图数据 © OpenStreetMap contributors，[ODbL 及署名](https://www.openstreetmap.org/copyright)。不预取离线地图。 | 可重试，店主可直接填公开地址与 WGS84 坐标，顾客可询问店员。 |
| 打包顾客点击步行导航 | [高德地图 URI](https://lbs.amap.com/api/uri-api/summary) 仅带公开取餐点和路线选项，不传设备起点、订单、桌码或工作凭据。外部应用可能另行请求定位。 | 可按公开地址到店。 |

地图和导航是用户主动打开的在线服务，未固定其服务端版本，没有部署权重。使用前应核对服务提供方的使用条件和现场网络。未配置取餐点不阻止打包，堂食不启动地图或定位。复测时拦截外部请求，未进行线上导航。

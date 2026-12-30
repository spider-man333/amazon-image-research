# 图搜选品研究台

本项目是一个本地运行的 Amazon 图片选品研究台：使用卖家精灵浏览器插件完成 Amazon StyleSnap 图搜，自动收集第一页 ASIN，然后通过卖家精灵 MCP V2 查询商品、销量、趋势、流量词和 PPC 参考竞价。

## 功能

- 单张或批量上传 JPG / PNG 图片
- 项目专用 Chromium 浏览器和独立浏览器配置
- 自动打开 Amazon StyleSnap 并注入图片
- 每张图片只采集图搜第一页，避免无控制地扩大结果和额度消耗
- 多张图片结果自动去重
- 同一 ASIN 只分析一次，同一父体只查询一次
- 商品主图、标题、品牌、价格、上架时间
- 父体近 30 天逐日预测销量及覆盖天数
- 子体近 30 天销量快照
- 父体 / 子体月度销量趋势
- 核心流量词搜索趋势
- 近 30 天流量词分布
- ASIN 反查关键词和 ABA 反查
- PPC 参考竞价：精准、词组、广泛匹配
- 可选批量补查缺失 PPC 竞价
- 图搜分析完成后自动保存本地历史记录
- 历史记录打开、查看、删除，不重新消耗 MCP 额度
- 商品 CSV、完整 JSON、关键词 CSV 导出
- 本地 MCP 健康检查、扣次和剩余额度展示

## 快速启动

以下步骤适用于 Windows 10/11 x64、PowerShell、Git 和 Python 3.11 或更高版本。后端只使用 Python 标准库，无需安装 pip 依赖。仅运行前端测试时需要 Node.js（建议 22 或更新版本）。

### 1. 获取代码并配置密钥

```powershell
git clone https://github.com/spider-man333/amazon-image-research.git
cd amazon-image-research
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

编辑 `.env`，填入卖家精灵 MCP V2 密钥：

```text
SELLERSPRITE_KEY=你的卖家精灵MCP密钥
```

`.env` 只在本机使用，已被 Git 忽略，不能提交。

### 2. 启动本地服务

在项目根目录运行以下命令，保持这个终端开启。按 `Ctrl+C` 停止服务。

```powershell
python server.py
```

打开 <http://127.0.0.1:18765>。只查 ASIN 或回看已有的本地历史时，无需专用浏览器。选择「ASIN 查询」，粘贴商品链接或 ASIN，点击「分析 ASIN」。手动查询的结果需点击「保存本次」才会写入历史。

### 3. 启动项目专用浏览器

项目浏览器包不在 Git 仓库中。首次使用时执行准备脚本，它会从 Google Chrome for Testing 官方地址分段下载、校验 MD5 并解压：

```powershell
python prepare_browser.py
```

确认准备完成后启动专用浏览器：

```powershell
python automate_browser.py
```

专用浏览器会加载：

- 项目内 `bridge` 自动化助手
- 官方卖家精灵插件
- 独立浏览器配置目录 `data/browser-profile/`

首次运行需要在这个专用浏览器中完成卖家精灵登录。项目不会读取日常 Chrome 的 Cookie。

如果第一次启动后没有打开浏览器窗口，检查 `data/chrome-package/chrome-win64/chrome.exe` 是否存在，并重新运行 `python automate_browser.py`。如果页面顶部显示「请重启项目浏览器」或版本不是 `v1.2.0`，关闭所有项目专用浏览器窗口后重新启动；浏览器扩展只会在新窗口加载最新版本。

### 手动加载助手（仅在自动加载失败时）

1. 打开 `chrome://extensions/`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展”，选择项目的 `bridge` 文件夹。
4. 官方卖家精灵插件应使用 `data/seller-package/extension` 目录加载；不要选择 `.crx` 文件本身。
5. 刷新研究台，顶部应显示 `图搜已连接 · v1.2.0`。

## 更新项目

本项目已绑定公开远端：<https://github.com/spider-man333/amazon-image-research>。

```powershell
git pull --ff-only origin main
# 修改代码后运行验证
git add .
git commit -m "Describe the update"
git push origin main
```

不要提交 `.env`、`data/`、浏览器包、浏览器配置、用户图片、历史记录或导出文件。项目根目录的 `CLAUDE.md` 是协作和同步规范。

## 图搜流程

1. 打开研究台。
2. 选择“图片搜索”。
3. 上传一张或多张图片。
4. 点击“图搜并自动分析”。
5. 项目打开 Amazon StyleSnap，自动注入图片。
6. 每张图片只采集第一页商品 ASIN。
7. ASIN 去重后自动调用卖家精灵 MCP 分析。
8. 分析完成后自动保存到 `data/history/`。

如果图搜助手版本未更新，关闭项目专用浏览器后重新执行：

```powershell
python automate_browser.py
```

## 历史记录

每次图搜分析完成后自动保存。页面顶部的“历史记录”可以：

- 查看历史研究列表
- 重新打开商品和趋势详情
- 查看已保存的关键词和 PPC 数据
- 删除本地记录

历史回看读取本地 JSON，不会再次调用卖家精灵 MCP。

## PPC 口径

页面展示的是卖家精灵返回的 PPC 参考竞价，不是广告账户实际产生的实付 CPC。可以在关键词详情中切换：

- 精准匹配
- 词组匹配
- 广泛匹配

“补查缺失竞价”会使用 `keyword_batch_info`，每批最多 20 个关键词，并可能额外消耗卖家精灵调用次数。

## 目录说明

| 路径 | 说明 |
|---|---|
| `server.py` | 本地 HTTP 服务、MCP V2 客户端、历史记录 API |
| `index.html` | 页面结构 |
| `style.css` | 研究台样式、响应式布局、暗色模式 |
| `app.js` | 图搜任务、自动分析、历史记录、图表和导出 |
| `bridge/` | 项目浏览器扩展，连接本地页面、Amazon 和卖家精灵插件 |
| `automate_browser.py` | 启动项目专用 Chromium |
| `test_server.py` | Python 后端测试 |
| `test_ui.js` | 前端和 StyleSnap 桥接测试 |
| `CLAUDE.md` | 项目协作、验证和同步规范 |

## 验证

```powershell
python -m py_compile server.py automate_browser.py prepare_browser.py
python -m unittest -v
node --check app.js
node --check bridge/amazon.js
node --check bridge/local.js
node --check bridge/worker.js
node --check bridge/markets.js
node --test test_ui.js
```

测试使用模拟数据，不会消耗卖家精灵额度。

## MCP 和官方参考

MCP V2 地址：`https://mcp.sellersprite.com/v2/mcp`

- [卖家精灵 MCP 接口说明](https://www.sellersprite.com/cn/v3/knowledge/feature/mcp-interface-description)
- [卖家精灵 MCP V1 → V2 迁移教程](https://www.sellersprite.com/cn/v3/knowledge/feature/MCP-V1-V2-Migration-Guide)
- [卖家精灵插件功能概览](https://www.sellersprite.com/cn/sellersprite-extension)
- [SellerSprite Chrome Web Store](https://chromewebstore.google.com/detail/sellersprite-amazon-resea/lnbmbgocenenhhhdojdielgnmeflbnfb)
- [Amazon 以图搜图操作说明](https://m.cifnews.com/article/173082)

## 安全说明

- 服务只监听 `127.0.0.1`。
- MCP 密钥只从本地 `.env` 读取。
- `.env`、浏览器配置、下载包、历史数据、用户图片和导出文件不会提交到仓库。
- 官方扩展包和浏览器包只用于本机运行，不由 Git 管理。

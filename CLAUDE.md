# 图搜选品研究台 · 项目协作规范

## 交付与同步偏好

已确认的公开仓库：[spider-man333/amazon-image-research](https://github.com/spider-man333/amazon-image-research)，远端 `origin`，主分支 `main`。同步前核实地址；若地址不符，不向其他仓库发布。

用户要求：本项目每次完成代码、测试、配置或文档更新，都要将本次改动同步到项目已确认的 GitHub 仓库。单纯启动服务、查看数据或回答问题，不产生空提交。

- 先检查当前分支、工作区和远程地址。只同步本次任务的变更，保留用户的其他未提交工作。涉及使用方式或配置的更新，同时维护 README。
- 交付前运行下列验证，检查暂存文件清单和差异。不得提交真实密钥、`.env`、浏览器会话、用户图片、历史数据、导出结果、检查缓存和第三方安装包。
- 验证通过后提交并推送到已经确认的项目远端；遵守分支保护和审批规则。核对远端分支的提交号，汇报同步结果。远端未确认、存在冲突、测试失败或推送受阻时，保留本地工作并报告原因，不强推或覆盖远端。

## 本地验证

在项目根目录执行。测试使用模拟响应，不需要卖家精灵查询额度。

```powershell
python -m py_compile server.py automate_browser.py prepare_browser.py
python -m unittest -v
node --check app.js
node --check bridge/amazon.js
node --check bridge/local.js
node --check bridge/worker.js
node --check bridge/markets.js
node --test test_ui.js
git diff --cached --check
```

## 功能约束

- 图搜只取每张图片的第一页；关键词和 ABA 翻页是独立选项。不要自动扩大付费查询范围。
- 区分父体预测、子体销量快照和 PPC 参考竞价。缺失项不能填成零。
- 本地服务只监听回环地址。MCP 密钥只由后端读取，历史回看不重新发起商品查询。

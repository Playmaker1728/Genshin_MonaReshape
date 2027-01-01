# 原神圣遗物重塑策略

想比较一件圣遗物的六种重塑组合，可以直接打开 [单件计算器](ReshapeStrategy/reshape.html)。要给整个仓库排序，可以用启圣；需要按角色、武器和队伍预设重新配装，请用莫娜重塑。

**普通 Git Clone 即可取得全部重塑源码。** 莫娜位于 `MonaReshape/mona/`，无需递归拉取子模块。桌面版首次启动前还需解压随仓库提供的运行资源并编译。

## 最低运行条件与移植

| 工具 | 必需环境 | 入口 |
| --- | --- | --- |
| [单件计算器](ReshapeStrategy/README.md) | 支持现代 JavaScript 的浏览器，允许执行本地脚本 | 双击 `ReshapeStrategy/reshape.html` |
| [启圣仓库](ReshapeLab/README.md) | Node.js、浏览器、可写目录及本机回环网络 | Windows 双击 `ReshapeLab/启动.cmd`，或运行 `node ReshapeLab/src/server.js` |
| [莫娜重塑](MonaReshape/README.md) | Windows x64、Node.js、.NET Framework 4.8、Edge WebView2 Runtime，端口 127.0.0.1:18713 可用 | 完成下方步骤后双击 `MonaReshape/启动.cmd` |

建议按已验证的环境安装 Git 2.50.1、Python 3.12.0 和 Node.js 24.22.1。Python 仅用于资源恢复和构建工具。Node 需支持内置 SQLite（莫娜）和 Worker 线程。版本号是复现基准，更早版本、最低 Windows 发行版及 CPU、内存下限尚未逐档测定。大仓库全枚举会增加时间和内存开销。请选用有写入权限的本地目录。

## 从源码启动桌面版

在 PowerShell 中将下方地址替换为仓库的 Clone 地址。已有副本可直接从项目根目录执行第三行起的命令。

```powershell
git clone "<仓库地址>" Reshape
Set-Location Reshape
python -B MonaReshape/tools/recover.py
powershell.exe -NoProfile -File MonaReshape/scripts/build.ps1
python -B MonaReshape/tools/recover.py --check
& ".\MonaReshape\启动.cmd"
```

请将 Git、Python 和 Node.js 加入 PATH。编译器应位于 `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe`。常规构建不需要 npm install、Rust 或在线拉取依赖。部分原版图片显示需要联网。缺少运行资源或校验失败时参见 [恢复与上游同步](MonaReshape/tools/README.md)。

## 首次使用与迁移

首次使用从空账号开始。导入自己的圣遗物，在莫娜中保存计算预设，再进入重塑计算选择目标、保底和评价方式。两个仓库工具分别管理数据，互不自动同步。

迁移前关闭程序和本地服务，分别备份 `MonaReshape/data/`（含桌面浏览器资料）及 `ReshapeLab/data/`。在新目录还原数据后再启动，已有存档请先另存，避免覆盖。缓存可以重建。单件计算器仅需复制 HTML。不要提交账号、导出文件或浏览器资料。

## 许可与来源

自有代码采用 [MIT](LICENSE)。莫娜上游、运行组件和游戏素材的权利说明见 [第三方声明](THIRD_PARTY_NOTICES.md)。

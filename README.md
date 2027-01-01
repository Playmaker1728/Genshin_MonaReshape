# 原神圣遗物重塑策略

想比较一件圣遗物的六种重塑组合，可以直接打开 [单件计算器](ReshapeStrategy/reshape.html)。要给整个仓库排序，可以用启圣；需要按角色、武器和队伍预设重新配装，请用莫娜重塑。

**普通 Git Clone 即可取得全部重塑源码。** 莫娜位于 `MonaReshape/mona/`，无需递归拉取子模块。桌面版首次启动需从源码编译。Git 不附带运行包、搜索程序或扫描工具。

## 最低运行条件与移植

| 工具 | 必需环境 | 入口 |
| --- | --- | --- |
| [单件计算器](ReshapeStrategy/README.md) | 支持现代 JavaScript 的浏览器，允许执行本地脚本 | 双击 `ReshapeStrategy/reshape.html` |
| [启圣仓库](ReshapeLab/README.md) | Node.js、浏览器、可写目录及本机回环网络 | Windows 双击 `ReshapeLab/启动.cmd`，或运行 `node ReshapeLab/src/server.js` |
| [莫娜重塑](MonaReshape/README.md) | Windows x64、Node.js、.NET Framework 4.8、Edge WebView2 Runtime，端口 127.0.0.1:18713 可用 | 构建后双击输出目录中的 `MonaReshape.exe` |

建议按已验证的环境安装 Git 2.50.1、Python 3.12.0 和 Node.js 24.22.1。Python 仅用于资源恢复和构建工具。Node 需支持内置 SQLite（莫娜）和 Worker 线程。版本号是复现基准，更早版本、最低 Windows 发行版及 CPU、内存下限尚未逐档测定。大仓库全枚举会增加时间和内存开销。请选用有写入权限的本地目录。

## 从源码构建桌面版

按 [构建指南](MonaReshape/BUILD.md) 安装 Rustup、MinGW-w64 等工具。在仓库根目录执行下列命令。首次构建需要联网，默认编译 WASM、Vue 前端、搜索程序和 C# 宿主，无需旧 EXE、恢复包或 Electron。

```powershell
python -B MonaReshape/scripts/build-source.py --check-env
python -B MonaReshape/scripts/build-source.py
```

打开日志中 Desktop 指向的 MonaReshape.exe。新构建会在 MonaReshape/build 下生成独立目录，程序使用该目录内的 data/。不要只复制桌面 EXE。原生 Tauri 是单独的上游开发目标。

下载失败时按日志给出的地址、文件名和 SHA-256 手动补齐依赖。保留原输出目录，复制日志末尾的 `--resume` 命令续编。直接重复默认命令会另建目录。详见[下载与续编](MonaReshape/BUILD.md#下载与续编)。

若不需要保留中间文件，可在构建时追加 `--clean-after-build`，或对已完成的构建单独使用 `--clean "输出目录"`。清理后保留桌面程序及用户数据，原目录不能继续编译。详见[清理说明](MonaReshape/BUILD.md#清理中间编译文件)。

## 可选交付

- 需要离线恢复时追加 `--recovery`，或在已有输出目录中运行 `python -B tools/recover.py --pack`。
- 需要 Electron 单文件版时追加 `--portable`，额外获取 Electron 和图标。两项可以组合。详见 [构建与校验](MonaReshape/BUILD.md)。

前三个历史提交仅保留开发快照。旧文档中的随仓恢复包已从历史移除，构建请使用当前 main。

## 首次使用与迁移

首次使用从空账号开始。导入自己的圣遗物，在莫娜中保存计算预设，再进入重塑计算选择目标、保底和评价方式。两个仓库工具分别管理数据，互不自动同步。

迁移前关闭程序和本地服务，分别备份正在使用的桌面构建输出目录下的 `data/`（含桌面浏览器资料）及 `ReshapeLab/data/`。在新目录还原数据后再启动，已有存档请先另存，避免覆盖。缓存可以重建。单件计算器仅需复制 HTML。不要提交账号、导出文件或浏览器资料。

## 许可与来源

自有代码采用 [MIT](LICENSE)。莫娜上游、运行组件和游戏素材的权利说明见 [第三方声明](THIRD_PARTY_NOTICES.md)。

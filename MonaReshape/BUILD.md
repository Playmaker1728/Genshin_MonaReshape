# 从源码生成莫娜重塑桌面版与单文件发行版

除注明在输出目录执行的命令外，均从仓库根目录执行。请使用普通 Git Clone，保留 .git。首次构建无需旧版 EXE 或恢复包。下文离线恢复仅用于已有同版配套材料的场景。

## 开发环境

在 Windows x64 上准备下列工具，将命令加入 PATH。这里列出复现环境，未逐档测量最低版本。

| 组件 | 作用与获取方式 |
| --- | --- |
| [Git](https://git-scm.com/)、[Python 3.12](https://www.python.org/downloads/windows/)、[Node.js 24](https://nodejs.org/) 与 npm | 导出 Git 跟踪的工作区源码、构建前端和启动本地服务。Python 只用标准库 |
| [rustup](https://rustup.rs/) | 脚本安装 nightly-2024-10-10-x86_64-pc-windows-gnu 和 wasm32-unknown-unknown。Rust 工具链及下载缓存使用当前 Rust 环境，可在会话中指定 RUSTUP_HOME 和 CARGO_HOME |
| [MinGW-w64](https://www.mingw-w64.org/) | g++.exe 需支持 C++17 和静态链接，编译搜索索引程序，已使用 GCC 8.1.0 |
| Windows PowerShell、curl.exe、.NET Framework 4.8 x64 C# 编译器 | 编译桌面宿主和单文件启动器。编译器在 Windows 的 Microsoft.NET/Framework64/v4.0.30319 下 |
| [Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) | 开发桌面版需要系统运行时，三个 SDK 文件由脚本从 NuGet 取得 |

首次构建需要联网。建议使用短路径和可写目录，Rust 目标文件和 npm 安装会占用数 GB 空间。检查本机命令：

```powershell
python -B MonaReshape/scripts/build-source.py --check-env
```

## 工具链复用与磁盘空间

请自行安装一次 Rustup，并保证 rustup、cargo 在 PATH 中。也可提前准备项目指定的工具链和编译目标：

```powershell
rustup toolchain install nightly-2024-10-10-x86_64-pc-windows-gnu --profile minimal --target wasm32-unknown-unknown --no-self-update
```

构建时仍会调用上述命令检查版本并补齐缺少的组件。已安装的同版工具链和目标可以复用，仅有 stable 或 MSVC 版不能替代这里的 GNU nightly。脚本通过子进程环境选择工具链，不执行 rustup default。默认使用用户目录下的 .rustup 和 .cargo，设置 RUSTUP_HOME、CARGO_HOME 可另选位置。日常运行已编译的桌面程序无需 Rust。旧版 scripts/install-rust.py 只供独立的可选 Rust 工具开发使用，默认构建不会调用它。

每次构建都使用新输出目录。希望项目目录保持精简时，请用 --out 指定项目外路径。Rust 的 target、前端 mona/node_modules 和 npm 下载缓存用途不同。完成所有构建后，如需节省空间，可只移走输出目录中的 mona/mona_wasm/target、mona/mona_generate/target 和 mona/node_modules。重建时将重新生成这些目录。保留桌面程序需要的 tools/node_modules、tools/webview、dist、mona/reshape、data 及其余运行文件。项目下 cache/source-downloads 存放校验过的下载缓存，删除后需要重新下载。可选便携构建还会在输出目录生成 tools/portable 和下载缓存。

## 构建

默认从源码编译桌面版。环境预检列出工具路径、关键版本、WebView2 注册信息及输出盘剩余空间。追加 `--probe` 可检查下载域名的 HTTPS 响应，追加 `--portable` 可同时查看便携依赖。域名响应不保证特定文件能下载，实际可用性以编译和启动为准。

```powershell
python -B MonaReshape/scripts/build-source.py --out C:\Work\MonaDesktop
```

可选参数可以单独或组合使用。以下命令各自使用新目录。

```powershell
python -B MonaReshape/scripts/build-source.py --recovery --out C:\Work\MonaRecovery
python -B MonaReshape/scripts/build-source.py --portable --out C:\Work\MonaRelease
```

目标目录必须尚不存在。省略 --out 时自动在 MonaReshape/build/ 下创建新的构建目录。脚本读取 Git 索引登记的文件路径，使用这些路径的当前磁盘内容，包括未提交的已跟踪修改。发布前检查 git status，并从干净版本构建。新增源码应先加入索引。不要将输出目录建在另一个受跟踪的源码目录内。

| 相对于输出目录 | 内容 |
| --- | --- |
| MonaReshape.exe | 开发入口，需保留输出目录的 dist、mona、tools、配置和 data |
| build/portable/MonaReshape.exe | 仅 --portable 生成。可独立复制到新目录的未签名单文件程序。首次运行在旁边创建 Runtime 和 Data |
| mona/dist、mona/mona_wasm/pkg | 新生成的 Vue 前端、WASM 和 JS 绑定 |
| tools/recovery/runtime.zip | 仅 --recovery 或手动 --pack 生成。默认构建不读写该包 |
| tools/recovery/build-manifest.json、mona/reshape/release.json | 本次构建的摘要、页面和 Worker 文件名。仅供本次输出，不能单独覆盖仓库中的清单 |

只将单文件程序放入干净发行目录，按实际许可要求附带声明。不要发布整个构建目录、账号、缓存或开发工具。可用 `Get-FileHash -Algorithm SHA256 C:\Work\MonaRelease\build\portable\MonaReshape.exe` 生成校验值。用 --extract-only 可仅解包。签名、上传与发布均需另行处理。

## 各阶段与边界

1. [build-source.py](scripts/build-source.py) 跳过仓库的 runtime.zip 和 skyline.exe。Cargo 按锁文件构建 WASM 和元数据生成器。下载并校验 wasm-bindgen 0.2.92，npm ci 按锁安装。脚本不需要已有便携 EXE。
2. [source_frontend.py](scripts/source_frontend.py) 在临时源码副本里暂时移除与桌面注入重复的开发入口，执行 Vue 生产构建后恢复源码。开发工作区保持原样。不要在原始工作目录直接执行此内部模块。
3. [source_assets.py](scripts/source_assets.py) 从 Microsoft.Web.WebView2 1.0.2903.40 中选取 x64 组件，核验生产脚本，绑定新生成的文件名、WASM 和搜索程序摘要。检查原生页面入口和优化器 API，再初始化空数据、编译宿主。构建不承诺哈希等同旧版。Cargo 使用路径映射避免在 WASM 中写入本机项目和依赖路径，组装时检查常见用户目录。前端仍依赖 7.3.1 的模块接口，升级后若检测到不匹配，请核对 integrate.js、native.js 和 Worker。
4. 便携模式从 Electron 官方发行下载 45.8.3 Windows x64 ZIP，校验整包与 15 个运行文件，复制 11 份许可声明，按 offline.js 映射获取 784 个图标。vendor.json 固定所有摘要。上游返回不同内容时停止，禁止自行跳过校验。缺失清单见输出目录 cache/downloads/missing-icons.json。
5. 构建已到便携阶段时，可在输出目录重试以下命令。已有合格文件会被复用。也可提供已下载的 --electron-zip 和指向同版图标文件夹的 --icons-dir，配合 --offline 禁用下载。导入旧版 Runtime 的方法见[便携说明](README.md)。

```powershell
python -B scripts/portable/prepare.py
python -B scripts/portable/build.py
```

只要输入在磁盘上匹配，prepare.py 可重复运行。源站不可用且没有合格副本时，桌面版仍可用，完整离线发行需要补齐文件。校验值保证版本一致，资源的再分发许可需另行核实。

## 校验运行文件与可选快速恢复

[固定依赖清单](config/dependencies.json) 记录上游基准、WebView2 SDK 版本和生产依赖摘要。构建脚本在输出目录自动生成运行文件清单与 release.json。两者均不提交。直接在桌面输出目录运行以下命令即可检查资源，无需 ZIP。

```powershell
python -B tools/recover.py --check
```

若需稍后导出，在同一目录运行 `python -B tools/recover.py --pack`。已有同名包时会停止，避免覆盖。归档时将 tools/recovery 下的 runtime.zip 和 build-manifest.json 一并保存，并记录源码提交。恢复包包括前端、WASM、生产依赖、索引程序和 release.json，账号与浏览器数据另行备份。

仅使用可信来源的配套文件。将上述两个文件复制到相同源码版本的新副本 MonaReshape/tools/recovery/ 下，然后从仓库根目录执行以下命令。恢复脚本先核对依赖、压缩包目录和各文件摘要，遇到内容冲突会停止。快速恢复仍需 Python、Node.js、.NET Framework 及 WebView2 Runtime。

```powershell
python -B MonaReshape/tools/recover.py
powershell.exe -NoProfile -File MonaReshape/scripts/build.ps1
python -B MonaReshape/tools/recover.py --check
```

启动该副本的 MonaReshape/MonaReshape.exe。恢复不需要 Rust、MinGW、npm install 或下载运行资源。

## 上游开发

普通目录保留了莫娜原生 Tauri 宿主、上游测试及工作流文件。嵌套 .github 不会作为本仓库根工作流运行。Git 保留构建脚本和校验清单。默认仅生成搜索程序和桌面运行文件，恢复包按需导出。上游 Tauri 是用 Rust 和系统 WebView 包装网页的另一套桌面程序，支持原版扫描入口。需要其配套扫描器时，从仓库根目录运行 `python -B MonaReshape/scripts/restore-yas.py --scanner`。脚本只下载和校验，不运行该程序。重塑的 C# 和 Electron 两个宿主均不需要它。

原上游在 sub/yas 记录 Git 指针 21499ec738dc33ffb4aacecb508899c22f08d337。嵌套 .gitmodules 作为上游资料保留。按需执行 `python -B MonaReshape/scripts/restore-yas.py`，从上游取得已校验的普通源码快照。该提交是 yas 0.1.9，而 src-tauri/Cargo.toml 引用 sub/yas1/yas 中的 yas_core，锁文件要求 0.1.14。要另行构建原生 Tauri，须先取得匹配版本，不要把历史快照直接改名。Tauri 不属于上述 Windows 重塑构建目标。

[上游合并步骤](tools/README.md) · [第三方声明](../THIRD_PARTY_NOTICES.md)

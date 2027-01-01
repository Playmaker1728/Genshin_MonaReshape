# 运行资源与莫娜上游更新

普通克隆已包含莫娜源码。桌面宿主直接加载配套的前端和 WASM，源码目录本身不提供这些编译产物。离线包 `recovery/runtime.zip` 还提供生产脚本和 WebView2 组件。资源版本见 `recovery/manifest.json`。

在主仓根目录运行 `python -B MonaReshape/tools/recover.py`。脚本检查压缩包和搜索程序的 SHA-256，只补齐缺少的文件，再调用 Node 初始化空数据。加 `--check` 仅检查资源。发现文件内容冲突时，请保留旧目录，在新的 Clone 中恢复。编译与数据迁移见 [项目首页](../../README.md)。

## 将上游变更合入普通源码目录

在干净的工作副本中操作。先在上游选择目标提交，核对版本和变更。下面通过 Git 生成从已集成基准到目标的差异，三方合并会尽量保留本项目的改动。只在首次配置时添加远程。

```powershell
git remote add mona-upstream https://github.com/1803233552/genshin_artifact.git
git fetch --no-tags mona-upstream main
git switch -c update-mona
$base = (Get-Content -Raw MonaReshape/mona/reshape/release.json | ConvertFrom-Json).sourceCommit
$target = git rev-parse FETCH_HEAD
git log --oneline "$base..$target"
git diff --binary --output=.git/mona.patch $base $target -- . ':(exclude).gitmodules' ':(exclude)sub/**' ':(exclude)src-tauri/**' ':(exclude).github/**' ':(exclude)**/tests/**' ':(exclude)**/test*' ':(exclude)**/bench_*'
git apply --3way --directory=MonaReshape/mona .git/mona.patch
git status --short
```

每一步成功后再继续。需要其他分支时替换 main。若上游重写了历史导致基准缺失，先找回对应上游提交。遇到冲突逐个检查后用 git add 暂存解决的文件。保留重塑入口、路由、原生计算接口和本地数据边界。独立 Tauri 宿主与 YAS 子模块不参与本项目桌面构建。

上游源码与运行资源分别维护。更新时核对发行前端、路由注入点、Worker、WASM、自动搜索公式及第三方许可。按新版本重新准备 runtime.zip，更新 manifest 的文件清单、逐文件和整包 SHA-256，同步调整 reshape/release.json 的版本、资源信息和 sourceCommit。仅在对应更改整合完成后推进基准。若替换 skyline.exe，同步更新校验摘要。使用独立副本恢复、编译并确认能打开预设和重塑页面后，再合并到 main。

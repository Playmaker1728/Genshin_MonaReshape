# 运行资源与莫娜上游更新

新克隆请按[源码构建指南](../BUILD.md)运行 `python -B MonaReshape/scripts/build-source.py`。离线包、索引程序和可选扫描器均不进入 Git。仅在备齐同次导出的 runtime.zip 和 build-manifest.json 后，才使用 [recover.py](recover.py) 补齐缺少的运行资源。不要混用不同构建的清单或覆盖已有账号。

## 将上游变更合入普通源码目录

在干净的工作副本中操作。先在上游选择目标提交，核对版本和变更。下面通过 Git 生成从已集成基准到目标的差异，三方合并会尽量保留本项目的改动。只在首次配置时添加远程。

```powershell
git remote add mona-upstream https://github.com/1803233552/genshin_artifact.git
git fetch --no-tags mona-upstream main
git switch -c update-mona
$base = (Get-Content -Raw MonaReshape/config/dependencies.json | ConvertFrom-Json).release.sourceCommit
$target = git rev-parse FETCH_HEAD
git log --oneline "$base..$target"
git diff --binary --output=.git/mona.patch $base $target -- . ':(exclude).gitmodules' ':(exclude)sub/**' ':(exclude)src-tauri/binaries/*.exe'
git apply --3way --directory=MonaReshape/mona .git/mona.patch
git status --short
```

每一步成功后再继续。需要其他分支时替换 main。若上游重写了历史导致基准缺失，先找回对应上游提交。遇到冲突逐个检查后用 git add 暂存解决的文件。保留重塑入口、路由、原生计算接口和本地数据边界。Tauri、上游工作流、测试等文件随源码同步。另行检查上游 .gitmodules 和 sub/yas 的版本变更，更新 restore-yas.py 的来源和摘要。独立 Tauri 宿主与 YAS 不参与重塑桌面构建。

上游源码与运行资源分别维护。更新时核对发行前端、路由注入点、Worker、WASM、自动搜索公式及第三方许可。更新 config/dependencies.json 的上游基准和必要的依赖摘要，按新版本编译并核对 build-manifest.json。不要提交生成的 ZIP、EXE 或本次运行清单。仅在对应更改整合完成后推进基准。搜索程序由源码编译，其摘要自动写入输出目录。使用独立副本恢复、编译并确认能打开预设和重塑页面后，再合并到 main。

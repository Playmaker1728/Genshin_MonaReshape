# 第三方声明

- [genshin_artifact](https://github.com/1803233552/genshin_artifact) 由 wormtql 等贡献，保留 [上游 MIT 许可](MonaReshape/mona/LICENSE)。本项目修改了配装、重塑和桌面集成逻辑。上游基准见 [上游版本清单](MonaReshape/config/dependencies.json)。
- 运行资源包含莫娜前端与 WASM、Vue、Vue Router、ECharts 和 Vue ECharts，版本见 [依赖锁](MonaReshape/tools/package-lock.json)。WebView2 的 [许可](MonaReshape/tools/webview/LICENSE.txt) 和 [声明](MonaReshape/tools/webview/NOTICE.txt) 随附。
- 便携版构建使用 [许可文本目录](MonaReshape/scripts/portable/licenses/) 并从官方 Electron 压缩包复制 LICENSE 和 LICENSES.chromium.html。便携构建另需 Electron、Chromium 和离线图片，发行时须保留相应许可和声明。原神名称、图标、美术与其他第三方素材由各自权利人持有，根目录 MIT 仅适用于本项目自有代码。公开再分发前请核对第三方授权。
- 莫娜上游 Tauri 宿主的 yas_artifact.exe 由用户按需从上游获取。重塑桌面和便携构建不调用该程序，原生扫描工具的来源和授权需要单独核对。历史 YAS 快照来自 [wormtql/yas](https://github.com/wormtql/yas/tree/21499ec738dc33ffb4aacecb508899c22f08d337)，不等于当前 Tauri 依赖。

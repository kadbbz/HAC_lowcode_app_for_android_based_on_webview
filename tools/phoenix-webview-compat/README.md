# 织启 WebView 兼容脚本

Android 直接使用 `app/src/main/assets/phoenix_webview_compat.js`，Gradle 构建不依赖 Node。
修改模块或版本时，在本目录执行以下命令，并同步更新生成文件。

```sh
npm ci --ignore-scripts
npm run build
npm test
```

`entry.js` 仅在 HTTP(S) 顶层页面存在 `window.__phoenix_env__` 时加载缺失的功能。
请将有全局副作用的依赖放在延迟执行的函数内，避免修改活字格页面。
入口可能在页面开始和请求 `runtime-loader.js` 时重复执行。

- `build.cjs` 使用与 core-js 同版本的 core-js-compat，在构建时计算 Chrome 87 到 111
  之间的 ECMAScript 模块差集。当前包含 Object、Array、String 和 TypedArray 的 17 个方法，
  按方法检查，仅安装缺失项。跳过 Error.cause、AggregateError.cause、RegExp.flags 和
  TypedArray.set 四个原生行为修正。升级版本时请复核模块对应的对象及属性名并更新测试。
- Web API 单独维护。Vant 带参导航使用 core-js 提供的 `structuredClone`。
- 流式逻辑需要 `AbortSignal.reason` 和 `throwIfAborted()`。Chrome 87 已有原生控制器，
  使用锁定的 `@shim-works/abort-controller` 预发布版本补充缺失能力。升级时需要复测取消原因、
  重复取消以及原生 fetch、Request 和控制器是否仍被保留。
- 构建目标为 Chrome 87。运行时和插件自己的新语法、CSS、iframe 和 Worker 需要单独验证。
  调整依赖时也要同步检查 `build.cjs` 中随包分发的许可证。

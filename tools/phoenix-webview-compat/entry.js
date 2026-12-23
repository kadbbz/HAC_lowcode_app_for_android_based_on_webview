// 入口可能比织启的内联脚本更早执行。不要在识别页面之前加载有全局副作用的模块。
module.exports = function start(standardPatches) {
    if (window !== window.top || !/^https?:$/.test(location.protocol)) return;

    const patches = [
        ...standardPatches,
        // Vant 的按钮、单元格和动作栏会复制页面跳转参数。
        [() => !window.structuredClone, () => require('core-js/modules/web.structured-clone')],
        // 流式逻辑在请求前和读取事件时检查取消状态。保留浏览器的原生 fetch 和信号。
        [() => window.AbortController && window.AbortSignal &&
            (!AbortSignal.prototype.throwIfAborted || !('reason' in AbortSignal.prototype)),
            () => require('@shim-works/abort-controller')],
    ];
    if (!patches.some(([missing]) => missing())) return;

    function check() {
        if (!window.__phoenix_env__ && document.readyState === 'loading') return;
        document.removeEventListener('load', check, true);
        document.removeEventListener('readystatechange', check);
        if (!window.__phoenix_env__) return;

        for (const [missing, install] of patches) {
            if (missing()) install();
        }
    }

    if (!window.__phoenix_env__ && document.readyState === 'loading') {
        document.addEventListener('load', check, true);
        document.addEventListener('readystatechange', check);
    } else {
        check();
    }
};

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const asset = readFileSync(join(__dirname, '../../app/src/main/assets/phoenix_webview_compat.js'), 'utf8');

function page() {
    const listeners = { load: new Set(), readystatechange: new Set() };
    const document = {
        readyState: 'loading',
        addEventListener: (type, fn) => listeners[type].add(fn),
        removeEventListener: (type, fn) => listeners[type].delete(fn),
    };
    const context = vm.createContext({ document, location: { protocol: 'https:' }, DOMException });
    const run = code => vm.runInContext(code, context);
    run(`
        window = top = globalThis;
        HAC = { callbacks: new Map() };
        original = HAC;
        originalToString = Function.prototype.toString;
        const typed = Object.getPrototypeOf(Uint8Array.prototype);
        const methods = [
            [Object, ['hasOwn']],
            [Array.prototype, ['at', 'findLast', 'findLastIndex', 'toReversed', 'toSorted', 'toSpliced', 'with']],
            [String.prototype, ['at', 'isWellFormed', 'toWellFormed']],
            [typed, ['at', 'findLast', 'findLastIndex', 'toReversed', 'toSorted', 'with']],
        ];
        for (const [target, keys] of methods) {
            for (const key of keys) delete target[key];
        }
        AbortSignal = class {};
        AbortController = class {
            constructor() { this.signal = new AbortSignal(); }
            abort() { this.signal.aborted = true; }
        };
    `);
    return { run, listeners, document };
}

test('unmarked page, iframe and local document stay unchanged', () => {
    for (const setup of ['', 'top = {}; __phoenix_env__ = {}', 'location.protocol = "file:"; __phoenix_env__ = {}']) {
        const { run, listeners, document } = page();
        run(setup);
        run(asset);
        document.readyState = 'interactive';
        listeners.readystatechange.forEach(fn => fn());
        assert.equal(listeners.load.size + listeners.readystatechange.size, 0);
        assert.ok(run(`methods.every(([target, keys]) => keys.every(key => !(key in target))) &&
            !window.structuredClone &&
            !AbortSignal.prototype.throwIfAborted && !window['__core-js_shared__'] &&
            HAC === original && Function.prototype.toString === originalToString`));
    }
});

test('Chrome 87 receives all 17 methods without replacing native behavior', () => {
    const { run } = page();
    run(`
        window.__phoenix_env__ = {};
        const originals = () => [Error, AggregateError, typed.set,
            Object.getOwnPropertyDescriptor(RegExp.prototype, 'flags').get];
        const before = originals();
    `);
    run(asset);
    assert.ok(run(`
        originals().every((fn, i) => fn === before[i]) &&
        methods.every(([target, keys]) => keys.every(key =>
            typeof target[key] === 'function' && !Object.prototype.propertyIsEnumerable.call(target, key)))
    `));
    assert.ok(run(`
        const values = [3, 1, 2];
        const bytes = new Uint8Array(values);
        [values, bytes].every(items =>
            items.at(-1) === 2 && items.findLast(x => x > 1) === 2 &&
            items.findLastIndex(x => x > 1) === 2 && items.toReversed().join() === '2,1,3' &&
            items.toSorted().join() === '1,2,3' && items.with(-1, 4).join() === '3,1,4' &&
            items.join() === '3,1,2') &&
        values.toSpliced(1, 1, 7).join() === '3,7,2' &&
        'abc'.at(-1) === 'c' && !'\\ud800'.isWellFormed() && '\\ud800'.toWellFormed() === '\\ufffd'
    `));
});

test('late marker enables Vant parameter cloning and streaming logic once', () => {
    const { run, listeners } = page();
    run(asset);
    run('window.__phoenix_env__ = {}');
    listeners.load.forEach(fn => fn());
    assert.equal(listeners.load.size + listeners.readystatechange.size, 0);
    assert.ok(run(`
        const params = { nested: { id: 7 } };
        const copy = structuredClone(params);
        const controller = new AbortController();
        controller.signal.throwIfAborted();
        controller.abort('closed');
        controller.abort('again');
        let reason;
        try { controller.signal.throwIfAborted(); } catch (error) { reason = error; }
        const clone = structuredClone, abort = AbortController.prototype.abort;
        copy.nested !== params.nested && copy.nested.id === 7 && reason === 'closed' &&
            Object.hasOwn(copy, 'nested') && [1, 2].at(-1) === 2 && [4, 2, 3].findLast(x => x > 2) === 3
    `));
    run(asset);
    assert.ok(run('structuredClone === clone && abort === AbortController.prototype.abort && HAC === original'));
});

test('the environment marker alone suffices and existing APIs are preserved', () => {
    const { run } = page();
    run(`
        window.__phoenix_env__ = { isRuntime: false };
        const native = window.structuredClone = () => 1;
        const existing = Array.prototype.with = typed.with = String.prototype.at = () => 2;
    `);
    run(asset);
    assert.ok(run('Object.hasOwn({}, "a") === false && structuredClone === native'));
    assert.ok(run('[].with === existing && typed.with === existing && "".at === existing'));
});

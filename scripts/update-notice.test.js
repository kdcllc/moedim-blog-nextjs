'use strict'
// Tests for UpdateNotice (app/components/UpdateNotice.tsx): transpiled and run against a stubbed navigator.serviceWorker (event
// target) and a tiny hooks shim for react (useState/useEffect recorded and run by the test; no DOM renderer is installed).
// Read-only for the repo; no network. UPDATE_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/update-notice.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.UPDATE_TEST_ROOT ? path.resolve(process.env.UPDATE_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const jsxRuntime = real('react/jsx-runtime')

// Minimal hooks runtime: state slots, effects run after each render (cleanup first when deps changed), unmount runs cleanups.
function createHarness(Component) {
  const slots = []
  const effects = []
  let cursor = 0
  let tree
  let reload = 0
  const hooks = {
    useState(initial) {
      const i = cursor++
      if (!(i in slots)) slots[i] = initial
      return [slots[i], (v) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; render() }]
    },
    useEffect(fn, deps) {
      const i = cursor++
      const prev = effects[i]
      const same = prev && deps && prev.deps && deps.length === prev.deps.length && deps.every((d, k) => Object.is(d, prev.deps[k]))
      if (!same) effects[i] = { fn, deps, cleanup: prev && prev.cleanup, pending: true }
    },
  }
  function render() {
    cursor = 0
    Component.__hooks.current = hooks
    tree = Component()
    effects.forEach((e) => {
      if (e && e.pending) {
        e.pending = false
        if (typeof e.cleanup === 'function') e.cleanup()
        e.cleanup = e.fn()
      }
    })
    return tree
  }
  return {
    render,
    get tree() { return tree },
    unmount: () => effects.forEach((e) => e && typeof e.cleanup === 'function' && e.cleanup()),
    get reloads() { return reload },
    onReload: () => { reload++ },
  }
}

// Transpile UpdateNotice.tsx and wire it to the hooks shim. Returns { component, harness-maker }.
function loadUpdateNotice(globals) {
  const code = TS.transpileModule(read('app/components/UpdateNotice.tsx'), {
    fileName: 'UpdateNotice.tsx',
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const holder = { current: null }
  const shim = { useState: (...a) => holder.current.useState(...a), useEffect: (...a) => holder.current.useEffect(...a) }
  const req = (id) => {
    if (id === 'react') return shim
    if (id === 'react/jsx-runtime') return jsxRuntime
    throw new Error(`unexpected import ${id}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', 'navigator', 'location', code)(req, m.exports, m, globals.navigator, globals.location)
  const Component = m.exports.default
  Component.__hooks = holder
  return Component
}

// Stubbed navigator.serviceWorker: an event target with a controller.
function fakeServiceWorker(controller) {
  const listeners = new Map()
  const sw = {
    controller,
    added: [],
    removed: [],
    addEventListener(type, fn, opts) {
      sw.added.push({ type, opts })
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      sw.removed.push(type)
      listeners.get(type)?.delete(fn)
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) || [])]) fn({ type })
    },
    count: (type) => (listeners.get(type) ? listeners.get(type).size : 0),
  }
  return sw
}

// Collect elements of a React element tree.
function walk(node, out = []) {
  if (node == null || typeof node === 'boolean') return out
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out)); return out }
  if (typeof node === 'object' && node.props) {
    out.push(node)
    walk(node.props.children, out)
  }
  return out
}
const textOf = (node) => (node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(textOf).join('') : typeof node === 'object' ? textOf(node.props.children) : String(node))
const status = (tree) => walk(tree).find((e) => e.props.role === 'status')
const button = (tree, label) => walk(tree).find((e) => e.type === 'button' && textOf(e).trim() === label)
const boxed = (tree) => walk(tree).some((e) => /\bfixed\b/.test(e.props.className || ''))

function setup(controller, { withSw = true } = {}) {
  const sw = withSw ? fakeServiceWorker(controller) : undefined
  const location = { reload: () => h.onReload() }
  const navigator = withSw ? { serviceWorker: sw } : {}
  const Component = loadUpdateNotice({ navigator, location })
  const h = createHarness(Component)
  h.render()
  return { sw, h }
}

describe('UpdateNotice', () => {
  test('first install (no controller at mount): no notice, no listener, even after controllerchange', () => {
    const { sw, h } = setup(null)
    assert.equal(textOf(h.tree), '')
    assert.equal(boxed(h.tree), false)
    assert.equal(sw.added.length, 0)
    sw.emit('controllerchange')
    assert.equal(textOf(h.tree), '')
  })

  test('no serviceWorker support: renders nothing and does not throw', () => {
    const { h } = setup(null, { withSw: false })
    assert.equal(textOf(h.tree), '')
    assert.equal(boxed(h.tree), false)
  })

  test('controlled page: listens once for controllerchange, shows nothing until it fires', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    assert.equal(sw.count('controllerchange'), 1)
    assert.deepEqual(sw.added.map((a) => a.type), ['controllerchange'])
    assert.equal(sw.added[0].opts.once, true)
    assert.equal(textOf(h.tree), '')
    assert.equal(boxed(h.tree), false)
  })

  test('controllerchange with an existing controller shows a status notice with Reload and Dismiss', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    sw.emit('controllerchange')
    assert.ok(h.tree, 'notice rendered')
    assert.equal(status(h.tree).props.role, 'status')
    assert.match(textOf(h.tree), /A new version of this site is available\./)
    assert.ok(button(h.tree, 'Reload'))
    assert.equal(boxed(h.tree), true)
    assert.ok(button(h.tree, 'Dismiss'))
  })

  test('Reload calls location.reload exactly once', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    sw.emit('controllerchange')
    assert.equal(h.reloads, 0)
    button(h.tree, 'Reload').props.onClick()
    assert.equal(h.reloads, 1)
  })

  test('Dismiss hides the notice and does not reload', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    sw.emit('controllerchange')
    assert.match(textOf(h.tree), /A new version/)
    button(h.tree, 'Dismiss').props.onClick()
    assert.equal(textOf(h.tree), '')
    assert.equal(button(h.tree, 'Reload'), undefined)
    assert.equal(boxed(h.tree), false)
    assert.equal(h.reloads, 0)
  })

  test('unmount removes the controllerchange listener', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    assert.equal(sw.count('controllerchange'), 1)
    h.unmount()
    assert.deepEqual(sw.removed, ['controllerchange'])
    assert.equal(sw.count('controllerchange'), 0)
    sw.emit('controllerchange')
    assert.equal(textOf(h.tree), '')
  })

  test('live region is mounted and empty before an update, and holds the message after controllerchange', () => {
    const { sw, h } = setup({ scriptURL: '/sw.js' })
    const before = status(h.tree)
    assert.ok(before, 'status region present from first render')
    assert.equal(before.props['aria-live'], 'polite')
    assert.equal(textOf(before), '')
    sw.emit('controllerchange')
    const after = status(h.tree)
    assert.equal(after.props['aria-live'], 'polite')
    assert.equal(textOf(after), 'A new version of this site is available.')
  })
})

describe('Wiring', () => {
  test('layout renders <UpdateNotice /> directly after <ScrollToTop />, inside the body', () => {
    const src = read('app/layout.tsx')
    assert.match(src, /import UpdateNotice from "\.\/components\/UpdateNotice"/)
    assert.match(src, /<ScrollToTop \/>\s*<UpdateNotice \/>/)
    assert.ok(src.indexOf('<UpdateNotice />') < src.indexOf('</body>'))
  })
  test('the component is a client component', () => {
    assert.match(read('app/components/UpdateNotice.tsx'), /^"use client";/)
  })
})

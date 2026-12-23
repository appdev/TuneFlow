const readSource = require('../../../scripts/read-source.cjs')
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
function load(file, dependencies, extra = {}) {
  const context = { exports: {}, console, setTimeout, clearTimeout, ...extra,
    require: id => { if (!(id in dependencies)) throw new Error(id); return dependencies[id] },
  }
  vm.runInNewContext(ts.transpileModule(readSource(path.join(__dirname, '..', file)), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, context)
  return context.exports
}
const sources = load('src/utils/updateSources.ts', { './updateMirror.json': { baseUrl: '' } })
const name = 'TuneFlow-Android-0.4.10-arm64-v8a.apk'
test('整合版只使用自有更新仓库，并识别已公开的预览通道', async() => {
  assert.equal(sources.releaseBase, 'https://github.com/appdev/TuneFlow/releases/download/')
  const result = await sources.getUpdateVersion(async url => {
    if (url.includes('api.github')) return [
      { tag_name: 'TuneFlow-v0.4.25', prerelease: true, body: 'unrelated prerelease', assets: [{ name }] },
      { tag_name: 'TuneFlow-v0.4.24', prerelease: true, body: '<!-- tuneflow-service-preview -->', assets: [{ name }] },
      { tag_name: 'TuneFlow-v0.4.26', draft: true, body: '<!-- tuneflow-service-preview -->', assets: [{ name }] },
    ]
    throw Error('offline')
  }, 'android')
  assert.equal(result.version, '0.4.24')
})
test('安卓版本检查保留镜像回退，并过滤 PC 独立版本', async() => {
  assert.equal((await sources.getUpdateVersion(async url => {
    if (url.includes('api.github')) return [
      { tag_name: 'TuneFlow-v0.5.0', assets: [{ name: 'latest.yml' }] },
      { tag_name: 'TuneFlow-v0.4.10', assets: [{ name }] },
    ]
    throw Error('offline')
  }, 'android')).version, '0.4.10')
  assert.equal((await sources.getUpdateVersion(async url => {
    if (url.startsWith('https://gh-proxy.com/')) return { version: '0.4.10' }
    throw Error('blocked')
  }, 'android')).version, '0.4.10')
})
function setup(supported = ['arm64-v8a'], open = async() => {}) {
  const urls = []
  // No filesystem, download or installation dependency is available to this module.
  const api = load('src/utils/version.js', {
    'react-native': { Linking: { openURL: async url => { urls.push(url); await open(url) } } },
    '@/utils/request': { httpGet() { throw Error('Opening the browser must not download the APK') } },
    './updateSources': sources,
    '@/utils/nativeModules/utils': { getSupportedAbis: async() => supported },
  })
  return { api, urls }
}
test('按设备架构打开浏览器 APK 链接，其他架构使用通用版', async() => {
  for (const supported of [['arm64-v8a', 'armeabi-v7a'], ['armeabi-v7a'], ['x86_64', 'x86'], []]) {
    const { api, urls } = setup(supported)
    await api.openVersionDownload('2.13.14')
    assert.deepEqual(urls, [sources.assetUrl('2.13.14', `TuneFlow-Android-2.13.14-${supported.includes('arm64-v8a') ? 'arm64-v8a' : 'universal'}.apk`)])
    assert.equal(api.downloadNewVersion, undefined)
    assert.equal(api.updateApp, undefined)
  }
})
test('浏览器打开失败后可再次点击重试', async() => {
  let failed = true
  const { api, urls } = setup([], async() => { if (failed) throw Error('No browser') })
  await assert.rejects(api.openVersionDownload('2.13.14'))
  failed = false
  await api.openVersionDownload('2.13.14')
  assert.equal(urls.length, 2)
})
test('连续点击合并正在打开的浏览器操作，完成后可再次打开', async() => {
  let resolve
  const pending = new Promise(done => { resolve = done })
  const { api, urls } = setup(['arm64-v8a'], () => pending)
  const first = api.openVersionDownload('2.13.14')
  assert.equal(api.openVersionDownload('2.13.14'), first)
  resolve()
  await first
  await api.openVersionDownload('2.13.14')
  assert.equal(urls.length, 2)
})
test('非法版本不打开浏览器', async() => {
  const { api, urls } = setup()
  await assert.rejects(api.openVersionDownload('../other'))
  assert.equal(urls.length, 0)
})
function coreHarness(openVersionDownload) {
  const state = { versionInfo: { status: 'idle', newVersion: { version: '2.13.14' } } }
  const api = load('src/core/version.ts', {
    '@/utils': {},
    '@/utils/version': { openVersionDownload },
    '@/store/version/action': { setVersionInfo: info => Object.assign(state.versionInfo, info) },
    '@/store/version/state': state,
    '@/utils/data': {}, '@/navigation': {}, 'react-native-navigation': {}, '@/utils/tools': {},
  }, { global: { i18n: { t: key => key } } })
  return { api, state }
}
test('更新按钮等待浏览器打开，完成后允许重试并提示浏览器下载', async() => {
  let resolve, attempts = 0
  const pending = new Promise(done => { resolve = done })
  const { api, state } = coreHarness(async version => { assert.equal(version, '2.13.14'); attempts++; await pending })
  const first = api.openUpdateDownload()
  assert.equal(state.versionInfo.status, 'opening')
  await api.openUpdateDownload()
  await api.checkUpdate()
  assert.equal(attempts, 1)
  resolve()
  await first
  assert.equal(state.versionInfo.status, 'idle')
  assert.equal(state.versionInfo.downloadMessage, 'version_tip_browser_opened')
})
test('更新按钮打开失败保留目标版本，重试可恢复', async() => {
  let failed = true
  const { api, state } = coreHarness(async() => { if (failed) throw Error('No browser') })
  await api.openUpdateDownload()
  assert.equal(state.versionInfo.status, 'error')
  assert.equal(state.versionInfo.downloadMessage, 'version_link_open_failed')
  assert.equal(state.versionInfo.newVersion.version, '2.13.14')
  failed = false
  await api.openUpdateDownload()
  assert.equal(state.versionInfo.status, 'idle')
})

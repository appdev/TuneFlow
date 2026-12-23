const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const readSource = require('../../../scripts/read-source.cjs')

const jsx = (type, props) => ({ type, props })
const runtime = { jsx, jsxs: jsx, Fragment: 'Fragment' }
function load(file, dependencies = {}, globals = {}) {
  const context = { exports: {}, ...globals, require: id => {
    if (id === 'react/jsx-runtime') return runtime
    if (!(id in dependencies)) throw Error(`Missing dependency: ${id}`)
    return dependencies[id]
  } }
  vm.runInNewContext(ts.transpileModule(readSource(path.join(__dirname, '..', file)), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, context)
  return context.exports
}
const navigation = load('src/utils/homeNavigation.ts')

test('设置保留入口所属底栏，下载归属于我的', () => {
  for (const page of ['nav_search', 'nav_songlist', 'nav_top', 'nav_love']) {
    assert.equal(navigation.getHomeTab('nav_setting', page), page)
    assert.equal(navigation.getHomeBackTarget('nav_setting', page), page)
  }
  assert.equal(navigation.getHomeTab('nav_setting', 'download'), 'nav_love')
  assert.equal(navigation.getHomeBackTarget('nav_setting', 'download'), 'download')
  assert.equal(navigation.getHomeBackTarget('download', 'download'), 'nav_love')
})

test('我的页面去掉重复系统入口，歌单菜单仍使用原始索引', () => {
  const lists = ['default', 'love', 'service_library', 'service_history', 'first', 'second'].map(id => ({ id }))
  const visible = navigation.getPhonePlaylists(lists)
  assert.deepEqual(Array.from(visible, value => value.item.id), ['default', 'first', 'second'])
  for (const { item, index } of visible) assert.equal(lists[index], item)
  assert.equal(lists.length, 6)
})

const react = {
  forwardRef: render => render,
  useRef: current => ({ current }),
  useImperativeHandle() {},
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
}
const button = load('src/components/common/Button.tsx', {
  react,
  'react-native': { Animated: { createAnimatedComponent: () => 'AnimatedPressable', Value: class {} }, Pressable: 'Pressable' },
  '@/theme/ui': { Q_UI: { button: { pressedOpacity: 0.72, disabledOpacity: 0.38 }, motion: { press: {} } } },
  '@/utils/useMotion': { useMotion: () => false },
}).default

for (const pressScale of [undefined, 0.9]) {
  test(`按钮${pressScale ? '缩放' : '普通'}分支不接受水波纹且保留禁用语义`, () => {
    const onPress = () => {}
    let rendered = button({ children: 'label', disabled: true, onPress, pressScale, android_ripple: { color: '#ff0000' } }, null)
    if (typeof rendered.type === 'function') rendered = rendered.type(rendered.props, null)
    assert.equal(rendered.props.android_ripple, undefined)
    assert.equal(rendered.props.disabled, true)
    assert.equal(rendered.props.accessibilityState.disabled, true)
    assert.equal(rendered.props.onPress, onPress)
  })
}

function elements(node) {
  if (!node || typeof node !== 'object') return []
  return [node, ...[node.props?.children].flat(Infinity).flatMap(elements)]
}
function settings(initialSection = 'basic') {
  const states = []
  let cursor = 0
  let onBack
  const destinations = []
  const common = { navActiveId: 'nav_setting', lastNavActiveId: 'nav_search', componentIds: { home: 'home' } }
  const global = { lx: { settingActiveId: initialSection }, state_event: { on() {}, off() {} } }
  const translate = id => ({ nav_setting: '设置', setting_basic: '基本设置' }[id] ?? id)
  const Phone = load('src/screens/Home/Views/Setting/Phone.tsx', {
    react: { ...react, useCallback: fn => fn, useEffect() {}, useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], value => { states[index] = value }]
    } },
    'react-native': { ScrollView: 'ScrollView', View: 'View', StyleSheet: { create: value => value, hairlineWidth: 0.5 } },
    './Main': { default: 'Main', settingTitle: (id, t) => id === 'service' ? '连接设置' : t(`setting_${id}`) },
    './components/Section': { SettingPageTitleContext: { Provider: 'TitleProvider' } },
    '@/components/common/Button': 'Button', '@/components/common/Text': 'Text', '@/components/common/Icon': { Icon: 'Icon' },
    '@/components/common/PageHeader': 'PageHeader', '@/store/theme/hook': { useTheme: () => ({ isDark: false }) },
    '@/lang': { useI18n: () => translate }, '@/components/common/DockInset': { useDockInset: () => 64 },
    '@/utils/hooks/useBackHandler': { useBackHandler: fn => { onBack = fn } },
    '@/store/setting/hook': { useSettingValue: () => 'light' },
    '@/core/common': { updateSetting() {}, setNavActiveId: id => destinations.push(id) },
    '@/theme/appearance': { getThemeAppearance: () => 'light' },
    '@/store/setting/state': { setting: {} }, '@/store/common/state': common,
    '@/utils/homeNavigation': navigation,
  }, { global, requestAnimationFrame: fn => fn() }).default
  return {
    render() { cursor = 0; return elements(Phone()) },
    back: () => onBack(), destinations, common,
  }
}

for (const back of ['header', 'system']) {
  test(`设置详情${back}返回先回目录，再回来源页面`, () => {
    const view = settings()
    let tree = view.render()
    tree.find(node => node.props?.accessibilityLabel === '基本设置').props.onPress()
    tree = view.render()
    const header = tree.find(node => node.type === 'PageHeader')
    assert.equal(header.props.title, '基本设置')
    if (back === 'header') header.props.onBack()
    else assert.equal(view.back(), true)
    tree = view.render()
    assert.equal(tree.find(node => node.type === 'PageHeader').props.title, '设置')
    assert.deepEqual(view.destinations, [])
    if (back === 'header') tree.find(node => node.type === 'PageHeader').props.onBack()
    else view.back()
    assert.deepEqual(view.destinations, ['nav_search'])
  })
}

test('直接打开连接设置保留分区；其他原生页面在前台时不截获返回', () => {
  const view = settings('service')
  assert.equal(view.render().find(node => node.type === 'PageHeader').props.title, '连接设置')
  view.common.componentIds.account = 'account'
  assert.equal(view.back(), false)
  assert.deepEqual(view.destinations, [])
})

function libraryNavigation() {
  const global = { lx: {}, state_event: { navActiveIdUpdated() {} } }
  const common = load('src/store/common/state.ts', {}, { global }).default
  common.componentIds.home = 'home'
  const actions = load('src/store/common/action.ts', { './state': common }, { global }).default
  const savedTabs = []
  const { setNavActiveId } = load('src/core/common.ts', {
    './statusBarLyric': {}, './desktopLyric': {}, '@/utils/nativeModules/utils': {}, '@/plugins/player/utils': {},
    '@/config/setting': {}, '@/lang/i18n': {}, '@/store/setting/action': {}, '@/store/setting/state': {},
    '@/store/common/action': actions, '@/store/common/state': common, '@/config/constant': {}, '@/plugins/storage': {},
    '@/utils/common': { throttle: fn => fn }, '@/utils/data': { saveViewPrevState: ({ id }) => savedTabs.push(id) },
    '@/navigation': {}, '@/utils/nativeModules/lyricDesktop': {}, '@/utils/fs': {},
  })
  const list = { activeListId: 'default' }
  const library = load('src/core/libraryNavigation.ts', {
    './common': { setNavActiveId }, './list': { setActiveList: id => { list.activeListId = id } },
    '@/store/common/state': common, '@/store/list/state': list, '@/config/constant': { LIST_IDS: { DOWNLOAD: 'download' } },
    '@/store/player/state': { playMusicInfo: { listId: 'playing' } },
  }, { global })
  let hardwareBack, consumeBack = false
  const Phone = load('src/screens/Home/Views/Mylist/Phone.tsx', {
    react: { ...react, useCallback: fn => fn, useSyncExternalStore: (_, read) => read(), useRef: () => ({ current: { goBack: () => consumeBack } }) },
    'react-native': { View: 'View' }, './MyList': 'MyList', './MusicList': 'MusicList',
    '@/components/common/Button': 'Button', '@/components/common/Icon': { Icon: 'Icon' }, '@/components/common/PageHeader': 'PageHeader',
    '@/store/theme/hook': { useTheme: () => ({}) },
    '@/utils/hooks/useBackHandler': { useBackHandler: fn => { hardwareBack = fn } },
    '@/store/common/state': common,
    '@/store/list/hook': { useMyList: () => [{ id: 'love', name: '我的收藏' }], useActiveListId: () => list.activeListId },
    '@/core/common': { setNavActiveId }, '@/lang': { useI18n: () => id => id === 'mobile_library' ? '我的' : id },
  }).default
  const render = () => elements(Phone())
  return {
    ...library, common, list, savedTabs, setNavActiveId, render, global,
    header: () => render().find(node => node.type === 'PageHeader').props,
    back: () => hardwareBack(), setEditing: value => { consumeBack = value },
  }
}

test('再次点击我的底栏会关闭键盘并卸载详情，不把多选或搜索带入下一张歌单', () => {
  const view = libraryNavigation()
  view.openLibraryList('love')
  assert.ok(view.render().some(node => node.type === 'MusicList'))
  let dismissed = false
  const scrollRequests = []
  const BottomNav = load('src/screens/Home/Vertical/PhoneBottomNav.tsx', {
    'react-native': { Keyboard: { dismiss: () => { dismissed = true } }, StyleSheet: { create: value => value, hairlineWidth: 0.5 }, View: 'View' },
    '@/components/common/Button': 'Button', '@/components/common/Text': 'Text', '@/components/common/Icon': { Icon: 'Icon' },
    '@/store/theme/hook': { useTheme: () => ({}) }, '@/store/common/hook': { useNavActiveId: () => view.common.navActiveId },
    '@/core/common': view, '@/lang': { useI18n: () => id => id },
    '@/store/common/state': view.common, '@/utils/homeNavigation': navigation,
  }, { global: { app_event: { changeLoveListVisible: visible => scrollRequests.push(visible) } } }).default
  const buttons = elements(BottomNav()).filter(node => node.type === 'Button')
  const selected = buttons.filter(node => node.props.accessibilityState.selected)
  assert.equal(selected.length, 1)
  selected[0].props.onPress()
  assert.equal(dismissed, true)
  assert.equal(view.header().title, '我的')
  assert.ok(!view.render().some(node => node.type === 'MusicList'))
  assert.deepEqual(view.savedTabs, ['nav_love'])
  assert.deepEqual(scrollRequests, [])
  selected[0].props.onPress()
  assert.deepEqual(scrollRequests, [true])
})

for (const back of ['header', 'system']) {
  test(`发现首次打开歌单不依赖挂载时机，${back} 返回先退出编辑再回发现`, () => {
    const view = libraryNavigation()
    view.openLibraryList('love', 'nav_search')
    assert.equal(view.header().title, '我喜欢')
    const goBack = () => back === 'header' ? view.header().onBack() : view.back()
    view.setEditing(true)
    goBack()
    assert.equal(view.header().title, '我喜欢')
    view.setEditing(false)
    goBack()
    assert.equal(view.common.navActiveId, 'nav_search')
    view.setNavActiveId('nav_love')
    assert.equal(view.header().title, '我的')
    view.openLibraryList('service_history')
    assert.equal(view.header().title, '最近播放')
    goBack()
    assert.equal(view.header().title, '我的')
  })
}

test('下载进入设置或音乐库后，逐层回到下载及原入口', () => {
  for (const entry of ['nav_search', 'nav_love']) {
    const view = libraryNavigation()
    view.setNavActiveId(entry)
    view.setNavActiveId('download')
    view.setNavActiveId('nav_setting')
    view.setNavActiveId(navigation.getHomeBackTarget('nav_setting', view.common.lastNavActiveId))
    assert.equal(view.common.navActiveId, 'download')
    view.openLibraryList('service_library', 'download')
    view.header().onBack()
    assert.equal(view.common.navActiveId, 'download')
    assert.equal(navigation.getHomeBackTarget('download', view.common.lastNavActiveId, view.common.downloadOrigin), entry)
  }
})

test('离开详情后滑回我的显示目录，长按迷你播放器可直接定位歌曲', () => {
  const view = libraryNavigation()
  view.openLibraryList('love')
  view.setNavActiveId('nav_top')
  view.setNavActiveId('nav_love')
  assert.equal(view.header().title, '我的')
  view.locatePlayingTrack(true)
  assert.equal(view.list.activeListId, 'playing')
  assert.equal(view.global.lx.jumpMyListPosition, true)
  assert.ok(view.render().some(node => node.type === 'MusicList'))
  view.common.componentIds.account = 'account'
  assert.equal(view.back(), false)
})

test('窗口缩放和键盘改变高度时按实际顶部遮挡留白，兼容强制保留状态栏', () => {
  const setting = { 'common.alwaysKeepStatusbarHeight': false }
  const heights = []
  let frame, resize, config, y = -40
  const SizeView = load('src/components/SizeView.tsx', {
    react: { ...react, memo: fn => fn, useCallback: fn => fn, useEffect: fn => fn() },
    'react-native': {
      StyleSheet: {}, StatusBar: { currentHeight: 32 }, View: 'View',
      Dimensions: { addEventListener: (_, fn) => { resize = fn; return { remove() {} } } },
    },
    '@/store/setting/state': { setting },
    '@/core/common': { setStatusbarHeight: height => heights.push(height) },
    '@/utils/windowSizeTools': { windowSizeTools: { getSize: () => ({}), setWindowSize() {} } },
  }, {
    global: { state_event: { on: (_, fn) => { config = fn } } },
    requestAnimationFrame: fn => { frame = fn; return 1 }, cancelAnimationFrame() {},
  }).default
  const { props } = SizeView()
  props.ref.current = { measureInWindow: fn => fn(0, y, 320, 600) }
  for (const height of [680, 350]) {
    props.onLayout({ nativeEvent: { layout: { width: 320, height } } })
    frame()
  }
  y = 0
  resize()
  frame()
  setting['common.alwaysKeepStatusbarHeight'] = true
  config(['common.alwaysKeepStatusbarHeight'])
  frame()
  assert.deepEqual(heights, [40, 40, 0, 32])
})

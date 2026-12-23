import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState, DeviceEventEmitter, NativeModules } from 'react-native'
import { addresses, MobileClient, readProfile, routeKey, selectRoute, type Addresses } from './routes'
import { bindTrackClient } from './tracks'
import { DEFAULT_ENDPOINT, PROFILE_KEY, ServiceWorkspace } from './workspace'
import { connectionKey, createConnectionState } from '../../../../packages/service-client/src/connection'

let client = new MobileClient(DEFAULT_ENDPOINT)
let workspace = new ServiceWorkspace(client)
let profile = readProfile(null)
let started = false
let sequence = -1
let refreshing: Promise<void> | undefined
let check: AbortController | undefined
let pending: ReturnType<typeof setTimeout> | undefined
const subscribers = new Set<() => void>()
const recommendationSubscribers = new Set<() => void>()
let recommendationSequence = -1
let accountSequence = -1
let accountAccessMarker: string | undefined
const accountSubscribers = new Set<() => void>()
let accountIdentityRevision = 0
export const getAccountIdentityRevision = () => `${accountSequence}:${accountIdentityRevision}`
export const subscribeAccounts = (listener: () => void) => { accountSubscribers.add(listener); return () => { accountSubscribers.delete(listener) } }
export const notifyAccountsChanged = () => { accountIdentityRevision++; for (const listener of accountSubscribers) listener() }
export const subscribeRecommendations = (listener: () => void) => { recommendationSubscribers.add(listener); return () => { recommendationSubscribers.delete(listener) } }
export interface ServiceListSnapshot { defaultList: LX.Music.MusicInfo[], loveList: LX.Music.MusicInfo[], userList: LX.List.UserListInfoFull[], tempList?: LX.Music.MusicInfo[] }
const listSubscribers = new Set<(data: ServiceListSnapshot) => void>()
export const serviceStatus = {
  ...createConnectionState(DEFAULT_ENDPOINT, false),
  activeEndpoint: '',
  routeLabel: '',
  manual: profile.manual,
  advertised: profile.advertised,
}
const changed = () => { for (const listener of subscribers) listener() }
export const subscribeService = (listener: () => void) => { subscribers.add(listener); return () => { subscribers.delete(listener) } }
export const onServiceLists = (listener: (data: ServiceListSnapshot) => void) => { listSubscribers.add(listener); return () => { listSubscribers.delete(listener) } }
export const getWorkspace = () => workspace
export const isServiceMode = () => true

export const loadServiceProfile = async() => {
  const endpoint = await AsyncStorage.getItem(PROFILE_KEY)
  if (endpoint) {
    client = new MobileClient(endpoint)
    workspace = new ServiceWorkspace(client)
    profile = readProfile(await AsyncStorage.getItem(routeKey(client.endpoint)))
    serviceStatus.manual = profile.manual
    serviceStatus.advertised = profile.advertised
    // Startup playback can restore a track before initServiceLists starts the first check.
    client.hold()
    bindTrackClient(client)
  }
  serviceStatus.endpoint = workspace.client.endpoint
  serviceStatus.configured = !!endpoint
  serviceStatus.hasConnected = !!endpoint || await AsyncStorage.getItem(connectionKey(workspace.client.endpoint)) === '1'
}

export const refreshServiceLists = async() => {
  if (refreshing) return refreshing
  const current = workspace
  const task = Promise.resolve().then(async() => {
    const lists = await current.playlists()
    const [defaultList, loveList, ...tracks] = await Promise.all(['default', 'love', ...lists.map(list => list.id)].map(async id => current.tracks(id)))
    if (current !== workspace || task !== refreshing) return
    const data = { defaultList, loveList, userList: lists.map((list, index) => ({ ...list, list: tracks[index] })) }
    for (const listener of listSubscribers) listener(data)
  }).finally(() => { if (refreshing === task) refreshing = undefined })
  refreshing = task
  return task
}

export const serviceListAction = async(action: string, data: unknown) => {
  const result = await workspace.lists(action, data)
  if (action === 'music_overwrite' && (data as { listId?: string }).listId === 'temp') {
    for (const listener of listSubscribers) listener({ defaultList: [], loveList: [], userList: [], tempList: (data as { musicInfos: LX.Music.MusicInfo[] }).musicInfos })
  }
  if (!['get', 'music_get', 'music_check_exist', 'music_get_list_ids'].includes(action) && (data as { listId?: string })?.listId !== 'temp') {
    await refreshServiceLists().catch(error => { serviceStatus.error = error.message; changed() })
  }
  return result
}

const routeLabels = { lan: '局域网直连', external: '外网连接', primary: '主地址', p2p: 'P2P 直连' }
type Selection = Awaited<ReturnType<typeof selectRoute>>

const applyRoute = (route: Selection) => {
  const switched = serviceStatus.activeEndpoint !== route.client.endpoint
  if (switched) refreshing = undefined
  client.use(route)
  profile = route.profile
  serviceStatus.manual = profile.manual
  serviceStatus.advertised = profile.advertised
  serviceStatus.activeEndpoint = route.client.endpoint
  serviceStatus.routeLabel = routeLabels[route.kind]
  serviceStatus.connected = true
  serviceStatus.hasConnected = true
  serviceStatus.error = ''
  changed()
  return switched
}

const performCheck = async(refresh: boolean, signal: AbortSignal, selected?: Selection) => {
  const current = workspace
  let reached = false
  serviceStatus.busy = true; changed()
  try {
    const route = selected ?? await selectRoute(client.endpoint, profile, signal)
    if (signal.aborted) return
    const reconnecting = !serviceStatus.connected
    const persisted = JSON.stringify(route.profile)
    const needsSave = selected !== undefined || JSON.stringify(profile) !== persisted
    const switched = applyRoute(route)
    reached = true
    if (needsSave) {
      await AsyncStorage.setItem(routeKey(client.endpoint), persisted).catch(() => {
        if (!signal.aborted) serviceStatus.error = '连接已建立，但未能保存线路设置。'
      })
    }
    if (signal.aborted) return
    const snapshot = await current.client.request<{ sequence: number, events?: Array<{ type: string, sequence: number }> }>('/api/v1/events/snapshot', 'GET', undefined, signal)
    if (signal.aborted) return
    const recommendation = snapshot.events?.find(event => event.type === 'recommendations.updated')
    const account = snapshot.events?.find(event => event.type === 'accounts.changed')
    if (profile.serverId) {
      if (accountAccessMarker !== undefined && profile.serverId !== accountAccessMarker) notifyAccountsChanged()
      accountAccessMarker = profile.serverId
    }
    if (account && account.sequence !== accountSequence) { accountSequence = account.sequence; notifyAccountsChanged() }
    if (recommendation && recommendation.sequence !== recommendationSequence) {
      recommendationSequence = recommendation.sequence
      for (const listener of recommendationSubscribers) listener()
    }
    if (refresh || reconnecting || switched || sequence !== snapshot.sequence) await refreshServiceLists()
    if (signal.aborted) return
    // eslint-disable-next-line require-atomic-updates
    sequence = snapshot.sequence
  } catch (error) {
    if (signal.aborted) return
    if (!reached) {
      client.use(null)
      serviceStatus.activeEndpoint = ''
      serviceStatus.routeLabel = ''
    }
    serviceStatus.connected = reached
    serviceStatus.error = reached && error instanceof Error ? error.message : '无法连接到已保存的服务器，请检查网络和连接地址。'
  } finally {
    if (!signal.aborted) { serviceStatus.busy = false; changed() }
  }
}

const runCheck = async(refresh: boolean, selected?: Selection) => {
  if (!serviceStatus.configured) return
  clearTimeout(pending)
  check?.abort()
  check = new AbortController()
  client.hold()
  bindTrackClient(client)
  await performCheck(refresh, check.signal, selected)
}
export const checkService = async(refresh = false) => runCheck(refresh)

const scheduleCheck = () => {
  if (!serviceStatus.configured) return
  check?.abort()
  client.hold()
  clearTimeout(pending)
  pending = setTimeout(() => { void checkService() }, 500)
}

export const startServiceSession = () => {
  if (started) return
  started = true
  AppState.addEventListener('change', state => { if (state === 'active') scheduleCheck() })
  const utils = NativeModules.UtilsModule
  if (utils?.watchDefaultNetwork) {
    DeviceEventEmitter.addListener('service-network-changed', scheduleCheck)
    utils.watchDefaultNetwork()
  }
  void checkService()
}

const switchServer = (next: MobileClient) => {
  client.use(null)
  client = next
  workspace = new ServiceWorkspace(client)
  refreshing = undefined
  sequence = recommendationSequence = accountSequence = -1
  accountAccessMarker = undefined
  serviceStatus.endpoint = next.endpoint
  serviceStatus.connected = false
  notifyAccountsChanged()
  for (const listener of listSubscribers) listener({ defaultList: [], loveList: [], userList: [] })
}

export const connectService = async(endpoint: string, stopPlayback: () => Promise<unknown>, input?: Addresses) => {
  const next = new MobileClient(endpoint)
  const same = next.endpoint === client.endpoint
  const saved = same ? profile : readProfile(await AsyncStorage.getItem(routeKey(next.endpoint)))
  const manual = input ? addresses(input) : saved.manual
  const selection = await selectRoute(next.endpoint, { ...saved, manual }, new AbortController().signal)
  if ((manual.lanOrigin || manual.externalOrigin) && !selection.serverId) throw new Error('服务器未提供身份标识，无法启用自动切换。')
  if (!same) await stopPlayback()
  await AsyncStorage.setItem(PROFILE_KEY, next.endpoint)
  check?.abort()
  if (!same) switchServer(next)
  serviceStatus.configured = true
  await runCheck(true, selection)
}

export const scanServiceLibrary = async() => {
  await workspace.client.request('/api/v1/library/scan', 'POST')
  await refreshServiceLists()
}

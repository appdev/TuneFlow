import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { getDailyProvider, setDailyProvider } from '@/core/musicAccount/daily'

import { useNavigationComponentDidAppear } from '@/navigation'
import { pushMusicAccountScreen, pushPlayDetailScreen } from '@/navigation/navigation'
import commonState from '@/store/common/state'
import { togglePlay } from '@/core/player/player'
import { playFromPage } from '@/core/player/selection'
import { useIsPlay, usePlayMusicInfo } from '@/store/player/hook'
import PlayerBar from '@/components/player/PlayerBar'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { Q_TOUCH_HIT_SLOP, Q_UI } from '@/theme/ui'
import { createStyle, toast } from '@/utils/tools'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, AppState, FlatList, InteractionManager, Modal, SafeAreaView, ScrollView, View } from 'react-native'
import PhoneHomeShortcuts from '@/components/PhoneHomeShortcuts'
import { Icon } from '@/components/common/Icon'
import DailyArtwork from '@/screens/Home/Views/Search/BlankView/DailyArtwork'
import Skeleton from '@/components/common/Skeleton'
import useAdaptiveLayout from '@/utils/hooks/useAdaptiveLayout'

import AsyncStorage from '@react-native-async-storage/async-storage'
import { getWorkspace, serviceStatus, subscribeService, subscribeRecommendations, subscribeAccounts } from './session'
import { loadMobileAccountDaily } from './accounts'
import { loadDailyFeed, dailyFeedNotice, dailyKindNames, readDailyFeedCache, cacheDailyFeed, clearDailyFeedCache, type DailySource, type DailyFeed } from './recommendations'
import { getDailyAccountKey } from './dailyIdentity'
import { useServiceStatus } from './useSession'
const MODE_KEY = '@qmusic_service_daily_mode'

export default () => {
  const t = useI18n()
  const theme = useTheme()
  const connection = useServiceStatus()
  const { wide, phone, width } = useAdaptiveLayout()
  const [contentWidth, setContentWidth] = useState(0)
  const phoneCoverSize = Math.max(1, Math.floor(((contentWidth || width - 40) - 14) / 2))
  const isPlay = useIsPlay()
  const playMusicInfo = usePlayMusicInfo()
  const sourceRef = useRef<DailySource>('tx')
  const ready = useRef(false)
  const requestIdRef = useRef(0)
  const request = useRef<AbortController>()
  const pendingSource = useRef<DailySource>()
  const shownSource = useRef<DailySource>()
  const isUnmountedRef = useRef(false)
  const [provider, setProvider] = useState<DailySource>('tx')
  const [result, setResult] = useState<DailyFeed>()
  const [list, setList] = useState<LX.Music.MusicInfoOnline[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [detailVisible, setDetailVisible] = useState(false)
  const [startingPlayback, setStartingPlayback] = useState(false)
  const playbackPending = useRef(false)

  const feedRef = useRef<DailyFeed>()
  const pendingUpdate = useRef(false)
  const identity = useRef('')
  const preferenceRevision = useRef(0)
  const load = useCallback(async(source: DailySource, force = false, reload = false): Promise<void> => {
    const workspace = getWorkspace()
    const owner = identity.current
    const cached = !force && !reload ? readDailyFeedCache(workspace, source, owner) : undefined
    if (cached) {
      request.current?.abort(); request.current = undefined; requestIdRef.current++
      pendingSource.current = undefined; shownSource.current = source
      feedRef.current = cached.feed; setResult(cached.feed); setList(cached.feed.list)
      setLoadError(false); setLoading(false); return
    }
    if (!force && pendingSource.current == source && request.current && !request.current.signal.aborted) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    pendingSource.current = source
    const requestId = ++requestIdRef.current
    setLoading(true)
    setLoadError(false)
    if (shownSource.current != source) { setResult(undefined); setList([]) }
    let timeout: ReturnType<typeof setTimeout> | undefined
    try {
      const next = await Promise.race([
        loadDailyFeed(workspace, source, loadMobileAccountDaily, force, controller.signal),
        new Promise<never>((resolve, reject) => {
          timeout = setTimeout(() => { controller.abort(); reject(new Error('timeout')) }, 45000)
        }),
      ])
      if (isUnmountedRef.current || requestId != requestIdRef.current || workspace !== getWorkspace()) return
      shownSource.current = source
      cacheDailyFeed(workspace, source, owner, next)
      setList(next.list)
      feedRef.current = next
      setResult(next)
    } catch {
      if (isUnmountedRef.current || requestId != requestIdRef.current || workspace !== getWorkspace()) return
      if (shownSource.current != source) setLoadError(true)
    } finally {
      if (timeout) clearTimeout(timeout)
      if (requestId == requestIdRef.current) {
        request.current = undefined
        pendingSource.current = undefined
        if (!isUnmountedRef.current) {
          setLoading(false)
          if (pendingUpdate.current) { pendingUpdate.current = false; void load(sourceRef.current, false, true) }
        }
      }
    }
  }, [])
  const preferences = useCallback(async() => {
    const revision = ++preferenceRevision.current
    const saved = await getDailyProvider()
    const mode = await AsyncStorage.getItem(MODE_KEY)
    const selected = mode === 'server' ? 'server' : saved
    const owner = await getDailyAccountKey(selected)
    if (isUnmountedRef.current || revision !== preferenceRevision.current) return
    if (ready.current && identity.current !== owner && sourceRef.current === selected) {
      clearDailyFeedCache(getWorkspace())
      request.current?.abort(); requestIdRef.current++
      shownSource.current = undefined; feedRef.current = undefined; setResult(undefined); setList([])
    }
    identity.current = owner
    sourceRef.current = selected; setProvider(selected); ready.current = true
    const reload = pendingUpdate.current; pendingUpdate.current = false
    void load(selected, false, reload)
  }, [load])
  useEffect(() => {
    isUnmountedRef.current = false; void preferences()
    const listener = AppState.addEventListener('change', state => {
      if (state == 'active' && ready.current && commonState.navActiveId == 'nav_search') void preferences()
    })
    const update = () => {
      clearDailyFeedCache(getWorkspace(), 'server')
      if (!ready.current || feedRef.current?.origin !== 'server') return
      if (request.current != null || commonState.navActiveId != 'nav_search') pendingUpdate.current = true
      else void load(sourceRef.current, false, true)
    }
    const unsubscribeRecommendations = subscribeRecommendations(update)
    const unsubscribeAccounts = subscribeAccounts(() => { clearDailyFeedCache(getWorkspace()); shownSource.current = undefined; feedRef.current = undefined; request.current?.abort(); request.current = undefined; setResult(undefined); setList([]); void preferences() })
    let endpoint = getWorkspace().client.endpoint
    const unsubscribe = subscribeService(() => {
      if (!ready.current || serviceStatus.busy || !serviceStatus.connected) return
      if (endpoint !== serviceStatus.endpoint) { endpoint = serviceStatus.endpoint; shownSource.current = undefined; feedRef.current = undefined; setResult(undefined); setList([]); void preferences() } else if (['warming', 'generating', 'stale'].includes(feedRef.current?.status ?? '') && !request.current) update()
    })
    return () => { isUnmountedRef.current = true; ready.current = false; request.current?.abort(); listener.remove(); unsubscribe(); unsubscribeRecommendations(); unsubscribeAccounts() }
  }, [load, preferences])
  const resume = useCallback(() => {
    if (commonState.navActiveId == 'nav_search') void preferences()
  }, [preferences])
  useNavigationComponentDidAppear(commonState.componentIds.home ?? '', resume)

  const changeProvider = async(source: DailySource) => {
    if (!ready.current || source == sourceRef.current || playbackPending.current) return
    const revision = ++preferenceRevision.current
    request.current?.abort(); requestIdRef.current++
    sourceRef.current = source
    setProvider(source)
    void AsyncStorage.setItem(MODE_KEY, source === 'server' ? 'server' : 'account').catch(() => { toast(t('daily_preference_failed')) })
    if (source !== 'server') void setDailyProvider(source).catch(() => { toast(t('daily_preference_failed')) })
    const owner = await getDailyAccountKey(source)
    if (isUnmountedRef.current || sourceRef.current !== source || revision !== preferenceRevision.current) return
    identity.current = owner
    void load(source)
  }
  const openAccount = () => {
    if (commonState.componentIds.home) pushMusicAccountScreen(commonState.componentIds.home, sourceRef.current === 'server' ? 'tx' : sourceRef.current)
  }
  const sourceLabel = !result ? t(loading ? 'search_daily_recommend_loading' : loadError ? 'load_failed' : 'search_daily_recommend_empty') : `${dailyKindNames[result.kind] ?? '个人推荐'} · ${list.length} 首`
  const playingDaily = list.some(item => item.id == playMusicInfo.musicInfo?.id)

  const handlePlay = useCallback(async(index?: number) => {
    if (!list.length || playbackPending.current) return
    playbackPending.current = true
    setStartingPlayback(true)
    try {
      await playFromPage('service_daily', list, index ?? 0)
    } catch {
      toast(t('load_failed'))
    } finally {
      playbackPending.current = false
      if (!isUnmountedRef.current) setStartingPlayback(false)
    }
  }, [list, t])
  const openPlayDetail = useCallback(() => {
    setDetailVisible(false)
    void InteractionManager.runAfterInteractions(() => {
      if (commonState.componentIds.home) pushPlayDetailScreen(commonState.componentIds.home)
    })
  }, [])

  const renderCover = (item?: LX.Music.MusicInfoOnline) => <DailyArtwork item={item} />

  if (phone && !connection.connected) {
    return <View>
    <PhoneHomeShortcuts />
    <View style={{ minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Icon accessible={false} name="album" rawSize={28} color={theme['q-text-secondary']} />
      <Text size={16} color={theme['q-text-primary']} style={{ fontWeight: '600' }}>音乐，稍后继续</Text>
      <Text size={12} color={theme['q-text-secondary']}>连接恢复后，即可查看每日推荐</Text>
    </View>
  </View>
  }

  return (
    <View
      onLayout={event => { setContentWidth(event.nativeEvent.layout.width) }}
      style={{
        ...styles.container,
        backgroundColor: theme['q-surface-raised'],
        borderColor: theme['q-outline'],
        ...(phone ? { borderWidth: 0, borderRadius: 0, paddingLeft: 0, paddingRight: 0, paddingTop: 0, backgroundColor: theme['q-surface-base'] } : {}),
      }}
    >
      {phone ? <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
        <Button accessibilityLabel="选择推荐平台" style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }} onPress={() => { Alert.alert('选择推荐平台', undefined, [...(['tx', 'wy', 'kg', 'server'] as const).map(source => ({ text: source === 'server' ? '推荐' : t(source === 'tx' ? 'setting_music_account_qq' : source === 'kg' ? 'setting_music_account_kugou' : 'setting_music_account_netease'), onPress: () => { void changeProvider(source) } })), { text: t('cancel'), style: 'cancel' }]) }}><Text size={12} color={theme['q-text-secondary']}>推荐 · {provider === 'server' ? '为你精选' : t(provider === 'tx' ? 'setting_music_account_qq' : provider === 'kg' ? 'setting_music_account_kugou' : 'setting_music_account_netease')}</Text><Icon accessible={false} name="chevron-down" rawSize={14} color={theme['q-text-secondary']} /></Button>
        <Button accessibilityLabel={t('daily_refresh')} disabled={loading || startingPlayback} style={styles.settingsButton} onPress={() => { void load(sourceRef.current, true) }}><Icon name="available_updates" rawSize={18} color={theme['q-text-secondary']} /></Button>
        <Button accessibilityLabel={t('daily_settings')} style={styles.settingsButton} onPress={openAccount}><Icon name="slider" rawSize={18} color={theme['q-text-secondary']} /></Button>
      </View> : <View style={styles.providerBar}>
        {(['tx', 'wy', 'kg', 'server'] as const).map(source => <Button key={source} disabled={startingPlayback} accessibilityRole="tab" accessibilityState={{ selected: provider == source }} onPress={() => { void changeProvider(source) }} style={[styles.providerChip, { backgroundColor: provider == source ? theme['q-surface-tint'] : 'transparent' }]}><Text size={12} color={provider == source ? theme['q-accent-text'] : theme['q-text-secondary']}>{source === 'server' ? '推荐' : t(source == 'tx' ? 'setting_music_account_qq' : source == 'kg' ? 'setting_music_account_kugou' : 'setting_music_account_netease')}</Text></Button>)}
        <Button accessibilityLabel={t('daily_settings')} style={styles.settingsButton} onPress={openAccount}><Icon name="slider" rawSize={19} color={theme['q-text-secondary']} /></Button>
      </View>}
      {phone ? <View style={[styles.feature, { alignItems: 'center' }]}>
        <Button accessibilityLabel={t('search_daily_open')} style={{ width: Math.min(132, Math.floor((width - 56) * 0.38)), aspectRatio: 1, borderRadius: 18, overflow: 'hidden' }} onPress={() => { setDetailVisible(true) }}>{renderCover(list[0])}</Button>
        <View style={styles.titleContent}>
          <Text size={22} style={styles.title} color={theme['q-text-primary']}>{t('search_daily_recommend')}</Text>
          <Text size={12} style={styles.subtitle} numberOfLines={2} color={theme['q-text-secondary']}>{loadError ? '推荐暂时不可用' : sourceLabel}</Text>
          <Button accessibilityLabel={t('search_daily_recommend_play')} disabled={!list.length || startingPlayback} style={{ minHeight: 44, marginTop: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: theme['q-accent'] }} onPress={() => { void handlePlay() }}><Icon name="play" rawSize={15} color={theme['q-on-accent']} /><Text size={12} color={theme['q-on-accent']}>{t('search_daily_recommend_play')}</Text></Button>
        </View>
      </View> : <Button accessibilityLabel={t('search_daily_open')} style={styles.feature} onPress={() => { setDetailVisible(true) }}>
        <View style={styles.mosaic}>
          {[0, 1, 2, 3].map(index => <View key={index} style={styles.tile}>{renderCover(list[index])}</View>)}
          <View style={{ ...styles.dateBadge, backgroundColor: theme['q-surface-raised'] }}>
            <Text size={24} style={styles.title} color={theme['q-accent-text']}>{new Date().getDate().toString().padStart(2, '0')}</Text>
          </View>
        </View>
        <View style={styles.titleContent}>
          <Text size={10} style={styles.eyebrow} color={theme['q-accent-text']}>DAILY MIX</Text>
          <Text size={23} style={styles.title} color={theme['q-text-primary']}>{t('search_daily_recommend')}</Text>
          <Text size={12} style={styles.subtitle} color={theme['q-text-secondary']}>{sourceLabel}</Text>
          <Text size={12} style={styles.openHint} color={theme['q-accent-text']}>{t('search_daily_open')} ›</Text>
        </View>
      </Button>}
      {result ? <Button onPress={() => { if (sourceRef.current !== 'server') openAccount() }} style={styles.sourceNotice}><Text size={11} color={theme['q-text-secondary']}>{dailyFeedNotice(result)}</Text></Button> : null}
      {phone ? <PhoneHomeShortcuts /> : null}
      {!phone ? <View style={[styles.actions, wide && { width: '100%', maxWidth: 400 }]}>
        <Button accessibilityLabel={t('daily_refresh')} disabled={loading || startingPlayback} style={{ ...styles.action, backgroundColor: theme['q-surface-tint'] }} onPress={() => { void load(sourceRef.current, true) }}>
          <Text size={12} color={theme['q-accent-text']}>{t('daily_refresh')}</Text>
        </Button>
        {!phone ? <Button accessibilityLabel={t('search_daily_recommend_play')} disabled={!list.length || startingPlayback} style={{ ...styles.action, backgroundColor: theme['q-accent'] }} onPress={() => { void handlePlay() }}>
          <Icon accessible={false} name="play" rawSize={14} color={theme['q-on-accent']} />
          <Text size={12} color={theme['q-on-accent']}>{t('search_daily_recommend_play')}</Text>
        </Button> : null}
      </View> : null}
      {loading && !list.length
        ? (
            <View accessible accessibilityLabel={t('search_daily_recommend_loading')} style={styles.skeleton}>
              <Skeleton width={96} height={16} radius={8} style={styles.discoveryTitle} />
              <View style={[styles.rail, phone && { flexWrap: 'wrap', gap: 14 }]}>
                {(phone ? [0, 1, 2, 3] : [0, 1, 2]).map(index => (
                  <View key={index} style={[styles.discoveryItem, phone && { width: phoneCoverSize }]}>
                    <Skeleton height={phone ? phoneCoverSize : 120} radius={12} />
                    <Skeleton width="78%" height={12} style={styles.skeletonTitle} />
                    <Skeleton width="48%" height={10} />
                  </View>
                ))}
              </View>
            </View>
          )
        : loadError
          ? (
              <View style={styles.state}>
                {!phone ? <Text size={12} color={theme['q-text-secondary']}>{t('load_failed')}</Text> : null}
                <Button accessibilityLabel={t('list_retry')} hitSlop={Q_TOUCH_HIT_SLOP} style={{ ...styles.errorAction, backgroundColor: theme['q-surface-tint'] }} onPress={() => { void load(sourceRef.current, true) }}>
                  <Icon accessible={false} name="available_updates" color={theme['q-accent-text']} rawSize={14} />
                  <Text size={12} color={theme['q-accent-text']}>{t('list_retry')}</Text>
                </Button>
              </View>
            )
          : list.length
            ? <>
                <Text size={17} style={styles.discoveryTitle} color={theme['q-text-primary']}>{t('search_today_discovery')}</Text>
                {phone ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                  {list.slice(0, 8).map((item, index) => <Button key={`${item.source}_${item.id}`} disabled={startingPlayback} accessibilityLabel={`${t('play')} · ${item.name} · ${item.singer}`} style={{ width: phoneCoverSize }} onPress={() => { void handlePlay(index) }}>
                    {renderCover(item)}
                    <Text numberOfLines={1} size={13} style={styles.trackTitle} color={theme['q-text-primary']}>{item.name}</Text>
                    <Text numberOfLines={1} size={11} color={theme['q-text-secondary']}>{item.singer}</Text>
                  </Button>)}
                </View> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
                  {list.slice(0, 9).map((item, index) => (
                    <Button key={`${item.source}_${item.id}`} disabled={startingPlayback} accessibilityLabel={`${t('play')} · ${item.name} · ${item.singer}`} style={styles.discoveryItem} onPress={() => { void handlePlay(index) }}>
                      {renderCover(item)}
                      <Text numberOfLines={1} size={13} style={styles.trackTitle} color={theme['q-text-primary']}>{item.name}</Text>
                      <Text numberOfLines={1} size={11} color={theme['q-text-secondary']}>{item.singer}</Text>
                    </Button>
                  ))}
                </ScrollView>}
              </>
            : <View style={styles.state}><Text size={12} color={theme['q-text-secondary']}>{t('search_daily_recommend_empty')}</Text></View>}
      <Modal visible={detailVisible} animationType="slide" onRequestClose={() => { setDetailVisible(false) }}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme['c-content-background'] }}>
          <View style={styles.detailHeader}>
            <Button accessibilityLabel={t('back')} style={styles.closeButton} onPress={() => { setDetailVisible(false) }}>
              <Text size={28} color={theme['q-text-primary']}>‹</Text>
            </Button>
            <View style={styles.titleContent}><Text size={20} color={theme['q-text-primary']}>{t('search_daily_recommend')}</Text><Text size={11} color={theme['q-text-secondary']}>{sourceLabel}</Text></View>
            <Button disabled={!list.length || startingPlayback} style={styles.closeButton} accessibilityLabel={t(playingDaily && isPlay ? 'pause' : 'search_daily_recommend_play')} onPress={() => { if (playingDaily) togglePlay(); else void handlePlay() }}>
              <Icon name={playingDaily && isPlay ? 'pause' : 'play'} rawSize={22} color={theme['q-accent-text']} />
            </Button>
          </View>
          <FlatList
            data={list}
            refreshing={loading && list.length > 0}
            onRefresh={() => { if (!startingPlayback) void load(sourceRef.current, true) }}
            contentContainerStyle={styles.detailList}
            keyExtractor={item => `${item.source}_${item.id}`}
            ListEmptyComponent={loading
              ? (
                  <View accessible accessibilityLabel={t('search_daily_recommend_loading')}>
                    {[0, 1, 2, 3, 4, 5].map(index => (
                      <View key={index} style={[styles.item, { opacity: 1 - index * 0.12 }]}>
                        <Skeleton width={16} height={10} style={styles.trackNumberSkeleton} />
                        <Skeleton width={48} height={48} radius={12} />
                        <View style={styles.musicInfo}>
                          <Skeleton width={`${62 - (index % 3) * 10}%`} height={13} />
                          <Skeleton width="36%" height={10} style={styles.skeletonLine} />
                        </View>
                      </View>
                    ))}
                  </View>
                )
              : (
                  <View style={styles.detailState}>
                    <Text size={13} color={theme['q-text-secondary']}>{t(loadError ? 'load_failed' : 'search_daily_recommend_empty')}</Text>
                    {loadError
                      ? (
                          <Button accessibilityLabel={t('list_retry')} hitSlop={Q_TOUCH_HIT_SLOP} style={{ ...styles.errorAction, backgroundColor: theme['q-surface-tint'] }} onPress={() => { void load(sourceRef.current, true) }}>
                            <Icon accessible={false} name="available_updates" color={theme['q-accent-text']} rawSize={14} />
                            <Text size={12} color={theme['q-accent-text']}>{t('list_retry')}</Text>
                          </Button>
                        )
                      : null}
                  </View>
                )}
            renderItem={({ item, index }) => (
              <Button disabled={startingPlayback} accessibilityLabel={`${t(playMusicInfo.musicInfo?.id == item.id && isPlay ? 'pause' : 'play')} · ${item.name} · ${item.singer}`} style={styles.item} onPress={() => { if (playMusicInfo.musicInfo?.id == item.id) togglePlay(); else void handlePlay(index) }}>
                <Text size={12} style={styles.trackNumber} color={theme['q-text-secondary']}>{String(index + 1).padStart(2, '0')}</Text>
                <View style={styles.rowCover}>{renderCover(item)}</View>
                <View style={styles.musicInfo}>
                  <Text numberOfLines={1} size={15} color={theme['q-text-primary']}>{item.name}</Text>
                  <Text numberOfLines={1} size={12} color={theme['q-text-secondary']}>{item.singer}</Text>
                </View>
                <Icon name={playMusicInfo.musicInfo?.id == item.id && isPlay ? 'pause' : 'play'} rawSize={16} color={theme['q-accent-text']} />
              </Button>
            )}
          />
          <PlayerBar onOpenDetail={openPlayDetail} />
        </SafeAreaView>
      </Modal>
    </View>
  )
}

const styles = createStyle({
  providerBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginBottom: 14 },
  providerChip: { minHeight: 40, paddingHorizontal: 10, borderRadius: 20, justifyContent: 'center' },
  settingsButton: { marginLeft: 'auto', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sourceNotice: { paddingTop: 12, paddingBottom: 4, minHeight: 36, justifyContent: 'center' },
  container: {
    paddingTop: 18,
    paddingBottom: 14,
    paddingLeft: 16,
    paddingRight: 16,
    borderWidth: 1,
    borderRadius: 20,
  },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  mosaic: { width: 112, height: 112, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 18, overflow: 'hidden' },
  tile: { width: '50%', height: '50%', padding: 1 },
  dateBadge: { position: 'absolute', bottom: 6, right: 6, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 2 },
  eyebrow: { letterSpacing: 2, fontWeight: '700', marginBottom: 6 },
  openHint: { marginTop: 10, fontWeight: '600' },
  discoveryTitle: { fontWeight: '700', marginTop: 24, marginBottom: 14 },
  rail: { flexDirection: 'row', gap: 12, paddingBottom: 4 },
  skeleton: { overflow: 'hidden' },
  skeletonTitle: { marginTop: 10, marginBottom: 6 },
  skeletonLine: { marginTop: 8 },
  trackNumberSkeleton: { marginRight: 12 },
  detailState: { minHeight: 240, gap: 12, alignItems: 'center', justifyContent: 'center' },
  discoveryItem: { width: 120 },
  trackTitle: { fontWeight: '600', marginTop: 8, marginBottom: 3 },
  detailHeader: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 },
  closeButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  detailList: { paddingHorizontal: 20, paddingBottom: 24 },
  trackNumber: { width: 28 },
  rowCover: { width: 48, height: 48 },
  titleContent: {
    flex: 1,
  },
  title: {
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 4,
    lineHeight: 17,
  },
  actions: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 8,
  },
  action: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: Q_UI.touchSize,
    paddingLeft: 14,
    paddingRight: 14,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  item: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
  },
  musicInfo: {
    flex: 1,
    paddingLeft: 11,
    gap: 2,
  },
  state: {
    minHeight: 82,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorAction: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
})

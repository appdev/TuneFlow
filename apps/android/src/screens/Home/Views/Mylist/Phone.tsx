import { useCallback, useRef, useSyncExternalStore } from 'react'
import { View } from 'react-native'
import MyList from './MyList'
import MusicList, { type MusicListType } from './MusicList'
import Button from '@/components/common/Button'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { useBackHandler } from '@/utils/hooks/useBackHandler'
import commonState from '@/store/common/state'
import PageHeader from '@/components/common/PageHeader'
import { useActiveListId, useMyList } from '@/store/list/hook'
import { setNavActiveId } from '@/core/common'
import { useI18n } from '@/lang'

const subscribe = (update: () => void) => {
  global.state_event.on('navActiveIdUpdated', update)
  return () => { global.state_event.off('navActiveIdUpdated', update) }
}
const getOrigin = () => commonState.phoneListOrigin

export default () => {
  const origin = useSyncExternalStore(subscribe, getOrigin)
  const tracks = origin !== null
  const theme = useTheme()
  const t = useI18n()
  const lists = useMyList()
  const activeId = useActiveListId()
  const musicListRef = useRef<MusicListType>(null)
  const title = activeId === 'love' ? '我喜欢' : activeId === 'service_history' ? '最近播放' : lists.find(list => list.id === activeId)?.name ?? t('mobile_playlists')
  const goBack = useCallback(() => {
    if (origin && !musicListRef.current?.goBack()) setNavActiveId(origin)
  }, [origin])
  useBackHandler(useCallback(() => {
    if (commonState.navActiveId !== 'nav_love' || !tracks || Object.keys(commonState.componentIds).length !== 1) return false
    goBack()
    return true
  }, [tracks, goBack]))
  return <View style={{ flex: 1 }}>
    <PageHeader title={tracks ? title : t('mobile_library')} onBack={tracks ? goBack : undefined} actions={!tracks ? <>
      <Button accessibilityLabel={t('mobile_search_hint')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }} onPress={() => { setNavActiveId('nav_search') }}><Icon accessible={false} name="search-2" rawSize={21} color={theme['q-text-primary']} /></Button>
      <Button accessibilityLabel={t('nav_setting')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }} onPress={() => { global.lx.settingActiveId = 'basic'; setNavActiveId('nav_setting') }}><Icon accessible={false} name="setting" rawSize={21} color={theme['q-text-primary']} /></Button>
    </> : undefined} />
    {tracks ? <MusicList key={activeId} ref={musicListRef} /> : null}
    <View style={{ flex: 1, display: tracks ? 'none' : 'flex' }} accessibilityElementsHidden={tracks} importantForAccessibility={tracks ? 'no-hide-descendants' : 'auto'}><MyList embedded phone /></View>
  </View>
}

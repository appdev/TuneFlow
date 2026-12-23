import { StyleSheet, View } from 'react-native'
import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { setActiveList } from '@/core/list'
import { openLibraryList } from '@/core/libraryNavigation'
import { setNavActiveId } from '@/core/common'
import { LIBRARY_ID, HISTORY_ID } from '@/service/workspace'
import { scanServiceLibrary } from '@/service/session'
import { toast } from '@/utils/tools'
import useAdaptiveLayout from '@/utils/hooks/useAdaptiveLayout'
import { type Position } from './MyList/ListMenu'
import { pushMusicAccountScreen } from '@/navigation/navigation'
import commonState from '@/store/common/state'

export default ({ onShowFavoritesMenu }: { onShowFavoritesMenu?: (position: Position) => void }) => {
  const theme = useTheme()
  const { phone } = useAdaptiveLayout()
  const items = [
    { id: LIBRARY_ID, icon: 'album', label: '音乐库' },
    { id: 'love', icon: 'love', label: '我喜欢' },
    { id: HISTORY_ID, icon: 'music_time', label: '最近播放' },
  ]
  if (phone) {
    return <View style={{ paddingHorizontal: 20 }}>
    <View style={styles.grid}>
      {[items[1], items[2], { id: 'download', icon: 'download-2', label: '下载' }, items[0]].map(item => <View key={item.id} style={[styles.card, { backgroundColor: theme['q-surface-raised'] }]}>
        <Button accessibilityLabel={item.label} style={styles.shortcut} onPress={() => {
          if (item.id === 'download') setNavActiveId('download')
          else openLibraryList(item.id)
        }}>
          <Icon accessible={false} name={item.icon} rawSize={23} color={theme[item.id === 'love' ? 'q-accent-text' : 'q-text-primary']} />
          <Text size={14} style={styles.shortcutTitle}>{item.label}</Text>
          <Text size={11} color={theme['q-text-secondary']}>{item.id === 'love' ? '保存喜欢的歌曲' : item.id === HISTORY_ID ? '找回刚刚听过的歌' : item.id === 'download' ? '已下载与下载任务' : '浏览音乐文件'}</Text>
        </Button>
        {item.id === 'love' && onShowFavoritesMenu ? <Button accessibilityLabel="管理我喜欢的歌曲" style={styles.more} onPress={event => { onShowFavoritesMenu({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, w: 0, h: 0 }) }}><Icon accessible={false} name="dots-vertical" rawSize={17} color={theme['q-text-secondary']} /></Button> : null}
      </View>)}
    </View>
    <View style={styles.utility}>
      <Button accessibilityLabel="音乐平台账号" style={styles.account} onPress={() => { if (commonState.componentIds.home) pushMusicAccountScreen(commonState.componentIds.home) }}>
        <Icon accessible={false} name="cloud-library" rawSize={18} color={theme['q-text-secondary']} />
        <Text size={13} style={{ flex: 1 }}>音乐平台账号</Text>
        <Icon accessible={false} name="chevron-right" rawSize={15} color={theme['q-text-secondary']} />
      </Button>
      <Button accessibilityLabel="刷新音乐库" style={styles.scan} onPress={() => { void scanServiceLibrary().then(() => { toast('音乐库已更新') }).catch(() => { toast('音乐库刷新失败，请检查服务器连接') }) }}><Icon accessible={false} name="available_updates" rawSize={15} color={theme['q-text-secondary']} /><Text size={11} color={theme['q-text-secondary']}>音乐库</Text></Button>
    </View>
  </View>
  }
  return <View style={{ padding: 12, gap: 8 }}>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map(item => <Button key={item.id} accessibilityLabel={item.label} onPress={() => { setActiveList(item.id) }} style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, backgroundColor: theme['q-surface-tint'] }}>
        <Icon name={item.icon} size={20} color={theme['q-accent-text']} /><Text size={12}>{item.label}</Text>
      </Button>)}
    </View>
    <View style={{ flexDirection: 'row', gap: 16 }}>
      <Button accessibilityLabel="我的歌单" onPress={() => { global.app_event.changeLoveListVisible(true) }} style={{ minHeight: 44, justifyContent: 'center' }}><Text size={12}>我的歌单</Text></Button>
      <Button accessibilityLabel="下载" onPress={() => { setNavActiveId('download') }} style={{ minHeight: 44, justifyContent: 'center' }}><Text size={12}>下载</Text></Button>
      <Button accessibilityLabel="刷新音乐库" onPress={() => { void scanServiceLibrary().then(() => { setActiveList(LIBRARY_ID) }).catch(() => { toast('音乐库刷新失败，请检查服务器连接') }) }} style={{ minHeight: 44, justifyContent: 'center' }}><Text size={12}>刷新音乐库</Text></Button>
    </View>
  </View>
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  card: { flexBasis: '45%', flexGrow: 1, borderRadius: 16, overflow: 'hidden' },
  shortcut: { minHeight: 108, padding: 12, alignItems: 'flex-start' },
  shortcutTitle: { marginTop: 10, marginBottom: 4, fontWeight: '600' },
  more: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  utility: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 12, marginBottom: 12 },
  account: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  scan: { minHeight: 48, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 6 },
})

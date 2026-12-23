import { View } from 'react-native'
import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { setNavActiveId } from '@/core/common'
import { openLibraryList } from '@/core/libraryNavigation'
import { HISTORY_ID } from '@/service/workspace'
import { pushMusicAccountScreen } from '@/navigation/navigation'
import commonState from '@/store/common/state'

export default () => {
  const theme = useTheme()
  const items = [
    { icon: 'love', label: '我喜欢', press: () => { openLibraryList('love', 'nav_search') } },
    { icon: 'music_time', label: '最近播放', press: () => { openLibraryList(HISTORY_ID, 'nav_search') } },
    { icon: 'download-2', label: '下载', press: () => { setNavActiveId('download') } },
    { icon: 'available_updates', label: '平台账号', press: () => { if (commonState.componentIds.home) pushMusicAccountScreen(commonState.componentIds.home) } },
  ]
  return <View style={{ flexDirection: 'row', marginTop: 20, paddingVertical: 12, borderTopWidth: 0.5, borderBottomWidth: 0.5, borderColor: theme['q-outline'] }}>
    {items.map(item => <Button key={item.label} accessibilityLabel={item.label} style={{ flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 10 }} onPress={item.press}><Icon accessible={false} name={item.icon} rawSize={20} color={theme['q-text-primary']} /><Text size={11} color={theme['q-text-secondary']}>{item.label}</Text></Button>)}
  </View>
}

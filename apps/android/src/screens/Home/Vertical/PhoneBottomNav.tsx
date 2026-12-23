import { Keyboard, StyleSheet, View } from 'react-native'
import Button from '@/components/common/Button'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { useNavActiveId } from '@/store/common/hook'
import { setNavActiveId } from '@/core/common'
import { useI18n } from '@/lang'
import commonState from '@/store/common/state'
import { getHomeTab } from '@/utils/homeNavigation'

const items = [
  { id: 'nav_search', icon: 'search-2', label: 'mobile_discover' },
  { id: 'nav_songlist', icon: 'album', label: 'nav_songlist' },
  { id: 'nav_top', icon: 'leaderboard', label: 'nav_top' },
  { id: 'nav_love', icon: 'love', label: 'mobile_library' },
] as const

export default () => {
  const theme = useTheme()
  const activeId = useNavActiveId()
  const t = useI18n()
  const selectedTab = getHomeTab(activeId, commonState.lastNavActiveId)
  const selectTab = (id: typeof items[number]['id']) => {
    Keyboard.dismiss()
    if (id === 'nav_love' && commonState.navActiveId === id && commonState.phoneListOrigin === null) {
      global.app_event.changeLoveListVisible(true)
      return
    }
    setNavActiveId(id)
  }
  return <View accessibilityRole="tablist" style={[styles.container, { backgroundColor: theme['q-surface-base'], borderTopColor: theme['q-outline'] }]}>
    {items.map(item => {
      const active = selectedTab === item.id
      const color = theme[active ? 'q-accent-text' : 'q-text-secondary']
      return <Button key={item.id} accessibilityRole="tab" accessibilityLabel={t(item.label)} accessibilityState={{ selected: active }} style={styles.item} onPress={() => { selectTab(item.id) }}>
        <Icon accessible={false} name={item.icon} rawSize={21} color={color} />
        <Text size={11} color={color} style={{ fontWeight: active ? '600' : '400' }}>{t(item.label)}</Text>
      </Button>
    })}
  </View>
}
const styles = StyleSheet.create({
  container: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 4, paddingBottom: 4, borderTopWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 5 },
})

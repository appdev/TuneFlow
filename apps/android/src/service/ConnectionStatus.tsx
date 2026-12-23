import { View } from 'react-native'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { useTheme } from '@/store/theme/hook'
import { setNavActiveId } from '@/core/common'
import { checkService } from './session'
import { useServiceStatus } from './useSession'
import { Icon } from '@/components/common/Icon'
import commonState from '@/store/common/state'

export default () => {
  const status = useServiceStatus()
  const theme = useTheme()
  if (status.connected || !status.hasConnected) return null
  return <View accessibilityLiveRegion="polite" style={{ backgroundColor: theme['q-surface-raised'], paddingLeft: 20, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <Icon accessible={false} name="cloud-library" rawSize={15} color={theme['q-text-secondary']} />
    <Text size={12} numberOfLines={1} style={{ flex: 1 }} color={theme['q-text-secondary']}>{status.busy ? '正在恢复连接…' : '连接已中断'}</Text>
    <Button accessibilityLabel="重新连接" disabled={status.busy} onPress={() => { void checkService(true) }} style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }}><Text size={12} color={theme['q-accent-text']}>重连</Text></Button>
    <Button accessibilityLabel="连接设置" onPress={() => { global.lx.settingActiveId = 'service'; if (commonState.navActiveId === 'nav_setting') global.state_event.navActiveIdUpdated('nav_setting'); else setNavActiveId('nav_setting') }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon accessible={false} name="setting" rawSize={18} color={theme['q-text-secondary']} /></Button>
  </View>
}

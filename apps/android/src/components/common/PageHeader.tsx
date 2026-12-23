import { type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Button from './Button'
import Text from './Text'
import { Icon } from './Icon'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'

export default ({ title, onBack, actions }: { title: string, onBack?: () => void, actions?: ReactNode }) => {
  const theme = useTheme()
  const t = useI18n()
  return <View style={[styles.header, { backgroundColor: theme['q-surface-base'] }]}>
    {onBack ? <Button accessibilityLabel={t('back')} onPress={onBack} style={styles.back}><Icon accessible={false} name="chevron-left" rawSize={23} color={theme['q-text-primary']} /></Button> : null}
    <Text accessibilityRole="header" numberOfLines={1} size={onBack ? 19 : 26} color={theme['q-text-primary']} style={styles.title}>{title}</Text>
    {actions}
  </View>
}

const styles = StyleSheet.create({
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 12, gap: 4 },
  title: { flex: 1, fontWeight: '700' },
  back: { width: 44, minHeight: 48, marginLeft: -12, alignItems: 'center', justifyContent: 'center' },
})

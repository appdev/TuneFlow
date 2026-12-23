import { StyleSheet, View } from 'react-native'

import { createStyle } from '@/utils/tools'
import { useTheme } from '@/store/theme/hook'
import Text from '@/components/common/Text'
import useAdaptiveLayout from '@/utils/hooks/useAdaptiveLayout'
import { createContext, useContext } from 'react'

export const SettingPageTitleContext = createContext<string | null>(null)


interface Props {
  title: string
  children: React.ReactNode | React.ReactNode[]
}

export default ({ title, children }: Props) => {
  const theme = useTheme()
  const { phone } = useAdaptiveLayout()
  const pageTitle = useContext(SettingPageTitleContext)

  return (
    <View style={styles.container}>
      <View
        style={{
          ...styles.card,
          backgroundColor: theme['q-surface-raised'],
          borderColor: theme['q-outline'],
          ...(phone ? { borderWidth: 0, borderRadius: 0, backgroundColor: theme['q-surface-base'] } : {}),
        }}
      >
        {!phone || pageTitle !== title ? <View style={styles.header}>
          {!phone ? <View style={{ ...styles.titleAccent, backgroundColor: theme['q-accent'] }} /> : null}
          <Text
            style={styles.title}
            color={theme['q-text-primary']}
            size={16}
          >
            {title}
          </Text>
        </View> : null}
        <View style={styles.content}>
          {children}
        </View>
      </View>
    </View>
  )
}


const styles = createStyle({
  container: {
    marginBottom: 16,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    paddingTop: 14,
    paddingBottom: 6,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    paddingLeft: 16,
    paddingRight: 16,
    paddingBottom: 8,
  },
  titleAccent: {
    width: 4,
    height: 16,
    borderRadius: 2,
    marginRight: 8,
  },
  title: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  content: {
    paddingTop: 2,
  },
})

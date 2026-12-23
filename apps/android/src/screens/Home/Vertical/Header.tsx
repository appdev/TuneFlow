import { Image, StyleSheet, View } from 'react-native'
import { useTheme } from '@/store/theme/hook'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { Icon } from '@/components/common/Icon'
import { useNavActiveId } from '@/store/common/hook'
import { setNavActiveId } from '@/core/common'
import { useI18n } from '@/lang'
import commonState from '@/store/common/state'
import useAdaptiveLayout from '@/utils/hooks/useAdaptiveLayout'
import PageHeader from '@/components/common/PageHeader'
import { getHomeBackTarget } from '@/utils/homeNavigation'

const HEADER_CONTENT_HEIGHT = 56

const HeaderContent = () => {
  const theme = useTheme()
  const { phone } = useAdaptiveLayout()
  const activeId = useNavActiveId()
  const t = useI18n()
  const secondary = activeId == 'download' || activeId == 'nav_setting'

  if (phone) {
    return <PageHeader
    title={t(activeId == 'nav_love' ? 'mobile_library' : activeId)}
    onBack={secondary ? () => { setNavActiveId(getHomeBackTarget(activeId, commonState.lastNavActiveId, commonState.downloadOrigin)) } : undefined}
    actions={<>
      {activeId != 'nav_search' && <Button accessibilityLabel={t('mobile_search_hint')} style={styles.action} onPress={() => { setNavActiveId('nav_search') }}><Icon accessible={false} name="search-2" rawSize={21} color={theme['q-text-primary']} /></Button>}
      {activeId != 'nav_setting' && <Button accessibilityLabel={t('nav_setting')} style={styles.action} onPress={() => { global.lx.settingActiveId = 'basic'; setNavActiveId('nav_setting') }}><Icon accessible={false} name="setting" rawSize={21} color={theme['q-text-primary']} /></Button>}
    </>}
  />
  }

  return (
    <View
      style={{
        ...styles.safeArea,
        backgroundColor: theme['q-surface-raised'],
        borderBottomColor: theme['q-outline'],
      }}
    >
      <View style={{ ...styles.container, height: HEADER_CONTENT_HEIGHT }}>
        {secondary
          ? <Button accessibilityLabel={t('back')} style={styles.action} onPress={() => { setNavActiveId(activeId == 'download' ? 'nav_love' : commonState.lastNavActiveId == 'nav_setting' ? 'nav_love' : commonState.lastNavActiveId) }}><Icon name="chevron-left" rawSize={22} color={theme['q-text-primary']} /></Button>
          : !phone ? <Image source={require('../../../resources/images/q-music.png')} style={styles.logo} /> : null}
        <Text
          style={styles.title}
          size={phone ? 25 : 23}
          color={theme['q-text-primary']}
          numberOfLines={1}
        >
          {t(activeId == 'nav_love' ? 'mobile_library' : activeId)}
        </Text>
        {activeId != 'nav_search' && <Button accessibilityLabel={t('mobile_search_hint')} style={styles.action} onPress={() => { setNavActiveId('nav_search') }}><Icon name="search-2" rawSize={22} color={theme['q-text-primary']} /></Button>}
        {activeId != 'nav_setting' && <Button accessibilityLabel={t('nav_setting')} style={styles.action} onPress={() => { if (phone) global.lx.settingActiveId = 'basic'; setNavActiveId('nav_setting') }}><Icon name="setting" rawSize={22} color={theme['q-text-primary']} /></Button>}
      </View>
    </View>
  )
}

export default () => {
  return <HeaderContent />
}

const styles = StyleSheet.create({
  action: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  safeArea: {
    zIndex: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  logo: {
    width: 30,
    height: 30,
    marginRight: 10,
  },
  title: {
    flex: 1,
    fontWeight: '700',
  },
})

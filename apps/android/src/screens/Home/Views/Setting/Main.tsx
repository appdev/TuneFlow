import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import ServerSettings from '@/service/ServerSettings'
import MusicAccountEntry from './settings/Basic/MusicAccountEntry'
import ServiceRequired from '@/service/ServiceRequired'
import { requiresService } from '../../../../../../../packages/service-client/src/connection'
import useAdaptiveLayout from '@/utils/hooks/useAdaptiveLayout'

import Basic from './settings/Basic'
import Player from './settings/Player'
import LyricDesktop from './settings/LyricDesktop'
import Search from './settings/Search'
import List from './settings/List'
import Other from './settings/Other'
import Version from './settings/Version'
import About from './settings/About'

export const SETTING_SCREENS = [
  'service',
  'accounts',
  'sources',
  'downloads',
  'basic',
  'player',
  'lyric_desktop',
  'search',
  'list',
  'compatibility',
  'other',
  'version',
  'about',
] as const

export type SettingScreenIds = typeof SETTING_SCREENS[number]
export const settingTitle = (id: string, translate: (key: any) => string) => ({ service: '连接设置', accounts: '音乐平台账号', sources: '音源与解析', downloads: '下载', compatibility: '同步与备份说明' }[id] ?? translate(`setting_${id}`))

// interface MainProps {
//   onUpdateActiveId: (id: string) => void
// }
export interface MainType {
  setActiveId: (id: SettingScreenIds) => void
}

const Main = forwardRef<MainType, {}>((props, ref) => {
  const [id, setId] = useState(global.lx.settingActiveId)
  const { phone } = useAdaptiveLayout()
  useEffect(() => {
    const onNavigation = (nav: string) => { if (nav === 'nav_setting') setId(global.lx.settingActiveId) }
    global.state_event.on('navActiveIdUpdated', onNavigation)
    return () => { global.state_event.off('navActiveIdUpdated', onNavigation) }
  }, [])

  useImperativeHandle(ref, () => ({
    setActiveId(id) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setId(id)
        })
      })
    },
  }))

  const component = useMemo(() => {
    switch (id) {
      case 'service': return <ServerSettings showHeading={!phone} />
      case 'accounts': return <MusicAccountEntry />
      case 'sources': return <ServerSettings section="sources" showHeading={!phone} />
      case 'downloads': return <ServerSettings section="downloads" showHeading={!phone} />
      case 'compatibility': return <ServerSettings section="compatibility" showHeading={!phone} />
      case 'player': return <Player />
      case 'lyric_desktop': return <LyricDesktop />
      case 'search': return <Search />
      case 'list': return <List />
      case 'other': return <Other />
      case 'version': return <Version />
      case 'about': return <About />
      case 'basic':
      default: return <Basic />
    }
  }, [id, phone])

  return requiresService(id) ? <ServiceRequired key={id}>{component}</ServiceRequired> : component
})


export default Main


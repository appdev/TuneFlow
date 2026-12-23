import { setNavActiveId } from './common'
import { setActiveList } from './list'
import commonState, { type InitState } from '@/store/common/state'
import listState from '@/store/list/state'
import playerState from '@/store/player/state'
import { LIST_IDS } from '@/config/constant'

type ListOrigin = NonNullable<InitState['phoneListOrigin']>

// Select before navigating so a lazily mounted page reads the requested list.
export const openLibraryList = (id: string, origin: ListOrigin = 'nav_love') => {
  setActiveList(id)
  setNavActiveId('nav_love', origin)
}

export const locatePlayingTrack = (phone: boolean) => {
  const id = playerState.playMusicInfo.listId
  if (!id || id === LIST_IDS.DOWNLOAD) return
  if (!phone || (commonState.phoneListOrigin && listState.activeListId === id)) {
    global.app_event.jumpListPosition()
    return
  }
  global.lx.jumpMyListPosition = true
  openLibraryList(id)
}

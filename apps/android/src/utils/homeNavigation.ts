type HomeTab = 'nav_search' | 'nav_songlist' | 'nav_top' | 'nav_love'
type HomePage = HomeTab | 'download' | 'nav_setting'

export const getHomeTab = (page: HomePage, origin: HomePage): HomeTab => {
  const target = page === 'nav_setting' ? origin : page
  return target === 'download' || target === 'nav_setting' ? 'nav_love' : target
}

export const getHomeBackTarget = (page: HomePage, origin: HomePage, downloadOrigin: 'nav_love' | 'nav_search' = 'nav_love'): HomePage => {
  if (page === 'download') return downloadOrigin
  return origin === 'nav_setting' ? 'nav_love' : origin
}

// Filtering changes presentation only; menu actions must retain the source index.
export const getPhonePlaylists = <T extends { id: string }>(lists: T[]): Array<{ item: T, index: number }> => lists
  .map((item, index) => ({ item, index }))
  .filter(({ item }) => !['love', 'service_library', 'service_history'].includes(item.id))

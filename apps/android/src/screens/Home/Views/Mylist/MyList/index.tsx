import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { Icon } from '@/components/common/Icon'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'

import ListMenu, { type ListMenuType } from './ListMenu'
import ListNameEdit, { type ListNameEditType } from './ListNameEdit'
import List from './List'
import ListImportExport, { type ListImportExportType } from './ListImportExport'
import { handleRemove, handleSync } from './listAction'
import { refreshServiceLists } from '@/service/session'
import { toast } from '@/utils/tools'
import ListMusicSort, { type ListMusicSortType } from './ListMusicSort'
import DuplicateMusic, { type DuplicateMusicType } from './DuplicateMusic'
import LibraryShortcuts from '../LibraryShortcuts'
import { getPhonePlaylists } from '@/utils/homeNavigation'
import { useMyList } from '@/store/list/hook'


export default ({ embedded = false, phone = false }: { embedded?: boolean, phone?: boolean }) => {
  const theme = useTheme()
  const t = useI18n()
  const [visible, setVisible] = useState(embedded)
  const listMenuRef = useRef<ListMenuType>(null)
  const listNameEditRef = useRef<ListNameEditType>(null)
  const listMusicSortRef = useRef<ListMusicSortType>(null)
  const duplicateMusicRef = useRef<DuplicateMusicType>(null)
  const listImportExportRef = useRef<ListImportExportType>(null)
  const lists = useMyList()
  const [refreshing, setRefreshing] = useState(false)
  const refreshingRef = useRef(false)
  const refresh = async() => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    try { await refreshServiceLists() } catch { toast('歌单刷新失败，请检查连接') } finally { refreshingRef.current = false; setRefreshing(false) }
  }

  useEffect(() => {
    let isInited = false
    const changeVisible = (visibleList: boolean) => {
      if (visibleList && !isInited) {
        requestAnimationFrame(() => {
          setVisible(true)
        })
        isInited = true
      }
    }
    global.app_event.on('changeLoveListVisible', changeVisible)

    return () => {
      global.app_event.off('changeLoveListVisible', changeVisible)
    }
  }, [])

  const header = <>
    {phone ? <LibraryShortcuts onShowFavoritesMenu={position => {
      const index = lists.findIndex(list => list.id === 'love')
      if (index >= 0) listMenuRef.current?.show({ listInfo: lists[index], index }, position)
    }} /> : null}
    <View style={{ paddingHorizontal: phone ? 20 : 16, paddingTop: phone ? 8 : 12, paddingBottom: 10, gap: 8, ...(phone ? {} : { borderBottomWidth: 0.5, borderColor: theme['q-outline'] }) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text accessibilityRole="header" size={phone ? 18 : 16} numberOfLines={1} style={{ fontWeight: '700' }}>{t('mobile_playlists')}</Text>
        {phone ? <Text size={12} color={theme['q-text-secondary']} style={{ flex: 1, marginLeft: 4 }}>{getPhonePlaylists(lists).length}</Text> : <View style={{ flex: 1 }} />}
        {phone ? <Button accessibilityLabel="刷新歌单" disabled={refreshing} onPress={() => { void refresh() }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon accessible={false} name="available_updates" rawSize={18} color={theme['q-text-secondary']} /></Button> : null}
        <Button accessibilityLabel={t('list_create')} onPress={() => listNameEditRef.current?.showCreate(0)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon accessible={false} name="add" rawSize={22} color={theme['q-text-primary']} /></Button>
        {!embedded ? <Button accessibilityLabel={t('close')} onPress={() => { global.app_event.changeLoveListVisible(false) }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon accessible={false} name="close" size={20} color={theme['q-text-secondary']} /></Button> : null}
      </View>
      {!phone ? <Button onPress={() => { void refresh() }} style={{ minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme['q-surface-tint'] }}><Text size={12} color={theme['q-accent-text']}>刷新歌单</Text></Button> : null}
    </View>
  </>

  return (
    (visible || embedded)
      ? <View style={{ flex: 1 }}>
          {!phone ? header : null}
          <List phone={phone} header={phone ? header : undefined} refreshing={refreshing} onRefresh={() => { void refresh() }} onShowMenu={(info, position) => listMenuRef.current?.show(info, position)} />
          <ListNameEdit ref={listNameEditRef} />
          <ListMusicSort ref={listMusicSortRef} />
          <DuplicateMusic ref={duplicateMusicRef} />
          <ListImportExport ref={listImportExportRef} />
          <ListMenu
            ref={listMenuRef}
            onNew={index => listNameEditRef.current?.showCreate(index)}
            onRename={info => listNameEditRef.current?.show(info)}
            onSort={info => listMusicSortRef.current?.show(info)}
            onDuplicateMusic={info => duplicateMusicRef.current?.show(info)}
            onImport={(info, position) => listImportExportRef.current?.import(info, position)}
            onExport={(info, position) => listImportExportRef.current?.export(info, position)}
            onRemove={info => { handleRemove(info) }}
            onSync={info => { handleSync(info) }}
            onSelectLocalFile={(info, position) => listImportExportRef.current?.selectFile(info, position)}
          />
          {/* <ImportExport actionType={actionType} visible={isShowChoosePath} hide={() => setShowChoosePath(false)} selectedListRef={selectedListRef} /> */}
        </View>
      : null
  )
}

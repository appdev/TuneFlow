import { memo, useEffect, useRef, type ReactNode } from 'react'
import { View, FlatList, type NativeScrollEvent, type NativeSyntheticEvent, type FlatListProps } from 'react-native'

import { Icon } from '@/components/common/Icon'

import { useTheme } from '@/store/theme/hook'
import { useActiveListId, useListFetching, useMyList } from '@/store/list/hook'
import { createStyle } from '@/utils/tools'
import { LIST_SCROLL_POSITION_KEY } from '@/config/constant'
import { getListPosition, saveListPosition } from '@/utils/data'
import { setActiveList } from '@/core/list'
import { openLibraryList } from '@/core/libraryNavigation'
import PlaylistIdentity, { getPlaylistLabel } from '@/components/PlaylistIdentity'
import { type Position } from './ListMenu'
import { scaleSizeH } from '@/utils/pixelRatio'
import Loading from '@/components/common/Loading'
import Button, { type BtnType } from '@/components/common/Button'
import { useDockInset } from '@/components/common/DockInset'
import { isReadOnlyList } from '@/service/workspace'
import { getPhonePlaylists } from '@/utils/homeNavigation'
import Text from '@/components/common/Text'

type FlatListType = FlatListProps<LX.List.MyListInfo>

const ITEM_HEIGHT = scaleSizeH(62)

const ListItem = memo(({ item, index, activeId, onPress, onShowMenu, phone }: {
  onPress: (item: LX.List.MyListInfo) => void
  index: number
  activeId: string
  item: LX.List.MyListInfo
  phone: boolean
  onShowMenu: (item: LX.List.MyListInfo, index: number, position: { x: number, y: number, w: number, h: number }) => void
}) => {
  const theme = useTheme()
  const moreButtonRef = useRef<BtnType>(null)
  const fetching = useListFetching(item.id)

  const active = !phone && activeId == item.id

  const handleShowMenu = () => {
    if (isReadOnlyList(item.id)) return
    if (moreButtonRef.current?.measure) {
      moreButtonRef.current.measure((fx, fy, width, height, px, py) => {
        // console.log(fx, fy, width, height, px, py)
        onShowMenu(item, index, { x: Math.ceil(px), y: Math.ceil(py), w: Math.ceil(width), h: Math.ceil(height) })
      })
    }
  }

  const handlePress = () => {
    onPress(item)
  }

  return (
    <View style={{ ...styles.listItem, height: phone ? 76 : ITEM_HEIGHT, backgroundColor: active ? theme['q-surface-tint'] : 'transparent', borderRadius: 14, marginHorizontal: phone ? 14 : 8 }}>
      {active ? <View style={{ position: 'absolute', left: 0, top: 16, bottom: 16, width: 3, borderRadius: 2, backgroundColor: theme['q-accent'] }} /> : null}
      <Button
        accessibilityLabel={getPlaylistLabel(item)}
        accessibilityState={{ selected: active }}
        style={[styles.listName, phone && { height: 76, paddingLeft: 0 }]}
        onPress={handlePress}
      >
        <PlaylistIdentity list={item} subtitle={phone || 'source' in item} active={active} cover={phone} />
      </Button>
      {fetching ? <Loading color={theme['q-accent-text']} style={styles.loading} /> : null}
      {!isReadOnlyList(item.id) ? <Button
        accessibilityLabel={`${getPlaylistLabel(item)}，更多操作`}
        onPress={handleShowMenu}
        ref={moreButtonRef}
        style={styles.listMoreBtn}
      >
        <Icon accessible={false} name="dots-vertical" color={theme['c-350']} size={17} />
      </Button> : null}
    </View>
  )
}, (prevProps, nextProps) => {
  return !!(prevProps.item === nextProps.item &&
    prevProps.index === nextProps.index && prevProps.phone === nextProps.phone &&
    prevProps.item.name == nextProps.item.name &&
    prevProps.activeId != nextProps.item.id &&
    nextProps.activeId != nextProps.item.id
  )
})


export default ({ onShowMenu, phone = false, header, refreshing, onRefresh }: {
  onShowMenu: (info: { listInfo: LX.List.MyListInfo, index: number }, position: Position) => void
  phone?: boolean
  header?: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
}) => {
  const flatListRef = useRef<FlatList>(null)
  const dockInset = useDockInset()
  const allList = useMyList()
  const activeListId = useActiveListId()
  const visibleList = phone ? getPhonePlaylists(allList) : allList.map((item, index) => ({ item, index }))

  const handleToggleList = (item: LX.List.MyListInfo) => {
    if (phone) {
      openLibraryList(item.id)
      return
    }
    global.app_event.changeLoveListVisible(false)
    requestAnimationFrame(() => {
      setActiveList(item.id)
    })
  }


  const handleScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    void saveListPosition(LIST_SCROLL_POSITION_KEY, nativeEvent.contentOffset.y)
  }

  const showMenu = (listInfo: LX.List.MyListInfo, index: number, position: Position) => {
    onShowMenu({ listInfo, index }, position)
  }

  useEffect(() => {
    void getListPosition(LIST_SCROLL_POSITION_KEY).then((offset) => {
      flatListRef.current?.scrollToOffset({ offset, animated: false })
    })
  }, [])

  useEffect(() => {
    if (!phone) return
    const scrollToTop = (visible: boolean) => {
      if (visible) flatListRef.current?.scrollToOffset({ offset: 0, animated: true })
    }
    global.app_event.on('changeLoveListVisible', scrollToTop)
    return () => { global.app_event.off('changeLoveListVisible', scrollToTop) }
  }, [phone])

  const renderItem: FlatListType['renderItem'] = ({ item, index }) => (
    <ListItem
      key={item.id}
      item={item}
      index={visibleList[index].index}
      phone={phone}
      activeId={activeListId}
      onPress={handleToggleList}
      onShowMenu={showMenu}
    />
  )
  const getkey: FlatListType['keyExtractor'] = item => item.id
  const getItemLayout: FlatListType['getItemLayout'] = (data, index) => {
    return { length: ITEM_HEIGHT, offset: ITEM_HEIGHT * index, index }
  }

  return (
    <FlatList
      contentContainerStyle={{ paddingBottom: dockInset + (phone ? 24 : 0) }}
      ListHeaderComponent={header ? <>{header}</> : null}
      ListEmptyComponent={phone ? <Text size={13} style={{ padding: 24, textAlign: 'center' }}>还没有歌单，点击上方 + 创建</Text> : null}
      refreshing={phone ? refreshing : undefined}
      onRefresh={phone ? onRefresh : undefined}
      showsVerticalScrollIndicator={!phone}
      ref={flatListRef}
      onScroll={handleScroll}
      style={styles.container}
      data={visibleList.map(({ item }) => item)}
      maxToRenderPerBatch={9}
      // updateCellsBatchingPeriod={80}
      windowSize={9}
      removeClippedSubviews={true}
      initialNumToRender={18}
      renderItem={renderItem}
      keyExtractor={getkey}
      // extraData={activeIndex}
      getItemLayout={phone ? undefined : getItemLayout}
    />
  )
}


const styles = createStyle({
  container: {
    flex: 1,
  },
  // listContainer: {
  //   // borderBottomWidth: BorderWidths.normal2,
  // },

  listItem: {
    height: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 5,
    paddingLeft: 5,
    // borderBottomWidth: BorderWidths.normal,
  },
  listActiveIcon: {
    // width: 18,
    marginLeft: 3,
    // paddingRight: 5,
    textAlign: 'center',
  },
  loading: {
    marginLeft: 5,
  },
  listName: {
    height: ITEM_HEIGHT,
    minHeight: 48,
    // height: 46,
    // paddingTop: 12,
    // paddingBottom: 12,
    justifyContent: 'center',
    flexGrow: 1,
    flexShrink: 1,
    paddingLeft: 10,
    // backgroundColor: 'rgba(0,0,0,0.1)',
  },
  // listNameText: {
  //   // height: 46,
  //   fontSize: 14,
  // },
  listMoreBtn: {
    height: ITEM_HEIGHT,
    minHeight: 48,
    width: 48,
    minWidth: 48,
    // height: 46,
    // paddingTop: 12,
    // paddingBottom: 12,
    justifyContent: 'center',
    alignItems: 'center',
    // backgroundColor: 'rgba(0,0,0,0.1)',
  },
})


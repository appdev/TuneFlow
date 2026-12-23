import { memo, useCallback, useRef, useEffect } from 'react'
import { type LayoutChangeEvent, StyleSheet, View, StatusBar, Dimensions } from 'react-native'
import settingState from '@/store/setting/state'
import { setStatusbarHeight } from '@/core/common'
import { windowSizeTools } from '@/utils/windowSizeTools'

export default memo(() => {
  const view = useRef<View>(null)
  const frame = useRef<number | null>(null)
  const measure = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      view.current?.measureInWindow((_x, y, width, height) => {
        if (!view.current || !width || !height || frame.current !== null) return
        // Android reports y relative to the visible window. A negative top is
        // underneath the status bar, independent of keyboard and window height.
        const inset = Math.max(0, -y)
        setStatusbarHeight(settingState.setting['common.alwaysKeepStatusbarHeight']
          ? Math.max(inset, StatusBar.currentHeight ?? 0)
          : inset)
      })
    })
  }, [])
  const handleLayout = useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    measure()
    const size = windowSizeTools.getSize()
    if (size.width !== Math.round(layout.width) || size.height !== Math.round(layout.height)) {
      windowSizeTools.setWindowSize(layout.width, layout.height)
    }
  }, [measure])
  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', measure)
    const handleSettingUpdate = (keys: Array<keyof LX.AppSetting>) => {
      if (keys.includes('common.alwaysKeepStatusbarHeight')) measure()
    }
    global.state_event.on('configUpdated', handleSettingUpdate)
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      subscription.remove()
      global.state_event.off('configUpdated', handleSettingUpdate)
    }
  }, [measure])
  return <View ref={view} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={handleLayout} />
})


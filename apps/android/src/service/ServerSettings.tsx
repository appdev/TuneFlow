import { useEffect, useRef, useState } from 'react'
import { Alert, TextInput, View } from 'react-native'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { useTheme } from '@/store/theme/hook'
import { stop } from '@/core/player/player'
import { getWorkspace, connectService, checkService, serviceStatus } from './session'
import { downloadSettingLabels } from './workspace'
import { type SourceDto } from './client'
import SourceManager from './SourceManager'
import { moveSource, toggleSource } from './sourceChain'
import { importSourceFile } from './importSourceFile'
import { useServiceStatus } from './useSession'

export default ({ section = 'connection', showHeading = true }: { section?: 'connection' | 'sources' | 'downloads' | 'compatibility', showHeading?: boolean }) => {
  const status = useServiceStatus()
  const theme = useTheme()
  const [address, setAddress] = useState(getWorkspace().client.endpoint)
  const [lanOrigin, setLanOrigin] = useState(status.manual.lanOrigin)
  const [externalOrigin, setExternalOrigin] = useState(status.manual.externalOrigin)
  const [sourceUrl, setSourceUrl] = useState('')
  const [sources, setSources] = useState<SourceDto[]>([])
  const [settings, setSettings] = useState<Record<string, unknown>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const loadedFor = useRef('')
  const client = getWorkspace().client
  const run = async(action: () => Promise<unknown>) => {
    if (busyRef.current) return
    if (['sources', 'downloads'].includes(section) && !serviceStatus.connected) return
    busyRef.current = true
    setBusy(true); setError('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : '操作失败') } finally { busyRef.current = false; setBusy(false) }
  }
  const load = async() => {
    if (['sources', 'downloads'].includes(section) && !serviceStatus.connected) return
    if (section === 'sources') setSources(await client.sources())
    if (section === 'downloads') { setSettings(await client.settings()); setDrafts({}) }
    loadedFor.current = `${section}:${status.endpoint}`
  }
  useEffect(() => {
    if (loadedFor.current !== `${section}:${status.endpoint}`) void run(load)
  }, [section, status.endpoint, status.connected]) // eslint-disable-line react-hooks/exhaustive-deps
  const action = (label: string, onPress: () => void, primary = false) => <Button key={label} accessibilityLabel={label} disabled={busy} onPress={onPress} style={{ padding: 12, minHeight: 48, backgroundColor: theme[primary ? 'q-accent' : 'q-surface-raised'], borderRadius: 12, marginVertical: 4, alignItems: 'center', justifyContent: 'center' }}><Text size={13} color={theme[primary ? 'q-on-accent' : 'q-text-primary']}>{label}</Text></Button>
  const input = (label: string, value: string, onChange: (value: string) => void, numeric = false) => <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={theme['q-text-secondary']} value={value} onChangeText={onChange} autoCapitalize="none" autoCorrect={false} keyboardType={numeric ? 'numeric' : 'default'} editable={!busy} style={{ color: theme['q-text-primary'], borderColor: theme['q-outline'], borderWidth: 1, padding: 10, minHeight: 44, borderRadius: 8 }} />
  return <View style={{ gap: 12, paddingBottom: 20 }}>
    {section === 'connection' ? <>
      {showHeading ? <Text size={18}>连接设置</Text> : null}
      <Text size={13}>主地址用于识别服务器。网络变化或回到前台时，优先使用同一服务器的局域网地址。</Text>
      <Text size={12}>主地址</Text>
      {input('连接地址', address, value => {
        if (address === status.endpoint && status.configured && value !== status.endpoint) {
          setLanOrigin('')
          setExternalOrigin('')
        }
        setAddress(value)
      })}
      <Text size={12}>局域网地址（可选）</Text>
      {input((address === status.endpoint && status.advertised.lanOrigin) || '例如 http://192.168.1.20:3124', lanOrigin, setLanOrigin)}
      <Text size={12}>外网地址（可选）</Text>
      {input((address === status.endpoint && status.advertised.externalOrigin) || '例如 https://music.example.com', externalOrigin, setExternalOrigin)}
      <Text size={12} color={theme['q-text-secondary']}>留空时使用服务器提供的地址。请仅在可信网络中使用 HTTP。</Text>
      {action('连接并使用', () => {
        void run(async() => {
          await connectService(address, stop, { lanOrigin, externalOrigin })
          setAddress(getWorkspace().client.endpoint)
          setLanOrigin(serviceStatus.manual.lanOrigin)
          setExternalOrigin(serviceStatus.manual.externalOrigin)
        })
      }, true)}
      {action('重新连接 / 刷新', () => { void run(async() => checkService(true)) })}
      <Text size={12}>{status.connected ? `已连接 · ${status.routeLabel} · ${status.activeEndpoint}` : status.busy ? '正在连接…' : '连接不可用'}</Text>
    </> : section === 'sources' ? <SourceManager sources={sources} busy={busy} sourceUrl={sourceUrl} onSourceUrl={setSourceUrl}
      onImport={() => { void run(async() => { await client.importSource(sourceUrl.trim()); setSourceUrl(''); await load() }) }}
      onFile={() => { void run(async() => { if (await importSourceFile(async(script) => client.request('/api/v1/sources', 'POST', { script }))) await load() }) }}
      onRefresh={() => { void run(load) }}
      onEnable={(id, value) => { void run(async() => { setSources(await client.enableSources(toggleSource(sources, id, value))) }) }}
      onMove={(id, position) => { void run(async() => { setSources(await client.enableSources(moveSource(sources, id, position))) }) }}
      onRemove={id => { Alert.alert('移除此音源？', '移除后将使用更新后的音源顺序。', [{ text: '取消', style: 'cancel' }, { text: '移除', style: 'destructive', onPress: () => { void run(async() => { await client.request(`/api/v1/sources/${encodeURIComponent(id)}`, 'DELETE'); await load() }) } }]) }}
    /> : section === 'downloads' ? <>
      {showHeading ? <Text size={18}>下载设置</Text> : null}
      <Text size={13}>下载完成后可在“我的音乐 → 音乐库”中播放。</Text>
      <Text size={13}>开启边听边存后，在线播放的歌曲会按最高可用音质自动保存，已有音频会跳过。此功能独立于手动下载开关。</Text>
      {action('刷新设置', () => { void run(load) })}
      {Object.entries(downloadSettingLabels).filter(([key]) => key in settings).map(([key, label]) => <View key={key} style={{ gap: 6 }}>
        <Text size={13}>{label}</Text>
        {typeof settings[key] === 'boolean' ? action(settings[key] ? '已开启 · 点击关闭' : '已关闭 · 点击开启', () => { void run(async() => { setSettings(await client.patchSettings({ [key]: !settings[key] })) }) }) : key === 'download.savePath' ? <Text size={12}>{String(settings[key])}</Text> : <>
          {input(label, drafts[key] ?? String(settings[key]), value => { setDrafts({ ...drafts, [key]: value }) }, typeof settings[key] === 'number')}
          {action(`保存${label}`, () => { void run(async() => { setSettings(await client.patchSettings({ [key]: typeof settings[key] === 'number' ? Number(drafts[key] ?? settings[key]) : drafts[key] ?? settings[key] })) }) })}
        </>}
      </View>)}
    </> : <>
      {showHeading ? <Text size={18}>同步与备份说明</Text> : null}
      <Text size={13}>在“音乐平台账号”中登录，即可浏览账号歌单与个人推荐。导入歌单会保留已有内容，旧版同步与备份不会自动覆盖数据。</Text>
      <Text size={13}>已有数据保持不变，音乐库、收藏、歌单与播放记录无需额外开启同步。</Text>
    </>}
    {error || status.error ? <Text accessibilityRole="alert" size={13}>{error || status.error}</Text> : null}
  </View>
}

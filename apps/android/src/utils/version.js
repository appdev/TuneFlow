import { Linking } from 'react-native'
import { httpGet } from '@/utils/request'
import { getSupportedAbis } from '@/utils/nativeModules/utils'
import { assetUrl, getUpdateVersion } from './updateSources'

const request = async(url) => new Promise((resolve, reject) => {
  httpGet(url, { timeout: 8000, format: 'json' }, (err, response, body) => {
    if (err || response?.statusCode != 200) reject(err || new Error('更新信息获取失败'))
    else resolve(body)
  })
})
export const getVersionInfo = async() => getUpdateVersion(request, 'android')

let openPromise = null
export const openVersionDownload = (version) => {
  if (openPromise) return openPromise
  openPromise = (async() => {
    const supported = await getSupportedAbis()
    const abi = supported.includes('arm64-v8a') ? 'arm64-v8a' : 'universal'
    const url = assetUrl(version, `TuneFlow-Android-${version}-${abi}.apk`)
    await Linking.openURL(url)
  })().finally(() => { openPromise = null })
  return openPromise
}

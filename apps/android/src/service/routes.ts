import { normalizeEndpoint, ServiceClient, ServiceError } from './client'

export interface Addresses { lanOrigin: string, externalOrigin: string }
export interface RouteProfile {
  serverId: string
  manual: Addresses
  advertised: Addresses
}
type RouteKind = 'lan' | 'external' | 'primary' | 'p2p'
// A future peer transport can expose a local HTTP bridge for API and native Range requests.
export interface PeerConnector {
  connect: (serverId: string, signal: AbortSignal) => Promise<string | null>
}
export const routeKey = (endpoint: string) => 'tuneflow.routes.v1.' + encodeURIComponent(endpoint)
export const addresses = (input?: Partial<Addresses>): Addresses => ({
  lanOrigin: input?.lanOrigin?.trim() ? normalizeEndpoint(input.lanOrigin) : '',
  externalOrigin: input?.externalOrigin?.trim() ? normalizeEndpoint(input.externalOrigin) : '',
})

const privateHost = /^https?:\/\/(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|[\w.-]+\.local|\[f[cd][a-f0-9:]+\])(?=[:/]|$)/i
const advertisedAddress = (value: unknown, lan: boolean) => {
  if (typeof value !== 'string' || !(lan ? privateHost.test(value) : value.startsWith('https://'))) return ''
  try { return normalizeEndpoint(value) } catch { return '' }
}

export const readProfile = (value: string | null): RouteProfile => {
  if (value) {
    try {
      const profile = JSON.parse(value) as RouteProfile
      if (typeof profile.serverId === 'string') return { serverId: profile.serverId, manual: addresses(profile.manual), advertised: addresses(profile.advertised) }
    } catch { /* Ignore malformed local preferences. */ }
  }
  return { serverId: '', manual: addresses(), advertised: addresses() }
}

interface Probe {
  client: ServiceClient
  serverId: string
  advertised: Addresses
}
const probe = async(endpoint: string, signal: AbortSignal, timeout: number): Promise<Probe> => {
  const client = new ServiceClient(endpoint)
  const controller = new AbortController()
  const cancel = () => { controller.abort() }
  if (signal.aborted) throw new ServiceError('CANCELLED')
  signal.addEventListener('abort', cancel)
  const timer = setTimeout(cancel, timeout)
  try {
    const get = async<T>(path: string) => client.request<T>(path, 'GET', undefined, controller.signal)
    const health = await get<{ status: string } & Partial<Addresses>>('/api/v1/health')
    if (health.status !== 'ok') throw new ServiceError('UNHEALTHY_SERVER')
    const [catalog, account] = await Promise.all([
      get<{ sources: unknown[] }>('/api/v1/catalog/capabilities'),
      get<{ serverId?: string }>('/api/v1/accounts/status').catch(() => null),
    ])
    if (!Array.isArray(catalog.sources)) throw new ServiceError('INVALID_CAPABILITIES')
    if (controller.signal.aborted) throw new ServiceError('TIMEOUT')
    return {
      client,
      serverId: typeof account?.serverId === 'string' ? account.serverId.trim() : '',
      advertised: {
        lanOrigin: advertisedAddress(health.lanOrigin, true),
        externalOrigin: advertisedAddress(health.externalOrigin, false),
      },
    }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
    controller.abort()
  }
}

export const selectRoute = async(endpoint: string, saved: RouteProfile, signal: AbortSignal, peer?: PeerConnector) => {
  const profile = { ...saved }
  const attempted = new Set<string>()
  const tryRoute = async(origin: string, kind: RouteKind) => {
    if (!origin || attempted.has(origin) || signal.aborted) return
    attempted.add(origin)
    const result = await probe(origin, signal, kind === 'lan' ? 1500 : 6000).catch(() => null)
    if (!result || signal.aborted) return
    if (profile.serverId && result.serverId !== profile.serverId) return
    if (origin === endpoint) {
      profile.serverId = result.serverId
      profile.advertised = result.advertised
    }
    return { ...result, kind, profile }
  }

  // Only the configured address may establish identity or advertise other routes.
  const first = !profile.serverId ? await tryRoute(endpoint, 'primary') : undefined
  if (!profile.serverId && !first) throw new ServiceError('NETWORK_ERROR')
  const lan = profile.manual.lanOrigin || profile.advertised.lanOrigin
  const external = profile.manual.externalOrigin || profile.advertised.externalOrigin
  const primaryKind: RouteKind = endpoint === lan || (!lan && privateHost.test(endpoint)) ? 'lan' : endpoint === external || (lan && !external) ? 'external' : 'primary'
  if (first && (!profile.serverId || primaryKind === 'lan')) return { ...first, kind: primaryKind }
  const local = await tryRoute(lan || (primaryKind === 'lan' ? endpoint : ''), 'lan')
  if (local) return local
  if (peer && !signal.aborted) {
    const bridge = await peer.connect(profile.serverId, signal).catch(() => null)
    const direct = bridge && await tryRoute(bridge, 'p2p')
    if (direct) return direct
  }
  const remote = await tryRoute(external, 'external')
  if (remote && external !== endpoint) return remote
  const primary = first ?? remote ?? await tryRoute(endpoint, primaryKind)
  if (primary) {
    // A server can start advertising a LAN address after the first connection.
    const updated = profile.manual.lanOrigin || profile.advertised.lanOrigin
    return await tryRoute(updated, 'lan') ?? { ...primary, kind: primaryKind }
  }
  throw new ServiceError('NETWORK_ERROR')
}

// Keep endpoint, track IDs, storage keys and the workspace stable across route changes.
export class MobileClient extends ServiceClient {
  private active?: Probe | null
  private resume?: () => void
  ready?: Promise<void>

  constructor(endpoint: string) {
    // Keep the client identity used by QR login stable, even across a network change.
    super(endpoint, async(url, options) => {
      const path = String(url).slice(this.endpoint.length)
      const route = this.active
      if (route === null) throw new ServiceError('NETWORK_ERROR')
      if (!route || route.client.endpoint === this.endpoint) return fetch(url, options)
      // Server IDs prevent accidental mixups, but do not authenticate an alternate.
      // Credentials only go to the primary address, after rechecking its identity.
      if (/^\/api\/v1\/accounts\/[^/]+\/(?:session|daily-key)$/.test(path)) {
        const primary = new ServiceClient(this.endpoint)
        const status = await primary.request<{ serverId: string }>('/api/v1/accounts/status', 'GET', undefined, options?.signal ?? undefined)
        if (status.serverId !== route.serverId || route !== this.active) throw new ServiceError('SERVER_CHANGED')
        return fetch(url, options)
      }
      return fetch(route.client.endpoint + path, options)
    })
  }

  // Coalesced events share one barrier. Existing streams keep playing while
  // new requests and native stream retries wait for the verified address.
  hold() {
    this.ready ??= new Promise(resolve => { this.resume = resolve })
  }

  use(route: Probe | null) {
    this.active = route
    this.resume?.()
    this.resume = this.ready = undefined
  }

  override resourceUrl(path: string) {
    if (this.active === null) throw new ServiceError('NETWORK_ERROR')
    return this.active ? this.active.client.resourceUrl(path) : super.resourceUrl(path)
  }

  override async request<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
    await this.ready
    return super.request<T>(path, method, body, signal)
  }
}

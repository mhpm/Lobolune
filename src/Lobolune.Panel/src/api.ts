// Cliente de la API de administración de Lobolune.

export type ToolAuth = 'None' | 'TenantSecret' | 'EndUserToken'
export type ConversationStatus = 'Open' | 'Escalated' | 'Closed'

export interface ToolParameter {
  name: string
  type: 'string' | 'number' | 'integer' | 'boolean'
  description: string
  required: boolean
}

export interface ToolDefinition {
  name: string
  description: string
  method: string
  url: string
  auth: ToolAuth
  parameters: ToolParameter[]
  requiresConfirmation: boolean
  headers: Record<string, string>
}

export interface TenantConfig {
  persona: {
    assistantName: string
    companyName: string
    tone: string
    language: string
    extraInstructions: string | null
  }
  rules: string[]
  llm: { provider: string; model: string; temperature: number | null; maxOutputTokens: number }
  tools: ToolDefinition[]
  escalation: {
    webhookUrl: string | null
    handoffMessage: string
    pendingHumanMessage: string
    alwaysEscalateTopics: string[]
  }
  widget: { title: string; welcomeMessage: string; primaryColor: string }
  allowedOrigins: string[]
  knowledgeResults: number
}

export type TenantRole = 'Agent' | 'Admin'

export interface Tenant {
  id: string
  slug: string
  name: string
  publicKey: string
  isActive: boolean
  hasToolsSecret: boolean
  config: TenantConfig
  createdAt: string
  documentCount: number
  escalatedCount: number
  /** Tu rol en esta empresa. El dueño de la plataforma es Admin en todas. */
  role: TenantRole
  channels: string[] | null
  memberCount: number
}

export type ExternalProvider = 'google' | 'microsoft'

export interface Me {
  user: {
    id: string
    email: string
    name: string
    hasPassword: boolean
    externalLogins: { provider: ExternalProvider; email: string | null }[]
  } | null
  isPlatformAdmin: boolean
  memberships: { tenantId: string; tenantName: string; role: TenantRole; notifyOnEscalation: boolean }[]
}

export interface Member {
  userId: string
  email: string
  name: string
  role: TenantRole
  notifyOnEscalation: boolean
  lastLoginAt: string | null
  isYou: boolean
}

export interface WhatsAppConnection {
  connected: boolean
  phoneNumberId: string | null
  displayPhone: string | null
  hasAccessToken: boolean
  hasAppSecret: boolean
  isActive: boolean
  webhookUrl: string
  verifyToken: string | null
}

export interface ReplyResult {
  delivered: boolean
  deliveryError: string | null
}

export interface TenantKeys {
  tenantId: string
  publicKey: string
  secretKey: string
  invitedEmail?: string | null
  devInviteLink?: string | null
}

export interface KnowledgeDocument {
  id: string
  tenantId: string
  title: string
  source: string | null
  chunkCount: number
  createdAt: string
}

export interface KnowledgeDocumentDetail {
  document: KnowledgeDocument
  chunks: { index: number; content: string }[]
}

export interface ConversationSummary {
  id: string
  channel: string
  externalUserId: string | null
  contactName: string | null
  status: ConversationStatus
  createdAt: string
  updatedAt: string
  messageCount: number
  lastMessage: string | null
}

export interface HistoryPage {
  items: ConversationSummary[]
  total: number
  page: number
  pageSize: number
}

export interface HistoryQuery {
  q?: string
  channel?: string
  from?: string
  to?: string
  page?: number
}

export interface Message {
  role: 'user' | 'assistant' | 'human'
  content: string
  createdAt: string
  authorName: string | null
  deliveryError: string | null
}

export interface PlaygroundReply {
  conversationId: string
  reply: string
  escalated: boolean
  sources: string[]
}

const KEY_STORAGE = 'lobolune.adminKey'

export function getAdminKey(): string | null {
  try {
    return sessionStorage.getItem(KEY_STORAGE)
  } catch {
    return null
  }
}

export function setAdminKey(key: string | null) {
  try {
    if (key) sessionStorage.setItem(KEY_STORAGE, key)
    else sessionStorage.removeItem(KEY_STORAGE)
  } catch {
    // Almacenamiento bloqueado: la clave vive solo en memoria durante esta visita.
  }
  memoryKey = key
}

let memoryKey: string | null = null

export class ApiError extends Error {
  status: number
  details: string[]

  constructor(message: string, status: number, details: string[] = []) {
    super(message)
    this.status = status
    this.details = details
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  // Con correo: cookie de sesión (HttpOnly) + este header. Con la clave de administración: X-Admin-Key.
  headers.set('X-Lobolune-Panel', '1')
  const adminKey = getAdminKey() ?? memoryKey
  if (adminKey) headers.set('X-Admin-Key', adminKey)
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch(path, { ...init, headers, credentials: 'same-origin' })
  } catch {
    throw new ApiError('No hay conexión con el servidor de Lobolune. Revisa que la API esté corriendo.', 0)
  }

  if (response.status === 401 && !path.startsWith('/auth/')) {
    setAdminKey(null)
    window.dispatchEvent(new Event('lobolune:unauthorized'))
    throw new ApiError('Tu sesión terminó. Entra de nuevo.', 401)
  }

  if (!response.ok) {
    let message = `La operación falló (HTTP ${response.status}).`
    let details: string[] = []
    try {
      const problem = await response.json()
      if (problem.errors) details = Object.values(problem.errors as Record<string, string[]>).flat()
      message = problem.detail ?? problem.error ?? details[0] ?? problem.title ?? message
    } catch {
      // Respuesta sin cuerpo JSON.
    }
    throw new ApiError(message, response.status, details)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

const json = (body: unknown) => JSON.stringify(body)
const t = (tenantId: string) => `/admin/tenants/${tenantId}`

export const api = {
  loginLink: (email: string) =>
    request<{ message: string; devLink: string | null }>('/auth/login-link', { method: 'POST', body: json({ email }) }),
  verify: (token: string) => request<{ purpose: 'Login' | 'Invite' }>('/auth/verify', { method: 'POST', body: json({ token }) }),
  providers: () => request<{ google: boolean; microsoft: boolean }>('/auth/providers'),
  passwordLogin: (email: string, password: string) =>
    request<void>('/auth/password-login', { method: 'POST', body: json({ email, password }) }),
  /** Crea (currentPassword = null) o cambia la contraseña de la sesión. */
  changePassword: (currentPassword: string | null, password: string) =>
    request<void>('/auth/password', { method: 'POST', body: json({ currentPassword, password }) }),
  requestPasswordReset: (email: string) =>
    request<{ message: string; devLink: string | null }>('/auth/password-reset', { method: 'POST', body: json({ email }) }),
  confirmPasswordReset: (token: string, password: string) =>
    request<void>('/auth/password-reset/confirm', { method: 'POST', body: json({ token, password }) }),
  unlinkExternal: (provider: ExternalProvider) => request<void>(`/auth/external/${provider}`, { method: 'DELETE' }),
  me: () => request<Me>('/auth/me'),
  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  tenants: () => request<Tenant[]>('/admin/tenants'),
  createTenant: (slug: string, name: string, config?: Partial<TenantConfig>, admin?: { email: string; name: string }) =>
    request<TenantKeys>('/admin/tenants', {
      method: 'POST',
      body: json({ slug, name, config, adminEmail: admin?.email || null, adminName: admin?.name || null }),
    }),
  deleteTenant: (id: string) => request<void>(t(id), { method: 'DELETE' }),
  updateTenant: (id: string, name: string, isActive: boolean) =>
    request<Tenant>(t(id), { method: 'PUT', body: json({ name, isActive }) }),
  saveConfig: (id: string, config: TenantConfig) =>
    request<Tenant>(`${t(id)}/config`, { method: 'PUT', body: json(config) }),
  setToolsSecret: (id: string, toolsSecret: string | null) =>
    request<void>(`${t(id)}/tools-secret`, { method: 'PUT', body: json({ toolsSecret }) }),
  rotateKeys: (id: string) => request<TenantKeys>(`${t(id)}/keys/rotate`, { method: 'POST' }),

  documents: (id: string) => request<KnowledgeDocument[]>(`${t(id)}/knowledge`),
  document: (id: string, documentId: string) =>
    request<KnowledgeDocumentDetail>(`${t(id)}/knowledge/${documentId}`),
  updateChunk: (id: string, documentId: string, index: number, content: string) =>
    request<{ index: number; content: string }>(`${t(id)}/knowledge/${documentId}/chunks/${index}`, {
      method: 'PUT',
      body: json({ content }),
    }),
  addText: (id: string, title: string, content: string) =>
    request<KnowledgeDocument>(`${t(id)}/knowledge`, { method: 'POST', body: json({ title, content }) }),
  uploadFile: (id: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<KnowledgeDocument>(`${t(id)}/knowledge/upload`, { method: 'POST', body: form })
  },
  deleteDocument: (id: string, documentId: string) =>
    request<void>(`${t(id)}/knowledge/${documentId}`, { method: 'DELETE' }),

  conversations: (id: string, status?: ConversationStatus) =>
    request<ConversationSummary[]>(`${t(id)}/conversations${status ? `?status=${status}` : ''}`),
  conversation: (id: string, conversationId: string) =>
    request<ConversationSummary>(`${t(id)}/conversations/${conversationId}`),
  history: (id: string, query: HistoryQuery) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value))
    return request<HistoryPage>(`${t(id)}/history?${params}`)
  },
  deleteConversation: (id: string, conversationId: string) =>
    request<void>(`${t(id)}/history/${conversationId}`, { method: 'DELETE' }),
  deleteConversations: (id: string, ids: string[]) =>
    request<{ deleted: number }>(`${t(id)}/history/delete`, { method: 'POST', body: json({ ids }) }),
  messages: (id: string, conversationId: string) =>
    request<Message[]>(`${t(id)}/conversations/${conversationId}/messages`),
  setStatus: (id: string, conversationId: string, status: ConversationStatus) =>
    request<void>(`${t(id)}/conversations/${conversationId}/status`, { method: 'PUT', body: json({ status }) }),
  reply: (id: string, conversationId: string, message: string) =>
    request<ReplyResult>(`${t(id)}/conversations/${conversationId}/reply`, { method: 'POST', body: json({ message }) }),

  members: (id: string) => request<Member[]>(`${t(id)}/members`),
  invite: (id: string, email: string, name: string, role: TenantRole) =>
    request<Member>(`${t(id)}/members`, { method: 'POST', body: json({ email, name, role }) }),
  updateMember: (id: string, userId: string, change: { role?: TenantRole; notifyOnEscalation?: boolean }) =>
    request<void>(`${t(id)}/members/${userId}`, { method: 'PUT', body: json(change) }),
  removeMember: (id: string, userId: string) => request<void>(`${t(id)}/members/${userId}`, { method: 'DELETE' }),

  whatsapp: (id: string) => request<WhatsAppConnection>(`${t(id)}/channels/whatsapp`),
  saveWhatsapp: (
    id: string,
    body: { phoneNumberId: string; displayPhone: string; accessToken: string; appSecret: string; isActive: boolean },
  ) => request<WhatsAppConnection>(`${t(id)}/channels/whatsapp`, { method: 'PUT', body: json(body) }),
  deleteWhatsapp: (id: string) => request<void>(`${t(id)}/channels/whatsapp`, { method: 'DELETE' }),

  playground: (id: string, message: string, conversationId: string | null, endUserToken?: string) =>
    request<PlaygroundReply>(`${t(id)}/playground`, {
      method: 'POST',
      body: json({ message, conversationId, endUserToken: endUserToken || null }),
    }),
}

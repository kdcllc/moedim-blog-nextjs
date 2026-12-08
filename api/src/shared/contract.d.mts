export type TopicId = 'question' | 'prayer' | 'speaking'

export interface Topic {
  readonly id: TopicId
  readonly label: string
}

export type StatusKey = 'sent' | 'error' | 'checkEmail' | 'confirmed' | 'unsubscribed' | 'linkInvalid'

export interface StatusPage {
  readonly path: string
  readonly title: string
  readonly body: string
}

export type FieldError = 'required' | 'too_long' | 'too_short' | 'invalid' | 'too_many_links' | 'wrong' | 'expired' | 'too_fast'

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; errors: Record<string, FieldError> }

export interface ContactValue {
  name: string
  email: string
  topic: TopicId
  message: string
}

export interface SubscribeValue {
  email: string
}

/** Response of GET /api/challenge. */
export interface ChallengeResponse {
  ok: true
  question: string
  token: string
}

/** Success `{ ok: true }`; failure `{ ok: false, error, fields? }`. */
export type ApiResponse =
  | { ok: true }
  | { ok: false; error: 'invalid' | 'rate_limited' | 'server'; fields?: Record<string, string> }

export const TOPICS: readonly Topic[]
export const LIMITS: Readonly<{ nameMax: 100; emailMax: 254; messageMin: 10; messageMax: 5000; messageMaxLinks: 2 }>
export const HONEYPOT_FIELD: 'website'
export const ENDPOINTS: Readonly<{
  contact: '/api/contact'
  subscribe: '/api/subscribe'
  confirm: '/api/confirm'
  unsubscribe: '/api/unsubscribe'
  challenge: '/api/challenge'
}>
export const CHALLENGE: Readonly<{ answerField: 'challengeAnswer'; tokenField: 'challengeToken'; ttlMs: 600000; minFillMs: 3000 }>
export const STATUS: Readonly<Record<StatusKey, StatusPage>>

export function normalizeEmail(s: unknown): string
export function countLinks(text: unknown): number
export function isEmail(s: unknown): boolean
export function validateContact(input: unknown): ValidationResult<ContactValue>
export function validateSubscribe(input: unknown): ValidationResult<SubscribeValue>
export function isHoneypotFilled(input: unknown): boolean

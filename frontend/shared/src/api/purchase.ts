import { request } from './http'
import { terminalRequest } from './terminal'
import type { CustomerCart } from './cart'
import type { components } from './generated'

export type PurchaseTerminal = components['schemas']['CollectionTerminalOutput'] & { maintenance?: boolean; maintenance_enabled?: boolean; unavailable_reason?: string | null }
export type OrderItem = components['schemas']['OrderItemOutput']
export type PurchaseOrder = components['schemas']['OrderOutput']
export type SavedCard = components['schemas']['SavedCardOutput']
export type OrderCollectionSummary = components['schemas']['OrderSummaryOutput']
export type ResumeResult = components['schemas']['CheckoutOutput']
export type CheckoutInput = components['schemas']['CheckoutInput'] & {
  terminal_serial: string; language: 'en' | 'ar'; print_requested: false
}
export type CheckoutResult = components['schemas']['CheckoutOutput']
export type PaymentContinuedSession = components['schemas']['PaymentSessionContinuationOutput']
const base = '/api/v1/hub/orders/'
export const hubPurchaseApi = {
  summary: (token: string, signal?: AbortSignal) => request<OrderCollectionSummary>(base + 'summary/', { bearerToken: token, signal }),
  resume: (token: string, id: string, signal?: AbortSignal) => request<ResumeResult>(base + `${encodeURIComponent(id)}/resume/`, { method: 'POST', body: {}, bearerToken: token, signal }),
  terminals: (token: string, signal?: AbortSignal, background = false) => request<PurchaseTerminal[]>(base + 'terminals/', { bearerToken: token, signal, background }),
  checkout: (token: string, body: CheckoutInput, signal?: AbortSignal) => request<CheckoutResult>(base + 'checkout/', { method: 'POST', body, bearerToken: token, signal }),
  list: (token: string, signal?: AbortSignal, background = false) => request<PurchaseOrder[]>(base, { bearerToken: token, signal, background }),
  detail: (token: string, id: string, signal?: AbortSignal, background = false) => request<PurchaseOrder>(base + `${encodeURIComponent(id)}/`, { bearerToken: token, signal, background }),
  cancel: (token: string, id: string, signal?: AbortSignal) => request<PurchaseOrder>(base + `${encodeURIComponent(id)}/cancel/`, { method: 'POST', body: {}, bearerToken: token, signal }),
  reorder: (token: string, id: string, cart_version: string, replace_existing: boolean, signal?: AbortSignal) => request<CustomerCart>(base + `${encodeURIComponent(id)}/reorder/`, { method: 'POST', body: { cart_version, replace_existing }, bearerToken: token, signal }),
  cards: (token: string, signal?: AbortSignal) => request<{ cards: SavedCard[]; setup_message: string }>('/api/v1/hub/payments/cards/', { bearerToken: token, signal }),
}

// Only backend-created Kashier TEST checkout sessions may take the browser away
// from H.A.V.E. A URL parameter or payment-return query never proves payment.
export function isHostedCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'payments.kashier.io' && !url.username && !url.password && !url.port
      && url.pathname.startsWith('/session/') && url.searchParams.getAll('mode').length === 1 && url.searchParams.get('mode') === 'test' && !url.hash
  } catch { return false }
}

const terminalBase = '/api/v1/terminals/orders/'
export const terminalPurchaseApi = {
  summary: (token: string, signal?: AbortSignal) => terminalRequest<OrderCollectionSummary>(terminalBase + 'summary/', { bearerToken: token, signal }),
  resume: (token: string, id: string, body: { return_simulator_id?: string } = {}, signal?: AbortSignal) => terminalRequest<ResumeResult>(terminalBase + `${encodeURIComponent(id)}/resume/`, { method: 'POST', body, bearerToken: token, signal }),
  checkout: (token: string, body: Omit<CheckoutInput, 'terminal_serial' | 'print_requested'> & { print_requested: boolean; return_simulator_id?: string }, signal?: AbortSignal) => terminalRequest<CheckoutResult>(terminalBase + 'checkout/', { method: 'POST', bearerToken: token, body, signal }),
  list: (token: string, signal?: AbortSignal, background = false) => terminalRequest<PurchaseOrder[]>(terminalBase, { bearerToken: token, signal, background }),
  detail: (token: string, id: string, signal?: AbortSignal, background = false) => terminalRequest<PurchaseOrder>(terminalBase + `${encodeURIComponent(id)}/`, { bearerToken: token, signal, background }),
  cancel: (token: string, id: string, signal?: AbortSignal) => terminalRequest<PurchaseOrder>(terminalBase + `${encodeURIComponent(id)}/cancel/`, { method: 'POST', body: {}, bearerToken: token, signal }),
  collect: (token: string, id: string, signal?: AbortSignal) => terminalRequest<PurchaseOrder>(terminalBase + `${encodeURIComponent(id)}/collect/`, { method: 'POST', body: {}, bearerToken: token, signal }),
  reorder: (token: string, id: string, cart_version: string, replace_existing: boolean, signal?: AbortSignal) => terminalRequest<CustomerCart>(terminalBase + `${encodeURIComponent(id)}/reorder/`, { method: 'POST', body: { cart_version, replace_existing }, bearerToken: token, signal }),
  result: (id: string, signal?: AbortSignal, background = false) => terminalRequest<PurchaseOrder>(terminalBase + `${encodeURIComponent(id)}/result/`, { signal, background }),
  endResult: (id: string, signal?: AbortSignal) => terminalRequest<void>(terminalBase + `${encodeURIComponent(id)}/result/end/`, { method: 'POST', body: {}, signal }),
  continueResult: (id: string, signal?: AbortSignal) => terminalRequest<PaymentContinuedSession>(terminalBase + `${encodeURIComponent(id)}/result/continue/`, { method: 'POST', body: {}, signal }),
  resultActivity: (id: string, signal?: AbortSignal) => terminalRequest<void>(terminalBase + `${encodeURIComponent(id)}/result/activity/`, { method: 'POST', body: {}, signal }),
}

export type PrescriptionMedicine = components['schemas']['CustomerPrescriptionMedicine']
export type CustomerPrescription = components['schemas']['CustomerPrescriptionOutput']
export type PrescriptionList = components['schemas']['CustomerPrescriptionListOutput']
export type PickupPass = components['schemas']['PickupPassOutput']
export type PickupResult = components['schemas']['PickupResultOutput']
const prescriptions = '/api/v1/hub/prescriptions/'
export const hubPrescriptionApi = {
  list: (token: string, signal?: AbortSignal) => request<PrescriptionList>(prescriptions, { bearerToken: token, signal }),
  detail: (token: string, id: string, terminal?: string, signal?: AbortSignal) => request<CustomerPrescription>(prescriptions + encodeURIComponent(id) + '/' + (terminal ? '?terminal=' + encodeURIComponent(terminal) : ''), { bearerToken: token, signal }),
  claim: (token: string, id: string, signal?: AbortSignal) => request<CustomerPrescription>(prescriptions + encodeURIComponent(id) + '/claim/', { method:'POST', body:{}, bearerToken:token, signal }),
  checkout: (token: string, body: {terminal_serial:string;lines:{line_id:number;quantity:number}[];idempotency_key:string;language:'en'|'ar'}, signal?:AbortSignal) => request<CheckoutResult>(prescriptions + 'checkout/', {method:'POST', body, bearerToken:token, signal}),
  pickupPass: (token: string, orderId: string, signal?: AbortSignal) => request<PickupPass>(base + encodeURIComponent(orderId) + '/pickup-pass/', { method:'POST',body:{},bearerToken:token,signal }),
}
export const terminalPickupApi = {
  scan: (code:string, signal?:AbortSignal) => terminalRequest<PickupResult>(terminalBase+'pickup/scan/',{method:'POST',body:{code},signal}),
  confirm: (code:string, signal?:AbortSignal) => terminalRequest<PickupResult>(terminalBase+'pickup/confirm/',{method:'POST',body:{code},signal}),
  dismiss: (code:string, signal?:AbortSignal) => terminalRequest<PickupResult>(terminalBase+'pickup/dismiss/',{method:'POST',body:{code},signal}),
}

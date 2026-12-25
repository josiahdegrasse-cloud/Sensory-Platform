import type { Product } from '../data/survey-domain'
import { useAuth } from '../contexts/auth-context'
import { useActiveProducts, useUserResponses } from './hooks'
import { designOf, orderedTasks, type TaskPosition } from './serving-order'
import { isPanelistAssignedToProduct } from './assignments'

export function useServingPosition(product: Product | null): Partial<TaskPosition> & { loading?: boolean } {
  const { user } = useAuth()
  const enabled = Boolean(user?.role === 'panelist' && designOf(product) && !product?.isMultiSample)
  const products = useActiveProducts(enabled)
  const responses = useUserResponses(enabled ? user!.id : '')
  if (!product) return {}
  if (product.isMultiSample) return { blocked: 'Open this coded comparison from the tasting inbox.' }
  if (user?.role !== 'panelist') return {}
  if (product.status !== 'active' || !isPanelistAssignedToProduct(product, user.id)) {
    return { blocked: 'This task is no longer assigned or active.' }
  }
  if (!enabled) return {}
  if (products.isLoading || responses.isLoading) return { loading: true }
  const unavailable = {
    blocked: 'Unable to confirm your serving order. Refresh your task inbox before tasting.',
  }
  if (products.isError || responses.isError) return unavailable
  const assigned = (products.data ?? []).filter((p) => isPanelistAssignedToProduct(p, user.id))
  const completed = new Set((responses.data ?? []).map((r) => r.productId))
  return orderedTasks(assigned, user.id, completed).positions.get(product.id) ?? unavailable
}

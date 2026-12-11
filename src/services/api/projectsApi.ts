// Talks to our own API under /api (same origin; Vite proxies it in dev, see
// ADR 0005). The shapes mirror server/src/projects/dto.ts.

import { request } from './apiClient'

export { ApiError } from './apiClient'

export interface Project {
  id: string
  name: string
  /** ISO 8601. */
  createdAt: string
}

export async function listProjects(): Promise<Project[]> {
  return request<Project[]>('/api/projects')
}

export async function createProject(name: string): Promise<Project> {
  return request<Project>('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

/**
 * Deletes a Project and, through the database's cascades, everything in it.
 * Throws an ApiError with status 404 when the Project does not exist or
 * belongs to another User.
 */
export async function deleteProject(id: string): Promise<void> {
  await request<void>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

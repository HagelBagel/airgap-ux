import { createRouter, createWebHashHistory } from 'vue-router'
import { installAuthGuard } from './authGuard'

export const routes = [
  {
    path: '/sign-in',
    component: () => import('../views/SignInView.vue'),
  },
  {
    path: '/',
    component: () => import('../views/ProjectListView.vue'),
  },
  {
    path: '/projects/:id',
    component: () => import('../views/ResearchDashboard.vue'),
    props: true,
  },
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

installAuthGuard(router)

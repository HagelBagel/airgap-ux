import { createRouter, createWebHashHistory } from 'vue-router'
import { installAuthGuard, SIGN_IN_PATH } from './authGuard'

export const routes = [
  {
    path: SIGN_IN_PATH,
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

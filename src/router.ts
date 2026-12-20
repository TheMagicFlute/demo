import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('./views/HomePage.vue'),
    meta: { title: '主页' },
  },
  {
    path: '/snow',
    component: () => import('./snow/SnowfallPage.vue'),
    meta: { title: 'Snowfall Demo' },
  },
  {
    path: '/random',
    component: () => import('./views/RandomNumberPage.vue'),
    meta: { title: '随机数生成器' },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
]

export default createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
})

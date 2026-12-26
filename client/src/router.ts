import { createRouter, createWebHistory } from 'vue-router';

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'vote',
      component: () => import('./views/VoteView.vue'),
    },
    {
      path: '/host',
      name: 'host',
      component: () => import('./views/HostView.vue'),
    },
    {
      path: '/stage',
      name: 'stage',
      component: () => import('./views/StageView.vue'),
    },
    {
      path: '/results',
      name: 'results',
      component: () => import('./views/ResultsView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior() {
    return { top: 0 };
  },
});

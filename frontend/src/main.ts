import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { setUnauthorizedHandler } from './api/client';
import { useAuth } from './stores/auth';
import './styles/tokens.css';
import './styles/base.css';

const saved = localStorage.getItem('ypm.theme');
if (saved) document.documentElement.dataset.theme = saved;

const app = createApp(App).use(createPinia()).use(router);
setUnauthorizedHandler(() => useAuth().expire());
app.mount('#app');

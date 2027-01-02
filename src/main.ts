import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './app/router';
import { initTheme } from './shared/useTheme';
import './styles/index.css';

initTheme();

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');

import { boot } from './boot.js';
boot().then(() => import('../public/app.js'));

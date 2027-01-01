import React from 'react';
import { createRoot } from 'react-dom/client';
import './renderer/styles.css';
import './renderer/formal.css';
import './web/web.css';
import WebRoot from './web/WebRoot';
import PwaInstall from './web/PwaInstall';
import { initPwa } from './web/pwa';
import { installWebSuishi } from './web/webApp';

// 先挂 PWA（Service Worker / 安装提示监听）与浏览器版 window.suishi，再挂载桌面渲染层 App。
initPwa();
installWebSuishi();

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WebRoot />
    <PwaInstall />
  </React.StrictMode>
);

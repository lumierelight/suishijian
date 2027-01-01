import React from 'react';
import { createRoot } from 'react-dom/client';
import AppWidget from './AppWidget';
import './styles.css';
import './widget.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppWidget />
  </React.StrictMode>
);

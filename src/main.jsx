import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { startAuth } from './auth/auth';
import './lib/install';
import './index.css';

/* A shared product link is a real address, so that WhatsApp and search engines can read it. In here it is #/p/… */
const [, product] = window.location.pathname.match(/^\/p\/([\w-]+)\/?$/) || [];
if (product) window.history.replaceState(null, '', '/' + window.location.search + (window.location.hash || '#/p/' + product));

startAuth();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* not as transitions: a quick address change after logout could be merged away before RequireAuth sees it */}
    <HashRouter useTransitions={false}>
      <App />
    </HashRouter>
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { startAuth } from './auth/auth';
import './lib/install';
import './index.css';

startAuth();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* not as transitions: a quick address change after logout could be merged away before RequireAuth sees it */}
    <HashRouter useTransitions={false}>
      <App />
    </HashRouter>
  </StrictMode>,
);

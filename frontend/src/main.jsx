import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './queryClient.mjs';
import {Recovery,RuntimeNotice} from './components/Recovery';
import App from './App.jsx';
import './index.css';
import './components/erp/school-theme.css';

// Do not render login or portal forms in a non-secure production context.
// Browsers treat localhost as a secure context, preserving local preview.
const insecureProduction = import.meta.env.PROD && window.isSecureContext === false;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {insecureProduction ? (
      <main role="alert" style={{ padding: '2rem', fontFamily: 'sans-serif', maxWidth: '40rem', margin: 'auto' }}>
        <h1>Secure connection required</h1>
        <p>Open this website using its HTTPS address before signing in or entering information.</p>
      </main>
    ) : (
      <Recovery><RuntimeNotice/><QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider></Recovery>
    )}
  </React.StrictMode>
);

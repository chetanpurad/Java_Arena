import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ThemeProvider, useTheme } from './lib/theme';
import { ApiError } from './lib/api';
import { PointerField, WelcomeDoors } from './components/motion';
import { CrashBoundary, ServerWaiting } from './components/ServerWaiting';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
      // Don't retry client errors (403 / 404 / validation) - only transient failures.
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});

function ThemedToaster() {
  const { resolved } = useTheme();
  return <Toaster theme={resolved} position="bottom-right" richColors closeButton toastOptions={{ duration: 3500 }} />;
}

// Tells the loading screen in index.html that the site has started.
(window as any).__javaarenaStarted = true;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <CrashBoundary>
            <AuthProvider>
              <App />
            </AuthProvider>
          </CrashBoundary>
          <ServerWaiting />
        </BrowserRouter>
        <ThemedToaster />
        <WelcomeDoors />
        <PointerField />
      </ThemeProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);

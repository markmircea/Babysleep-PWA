import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import App from './App';
import { persister, registerSleepMutationDefaults } from './lib/offline';
import './index.css';

const DAY = 1000 * 60 * 60 * 24;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      networkMode: 'offlineFirst', // serve cache offline instead of erroring
      gcTime: DAY, // keep cached reads around for offline viewing
    },
    mutations: {
      networkMode: 'offlineFirst', // queue (pause) offline, auto-resume online
    },
  },
});

// Sleep mutation fns + optimistic handlers live on the client so persisted,
// paused mutations have a fn to run when they resume after a reload.
registerSleepMutationDefaults(queryClient);

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: DAY,
        dehydrateOptions: { shouldDehydrateMutation: () => true },
      }}
      onSuccess={() => {
        // Replay any mutations that were queued offline before the reload.
        queryClient.resumePausedMutations();
      }}
    >
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <App />
      </BrowserRouter>
    </PersistQueryClientProvider>
  </React.StrictMode>,
);

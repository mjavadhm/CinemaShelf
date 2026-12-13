import React, { useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppLayout } from './components/AppLayout';
import { SimilarFilmsPage } from './pages/SimilarFilmsPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { MatchCenter } from "./pages/MatchCenter";
import { MovieDetailsPage } from './pages/MovieDetailsPage';
import { PersonDetailsPage } from './pages/PersonDetailsPage';
import { WatchlistDownloadsPage } from './pages/WatchlistDownloadsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    // The local API remains reachable when the device has no Internet connection.
    mutations: { networkMode: 'always' },
    queries: {
      networkMode: 'always',
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <BrowserRouter>
          <Routes>
            <Route
              element={
                <AppLayout searchQuery={searchQuery} setSearchQuery={setSearchQuery} />
              }
            >
              <Route path="/" element={<HomePage />} />
              <Route path="/works/:id/similar" element={<SimilarFilmsPage />} />
              <Route path="/library" element={<LibraryPage searchQuery={searchQuery} clearSearch={() => setSearchQuery('')} />} />
              <Route path="/matching" element={<MatchCenter />} />
              <Route path="/works/:id" element={<MovieDetailsPage />} />
              <Route path="/people/:id" element={<PersonDetailsPage />} />
              <Route path="/watchlist" element={<WatchlistDownloadsPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ErrorBoundary>
    </QueryClientProvider>
  );
}

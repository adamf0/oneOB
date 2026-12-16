import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { LoadingState } from './components/States';
import { Docs } from './pages/Docs';
import { Login } from './pages/Login';
import { ProblemFinder } from './pages/ProblemFinder';
import { Projects } from './pages/Projects';
import { SessionPlayer } from './pages/SessionPlayer';
import { SessionsList } from './pages/SessionsList';
import { TeamUsers } from './pages/TeamUsers';

function RequireAuth({ children, fullBleed = false }: { children: ReactNode; fullBleed?: boolean }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="max-w-md mx-auto mt-20 px-4">
        <LoadingState label="Verifying console session..." />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return fullBleed ? <>{children}</> : <Layout>{children}</Layout>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="max-w-md mx-auto mt-20 px-4">
        <LoadingState label="Checking authentication..." />
      </div>
    );
  }
  if (user) {
    return <Navigate to="/problems" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnly>
                <Login />
              </PublicOnly>
            }
          />
          <Route
            path="/problems"
            element={
              <RequireAuth>
                <ProblemFinder />
              </RequireAuth>
            }
          />
          <Route
            path="/sessions"
            element={
              <RequireAuth>
                <SessionsList />
              </RequireAuth>
            }
          />
          <Route
            path="/sessions/:id"
            element={
              <RequireAuth fullBleed>
                <SessionPlayer />
              </RequireAuth>
            }
          />
          <Route
            path="/projects"
            element={
              <RequireAuth>
                <Projects />
              </RequireAuth>
            }
          />
          <Route
            path="/docs"
            element={
              <RequireAuth>
                <Docs />
              </RequireAuth>
            }
          />
          <Route
            path="/team"
            element={
              <RequireAuth>
                <TeamUsers />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/problems" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;

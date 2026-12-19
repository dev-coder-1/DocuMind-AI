
import React, { useState } from 'react';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import {
  BrainCircuit,
  Files,
  MessageSquare,
  LogOut,
  Menu,
  X,
  ShieldCheck,
} from 'lucide-react';

import Auth from './components/Auth.jsx';
import Workspace from './components/Workspace.jsx';

// Protect routes that require authentication
function Protected({ children }) {
  const token = localStorage.getItem('documind_token');

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

// Main application layout
function Shell({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  const logout = () => {
    localStorage.removeItem('documind_token');
    localStorage.removeItem('documind_user');

    navigate('/login', { replace: true });
  };

  const navItems = [
    {
      label: 'Workspace',
      path: '/',
      icon: MessageSquare,
    },
    {
      label: 'Documents',
      path: '/documents',
      icon: Files,
    },
  ];

  return (
    <div className="app-shell">
      {/* Sidebar */}
      <aside
        className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}
      >
        <div className="brand">
          <div className="brand-mark">
            <BrainCircuit size={22} />
          </div>

          <span>
            DocuMind
            <span className="brand-ai"> AI</span>
          </span>

          <button
            className="mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.path}
                className={`nav-item ${
                  location.pathname === item.path ? 'active' : ''
                }`}
                onClick={() => {
                  navigate(item.path);
                  setMobileOpen(false);
                }}
              >
                <Icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="secure-note">
            <ShieldCheck size={17} />

            <div>
              <b>Your workspace is private</b>
              <span>
                Documents are scoped to your account.
              </span>
            </div>
          </div>

          <button className="nav-item logout" onClick={logout}>
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <button
          className="mobile-backdrop"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        />
      )}

      {/* Main content */}
      <main className="main-area">
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>

          <div className="breadcrumb">
            Workspace
            <span>/</span>
            <b>
              {location.pathname === '/documents'
                ? 'Documents'
                : 'AI Assistant'}
            </b>
          </div>

          <div className="topbar-right">
            <span className="status-dot" />
            API workspace
          </div>
        </header>

        {children}
      </main>
    </div>
  );
}

// Application routes
export default function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={<Auth mode="login" />}
      />

      <Route
        path="/register"
        element={<Auth mode="register" />}
      />

      <Route
        path="/"
        element={
          <Protected>
            <Shell>
              <Workspace mode="chat" />
            </Shell>
          </Protected>
        }
      />

      <Route
        path="/documents"
        element={
          <Protected>
            <Shell>
              <Workspace mode="documents" />
            </Shell>
          </Protected>
        }
      />

      <Route
        path="*"
        element={<Navigate to="/" replace />}
      />
    </Routes>
  );
}

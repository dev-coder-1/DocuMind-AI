
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BrainCircuit,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
} from 'lucide-react';

import api, { getErrorMessage } from '../api';

export default function Auth({ mode }) {
  const isLogin = mode === 'login';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();

    setError('');
    setLoading(true);

    try {
      const { data } = await api.post(
        `/auth/${isLogin ? 'login' : 'register'}`,
        { email, password }
      );

      const payload = data.data || data;
      const token = payload.token || payload.accessToken;

      if (!token) {
        throw new Error(
          'Authentication succeeded but the API response did not include a token.'
        );
      }

      localStorage.setItem('documind_token', token);
      localStorage.setItem(
        'documind_user',
        JSON.stringify(payload.user || { email })
      );

      navigate('/');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-glow glow-one" />
      <div className="auth-glow glow-two" />

      <div className="auth-card">
        <div className="brand auth-brand">
          <div className="brand-mark">
            <BrainCircuit size={23} />
          </div>

          <span>
            DocuMind<span className="brand-ai"> AI</span>
          </span>
        </div>

        <div className="eyebrow">
          YOUR DOCUMENT INTELLIGENCE WORKSPACE
        </div>

        <h1>
          {isLogin ? 'Welcome back' : 'Create your workspace'}
        </h1>

        <p className="muted">
          {isLogin
            ? 'Sign in to ask questions across your documents.'
            : 'Create an account to upload and explore your documents.'}
        </p>

        <form onSubmit={submit} className="auth-form">
          <label>Email address</label>

          <div className="input-wrap">
            <Mail size={17} />

            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </div>

          <label>Password</label>

          <div className="input-wrap">
            <LockKeyhole size={17} />

            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              minLength={8}
              autoComplete={
                isLogin ? 'current-password' : 'new-password'
              }
            />

            <button
              type="button"
              className="icon-button"
              onClick={() => setShow((prev) => !prev)}
              aria-label={show ? 'Hide password' : 'Show password'}
            >
              {show ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {error && (
            <div className="error-box">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="primary-button full-button"
            disabled={loading}
          >
            {loading
              ? 'Please wait…'
              : isLogin
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        <div className="auth-switch">
          {isLogin
            ? "Don't have an account?"
            : 'Already have an account?'}

          {' '}

          <Link to={isLogin ? '/register' : '/login'}>
            {isLogin ? 'Create account' : 'Sign in'}
          </Link>
        </div>

        <div className="auth-foot">
          <LockKeyhole size={13} />
          Secure access to your private workspace
        </div>
      </div>
    </div>
  );
}

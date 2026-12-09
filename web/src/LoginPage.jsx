import { useState } from 'react';
import { api } from './api.js';

const DEMO_ACCOUNTS = [
  { email: 'priya@example.com', label: 'Priya (customer)' },
  { email: 'rahul@example.com', label: 'Rahul (customer)' },
  { email: 'staff@example.com', label: 'Staff' },
];

export default function LoginPage({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api('/login', { method: 'POST', body: { email, password } });
      onLogin(user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <h1>Store support</h1>
        <p className="muted">Log in to chat about your orders.</p>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        <div className="demo">
          <p className="muted">Demo accounts (password demo1234):</p>
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              className="chip"
              onClick={() => {
                setEmail(account.email);
                setPassword('demo1234');
              }}
            >
              {account.label}
            </button>
          ))}
        </div>
      </form>
    </main>
  );
}

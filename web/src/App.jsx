import { useEffect, useState } from 'react';
import { api } from './api.js';
import ChatPage from './ChatPage.jsx';
import LoginPage from './LoginPage.jsx';
import StaffPage from './StaffPage.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking, null = logged out

  useEffect(() => {
    api('/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null));
  }, []);

  if (user === undefined) return <p className="center muted">Loading…</p>;
  if (!user) return <LoginPage onLogin={setUser} />;

  const logOut = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  };
  const sessionEnded = () => setUser(null);

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Store support</span>
        <span className="who">
          {user.name}
          {user.role === 'staff' && <span className="badge">Staff</span>}
          <button type="button" className="link" onClick={logOut}>
            Log out
          </button>
        </span>
      </header>
      {user.role === 'staff' ? (
        <StaffPage onSessionEnd={sessionEnded} />
      ) : (
        <ChatPage user={user} onSessionEnd={sessionEnded} />
      )}
    </div>
  );
}

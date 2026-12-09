import { useEffect, useRef, useState } from 'react';
import { api, sendChatMessage } from './api.js';

// What to show while the AI uses a tool.
const TOOL_STATUS = {
  list_my_orders: 'Looking up your orders…',
  get_order: 'Checking your order…',
  list_my_refunds: 'Checking your refunds…',
  request_refund: 'Sending your refund request to our team…',
};

const SUGGESTIONS = ['Where is my order?', 'How do refunds work?', 'I got the wrong size. Can I get a refund?'];

export default function ChatPage({ user, onSessionEnd }) {
  // The open conversation is remembered for this browser tab, so a page reload keeps it.
  const storageKey = `conversation:${user.id}`;
  const [conversationId, setConversationId] = useState(() => sessionStorage.getItem(storageKey));
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const bottom = useRef(null);

  // Load the conversation after a page reload.
  useEffect(() => {
    if (!conversationId) return;
    api(`/chat/${conversationId}`)
      .then(({ conversation }) => setMessages(conversation.messages))
      .catch(() => startNewChat());
  }, []); // only when the page opens

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  function startNewChat() {
    sessionStorage.removeItem(storageKey);
    setConversationId(null);
    setMessages([]);
  }

  // Changes the AI's answer that is being written (always the last message).
  const updateAnswer = (change) =>
    setMessages((all) => [...all.slice(0, -1), { ...all.at(-1), ...change(all.at(-1)) }]);

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    setDraft('');
    setBusy(true);
    setMessages((all) => [
      ...all,
      { role: 'customer', text: message },
      { role: 'assistant', text: '', status: 'Thinking…' },
    ]);

    try {
      await sendChatMessage({ conversationId: conversationId ?? undefined, message }, (event) => {
        if (event.type === 'start') {
          setConversationId(event.conversationId);
          sessionStorage.setItem(storageKey, event.conversationId);
        } else if (event.type === 'text') {
          updateAnswer((answer) => ({ text: answer.text + event.text, status: null }));
        } else if (event.type === 'tool') {
          updateAnswer(() => ({ status: TOOL_STATUS[event.name] ?? 'Working on it…' }));
        } else if (event.type === 'refusal') {
          updateAnswer(() => ({ text: event.text, status: null }));
        } else if (event.type === 'error') {
          updateAnswer(() => ({ error: event.message, status: null }));
        }
      });
    } catch (err) {
      if (err.status === 401) return onSessionEnd();
      const newChat = err.code === 'conversation_full' || err.code === 'conversation_not_found';
      updateAnswer(() => ({ error: err.message, status: null, newChat }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="chat">
      <div className="chat-head">
        <h2>Chat with support</h2>
        {messages.length > 0 && (
          <button type="button" className="link" onClick={startNewChat} disabled={busy}>
            New chat
          </button>
        )}
      </div>

      <div className="messages" aria-live="polite">
        {messages.length === 0 && (
          <div className="empty">
            <p>
              Hi {user.name}! I can check your orders, explain our policies, and send refund requests to our team.
            </p>
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => send(s)} disabled={busy}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.text && <p className="text">{m.text}</p>}
            {m.status && <p className="status">{m.status}</p>}
            {m.error && (
              <p className="error">
                {m.error}{' '}
                {m.newChat && (
                  <button type="button" className="link" onClick={startNewChat}>
                    Start a new chat
                  </button>
                )}
              </p>
            )}
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder="Type your message…"
          rows={2}
          maxLength={2000}
          aria-label="Your message"
        />
        <button type="submit" className="primary" disabled={busy || !draft.trim()}>
          Send
        </button>
      </form>
      <p className="hint muted">A person on our team approves every refund. The assistant can make mistakes.</p>
    </main>
  );
}

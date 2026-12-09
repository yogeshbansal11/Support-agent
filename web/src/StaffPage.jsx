import { useCallback, useEffect, useState } from 'react';
import { api, dateTime, rupees } from './api.js';

const REFRESH_MS = 20_000;

export default function StaffPage({ onSessionEnd }) {
  const [refunds, setRefunds] = useState(null); // null = loading
  const [notes, setNotes] = useState({});
  const [deciding, setDeciding] = useState(null);
  const [message, setMessage] = useState(null); // { kind: 'ok' | 'error', text }

  const load = useCallback(async () => {
    try {
      setRefunds((await api('/staff/refunds')).refunds);
    } catch (err) {
      if (err.status === 401 || err.status === 403) return onSessionEnd();
      setMessage({ kind: 'error', text: err.message });
    }
  }, [onSessionEnd]);

  // New requests come in from the chat, so check again every 20 seconds.
  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function decide(refund, decision) {
    setDeciding(refund.id);
    setMessage(null);
    try {
      const note = notes[refund.id]?.trim();
      await api(`/staff/refunds/${refund.id}/${decision}`, { method: 'POST', body: note ? { note } : {} });
      const verb = decision === 'approve' ? 'Approved' : 'Rejected';
      setMessage({ kind: 'ok', text: `${verb} ${rupees(refund.amountPaise)} on order ${refund.orderNumber}.` });
    } catch (err) {
      if (err.status === 401) return onSessionEnd();
      setMessage({ kind: 'error', text: err.message });
    } finally {
      setDeciding(null);
      load();
    }
  }

  return (
    <main className="staff">
      <div className="chat-head">
        <h2>Refunds waiting for a decision</h2>
        <button type="button" className="link" onClick={load}>
          Refresh
        </button>
      </div>
      {message && <p className={message.kind === 'ok' ? 'notice' : 'error'}>{message.text}</p>}

      {refunds === null && <p className="muted">Loading…</p>}
      {refunds?.length === 0 && (
        <p className="empty muted">No refunds are waiting. New requests from the chat appear here.</p>
      )}

      {refunds?.map((refund) => (
        <article key={refund.id} className="card refund">
          <div className="refund-top">
            <div>
              <strong>Order {refund.orderNumber}</strong>
              <span className="muted"> · {refund.customerName ?? 'Deleted account'}</span>
            </div>
            <div className="amount">{rupees(refund.amountPaise)}</div>
          </div>
          <p className="muted small">
            Order total {rupees(refund.orderTotalPaise)}, already refunded {rupees(refund.orderRefundedPaise)}. Asked{' '}
            {dateTime(refund.requestedAt)}.
          </p>
          <blockquote>{refund.reason}</blockquote>
          <label className="small">
            Note to the customer (optional)
            <textarea
              rows={2}
              maxLength={500}
              value={notes[refund.id] ?? ''}
              onChange={(e) => setNotes({ ...notes, [refund.id]: e.target.value })}
              placeholder="For example: Approved, sorry about the wrong size."
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={deciding !== null}
              onClick={() => decide(refund, 'approve')}
            >
              Approve
            </button>
            <button type="button" disabled={deciding !== null} onClick={() => decide(refund, 'reject')}>
              Reject
            </button>
          </div>
        </article>
      ))}
    </main>
  );
}

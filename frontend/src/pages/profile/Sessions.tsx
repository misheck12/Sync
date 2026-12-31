import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import api from '../../utils/api';

interface Session {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
  revokedAt: string | null;
  signInIp: string | null;
  latestIp: string | null;
  signInLocation: string | null;
  latestLocation: string | null;
  userAgent: string | null;
  impersonatedBy: string | null;
  isCurrent: boolean;
  isActive: boolean;
}

interface SessionUser { id: string; fullName: string; email: string }

const failureMessage = (error: unknown) => axios.isAxiosError(error)
  ? error.response?.data?.error || error.message
  : 'Unable to complete the request';

function browserLabel(agent: string | null) {
  if (!agent) return 'Browser details unavailable';
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox'
    : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Unknown browser';
  const os = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS'
    : /Windows/.test(agent) ? 'Windows' : /Macintosh/.test(agent) ? 'macOS'
      : /Linux/.test(agent) ? 'Linux' : 'Unknown OS';
  return `${browser} · ${os}`;
}

export default function Sessions() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const admin = user?.role === 'SUPER_ADMIN' && !user.impersonatedBy;
  const base = target ? `/auth/users/${encodeURIComponent(target)}/sessions` : '/auth/sessions';

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get<Session[]>(base, { signal });
      setSessions(response.data);
    } catch (error) {
      if (!axios.isCancel(error)) setError(failureMessage(error));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    api.get<SessionUser[]>('/auth/session-users', { signal: controller.signal })
      .then(response => setUsers(response.data))
      .catch(error => { if (!axios.isCancel(error)) setError(failureMessage(error)); });
    return () => controller.abort();
  }, [admin]);

  const revoke = async (id: string) => {
    if (!window.confirm(id === 'others'
      ? 'Sign out all other sessions for this user?'
      : 'Sign out this session?')) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`${base}/${encodeURIComponent(id)}`);
      if (sessions.some(session => session.id === id && session.isCurrent)) {
        window.dispatchEvent(new CustomEvent('app:auth-invalid'));
      } else {
        await load();
      }
    } catch (error) {
      setError(failureMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-6 p-6 bg-white dark:bg-slate-800 rounded-2xl border border-gray-100 dark:border-slate-700 text-gray-900 dark:text-white">
      <h2 className="text-lg font-semibold">Signed-in sessions</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">
        IP-based locations are approximate, not GPS. VPNs and shared networks may hide the real location.
        Browser details are client-reported. History is retained for 180 days after expiry.
      </p>
      {admin && (
        <label className="block mt-4">
          Manage sessions for
          <select value={target} onChange={event => setTarget(event.target.value)}
            className="block w-full mt-1 p-2 rounded border dark:bg-slate-700 dark:border-slate-600">
            <option value="">My account</option>
            {users.filter(item => item.id !== user?.id).map(item => (
              <option key={item.id} value={item.id}>{item.fullName} ({item.email})</option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-3 my-4">
        <button disabled={busy || loading} onClick={() => void load()} className="text-blue-600 dark:text-blue-400 disabled:opacity-50">Refresh</button>
        <button disabled={busy || loading || !sessions.some(session => session.isActive && !session.isCurrent)}
          onClick={() => void revoke('others')} className="text-red-600 dark:text-red-400 disabled:opacity-50">
          Sign out all other sessions
        </button>
        <label className="text-sm flex gap-2 items-center">
          <input type="checkbox" checked={history} onChange={event => setHistory(event.target.checked)} />
          Include expired and signed-out sessions
        </label>
      </div>
      {error && <p role="alert" className="text-red-600 dark:text-red-400">{error}</p>}
      {loading ? <p role="status">Loading sessions...</p> : (
        <ul className="space-y-4">
          {sessions.filter(session => history || session.isActive).map(session => (
            <li key={session.id} className="p-4 rounded-xl border dark:border-slate-600 text-sm space-y-2">
              <p className="font-semibold">
                {session.isCurrent ? 'This session' : 'Browser session'}
                {' · '}{session.isActive ? 'Active' : session.revokedAt ? 'Signed out'
                  : new Date(session.expiresAt) <= new Date() ? 'Expired' : 'Invalidated'}
                {session.impersonatedBy && ' · Platform support access'}
              </p>
              <p>{browserLabel(session.userAgent)}</p>
              <details>
                <summary className="cursor-pointer">Reported browser details</summary>
                <p className="break-all">{session.userAgent || 'Unavailable'}</p>
              </details>
              <p>Sign-in location: {session.signInLocation ? `${session.signInLocation} (approximate)` : 'Location unavailable'}</p>
              <p>Sign-in IP: {session.signInIp || 'Unavailable'}</p>
              <p>Latest location: {session.latestLocation ? `${session.latestLocation} (approximate)` : 'Location unavailable'}</p>
              <p>Latest IP: {session.latestIp || 'Unavailable'}</p>
              <p>Signed in: {new Date(session.createdAt).toLocaleString()}</p>
              <p>Last activity: {new Date(session.lastActiveAt).toLocaleString()}</p>
              <p>Expires: {new Date(session.expiresAt).toLocaleString()}</p>
              {session.isActive && (
                <button disabled={busy} onClick={() => void revoke(session.id)}
                  className="text-red-600 dark:text-red-400 disabled:opacity-50">Sign out session</button>
              )}
            </li>
          ))}
          {!sessions.some(session => history || session.isActive) && <li>No sessions to display.</li>}
        </ul>
      )}
      {!loading && sessions.length === 200 && <p className="mt-3 text-sm">Showing the 200 most recent sessions.</p>}
    </section>
  );
}

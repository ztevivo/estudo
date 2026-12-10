'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  UserNotification,
} from '@/lib/supabase/notifications';

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  async function load() {
    const data = await getMyNotifications();
    setNotifications(data);
    setLoaded(true);
  }

  useEffect(() => {
    load();
    // Confere de novo periodicamente, sem precisar recarregar a página.
    const interval = setInterval(load, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const handleToggle = () => {
    setOpen((v) => !v);
    if (!loaded) load();
  };

  const handleClickNotification = async (n: UserNotification) => {
    if (!n.read) {
      await markNotificationRead(n.id);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    }
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleToggle}
        aria-label="Notificações"
        className="relative w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors"
      >
        <span className="material-symbols-outlined">notifications</span>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-error text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-12 z-50 w-80 max-w-[90vw] rounded-xl bg-surface-container-lowest shadow-lg border border-outline-variant/30 max-h-[70vh] overflow-y-auto"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-outline-variant/20">
            <span className="font-body-lg text-body-lg font-bold text-on-surface">Notificações</span>
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="text-label-sm font-label-sm text-primary hover:underline">
                Marcar tudo como lido
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-body-md text-outline text-center py-8 px-4">Nenhuma notificação por aqui ainda.</p>
          ) : (
            <div className="divide-y divide-outline-variant/10">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClickNotification(n)}
                  className={`w-full text-left px-4 py-3 hover:bg-surface-container transition-colors flex gap-3 ${
                    !n.read ? 'bg-primary-container/10' : ''
                  }`}
                >
                  <span
                    className={`mt-1 w-2 h-2 rounded-full shrink-0 ${!n.read ? 'bg-primary' : 'bg-transparent'}`}
                  />
                  <div className="min-w-0">
                    <p className="font-body-md text-body-md font-bold text-on-surface truncate">{n.title}</p>
                    {n.body && <p className="text-label-sm text-on-surface-variant line-clamp-2 mt-0.5">{n.body}</p>}
                    <p className="text-[11px] text-outline mt-1">
                      {new Date(n.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

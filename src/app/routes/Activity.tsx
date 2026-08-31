/*
 * Notifications / Activity (Design Spec §10.8).
 * Unified feed with category filters, grouped low-value rows, subtle read state,
 * and deep links that open the exact post/profile context.
 */

import { useEffect, useMemo, useState } from 'react';
import { getNotifications, markNotificationRead, markNotificationsRead, unreadCount } from '../../api/client';
import type { AuraNotification, NotificationKind } from '../../api/types';
import { track } from '../../analytics/analytics';
import { navigate } from '../router';
import { useAsync } from '../../lib/hooks';
import { session } from '../../state/session';
import { Button, Chip, Skeleton } from '../../components/foundation';
import { EmptyState, ErrorState } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { NotificationItem } from '../../components/social';

type Filter = 'all' | NotificationKind;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'aura', label: 'Aura' },
  { id: 'mention', label: 'Mentions' },
  { id: 'follow', label: 'Follows' },
  { id: 'system', label: 'System' },
];

export default function Activity() {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<AuraNotification[]>([]);
  const req = useAsync(getNotifications, []);

  useEffect(() => {
    if (req.data) {
      setItems(req.data);
      session.set({ unread: unreadCount(req.data) });
    }
  }, [req.data]);

  const filtered = useMemo(
    () => (filter === 'all' ? items : items.filter((n) => n.kind === filter)),
    [items, filter],
  );

  const unread = items.filter((n) => !n.read).length;

  const open = (item: AuraNotification) => {
    track('notification_viewed', { kind: item.kind, id: item.id });
    void markNotificationRead(item.id);
    setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    session.set({ unread: Math.max(0, unread - (item.read ? 0 : 1)) });
    navigate(item.href.replace('#', ''));
  };

  const readAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    session.set({ unread: 0 });
    await markNotificationsRead();
  };

  return (
    <>
      <TopAppBar
        title={<span className="t-h3">Activity</span>}
        actions={
          unread > 0 ? (
            <Button variant="text" size="sm" onClick={readAll}>
              Mark all read
            </Button>
          ) : undefined
        }
      >
        <div className="chip-row chip-row-scroll">
          {FILTERS.map((f) => (
            <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </Chip>
          ))}
        </div>
      </TopAppBar>

      <div className="activity">
        {req.status === 'loading' && (
          <ul className="notification-list" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="notification">
                <Skeleton w={40} h={40} radius="50%" />
                <div className="skeleton-lines" style={{ flex: 1 }}>
                  <Skeleton h={12} />
                  <Skeleton h={10} w="40%" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {req.status === 'error' && <ErrorState message={req.error ?? ''} onRetry={req.reload} />}

        {req.status === 'loaded' && filtered.length === 0 && (
          <EmptyState
            icon="bell"
            title={filter === 'all' ? 'Nothing here yet' : 'Nothing in this category'}
            body={
              filter === 'all'
                ? "When someone appreciates your contribution or replies to you, it shows up here."
                : 'Try another category, or head back to the feed.'
            }
            action={{ label: 'Back to feed', run: () => navigate('/home') }}
          />
        )}

        {filtered.length > 0 && (
          <ul className="notification-list">
            {filtered.map((n) => (
              <NotificationItem key={n.id} item={n} onOpen={open} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

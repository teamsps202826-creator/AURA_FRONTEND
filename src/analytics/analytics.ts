/*
 * Event taxonomy from Design Spec §21. In the prototype these go to a ring buffer
 * that the dev drawer renders, so instrumentation is reviewable without a backend.
 */

export type AuraEvent =
  | 'feed_impression'
  | 'feed_surface_changed'
  | 'post_opened'
  | 'comments_opened'
  | 'comment_created'
  | 'reply_created'
  | 'aura_picker_opened'
  | 'aura_selected'
  | 'aura_awarded'
  | 'notification_viewed'
  | 'search_submitted'
  | 'feed_click'
  | 'discovery_click'
  | 'profile_viewed'
  | 'follow_created'
  | 'report_created'
  | 'moderation_action'
  | 'post_created';

export interface LoggedEvent {
  event: AuraEvent;
  props: Record<string, unknown>;
  at: number;
}

const buffer: LoggedEvent[] = [];
const listeners = new Set<() => void>();
const LIMIT = 60;

export function track(event: AuraEvent, props: Record<string, unknown> = {}) {
  buffer.unshift({ event, props, at: Date.now() });
  if (buffer.length > LIMIT) buffer.length = LIMIT;
  listeners.forEach((l) => l());
}

export const getEvents = () => buffer;
export const subscribeEvents = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

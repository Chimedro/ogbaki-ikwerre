export const UNREAD_SYNC_EVENT = "ogbaki:unread-sync";

export function notifyUnreadSync(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(UNREAD_SYNC_EVENT));
  }
}

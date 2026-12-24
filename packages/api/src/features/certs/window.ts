export const UPCOMING_WINDOW_DAYS = 7;
export const UPCOMING_LIMIT = 5;

export function upcomingWindow(now = new Date(), windowDays = UPCOMING_WINDOW_DAYS) {
  return { from: now, to: new Date(now.getTime() + windowDays * 86_400_000) };
}

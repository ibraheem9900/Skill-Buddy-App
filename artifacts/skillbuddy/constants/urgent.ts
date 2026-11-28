/**
 * constants/urgent.ts — THE urgent rule, in one place.
 *
 * An URGENT job means the client wants the work done within about 12 hours.
 * The booking UI therefore offers only slots that START inside the next
 * URGENT_WINDOW_HOURS hours (Europe/Tallinn). Changing the product rule means
 * editing this number only; the eligibility maths lives in lib/urgentWindow.ts.
 */
export const URGENT_WINDOW_HOURS = 12;

/** The minutes equivalent, derived — never write 720 anywhere else. */
export const URGENT_WINDOW_MINUTES = URGENT_WINDOW_HOURS * 60;

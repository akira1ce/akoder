export const FOLLOW_LEAVE_PX = 32
export const FOLLOW_RETURN_PX = 8

/** Hysteresis keeps the follow state from flapping when the viewport sits near the bottom. */
export function nextFollowState(following: boolean, gap: number) {
  return gap <= (following ? FOLLOW_LEAVE_PX : FOLLOW_RETURN_PX)
}

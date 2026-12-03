// Assistance never submits a form, selects a candidate, or authorizes a vote.
export const VOTER_ROUTES = ['Landing','Login','Register','Dashboard','Candidates','ReviewVote','Results','FaceEnrollment'];
export const isVoterRoute = name => VOTER_ROUTES.includes(name);
export function maySpeak({route,mode,screenReader}) { return isVoterRoute(route) && mode !== 'reader' && !screenReader; }
export function parseAssistancePreferences(raw) {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { mode: ['voice','reader','off'].includes(value?.mode) ? value.mode : 'off', haptics: value?.haptics === true };
  } catch { return {mode:'off',haptics:false}; }
}
export function adjacentTarget(entries, currentId, direction) {
  const controls = entries.filter(([,item]) => item.kind !== 'text' && !item.disabled && !item.skipNavigation);
  if (!controls.length) return null;
  const index = controls.findIndex(([id]) => id === currentId);
  if (index === -1) return direction < 0 ? controls[controls.length-1] : controls[0];
  return controls[index + (direction < 0 ? -1 : 1)] || null;
}
export function isPrivateRegion(region) { return /^selected(?:-|$)/.test(String(region)); }
export function feedbackPattern(kind, platform) {
  const pulse = kind === 'error' ? [70,60,70] : [35];
  return platform === 'web' ? pulse : [0,...pulse];
}
export function speechRange(progress) {
  return {start: progress?.start ?? progress?.activeStart, end: progress?.end ?? progress?.activeEnd};
}

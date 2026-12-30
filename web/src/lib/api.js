const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

export const api = {
  // Auth
  me: () => request('/auth/me'),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  resetPassword: (body) => request('/auth/reset-password', { method: 'POST', body }),
  changePassword: (body) => request('/auth/change-password', { method: 'POST', body }),
  demo: () => request('/auth/demo', { method: 'POST' }),
  logout: () => request('/auth/logout', { method: 'POST' }),

  // Profiles
  listProfiles: () => request('/profiles'),
  createProfile: (body) => request('/profiles', { method: 'POST', body }),
  getProfile: (id) => request(`/profiles/${id}`),
  updateProfile: (id, body) => request(`/profiles/${id}`, { method: 'PATCH', body }),
  deleteProfile: (id) => request(`/profiles/${id}`, { method: 'DELETE' }),
  uploadProfilePhoto: (id, body) => request(`/profiles/${id}/photo`, { method: 'POST', body }),
  deleteProfilePhoto: (id) => request(`/profiles/${id}/photo`, { method: 'DELETE' }),
  addMemory: (id, note) => request(`/profiles/${id}/memory`, { method: 'POST', body: { note } }),
  deleteMemory: (id, memId) => request(`/profiles/${id}/memory/${memId}`, { method: 'DELETE' }),
  resetLearned: (id) => request(`/profiles/${id}/memory/reset`, { method: 'POST' }),

  // Wardrobe
  listGarments: (id, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/profiles/${id}/garments${suffix}`);
  },
  createGarment: (id, body) => request(`/profiles/${id}/garments`, { method: 'POST', body }),
  analyzeGarmentPhoto: (id, payload) => request(`/profiles/${id}/garments/analyze-photo`, { method: 'POST', body: payload }),
  importGarmentUrl: (id, url) => request(`/profiles/${id}/garments/from-url`, { method: 'POST', body: { url } }),
  updateGarment: (id, gid, body) => request(`/profiles/${id}/garments/${gid}`, { method: 'PATCH', body }),
  deleteGarment: (id, gid) => request(`/profiles/${id}/garments/${gid}`, { method: 'DELETE' }),

  // Today / Tomorrow / Outfits
  getToday: (id) => request(`/profiles/${id}/today`),
  regenerateToday: (id) => request(`/profiles/${id}/today/regenerate`, { method: 'POST' }),
  getTomorrow: (id) => request(`/profiles/${id}/tomorrow`),
  shuffleTomorrow: (id) => request(`/profiles/${id}/tomorrow/shuffle`, { method: 'POST' }),
  saveTomorrow: (id, body = {}) => request(`/profiles/${id}/tomorrow/save`, { method: 'POST', body }),
  togglePin: (id, garmentId) => request(`/profiles/${id}/today/pin`, { method: 'POST', body: { garmentId } }),
  setOccasions: (id, occasions) => request(`/profiles/${id}/today/occasions`, { method: 'POST', body: { occasions } }),
  wearToday: (id, body = {}) => request(`/profiles/${id}/today/wear`, { method: 'POST', body }),
  undoToday: (id) => request(`/profiles/${id}/today/undo`, { method: 'POST' }),
  sendFeedback: (id, body) => request(`/profiles/${id}/outfits/feedback`, { method: 'POST', body }),
  createTryOn: (id, garmentIds) => request(`/profiles/${id}/tryon`, { method: 'POST', body: { garmentIds } }),
  getHistory: (id) => request(`/profiles/${id}/history`),

  // Stylist
  getMessages: (id) => request(`/profiles/${id}/stylist`),
  sendMessage: (id, message) => request(`/profiles/${id}/stylist`, { method: 'POST', body: { message } }),
  clearMessages: (id) => request(`/profiles/${id}/stylist`, { method: 'DELETE' }),

  // Integrations
  getWeather: (id) => request(`/profiles/${id}/weather`),
  listAi: (id) => request(`/profiles/${id}/ai`),
  connectAi: (id, body) => request(`/profiles/${id}/ai`, { method: 'POST', body }),
  testAi: (id, provider) => request(`/profiles/${id}/ai/${provider}/test`, { method: 'POST' }),
  disconnectAi: (id, provider) => request(`/profiles/${id}/ai/${provider}`, { method: 'DELETE' }),
  connectCalendar: (id, url) => request(`/profiles/${id}/calendar`, { method: 'POST', body: { url } }),
  syncCalendar: (id) => request(`/profiles/${id}/calendar/sync`, { method: 'POST' }),
  disconnectCalendar: (id) => request(`/profiles/${id}/calendar`, { method: 'DELETE' }),
  getCalendarPlan: (id, start, days = 7) =>
    request(`/profiles/${id}/calendar/plan?start=${encodeURIComponent(start)}&days=${encodeURIComponent(days)}`),
  autoFillCalendarPlan: (id, body = {}) =>
    request(`/profiles/${id}/calendar/plan/auto-fill`, { method: 'POST', body }),
  shuffleCalendarDay: (id, date) =>
    request(`/profiles/${id}/calendar/plan/${encodeURIComponent(date)}/shuffle`, { method: 'POST' }),
  saveCalendarDay: (id, date, locked = true) =>
    request(`/profiles/${id}/calendar/plan/${encodeURIComponent(date)}/save`, { method: 'POST', body: { locked } }),

  // Desktop <-> Phone Capture Companion
  createCaptureSession: (profileId) => request('/capture-sessions', { method: 'POST', body: { profileId } }),
  closeCaptureSession: (sessionId) => request(`/capture-sessions/${sessionId}`, { method: 'DELETE' }),
  getCaptureStatus: (token) => request(`/capture/${encodeURIComponent(token)}/status`),
  analyzeCapturePhoto: (token, imageDataUrl) =>
    request(`/capture/${encodeURIComponent(token)}/analyze`, { method: 'POST', body: { imageDataUrl } }),
  uploadCapturePhoto: (token, payload) =>
    request(`/capture/${encodeURIComponent(token)}/upload`, { method: 'POST', body: payload }),
  disconnectCapturePhone: (token) =>
    request(`/capture/${encodeURIComponent(token)}/close`, { method: 'POST' }),
};

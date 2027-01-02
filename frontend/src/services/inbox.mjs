export function validId(id) {
  return typeof id==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}
export function inboxTarget(path) {
  const match=/^\/student\/notifications\/([a-zA-Z0-9_-]{1,64})$/.exec(path);
  return match ? match[1] : null;
}
export function inboxLogin(location) {
  const id=inboxTarget(location.pathname+location.search+location.hash);
  return id?'/login?notice='+id:'/login';
}
export function studentHome(search) {
  const id=/^\?notice=([a-zA-Z0-9_-]{1,64})$/.exec(search)?.[1];
  return id?'/student/notifications/'+id:'/student';
}
export function validNotice(row) {
  return validId(row?.id) && typeof row.title==='string' && typeof row.message==='string' &&
    (!row.expiresAt || Date.parse(row.expiresAt)>Date.now());
}

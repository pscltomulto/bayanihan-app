// Only a task page may be returned to, so a crafted link cannot send anyone off the app.
export function returnTo(search: URLSearchParams) {
  const value = search.get('return');
  return value && /^\/tasks\/[0-9a-z]{26}$/i.test(value) ? value : null;
}

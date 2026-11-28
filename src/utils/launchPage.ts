const PAGE_PARAM = 'page'
const MY_APPOINTMENTS = 'my-appointments'

export function resolveLaunchRoute(search: string): string | null {
  const page = new URLSearchParams(search).get(PAGE_PARAM)
  return page === MY_APPOINTMENTS ? '/my-appointments' : null
}

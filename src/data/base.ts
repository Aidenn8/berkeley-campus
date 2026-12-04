/**
 * Where the world packs load from: `data/` next to the page, or `?data=/some/folder/` in dev builds (a bake made
 * with BAKE_OUT=<dir>, served by the dev server), so a data change can be looked at without replacing the shipped packs.
 */
export function dataBase(fallback: string, page: string = location.href, dev: boolean = import.meta.env.DEV): string {
  const want = dev ? new URL(page).searchParams.get('data') : null;
  const url = new URL(want ?? fallback, page);
  if (url.origin !== new URL(page).origin) return new URL(fallback, page).href;
  return url.href.endsWith('/') ? url.href : `${url.href}/`;
}

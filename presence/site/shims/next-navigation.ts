// Static page stand-in for next/navigation. The static site never routes between pages.
const go = (url: string) => {
  const hash = url.includes("#") ? url.slice(url.indexOf("#")) : "#studio";
  location.hash = decodeURIComponent(hash);
};
export function useRouter() {
  return { push: go, replace: go, refresh() {}, back() {}, forward() {}, prefetch() {} };
}
export function useSearchParams() {
  return new URLSearchParams(typeof location === "undefined" ? "" : location.search);
}
export function usePathname() {
  return "/";
}

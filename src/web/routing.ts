import { useEffect, useState, type FormEvent } from "react";

export const staticBuild = import.meta.env.MODE === "static";

export function route() {
  if (!staticBuild) return location;
  const hash = location.hash.slice(1);
  return new URL(/^(\/[^/]|\/$)/.test(hash) ? hash : "/", location.origin);
}

export function link(path: string) {
  return staticBuild ? "#" + path : path;
}

export function replaceRoute(path: string) {
  history.replaceState(null, "", link(path));
}

export function filterRoute(event: FormEvent<HTMLFormElement>) {
  if (!staticBuild) return;
  event.preventDefault();
  const search = new URLSearchParams();
  for (const [key, value] of new FormData(event.currentTarget)) {
    if (typeof value === "string" && value) search.set(key, value);
  }
  location.hash = "/tasks?" + search;
}

export function useRoute() {
  const [current, setCurrent] = useState(route);
  useEffect(() => {
    if (!staticBuild) return;
    const update = () => setCurrent(route());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return current;
}

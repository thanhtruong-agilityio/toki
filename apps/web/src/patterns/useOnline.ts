import { useSyncExternalStore } from "react";
import { isOnline } from "./online";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

// `isOnline()`, read again when the window says the connection changed.
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline);
}

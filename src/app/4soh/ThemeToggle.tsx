"use client";

import { Moon, Sun } from "lucide-react";
import { useLayoutEffect } from "react";
import { THEME_STORAGE_KEY, applyTheme, clearTheme, readTheme, type SohTheme } from "./theme";

export function ThemeSync() {
  useLayoutEffect(() => {
    applyTheme(readTheme());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      try {
        if (localStorage.getItem(THEME_STORAGE_KEY)) return;
      } catch {
        return;
      }
      applyTheme(readTheme());
    };
    media.addEventListener("change", onChange);
    return () => {
      media.removeEventListener("change", onChange);
      clearTheme();
    };
  }, []);
  return null;
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const next: SohTheme = readTheme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* private mode: the choice still applies for this view */
    }
    applyTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark"
      title="Switch color theme"
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 soh-dark:border-slate-600 soh-dark:bg-slate-900 soh-dark:text-amber-200 ${className}`}
    >
      <Sun className="hidden h-4 w-4 [[data-theme=dark]_&]:block" aria-hidden="true" />
      <Moon className="h-4 w-4 [[data-theme=dark]_&]:hidden" aria-hidden="true" />
    </button>
  );
}

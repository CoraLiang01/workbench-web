import { Check, Palette } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { staticBuild } from "./routing";

const themes = {
  mint: "青竹绿",
  cream: "奶油黄",
  peach: "海棠粉",
  sky: "雾蓝",
} as const;

type Theme = keyof typeof themes;

const preferenceKey =
  "workbench-theme:" +
  (staticBuild
    ? location.pathname.replace(/(?:index\.html)?\/?$/, "/")
    : "private");

function preferredTheme(): Theme {
  try {
    const stored = localStorage.getItem(preferenceKey);
    if (stored && Object.hasOwn(themes, stored)) return stored as Theme;
  } catch {
    // Keep the picker usable in browsers with storage disabled.
  }
  return "sky";
}

export function ThemeMenu() {
  const [theme, setTheme] = useState(preferredTheme);
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    function closeOutside(event: Event) {
      if (
        details.current?.open &&
        event.target instanceof Node &&
        !details.current.contains(event.target)
      ) {
        details.current.open = false;
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);

  function close(restoreFocus = false) {
    if (details.current) details.current.open = false;
    if (restoreFocus) summary.current?.focus();
  }

  function choose(value: Theme) {
    setTheme(value);
    try {
      localStorage.setItem(preferenceKey, value);
    } catch {
      // The chosen palette still applies for this visit.
    }
    close(true);
  }

  return (
    <details
      className="theme-picker"
      ref={details}
      onKeyDown={(event) => {
        if (event.key === "Escape" && details.current?.open) {
          event.stopPropagation();
          close(true);
        }
      }}
    >
      <summary ref={summary} title={`当前配色：${themes[theme]}`}>
        <Palette className="ui-icon" aria-hidden="true" />
        配色
      </summary>
      <div className="theme-options" role="group" aria-label="工作台配色">
        {(Object.keys(themes) as Theme[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === theme}
            onClick={() => choose(value)}
          >
            <span
              className="theme-swatch"
              data-color={value}
              aria-hidden="true"
            />
            {themes[value]}
            {value === theme && (
              <Check className="ui-icon theme-check" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
    </details>
  );
}

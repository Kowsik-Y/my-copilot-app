"use client";

import { useEffect } from "react";
import { CopilotKitProvider } from "@copilotkit/react-core/v2";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = (isDark: boolean) => {
      document.documentElement.classList.toggle("dark", isDark);
    };

    syncTheme(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => syncTheme(event.matches);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  return (
    <CopilotKitProvider
      runtimeUrl="/api/copilotkit"
      agentId="default"
      useSingleEndpoint={false}
    >
      {children}
    </CopilotKitProvider>
  );
}

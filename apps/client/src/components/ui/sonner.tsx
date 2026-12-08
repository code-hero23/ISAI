"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "light" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-right"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-white group-[.toaster]:text-neutral-900 group-[.toaster]:border group-[.toaster]:border-orange-200 group-[.toaster]:rounded-md group-[.toaster]:shadow-md group-[.toaster]:p-3 group-[.toaster]:text-sm",
          description: "group-[.toast]:text-neutral-500 group-[.toast]:text-xs",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground group-[.toast]:px-3 group-[.toast]:py-1 group-[.toast]:rounded-md group-[.toast]:text-xs group-[.toast]:font-medium hover:group-[.toast]:bg-primary/90",
          cancelButton:
            "group-[.toast]:bg-neutral-100 group-[.toast]:text-neutral-700 group-[.toast]:px-3 group-[.toast]:py-1 group-[.toast]:rounded-md group-[.toast]:text-xs group-[.toast]:font-medium hover:group-[.toast]:bg-neutral-200",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };

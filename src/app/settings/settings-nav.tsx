import Link from "next/link";

export function SettingsNav({ active }: { active: "profile" | "packages" | "dnc" | "email" }) {
  const items = [
    { key: "profile", href: "/settings", label: "Sender profile" },
    { key: "packages", href: "/settings/packages", label: "Packages & prices" },
    { key: "email", href: "/settings/email", label: "Email" },
    { key: "dnc", href: "/settings/dnc", label: "Do-not-contact list" },
  ] as const;
  return (
    <nav className="flex flex-wrap gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          className={`rounded-lg px-3 py-1.5 font-medium ${active === i.key ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

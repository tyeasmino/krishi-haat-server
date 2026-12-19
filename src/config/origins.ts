const defaults = ["http://localhost:3000", "http://127.0.0.1:3000"];

function splitOrigins(value: string | undefined) {
  return (value ?? "")
    .split(/[,\s]+/)
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function getAllowedOrigins() {
  const configured = [
    ...splitOrigins(process.env.WEB_ORIGIN),
    ...splitOrigins(process.env.TRUSTED_ORIGINS),
  ];

  return [...new Set([...defaults, ...configured])];
}

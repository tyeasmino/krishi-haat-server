const defaults = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "https://krishi-haat-rose.vercel.app",
];

function splitOrigins(value: string | undefined) {
  return (value ?? "")
    .split(/[,\s]+/)
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function getAllowedOrigins() {
  const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "";
  const configured = [
    ...splitOrigins(process.env.WEB_ORIGIN),
    ...splitOrigins(process.env.TRUSTED_ORIGINS),
    vercelOrigin,
  ];

  return [...new Set([...defaults, ...configured].filter(Boolean))];
}

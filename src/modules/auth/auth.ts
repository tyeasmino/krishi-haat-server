import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { APIError } from "better-auth/api";
import { client, db } from "../../config/db.ts";
import { getAllowedOrigins } from "../../config/origins.ts";

const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "";
const configuredAuthUrl = process.env.BETTER_AUTH_URL ?? "";
const isLocalUrl = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url);
// On Vercel, always prefer the real deployment hostname over a localhost value
// copied from local .env so session cookies and trusted origins stay valid.
const authBaseURL =
  vercelOrigin && (process.env.VERCEL === "1" || !configuredAuthUrl || isLocalUrl(configuredAuthUrl))
    ? vercelOrigin
    : configuredAuthUrl ||
      vercelOrigin ||
      (process.env.NODE_ENV === "production"
        ? "https://krishi-haat-server-five.vercel.app"
        : "http://localhost:5000");

const BD_DISTRICTS = new Set([
  "Bagerhat","Bandarban","Barguna","Barishal","Bhola","Bogura","Brahmanbaria","Chandpur","Chapainawabganj","Chattogram","Chuadanga","Cox's Bazar","Cumilla","Dhaka","Dinajpur","Faridpur","Feni","Gaibandha","Gazipur","Gopalganj","Habiganj","Jamalpur","Jashore","Jhalokati","Jhenaidah","Joypurhat","Khagrachhari","Khulna","Kishoreganj","Kurigram","Kushtia","Lakshmipur","Lalmonirhat","Madaripur","Magura","Manikganj","Meherpur","Moulvibazar","Munshiganj","Mymensingh","Naogaon","Narail","Narayanganj","Narsingdi","Natore","Netrokona","Nilphamari","Noakhali","Pabna","Panchagarh","Patuakhali","Pirojpur","Rajbari","Rajshahi","Rangamati","Rangpur","Satkhira","Shariatpur","Sherpur","Sirajganj","Sunamganj","Sylhet","Tangail","Thakurgaon",
]);

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isValidPassword(password: string) {
  return password.length >= 6 && /[A-Z]/.test(password) && /[a-z]/.test(password);
}

export const auth = betterAuth({
  appName: "KrishiHaat",
  baseURL: authBaseURL,
  basePath: "/api/auth",
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: getAllowedOrigins(),
  database: mongodbAdapter(db, { client }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: true,
      },
      phone: {
        type: "string",
        required: false,
        input: true,
      },
      district: {
        type: "string",
        required: false,
        input: true,
      },
      address: {
        type: "string",
        required: false,
        input: true,
      },
      farmName: {
        type: "string",
        required: false,
        input: true,
      },
      isVerified: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          // Only enforce our custom rules for credential (email/password) sign-up.
          // Social sign-in (e.g. Google) creates a 'user' with defaults.
          const isCredentialSignUp = ctx?.path === "/sign-up/email";

          const requestedRole = asString((user as Record<string, unknown>).role).toLowerCase();
          const role = requestedRole === "operator" ? "operator" : "user";
          const phone = asString((user as Record<string, unknown>).phone);
          const district = asString((user as Record<string, unknown>).district);
          const address = asString((user as Record<string, unknown>).address);
          const farmName = asString((user as Record<string, unknown>).farmName);

          if (isCredentialSignUp) {
            const body = (ctx?.body ?? {}) as Record<string, unknown>;
            const password = typeof body.password === "string" ? body.password : "";

            if (!isValidPassword(password)) {
              throw new APIError("BAD_REQUEST", {
                message: "Password must be at least 6 characters and include an uppercase and a lowercase letter.",
              });
            }
            if (!phone) {
              throw new APIError("BAD_REQUEST", { message: "Phone number is required." });
            }
            if (!district || !BD_DISTRICTS.has(district)) {
              throw new APIError("BAD_REQUEST", { message: "Please select a valid district." });
            }
            if (role === "operator" && !farmName) {
              throw new APIError("BAD_REQUEST", { message: "Farm / group name is required for operators." });
            }
          }

          return {
            data: {
              ...user,
              role,
              phone: phone || undefined,
              district: district || undefined,
              address: address || undefined,
              farmName: role === "operator" ? farmName || undefined : undefined,
              // Operators start unverified; admins/users are not gated by this flag.
              isVerified: role === "operator" ? false : true,
            },
          };
        },
      },
    },
  },
  advanced: {
    defaultCookieAttributes: {
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
  },
});

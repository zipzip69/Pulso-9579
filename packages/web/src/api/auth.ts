import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { expo } from "@better-auth/expo";
import { runableManagedAuth } from "@runablehq/managed-auth/server";
import { db } from "./database";

const website = process.env.WEBSITE_URL!;
const id = process.env.APPLICATION_ID!;
export const auth = betterAuth({
  basePath: "/api/auth",
  baseURL: website,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite" }),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  trustedOrigins: [
    new URL(website).origin,
    `https://${id}-preview-4200.runable.site`,
    `https://${id}-preview-4300.runable.site`,
    `runable-${id}://`,
    ...(process.env.NODE_ENV === "development"
      ? ["http://localhost:4200", "http://localhost:4300", "exp://"]
      : []),
  ],
  plugins: [
    ...runableManagedAuth({ applicationId: id, issuer: process.env.VITE_RUNABLE_AUTH_ISSUER! }),
    expo(),
  ],
});

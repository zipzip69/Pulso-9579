import { createAuthClient } from "better-auth/react";
import { managedAuthExpoClient } from "@runablehq/managed-auth/native";
import Constants from "expo-constants";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
const extra = Constants.expoConfig?.extra ?? {};
const key = "pulso_session";
export const apiURL = (extra.apiUrl ?? process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export function getToken() {
  try {
    return (Platform.OS === "web" ? localStorage.getItem(key) : SecureStore.getItem(key)) ?? "";
  } catch {
    return "";
  }
}
export function setToken(value: string) {
  try {
    if (Platform.OS === "web") {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } else if (value) {
      SecureStore.setItem(key, value);
    } else {
      void SecureStore.deleteItemAsync(key);
    }
  } catch {}
}
export const authClient = createAuthClient({
  baseURL: apiURL,
  basePath: "/api/auth",
  fetchOptions: {
    credentials: "omit",
    auth: { type: "Bearer", token: getToken },
    headers: Platform.OS === "web" ? {} : { "expo-origin": `${Constants.expoConfig?.scheme}://` },
  },
  plugins: [
    managedAuthExpoClient({
      applicationId: extra.applicationId,
      issuer: extra.runableAuthIssuer,
      storage: { getToken, setToken, clearToken: () => setToken("") },
    }),
  ],
});
export function captureToken(ctx: { response: Response }) {
  const token = ctx.response.headers.get("set-auth-token");
  if (token) setToken(token);
}

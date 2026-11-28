import "server-only";
import { nextCookies } from "better-auth/next-js";
import { createAuth } from "./auth-config";

export const auth = createAuth({ extraPlugins: [nextCookies()] });

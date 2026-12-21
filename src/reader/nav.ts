import { router } from "expo-router";

/**
 * Returns to the one reader at a page (pops whatever is above it, or opens it if it isn't in the stack). `at` makes
 * a repeat of the same page a new jump.
 */
export const openPage = (page: number, hide?: boolean) =>
  router.dismissTo({ pathname: "/", params: { page: String(page), at: String(Date.now()), ...(hide && { hide: "1" }) } });

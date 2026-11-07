import { createServerFn } from "@tanstack/react-start";
import {
  BIOMETRIC_TERM_ITEMS,
  BIOMETRIC_TERM_SUMMARY,
  BIOMETRIC_TERM_TITLE,
  BIOMETRIC_TERM_VERSION,
} from "@/lib/biometric-term";

export const getTermContent = createServerFn({ method: "GET" }).handler(async () => {
  return {
    version: BIOMETRIC_TERM_VERSION,
    title: BIOMETRIC_TERM_TITLE,
    content: BIOMETRIC_TERM_SUMMARY,
    items: BIOMETRIC_TERM_ITEMS,
  };
});

import { useEffect, useRef } from "react";
import { track } from "@/lib/productAnalytics";

/** Report once that someone began filling in the signup form. */
export function useSignupTracking(role: "customer" | "chef", hasTyped: boolean) {
  const sent = useRef(false);
  useEffect(() => {
    if (!hasTyped || sent.current) return;
    sent.current = true;
    track("signup_started", { role });
  }, [role, hasTyped]);
}

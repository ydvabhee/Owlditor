import { Suspense } from "react";
import { Flow } from "@/components/Flow";

/** Single-page flow (DESIGN §4). The contract id lives in the URL (?c=…), read on the client inside Suspense (cacheComponents). */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <Flow />
    </Suspense>
  );
}

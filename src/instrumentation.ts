import type { Instrumentation } from "next";

/** Every server error is kept (lib/server-errors.ts), so an admin can see what a "Fejlkode" on the error page was. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const e = err instanceof Error ? err : new Error(String(err));
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null;
  const { rememberServerError } = await import("@/lib/server-errors");
  await rememberServerError({
    digest,
    message: e.message.slice(0, 500),
    stack: (e.stack ?? "").split("\n").slice(0, 8).join("\n").slice(0, 1500),
    path: String(request.path).split("?")[0].slice(0, 200),
    route: `${context.routeType} ${context.routePath}`.slice(0, 200),
  });
};

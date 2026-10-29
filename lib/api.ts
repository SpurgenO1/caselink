import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type z, type ZodTypeAny } from "zod";

// API conventions for every /api/v1 route:
//   success     200 { data }
//   validation  400 { error: { code, message, fields } }
//   signed out  401, wrong role or bureau 403
//   conflict    409 { error: { code: "ACTION_CONFLICT", cases } }

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const errors = {
  unauthorized: () => new ApiError(401, "UNAUTHORIZED", "Please sign in again."),
  forbidden: (message = "You do not have permission to do this.") => new ApiError(403, "FORBIDDEN", message),
  notFound: (what = "Record") => new ApiError(404, "NOT_FOUND", `${what} not found.`),
  badRequest: (message: string, fields: Record<string, string> = {}) =>
    new ApiError(400, "VALIDATION_ERROR", message, { fields }),
  conflict: (code: string, message: string, extra: Record<string, unknown> = {}) =>
    new ApiError(409, code, message, extra),
};

type RouteContext<P> = { params: Promise<P> };
type Handler<P> = (req: NextRequest, params: P) => Promise<unknown>;

/** Wraps a route handler: returns { data } on success and the standard error shape on failure. */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: NextRequest, ctx: RouteContext<P>) => {
    try {
      const result = await handler(req, ctx?.params ? await ctx.params : ({} as P));
      if (result instanceof Response) return result;
      return NextResponse.json({ data: result ?? null });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: { code: err.code, message: err.message, ...err.extra } }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) fields[issue.path.join(".") || "_"] ??= issue.message;
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Please check the highlighted fields.", fields } },
      { status: 400 },
    );
  }
  console.error(err);
  return NextResponse.json({ error: { code: "SERVER_ERROR", message: "Something went wrong. Try again." } }, { status: 500 });
}

export async function parseBody<S extends ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw errors.badRequest("Request body must be JSON.");
  }
  return schema.parse(body);
}

export function parseQuery<S extends ZodTypeAny>(req: NextRequest, schema: S): z.output<S> {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids come from the URL; a malformed one is simply "not found", not a server error. */
export function assertId(id: string, what = "Record") {
  if (!UUID.test(id)) throw errors.notFound(what);
}

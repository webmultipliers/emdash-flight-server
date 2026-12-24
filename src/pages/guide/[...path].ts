/** The other pages of the guide. */

import type { APIRoute } from "astro";

import { guide } from "../../guide.ts";

export const GET: APIRoute = (context) => guide(context, context.params.path ?? "");

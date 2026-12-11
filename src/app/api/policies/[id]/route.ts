import { readJson } from "@/lib/api/route-helpers";
import { withOwner } from "@/lib/api/owner-route";
import { getPolicy, removePolicy, updatePolicy } from "@/lib/data/catalog-repository";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await getPolicy((await params).id)));
}

export async function PATCH(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await updatePolicy((await params).id, await readJson(request))));
}

export async function DELETE(request: Request, { params }: Context) {
  return withOwner(request, async () => Response.json(await removePolicy((await params).id)));
}

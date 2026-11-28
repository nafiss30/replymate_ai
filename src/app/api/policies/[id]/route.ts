import { policyInputSchema, policyUpdateSchema } from "@/lib/catalog";
import { assertObjectId, notFound, readJson, withDatabase } from "@/lib/api/route-helpers";
import { PolicyModel, serializePolicy, type PolicyDocument } from "@/models/policy";

type Context = { params: Promise<{ id: string }> };

async function findPolicy(id: string) {
  assertObjectId(id, "Policy");
  const doc = await PolicyModel.findById(id).lean<PolicyDocument>();
  if (!doc) throw notFound("Policy");
  return doc;
}

export async function GET(_request: Request, { params }: Context) {
  return withDatabase(async () => Response.json(serializePolicy(await findPolicy((await params).id))));
}

export async function PATCH(request: Request, { params }: Context) {
  return withDatabase(async () => {
    const { id } = await params;
    const changes = policyUpdateSchema.parse(await readJson(request));
    // Validate the merged record so e.g. a delivery policy can't lose its zone or charge.
    // The schema strips read-only fields (id, updatedAt) from the serialized current record.
    const next = policyInputSchema.parse({ ...serializePolicy(await findPolicy(id)), ...changes });
    const doc = await PolicyModel.findByIdAndUpdate(id, next, { new: true, runValidators: true }).lean<PolicyDocument>();
    if (!doc) throw notFound("Policy");
    return Response.json(serializePolicy(doc));
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return withDatabase(async () => {
    const { id } = await params;
    assertObjectId(id, "Policy");
    const doc = await PolicyModel.findByIdAndDelete(id).lean<PolicyDocument>();
    if (!doc) throw notFound("Policy");
    return Response.json({ id });
  });
}

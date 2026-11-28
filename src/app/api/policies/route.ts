import { policyInputSchema } from "@/lib/catalog";
import { readJson, withDatabase } from "@/lib/api/route-helpers";
import { PolicyModel, serializePolicy, type PolicyDocument } from "@/models/policy";

export async function GET() {
  return withDatabase(async () => {
    const docs = await PolicyModel.find().sort({ createdAt: 1 }).lean<PolicyDocument[]>();
    return Response.json(docs.map(serializePolicy));
  });
}

export async function POST(request: Request) {
  return withDatabase(async () => {
    const input = policyInputSchema.parse(await readJson(request));
    const doc = await PolicyModel.create(input);
    return Response.json(serializePolicy(doc.toObject() as PolicyDocument), { status: 201 });
  });
}

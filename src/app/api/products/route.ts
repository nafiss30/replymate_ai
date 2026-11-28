import { deriveProductFields, productInputSchema } from "@/lib/catalog";
import { readJson, withDatabase } from "@/lib/api/route-helpers";
import { ProductModel, serializeProduct, type ProductDocument } from "@/models/product";

export async function GET() {
  return withDatabase(async () => {
    const docs = await ProductModel.find().sort({ createdAt: -1 }).lean<ProductDocument[]>();
    return Response.json(docs.map(serializeProduct));
  });
}

export async function POST(request: Request) {
  return withDatabase(async () => {
    const input = deriveProductFields(productInputSchema.parse(await readJson(request)));
    const doc = await ProductModel.create(input);
    return Response.json(serializeProduct(doc.toObject() as ProductDocument), { status: 201 });
  });
}

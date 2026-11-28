import { deriveProductFields, productInputSchema, productUpdateSchema } from "@/lib/catalog";
import { assertObjectId, notFound, readJson, withDatabase } from "@/lib/api/route-helpers";
import { ProductModel, serializeProduct, type ProductDocument } from "@/models/product";

type Context = { params: Promise<{ id: string }> };

async function findProduct(id: string) {
  assertObjectId(id, "Product");
  const doc = await ProductModel.findById(id).lean<ProductDocument>();
  if (!doc) throw notFound("Product");
  return doc;
}

export async function GET(_request: Request, { params }: Context) {
  return withDatabase(async () => Response.json(serializeProduct(await findProduct((await params).id))));
}

export async function PATCH(request: Request, { params }: Context) {
  return withDatabase(async () => {
    const { id } = await params;
    const changes = productUpdateSchema.parse(await readJson(request));
    // Validate the merged record so partial updates can't leave the product invalid.
    // The schema strips read-only fields (id, status) from the serialized current record.
    const next = deriveProductFields(productInputSchema.parse({ ...serializeProduct(await findProduct(id)), ...changes }));
    const doc = await ProductModel.findByIdAndUpdate(id, next, { new: true, runValidators: true }).lean<ProductDocument>();
    if (!doc) throw notFound("Product");
    return Response.json(serializeProduct(doc));
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return withDatabase(async () => {
    const { id } = await params;
    assertObjectId(id, "Product");
    const doc = await ProductModel.findByIdAndDelete(id).lean<ProductDocument>();
    if (!doc) throw notFound("Product");
    return Response.json({ id });
  });
}

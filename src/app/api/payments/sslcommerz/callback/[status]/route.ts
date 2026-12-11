type Context = { params: Promise<{ status: string }> };

export async function POST(request: Request, { params }: Context) {
  const form = await request.formData();
  const status = (await params).status;
  const transactionId = String(form.get("tran_id") || "");
  const destination = new URL("/checkout/result", request.url);
  destination.searchParams.set("status", status);
  if (transactionId) destination.searchParams.set("transaction", transactionId);
  return Response.redirect(destination, 303);
}

export async function GET(request: Request, context: Context) {
  const destination = new URL("/checkout/result", request.url);
  destination.searchParams.set("status", (await context.params).status);
  const transactionId = new URL(request.url).searchParams.get("tran_id");
  if (transactionId) destination.searchParams.set("transaction", transactionId);
  return Response.redirect(destination, 303);
}

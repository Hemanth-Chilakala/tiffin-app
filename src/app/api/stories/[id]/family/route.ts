import { FamilyLinkResponse } from "@/lib/contracts";
import { json, toErrorResponse, tokenOf } from "@/lib/server/http";
import { closeFamilyLink, openFamilyLink } from "@/lib/server/story/family";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** POST /api/stories/:id/family  owner -> FamilyLinkResponse, a new link; any earlier one stops working */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    return json(FamilyLinkResponse.parse(await openFamilyLink(id, tokenOf(request))));
  } catch (err) {
    return toErrorResponse(err, "family_open");
  }
}

/** DELETE /api/stories/:id/family  owner -> 204, the link stops working */
export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  try {
    const { id } = await params;
    await closeFamilyLink(id, tokenOf(request));
    return new Response(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err, "family_close");
  }
}

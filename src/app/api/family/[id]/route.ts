import { FamilyLanguage, FamilyStory } from "@/lib/contracts";
import { json, toErrorResponse, tokenOf, whileConnected } from "@/lib/server/http";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { readFamilyStory } from "@/lib/server/story/family";

export const dynamic = "force-dynamic";

/** GET /api/family/:id?lang=  family -> FamilyStory. Only the first reader of a language pays, so only they are counted. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await params;
    const lang = FamilyLanguage.parse(new URL(request.url).searchParams.get("lang"));
    const story = await whileConnected(request, () => readFamilyStory(id, tokenOf(request), lang, () => takeLimits(publicLimits("family", request))));
    return json(FamilyStory.parse(story));
  } catch (err) {
    return toErrorResponse(err, "family_read");
  }
}

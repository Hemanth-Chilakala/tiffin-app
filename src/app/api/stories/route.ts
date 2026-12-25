import { CreateStoryRequest, CreateStoryResponse } from "@/lib/contracts";
import { json, toErrorResponse } from "@/lib/server/http";
import { publicLimits, takeLimits } from "@/lib/server/rate-limit";
import { createStory } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

/** POST /api/stories  { elder } */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = CreateStoryRequest.parse(await request.json());
    await takeLimits(publicLimits("story", request));
    return json(CreateStoryResponse.parse(await createStory(body.elder)), 201);
  } catch (err) {
    return toErrorResponse(err, "stories_create");
  }
}

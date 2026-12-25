import { CreateStoryRequest, CreateStoryResponse } from "@/lib/contracts";
import { json, toErrorResponse } from "@/lib/server/http";
import { createStory } from "@/lib/server/story/service";

export const dynamic = "force-dynamic";

/** POST /api/stories  { inviteCode, elder } */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = CreateStoryRequest.parse(await request.json());
    return json(CreateStoryResponse.parse(await createStory(body.inviteCode, body.elder)), 201);
  } catch (err) {
    return toErrorResponse(err, "stories_create");
  }
}

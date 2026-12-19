import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertSameOrigin, jsonError, requireApiUser } from "@/lib/security";

const schema = z.object({ displayName: z.string().trim().min(1).max(80) });

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { displayName } = schema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("profiles").upsert({
      id: user.id, display_name: displayName, updated_at: new Date().toISOString(),
    }, { onConflict: "id" });
    if (error) throw new Error(`Unable to update profile: ${error.message}`);
    return NextResponse.json({ displayName });
  } catch (error) {
    return jsonError(error);
  }
}

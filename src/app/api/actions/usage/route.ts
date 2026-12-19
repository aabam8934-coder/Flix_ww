import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedRepository } from "@/lib/actions";
import { githubRequest } from "@/lib/github";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, HttpError, jsonError, requireApiUser } from "@/lib/security";

const querySchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  runId: z.coerce.number().int().positive(),
});

type Usage = {
  billable?: Record<string, { total_ms?: number; jobs?: number }>;
};

type Billing = {
  total_minutes_used?: number;
  total_paid_minutes_used?: number;
  included_minutes?: number;
};

export async function GET(request: NextRequest) {
  try {
    const user = await requireApiUser();
    await enforceRateLimit(user.id, "actions_usage", 10);
    const input = querySchema.parse({
      repository: request.nextUrl.searchParams.get("repository"),
      runId: request.nextUrl.searchParams.get("runId"),
    });
    const installation = await getAuthorizedRepository(user.id, input.repository);
    const admin = createSupabaseAdminClient();
    const { data: record, error } = await admin.from("workflows").select("id")
      .eq("user_id", user.id).eq("repository", input.repository).eq("run_id", input.runId).maybeSingle();
    if (error) throw new Error(`Unable to verify workflow ownership: ${error.message}`);
    if (!record) throw new HttpError(404, "Usage is available only for runs started from this FLIX account.");

    const runUsage = await githubRequest<Usage>(
      `/repos/${input.repository}/actions/runs/${input.runId}/timing`, installation.token,
    );
    let billing: { includedMinutes: number; usedMinutes: number; paidMinutes: number; remainingMinutes: number } | null = null;
    let billingMessage = "GitHub billing details are not available to this App installation.";
    try {
      const accountBilling = await githubRequest<Billing>(
        `/users/${encodeURIComponent(installation.githubLogin)}/settings/billing/actions`, installation.token,
      );
      if (typeof accountBilling.included_minutes === "number" && typeof accountBilling.total_minutes_used === "number") {
        const includedMinutes = accountBilling.included_minutes;
        const usedMinutes = accountBilling.total_minutes_used;
        const paidMinutes = accountBilling.total_paid_minutes_used ?? 0;
        billing = {
          includedMinutes,
          usedMinutes,
          paidMinutes,
          remainingMinutes: Math.max(0, includedMinutes - usedMinutes),
        };
        billingMessage = "Values returned by GitHub's Actions billing API.";
      }
    } catch (error) {
      if (!(error instanceof Error) || !/\b(403|404)\b/.test(error.message)) throw error;
    }

    return NextResponse.json({
      runUsage: runUsage.billable ?? {},
      billing,
      billingMessage,
    });
  } catch (error) {
    return jsonError(error);
  }
}

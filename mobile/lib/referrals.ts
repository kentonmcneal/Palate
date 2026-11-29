// Legacy referral-link claims and counts. New shares use invite.ts
// TestFlight instructions and optional manual codes; old inbound links still work.

import { supabase } from "./supabase";

export const INVITE_BASE_URL = "https://palate-zm29.vercel.app/";

/** Record an invite credit for the user who shared the link. Idempotent. */
export async function recordReferral(inviterId: string): Promise<void> {
  if (!inviterId) return;
  await supabase.rpc("record_referral", { p_inviter_id: inviterId, p_source: "share_link" });
}

export async function getMyReferralCount(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { data } = await supabase
    .from("my_referral_stats")
    .select("invitee_count")
    .eq("user_id", user.id)
    .maybeSingle();
  return (data?.invitee_count as number | undefined) ?? 0;
}

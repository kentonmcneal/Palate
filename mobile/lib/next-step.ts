// One next action for Home. Finish an existing import first, then give a new
// account something useful to do before asking for background permissions.
// Social discovery stays available in People; it is not an activation gate.

export type ActivationState = {
  /** "Always" location — what passive capture actually needs. */
  locationAlways: boolean;
  /** "When in use" — granted, but not enough for background detection. */
  locationWhenInUse: boolean;
  /** Whether iOS will deliver a notification. Detection without this is the
   *  app watching, resolving, and then asking nobody. */
  notificationsGranted: boolean;
  gmailConnected: boolean;
  /**
   * How many visits this account has ever committed from email. Read from
   * `gmail_connection_status`, which is free — deliberately NOT a live receipt
   * count, because knowing that would mean scanning someone's mailbox on every
   * render of the home screen.
   */
  gmailImported: number;
  visitCount: number;
  friendCount: number;
};

export type NextStep = {
  key: "location" | "notifications" | "import_review" | "gmail" | "forward_receipts" | "log_one" | "friends" | "none";
  title: string;
  /** Why this, said in terms of what the person gets — never in feature names. */
  body: string;
  cta: string;
  route: string;
};

export function nextStep(s: ActivationState): NextStep | null {
  // Half-finished work first. Connecting Gmail and then never reviewing what
  // it found is the most wasteful state the app can be in: the permission is
  // granted, the hard ask is already made, and nothing came of it.
  if (s.gmailConnected && s.gmailImported === 0) {
    return {
      key: "import_review",
      title: "Your email is connected. See what's in it.",
      body: "Reservation and delivery confirmations become visits. Nothing is saved until you've looked at the list.",
      cta: "Review what we found",
      route: "/import-review",
    };
  }

  // An immediate, voluntary taste signal beats waiting for a future detection.
  // This uses the existing visit flow; it does not invent a rating or visit.
  if (s.visitCount === 0) {
    return {
      key: "log_one",
      title: "Start with a place you enjoyed",
      body: "Add a restaurant you've been to and rate it if you'd like. Your history helps shape your picks. No friends or background location needed to start.",
      cta: "Add your first visit",
      route: "/(tabs)/add",
    };
  }

  // The thesis. Without background location Palate is a worse Beli — a place
  // to type in restaurants by hand.
  if (!s.locationAlways) {
    return {
      key: "location",
      title: s.locationWhenInUse
        ? "Let Palate notice where you eat"
        : "Turn on location",
      body: s.locationWhenInUse
        ? "You've allowed location while the app is open. Background access is what lets it catch a meal without you opening anything."
        : "Palate works by noticing the restaurants you already go to, then asking. Nothing is logged until you say yes.",
      cta: "Set it up",
      route: "/passive-capture-intro",
    };
  }

  // Detection with nothing to deliver it. This ranks immediately after
  // location and above everything else for the same reason import_review
  // ranks first: the expensive permission is already granted and the app is
  // producing nothing from it. Palate notices a meal, resolves it, files it,
  // and then has no way to ask — so the person sees an empty app and
  // concludes passive capture does not work.
  //
  // Only asked once location is actually on. Asking for notifications first
  // would be asking permission to send messages there is nothing to send.
  if (s.locationAlways && !s.notificationsGranted) {
    return {
      key: "notifications",
      title: "Get a reminder to review possible visits",
      body: "When possible visits are found, an evening reminder can help you review them. You choose which visits to confirm; some stops may be missed.",
      cta: "Turn on notifications",
      route: "/notifications-intro",
    };
  }

  // Nothing to teach. The app should get out of the way.
  return null;
}

/**
 * What Wrapped will be, said concretely, for an account that cannot generate
 * one yet. Vague encouragement ("keep logging!") is what an empty screen says
 * when it has nothing to promise.
 */
export function wrappedPromise(visitCount: number, needed: number): string {
  const short = Math.max(0, needed - visitCount);
  if (short === 0) return "";
  if (visitCount === 0) {
    return `Wrapped reads your week back to you: what you actually ate, which cuisine you drifted toward, the one place you kept returning to. It needs ${needed} visits.`;
  }
  return `${short} more visit${short === 1 ? "" : "s"} and Wrapped will tell you what your week actually said: the cuisine you drifted toward, the place you kept going back to.`;
}

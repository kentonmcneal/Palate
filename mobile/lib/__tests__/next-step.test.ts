import { GMAIL_OAUTH_ENABLED } from "../gmail-gate";
import { FORWARDING_LIVE } from "../receipt-forwarding";
import { nextStep, wrappedPromise, type ActivationState } from "../next-step";

const base: ActivationState = {
  locationAlways: true,
  locationWhenInUse: true,
  notificationsGranted: true,
  gmailConnected: false,
  gmailImported: 4,
  visitCount: 10,
  friendCount: 3,
};

const s = (over: Partial<ActivationState> = {}): ActivationState => ({ ...base, ...over });

// This is the screen most likely to be somebody's entire impression of the app,
// and the funnel says the drop is at onboarding -> location. The ordering below
// is the actual product claim; these tests are what pin it.

describe("nextStep", () => {
  it("says nothing to a healthy account", () => {
    expect(nextStep(s())).toBeNull();
  });

  it("finishes half-done work before starting new work", () => {
    // Connected but never reviewed is the most wasteful state possible: the
    // hard permission ask is already granted and nothing came of it.
    const step = nextStep(s({
      gmailConnected: true, gmailImported: 0, locationAlways: false, visitCount: 0,
    }));
    expect(step?.key).toBe("import_review");
  });

  it("stops nagging about the mailbox once something came from it", () => {
    expect(nextStep(s({ gmailConnected: true, gmailImported: 1 }))?.key)
      .not.toBe("import_review");
  });

  it("offers immediate value before background location", () => {
    expect(nextStep(s({ locationAlways: false, visitCount: 0 }))?.key).toBe("log_one");
  });

  it("distinguishes 'never granted' from 'granted, but only in-app'", () => {
    // These are different problems and the second one is invisible to the
    // user — they believe they already said yes.
    const never = nextStep(s({ locationAlways: false, locationWhenInUse: false }));
    const partial = nextStep(s({ locationAlways: false, locationWhenInUse: true }));
    expect(never?.title).toBe("Turn on location");
    expect(partial?.title).toBe("Let Palate notice where you eat");
    expect(partial?.body).toMatch(/[Bb]ackground/);
  });

  // A cold account is offered an import ONLY when an import path actually
  // works. Both are currently dark — Gmail OAuth is withdrawn
  // (GMAIL_OAUTH_ENABLED) and forwarding waits on DNS (FORWARDING_LIVE) — so
  // the honest next step is the manual one.
  //
  // This asserted the CTA was always offered, which is how "Get my forwarding
  // address" ended up pointing at a screen containing an apology and no
  // control: the step was gated on Gmail alone and nobody carried the
  // forwarding guard across from settings.tsx.
  it("never offers an import route that goes nowhere", () => {
    const step = nextStep(s({ visitCount: 0, gmailConnected: false }));
    const importOffered = step?.key === "gmail" || step?.key === "forward_receipts";
    if (importOffered) {
      expect(GMAIL_OAUTH_ENABLED || FORWARDING_LIVE).toBe(true);
      expect(step?.route).toBe("/import-email");
    } else {
      // Falls through to something a person can actually do.
      expect(step?.key).toBe("log_one");
    }
  });


  it("offers a first visit when previous imports produced no retained visits", () => {
    // Hand-entering history is the Beli labour our whole approach exists to
    // avoid. It is the fallback, never the opener.
    expect(nextStep(s({ visitCount: 0, gmailConnected: true, gmailImported: 2 }))?.key).toBe("log_one");
  });

  it("does not invite friends to an empty account", () => {
    // Inviting people to look at nothing is how a social feature dies on its
    // first impression.
    expect(nextStep(s({ friendCount: 0, visitCount: 1 }))?.key).not.toBe("friends");
    expect(nextStep(s({ friendCount: 0, visitCount: 3 }))).toBeNull();
  });

  it("always offers exactly one step, never a menu", () => {
    const states: ActivationState[] = [
      s({ locationAlways: false, visitCount: 0, gmailConnected: false, friendCount: 0 }),
      s({ gmailConnected: true, gmailImported: 0, visitCount: 0, friendCount: 0, locationAlways: false }),
      s({ visitCount: 0, gmailConnected: true, gmailImported: 2, friendCount: 0 }),
      s({ friendCount: 0 }),
      s(),
    ];
    for (const st of states) {
      const step = nextStep(st);
      if (step) {
        expect(typeof step.cta).toBe("string");
        expect(step.cta.length).toBeGreaterThan(0);
        expect(step.route.startsWith("/")).toBe(true);
      }
    }
  });
});

describe("wrappedPromise", () => {
  it("describes what Wrapped will be, not that it is empty", () => {
    const copy = wrappedPromise(0, 3);
    expect(copy).toMatch(/3 visits/);
    // Concrete nouns, not encouragement.
    expect(copy).toMatch(/cuisine/);
    expect(copy).not.toMatch(/keep logging/i);
  });

  it("counts down honestly once there is some history", () => {
    expect(wrappedPromise(2, 3)).toMatch(/^1 more visit and/);
    expect(wrappedPromise(1, 3)).toMatch(/^2 more visits and/);
  });

  it("says nothing at all once Wrapped is unlocked", () => {
    expect(wrappedPromise(3, 3)).toBe("");
    expect(wrappedPromise(9, 3)).toBe("");
  });
});

// ============================================================================
// Notifications were absent from this ladder entirely.
// ----------------------------------------------------------------------------
// Somebody could grant Always location, have meals detected and resolved and
// filed, and never be asked about any of them, because the one thing that
// asks is a notification. The app looks broken and the person concludes
// passive capture does not work. It ranks directly after location for the
// same reason import_review ranks first: the expensive permission is already
// granted and nothing is coming of it.
// ============================================================================
describe("the notification step", () => {
  it("asks once location is on and there is something to deliver", () => {
    expect(nextStep(s({ notificationsGranted: false }))?.key).toBe("notifications");
  });

  it("does not ask before location, because there would be nothing to send", () => {
    const step = nextStep(s({ locationAlways: false, notificationsGranted: false }));
    expect(step?.key).toBe("location");
  });

  it("lets a cold account start before requesting notifications", () => {
    const step = nextStep(s({
      notificationsGranted: false, visitCount: 0, gmailConnected: false, friendCount: 0,
    }));
    expect(step?.key).toBe("log_one");
  });

  it("still finishes half-done email work first", () => {
    const step = nextStep(s({
      notificationsGranted: false, gmailConnected: true, gmailImported: 0,
    }));
    expect(step?.key).toBe("import_review");
  });

  it("says why in terms of what the person gets, not the feature name", () => {
    const step = nextStep(s({ notificationsGranted: false }));
    expect(step?.body).toMatch(/choose which visits to confirm/i);
    expect(step?.body).not.toMatch(/spotted where you ate/i);
    expect(step?.body).not.toMatch(/push|permission/i);
  });
});

 describe("first-use value without setup", () => {
  it("offers a real visit route across all location and notification states", () => {
    for (const locationAlways of [false, true]) {
      for (const notificationsGranted of [false, true]) {
        const step = nextStep(s({ visitCount: 0, friendCount: 0, locationAlways, notificationsGranted }));
        expect(step?.key).toBe("log_one");
        expect(step?.route).toBe("/(tabs)/add");
      }
    }
  });
  it("does not hold returning solo users in activation", () => {
    for (const visitCount of [1, 3, 10, 100]) {
      expect(nextStep(s({ visitCount, friendCount: 0 }))).toBeNull();
    }
  });
});

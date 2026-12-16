const test = require("node:test");
const assert = require("node:assert/strict");
const { APPLICATIONS, getLocationEntitlements } = require("./applicationEntitlements");

test("enables all applications during the trial", () => {
  const entitlements = getLocationEntitlements(
    {
      TRIAL_ELIGIBLE: false,
      TRIAL_STARTED_AT: new Date("2026-01-01T00:00:00.000Z"),
      TRIAL_ENDS_AT: new Date("2026-02-01T00:00:00.000Z"),
    },
    new Date("2026-01-31T23:59:59.000Z"),
  );

  assert.equal(entitlements.trial.status, "active");
  assert.equal(entitlements.applications.length, 4);
  assert.ok(entitlements.applications.every((application) => application.enabled));
});

test("grants legacy access when trial eligible is true", () => {
  const entitlements = getLocationEntitlements(
    { TRIAL_ELIGIBLE: true },
    new Date("2026-02-01T00:00:00.000Z"),
  );

  assert.equal(entitlements.trial.status, "legacy");
  assert.equal(entitlements.applications.length, 4);
  assert.ok(
    entitlements.applications.every(
      (application) =>
        application.enabled &&
        application.accessType === "legacy",
    ),
  );
});

test("expires trial access at the end timestamp", () => {
  const entitlements = getLocationEntitlements(
    {
      TRIAL_ELIGIBLE: false,
      TRIAL_STARTED_AT: new Date("2026-01-01T00:00:00.000Z"),
      TRIAL_ENDS_AT: new Date("2026-02-01T00:00:00.000Z"),
    },
    new Date("2026-02-01T00:00:00.000Z"),
  );

  assert.equal(entitlements.trial.status, "expired");
  assert.ok(entitlements.applications.every((application) => !application.enabled));
});

test("keeps payment dates per application during a shared trial", () => {
  const entitlements = getLocationEntitlements(
    {
      TRIAL_ELIGIBLE: false,
      TRIAL_STARTED_AT: new Date("2026-01-01T00:00:00Z"),
      TRIAL_ENDS_AT: new Date("2026-01-31T00:00:00Z"),
      PERMIT_DASHBOARD_STARTED_AT: new Date("2026-01-15T00:00:00Z"),
      PERMIT_DASHBOARD_PAID_ON: new Date("2026-01-15T00:00:00Z"),
      PERMIT_DASHBOARD_VALID_TILL: new Date("2027-01-15T00:00:00Z"),
    },
    new Date("2026-01-20T00:00:00Z"),
  );
  const permit = entitlements.applications.find(
    (application) => application.code === "PERMIT_DASHBOARD",
  );
  assert.equal(permit.accessType, "paid");
  assert.equal(permit.startedAt, "2026-01-15T00:00:00.000Z");
  assert.equal(permit.validTill, "2027-01-15T00:00:00.000Z");
  assert.equal(permit.accessValidTill, permit.validTill);
  for (const application of entitlements.applications.filter(
    (item) => item.code !== "PERMIT_DASHBOARD",
  )) {
    assert.equal(application.accessType, "trial");
    assert.equal(application.startedAt, null);
    assert.equal(application.paidOn, null);
    assert.equal(application.validTill, null);
    assert.equal(application.accessValidTill, "2026-01-31T00:00:00.000Z");
  }
});

test("uses the trial when paid access ends sooner", () => {
  const entitlements = getLocationEntitlements(
    {
      TRIAL_STARTED_AT: "2026-01-01T00:00:00Z",
      TRIAL_ENDS_AT: "2026-01-31T00:00:00Z",
      PERMIT_DASHBOARD_STARTED_AT: "2025-01-20T00:00:00Z",
      PERMIT_DASHBOARD_PAID_ON: "2025-01-20T00:00:00Z",
      PERMIT_DASHBOARD_VALID_TILL: "2026-01-20T00:00:00Z",
    },
    new Date("2026-01-15T00:00:00Z"),
  );
  const permit = entitlements.applications.find(
    (application) => application.code === "PERMIT_DASHBOARD",
  );
  assert.equal(permit.accessType, "trial");
  assert.equal(permit.validTill, "2026-01-20T00:00:00.000Z");
  assert.equal(permit.accessValidTill, "2026-01-31T00:00:00.000Z");
});

test("keeps a paid application available after trial expiry", () => {
  const entitlements = getLocationEntitlements(
    {
      TRIAL_ELIGIBLE: false,
      TRIAL_STARTED_AT: new Date("2026-01-01T00:00:00.000Z"),
      TRIAL_ENDS_AT: new Date("2026-02-01T00:00:00.000Z"),
      PERMIT_DASHBOARD_STARTED_AT: new Date("2026-01-15T00:00:00.000Z"),
      PERMIT_DASHBOARD_PAID_ON: new Date("2026-01-15T00:00:00.000Z"),
      PERMIT_DASHBOARD_VALID_TILL: new Date("2027-01-15T00:00:00.000Z"),
    },
    new Date("2026-03-01T00:00:00.000Z"),
  );

  const permit = entitlements.applications.find(
    (application) => application.code === "PERMIT_DASHBOARD",
  );
  const workerEntry = entitlements.applications.find(
    (application) => application.code === "WORKER_ENTRY",
  );

  assert.equal(permit.enabled, true);
  assert.equal(permit.accessType, "paid");
  assert.equal(workerEntry.enabled, false);
});

test("does not grant legacy access when trial eligible is false and no dates exist", () => {
  const entitlements = getLocationEntitlements(
    { TRIAL_ELIGIBLE: false },
    new Date("2026-02-01T00:00:00.000Z"),
  );

  assert.equal(entitlements.trial.status, "not_started");
  assert.ok(
    entitlements.applications.every((application) => !application.enabled),
  );
});

test("reports per-application statuses during and after a trial", () => {
  const location = {
    TRIAL_STARTED_AT: "2026-01-01T00:00:00Z",
    TRIAL_ENDS_AT: "2026-01-31T00:00:00Z",
    PERMIT_DASHBOARD_STARTED_AT: "2026-01-15T00:00:00Z",
    PERMIT_DASHBOARD_PAID_ON: "2026-01-15T00:00:00Z",
    PERMIT_DASHBOARD_VALID_TILL: "2027-01-15T00:00:00Z",
    WORKER_ENTRY_STARTED_AT: "2025-01-10T00:00:00Z",
    WORKER_ENTRY_PAID_ON: "2025-01-10T00:00:00Z",
    WORKER_ENTRY_VALID_TILL: "2026-01-10T00:00:00Z",
  };
  const statusesAt = (date) =>
    Object.fromEntries(
      getLocationEntitlements(location, new Date(date)).applications.map(
        (application) => [application.code, application.status],
      ),
    );

  const duringTrial = statusesAt("2026-01-20T00:00:00Z");
  assert.equal(duringTrial.PERMIT_DASHBOARD, "subscribed");
  assert.equal(duringTrial.WORKER_ENTRY, "trial");
  assert.equal(duringTrial.TT_CREW_TEMP_PASS, "trial");

  const afterTrial = statusesAt("2026-01-31T00:00:00Z");
  assert.equal(afterTrial.PERMIT_DASHBOARD, "subscribed");
  assert.equal(afterTrial.WORKER_ENTRY, "subscription_expired");
  assert.equal(afterTrial.TT_CREW_TEMP_PASS, "trial_expired");
  assert.equal(
    getLocationEntitlements({}, new Date("2026-01-31T00:00:00Z"))
      .applications[0].status,
    "not_started",
  );
  assert.equal(
    getLocationEntitlements(
      { ...location, TRIAL_ELIGIBLE: true },
      new Date("2026-01-31T00:00:00Z"),
    ).applications[0].status,
    "legacy",
  );
});

test("isAllPaid requires current paid validity for every application", () => {
  const location = { TRIAL_ELIGIBLE: true };
  for (const application of APPLICATIONS) {
    location[application.paidOnColumn] = "2026-01-01T00:00:00Z";
    location[application.startedAtColumn] = "2026-01-01T00:00:00Z";
    location[application.validTillColumn] = "2027-01-01T00:00:00Z";
  }
  const now = new Date("2026-06-01T00:00:00Z");
  assert.equal(getLocationEntitlements(location, now).isAllPaid, true);

  location.WORKER_ENTRY_VALID_TILL = "2026-06-01T00:00:00Z";
  assert.equal(getLocationEntitlements(location, now).isAllPaid, false);
  location.WORKER_ENTRY_VALID_TILL = "2027-01-01T00:00:00Z";
  location.WORKER_ENTRY_STARTED_AT = "2026-07-01T00:00:00Z";
  assert.equal(getLocationEntitlements(location, now).isAllPaid, false);
  location.WORKER_ENTRY_STARTED_AT = "2026-01-01T00:00:00Z";
  location.WORKER_ENTRY_PAID_ON = null;
  assert.equal(getLocationEntitlements(location, now).isAllPaid, false);
});

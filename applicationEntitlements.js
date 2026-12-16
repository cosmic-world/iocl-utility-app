const APPLICATIONS = [
  {
    code: "TT_CREW_TEMP_PASS",
    name: "TT Crew Temporary Pass",
    startedAtColumn: "TT_CREW_TEMP_PASS_STARTED_AT",
    paidOnColumn: "TT_CREW_TEMP_PASS_PAID_ON",
    validTillColumn: "TT_CREW_TEMP_PASS_VALID_TILL",
  },
  {
    code: "PERMIT_DASHBOARD",
    name: "Permit Dashboard",
    startedAtColumn: "PERMIT_DASHBOARD_STARTED_AT",
    paidOnColumn: "PERMIT_DASHBOARD_PAID_ON",
    validTillColumn: "PERMIT_DASHBOARD_VALID_TILL",
  },
  {
    code: "WORKER_ENTRY",
    name: "Worker Entry",
    startedAtColumn: "WORKER_ENTRY_STARTED_AT",
    paidOnColumn: "WORKER_ENTRY_PAID_ON",
    validTillColumn: "WORKER_ENTRY_VALID_TILL",
  },
  {
    code: "MATERIAL_MANAGEMENT",
    name: "Material Management",
    startedAtColumn: "MATERIAL_MANAGEMENT_STARTED_AT",
    paidOnColumn: "MATERIAL_MANAGEMENT_PAID_ON",
    validTillColumn: "MATERIAL_MANAGEMENT_VALID_TILL",
  },
];

function asDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toIso(value) {
  const date = asDate(value);
  return date ? date.toISOString() : null;
}

function isEnabledFlag(value) {
  return value === true || value === 1 || String(value || "").trim() === "1";
}

function getLocationEntitlements(location, now = new Date()) {
  const nowTime = now.getTime();
  const trialStartedAt = asDate(location.TRIAL_STARTED_AT);
  const trialEndsAt = asDate(location.TRIAL_ENDS_AT);
  const isLegacyLocation = isEnabledFlag(location.TRIAL_ELIGIBLE);
  const isTrialActive =
    trialStartedAt &&
    trialEndsAt &&
    trialStartedAt.getTime() <= nowTime &&
    nowTime < trialEndsAt.getTime();

  const applications = APPLICATIONS.map((application) => {
    const startedAt = asDate(location[application.startedAtColumn]);
    const paidOn = asDate(location[application.paidOnColumn]);
    const validTill = asDate(location[application.validTillColumn]);
    const isPaidActive =
      startedAt &&
      paidOn &&
      validTill &&
      startedAt.getTime() <= nowTime &&
      nowTime < validTill.getTime();
    const usePaidAccess =
      isPaidActive &&
      (!isTrialActive || validTill.getTime() >= trialEndsAt.getTime());

    return {
      code: application.code,
      name: application.name,
      enabled: Boolean(isLegacyLocation || isTrialActive || isPaidActive),
      isPaidActive: Boolean(isPaidActive),
      status: isLegacyLocation
        ? "legacy"
        : isPaidActive
          ? "subscribed"
          : isTrialActive
            ? "trial"
            : paidOn && validTill && validTill.getTime() <= nowTime
              ? "subscription_expired"
              : trialEndsAt && trialEndsAt.getTime() <= nowTime
                ? "trial_expired"
                : "not_started",
      accessType: isLegacyLocation
        ? "legacy"
        : usePaidAccess
          ? "paid"
          : isTrialActive
            ? "trial"
            : "expired",
      startedAt: toIso(startedAt),
      paidOn: toIso(paidOn),
      validTill: toIso(validTill),
      accessValidTill: isLegacyLocation
        ? null
        : toIso(usePaidAccess ? validTill : isTrialActive ? trialEndsAt : null),
    };
  });

  return {
    isAllPaid: applications.every((application) => application.isPaidActive),
    trial: {
      status: isLegacyLocation
        ? "legacy"
        : isTrialActive
          ? "active"
          : trialStartedAt
            ? "expired"
            : "not_started",
      startedAt: toIso(trialStartedAt),
      endsAt: toIso(trialEndsAt),
    },
    applications,
  };
}

module.exports = { APPLICATIONS, getLocationEntitlements };

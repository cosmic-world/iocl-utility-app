import React, { useEffect, useState } from "react";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import {
  DisplaySettings,
  GridView,
  Dashboard,
  Approval,
} from "@mui/icons-material";
import {
  Typography,
  CardActionArea,
  Box,
  Link,
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
} from "@mui/material";
import {
  SetSelectedApplication,
  SetLocalLanguageCode,
  NavBarComponent,
} from "../action/userSlice";
import { useDispatch, useSelector } from "react-redux";
import useBilingual from "../i18n/useBilingual";
import { LANGUAGES } from "../i18n/languages";

const formatDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB");
};

const formatPrice = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));

export default function Home2() {
  const t = useBilingual();
  const [now, setNow] = useState(Date.now());
  const dispatch = useDispatch();
  const {
    selectedApplication,
    userType,
    applicationEntitlements,
    applicationPricing,
    localLanguageCode,
  } = useSelector((state) => state.myApp);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(intervalId);
  }, []);

  const accessByCode = Object.fromEntries(
    (applicationEntitlements?.applications || []).map((item) => [
      item.code,
      item,
    ]),
  );
  const pricingByCode = Object.fromEntries(
    (applicationPricing || []).map((item) => [item.PLAN_CODE, item]),
  );

  const applications = [
    {
      code: "TT_CREW_TEMP_PASS",
      title: "TT Crew Temporary Pass",
      selectedTitle: "TT Crew Temporary Pass",
      icon: Dashboard,
      route: "tempPassDashboard",
    },
    {
      code: "PERMIT_DASHBOARD",
      title: "Permit Dashboard",
      selectedTitle: "Permit Display Table View",
      icon: DisplaySettings,
      route: "permitDisplay",
    },
    {
      code: "WORKER_ENTRY",
      title: "Worker Entry",
      selectedTitle: "Worker Entry",
      icon: Approval,
      route: userType !== "User" ? "labourPassDashboard" : "labourPassApproval",
    },
    {
      code: "MATERIAL_MANAGEMENT",
      title: "Material Management",
      selectedTitle: "IOCL Incoming",
      icon: GridView,
      route: "iocl_incoming",
    },
  ];

  const openApplication = (application) => {
    const access = accessByCode[application.code];
    if (access && !access.enabled) return;

    dispatch(SetSelectedApplication(application.selectedTitle));
    dispatch(NavBarComponent(application.route));
  };

  const bundle = pricingByCode.ALL_FOUR_BUNDLE;
  const trialEndTime = applicationEntitlements?.trial?.endsAt
    ? new Date(applicationEntitlements.trial.endsAt).getTime()
    : Number.NaN;
  const isLegacy = applicationEntitlements?.trial?.status === "legacy";
  const trialIsActive =
    applicationEntitlements?.trial?.status === "active" &&
    Number.isFinite(trialEndTime) &&
    trialEndTime > now;

  const trialHasExpired =
    applicationEntitlements?.trial?.status === "expired" ||
    (applicationEntitlements?.trial?.status === "active" &&
      Number.isFinite(trialEndTime) &&
      trialEndTime <= now);
  const hasActivePaidApplication = Object.values(accessByCode).some(
    (access) =>
      access.accessType === "paid" &&
      access.validTill &&
      new Date(access.validTill).getTime() > now,
  );

  const allActivePaidApplication = Object.values(accessByCode).every(
    (access) =>
      access.accessType === "paid" &&
      access.validTill &&
      new Date(access.validTill).getTime() > now,
  );

  return (
    <Box
      className="d-flex flex-column w-100 h-100 align-items-center"
      sx={{
        minHeight: 0,
        overflowY: "auto",
        justifyContent: "flex-start",
        "@media (min-width: 1400px)": { justifyContent: "safe center" },
      }}
    >
      <FormControl size="small" sx={{ mt: 2, width: 300, maxWidth: "90%" }}>
        <InputLabel id="display-language-label">Display language</InputLabel>
        <Select
          labelId="display-language-label"
          label="Display language"
          value={localLanguageCode || "en"}
          sx={{ backgroundColor: "white" }}
          onChange={(event) =>
            dispatch(SetLocalLanguageCode(event.target.value))
          }
        >
          <MenuItem value="en">English Only</MenuItem>
          {LANGUAGES.filter((language) => language.code !== "en").map(
            (language) => (
              <MenuItem key={language.code} value={language.code}>
                {`English + ${language.name} (${language.native})`}
              </MenuItem>
            ),
          )}
        </Select>
        <FormHelperText>Applies to this session only</FormHelperText>
      </FormControl>
      <Box className="d-flex flex-wrap w-100 mt-2 pb-2 justify-content-evenly align-items-stretch">
        {applications.map((application) => {
          const Icon = application.icon;
          const access = accessByCode[application.code];
          const accessValidTill = access?.accessValidTill ?? access?.validTill;
          const accessExpiry = accessValidTill
            ? new Date(accessValidTill).getTime()
            : null;
          const timedAccessExpired =
            access?.accessType !== "legacy" &&
            accessValidTill &&
            (!Number.isFinite(accessExpiry) || accessExpiry <= now);
          const available =
            !access ||
            access.accessType === "legacy" ||
            (access.enabled && !timedAccessExpired);
          const pricing = pricingByCode[application.code];
          const accessText = timedAccessExpired
            ? "Subscription ended"
            : access?.accessType === "trial"
              ? `Trial ends ${formatDate(accessValidTill)}`
              : access?.accessType === "paid"
                ? `Subscribed and Valid till ${formatDate(access.validTill)}`
                : access?.accessType === "legacy"
                  ? ""
                  : available
                    ? ""
                    : "Trial ended - access not active";
          const cardDetails = [accessText].filter(Boolean).join("\n");

          return (
            <Card
              key={application.code}
              style={{
                width: 250,
                maxWidth: "calc(100% - 20px)",
                minHeight: 200,
                display: "flex",
                cursor: available ? "pointer" : "not-allowed",
                margin: 10,
              }}
            >
              <CardActionArea
                onClick={() => openApplication(application)}
                disabled={!available}
                data-active={selectedApplication === application.selectedTitle}
                sx={{
                  width: "100%",
                  backgroundColor: "white",
                  transition: "background-color 0.3s",
                  "&.MuiButtonBase-root, &.MuiCardActionArea-root": {
                    backgroundColor:
                      selectedApplication === application.selectedTitle
                        ? "action.selected"
                        : "white !important",
                  },
                }}
              >
                <CardContent className="w-100 h-100 text-center d-flex flex-column align-items-center justify-content-center">
                  <Typography
                    className="app-name"
                    sx={{ overflowWrap: "anywhere" }}
                  >
                    <Icon color="primary" sx={{ zoom: 3, mb: 1 }} />
                    <span>{t(application.title)}</span>
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ mt: 1, whiteSpace: "pre-line" }}
                  >
                    {cardDetails}
                  </Typography>
                </CardContent>
              </CardActionArea>
            </Card>
          );
        })}
      </Box>
      {bundle && !isLegacy && !allActivePaidApplication && (
        <Typography variant="body2" sx={{ mt: 1, mb: 2, textAlign: "center" }}>
          {bundle.PLAN_NAME}: {formatPrice(bundle.ANNUAL_PRICE)} / year (Savings
          16.67%)
        </Typography>
      )}
      {bundle && !isLegacy && !allActivePaidApplication && (
        <Typography variant="body2" sx={{ mb: 2, textAlign: "center" }}>
          Individual application: {formatPrice(15000)} / year
        </Typography>
      )}
      {trialIsActive && (
        <Typography variant="body2" sx={{ mb: 2, textAlign: "center" }}>
          Your 30-day trial ends on{" "}
          {formatDate(applicationEntitlements.trial.endsAt)}.
        </Typography>
      )}
      {trialHasExpired && !hasActivePaidApplication && (
        <Typography
          color="error"
          variant="body2"
          sx={{ mb: 2, textAlign: "center" }}
        >
          Make payment and{" "}
          <Link
            component="button"
            type="button"
            color="primary"
            onClick={() => {
              dispatch(NavBarComponent("contacts"));
              dispatch(SetSelectedApplication("Contacts"));
            }}
          >
            Contact
          </Link>{" "}
          the administrator to activate again.
        </Typography>
      )}
    </Box>
  );
}

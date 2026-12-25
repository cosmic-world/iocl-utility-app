import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Toolbar,
  Tooltip,
  Typography,
  Divider,
} from "@mui/material";
import {
  DataGrid,
  GridToolbarColumnsButton,
  GridToolbarContainer,
  GridToolbarDensitySelector,
  GridToolbarExport,
  GridToolbarQuickFilter,
} from "@mui/x-data-grid";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import LockIcon from "@mui/icons-material/Lock";
import LogoutIcon from "@mui/icons-material/Logout";
import RefreshIcon from "@mui/icons-material/Refresh";
import { apiUrl } from "../api";
import "../css/root_admin.css";
import { LANGUAGES } from "../i18n/languages";
import { Check, Clear } from "@mui/icons-material";

const ROOT_ADMIN_SESSION_STORAGE_KEY = "ioclRootAdminSession";
const ROOT_ADMIN_SESSION_DURATION_MS = 60 * 60 * 1000;

function readStoredRootAdminSession() {
  try {
    const storedSession = sessionStorage.getItem(
      ROOT_ADMIN_SESSION_STORAGE_KEY,
    );
    if (!storedSession) return null;

    const session = JSON.parse(storedSession);
    if (
      typeof session.token !== "string" ||
      !session.token ||
      !Number.isFinite(session.expiresAt) ||
      session.expiresAt <= Date.now()
    ) {
      sessionStorage.removeItem(ROOT_ADMIN_SESSION_STORAGE_KEY);
      return null;
    }

    return session;
  } catch {
    sessionStorage.removeItem(ROOT_ADMIN_SESSION_STORAGE_KEY);
    return null;
  }
}

function clearStoredRootAdminSession() {
  sessionStorage.removeItem(ROOT_ADMIN_SESSION_STORAGE_KEY);
}

const APPLICATIONS = [
  { code: "TT_CREW_TEMP_PASS", name: "TT Crew Temporary Pass" },
  { code: "PERMIT_DASHBOARD", name: "Permit Dashboard" },
  { code: "WORKER_ENTRY", name: "Worker Entry" },
  { code: "MATERIAL_MANAGEMENT", name: "Material Management" },
];

const APPLICATION_STATUSES = {
  subscribed: { label: "Subscribed", color: "success" },
  trial: { label: "Trial", color: "info" },
  trial_expired: { label: "Trial expired", color: "warning" },
  subscription_expired: { label: "Subscription expired", color: "error" },
  legacy: { label: "Legacy", color: "default" },
  not_started: { label: "Not started", color: "default" },
};

const EditToolbar = (props) => {
  return (
    <GridToolbarContainer>
      <GridToolbarColumnsButton />
      <GridToolbarDensitySelector />
      <GridToolbarExport />
      <GridToolbarQuickFilter sx={{ marginLeft: 5 }} />
    </GridToolbarContainer>
  );
};

const dateTimeInputValue = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};

const dateTimeIsoValue = (value) =>
  value ? new Date(value).toISOString() : null;

const isSqlTrue = (value) =>
  value === true ||
  value === 1 ||
  ["TRUE", "1"].includes(String(value).toUpperCase());

const trialEndAfterThirtyDays = (value) => {
  if (!value) return "";
  const start = new Date(dateTimeIsoValue(value));
  if (Number.isNaN(start.getTime())) return "";
  return dateTimeInputValue(
    new Date(start.getTime() + 30 * 24 * 60 * 60 * 1000),
  );
};

const displayDate = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid date" : date.toLocaleString();
};

const formatPrice = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));

const getLocationForm = (location) => ({
  active: String(location.ACTIVE || "N").toUpperCase(),
  trialEligible: isSqlTrue(location.TRIAL_ELIGIBLE),
  adminMailId: location.ADMIN_MAIL_ID ?? "",
  localLanguageCode: location.LOCAL_LANGUAGE_CODE,
  trialStartedAt: dateTimeInputValue(location.TRIAL_STARTED_AT),
  trialEndsAt: dateTimeInputValue(location.TRIAL_ENDS_AT),
  applications: Object.fromEntries(
    APPLICATIONS.map(({ code }) => [
      code,
      {
        paidOn: dateTimeInputValue(location[`${code}_PAID_ON`]),
        startedAt: dateTimeInputValue(location[`${code}_STARTED_AT`]),
        validTill: dateTimeInputValue(location[`${code}_VALID_TILL`]),
      },
    ]),
  ),
});

function locationPatchFromEditor(editor) {
  const { current, initial } = editor;
  const patch = { active: current.active };

  if (current.adminMailId !== initial.adminMailId) {
    patch.adminMailId = current.adminMailId;
  }

  if (current.localLanguageCode !== initial.localLanguageCode) {
    patch.localLanguageCode = current.localLanguageCode;
  }

  if (current.trialEligible !== initial.trialEligible) {
    patch.trialEligible = current.trialEligible;
  }

  if (current.trialStartedAt !== initial.trialStartedAt) {
    if (!current.trialStartedAt && initial.trialStartedAt) {
      throw new Error(
        "Trial start date cannot be cleared. Set it to a past date to expire the trial.",
      );
    }
    patch.trialStartedAt = dateTimeIsoValue(current.trialStartedAt);
  }

  patch.applications = {};
  for (const { code } of APPLICATIONS) {
    const currentDates = current.applications[code];
    const initialDates = initial.applications[code];
    const update = {};

    if (currentDates.paidOn !== initialDates.paidOn) {
      update.paidOn = dateTimeIsoValue(currentDates.paidOn);
      if (!currentDates.paidOn) {
        update.startedAt = null;
        update.validTill = null;
      }
    }

    if (Object.keys(update).length) patch.applications[code] = update;
  }

  if (!Object.keys(patch.applications).length) delete patch.applications;
  return patch;
}

function RootAdminPage() {
  const [storedSession] = useState(readStoredRootAdminSession);
  const [setupState, setSetupState] = useState("loading");
  const [setupError, setSetupError] = useState("");
  const [authToken, setAuthToken] = useState(storedSession?.token || "");
  const [rootAdmin, setRootAdmin] = useState(storedSession?.rootAdmin || null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(
    storedSession?.expiresAt || null,
  );
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [bootstrapForm, setBootstrapForm] = useState({
    key: "",
    email: "",
    password: "",
  });
  const [authBusy, setAuthBusy] = useState(false);
  const [tab, setTab] = useState(0);
  const [dataBusy, setDataBusy] = useState(false);
  const [locations, setLocations] = useState([]);
  const [pricing, setPricing] = useState([]);
  const [masterLocations, setMasterLocations] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [officerLocationCode, setOfficerLocationCode] = useState("");
  const [notice, setNotice] = useState(null);
  const [locationEditor, setLocationEditor] = useState(null);
  const [masterEditor, setMasterEditor] = useState(null);
  const [masterDeleteTarget, setMasterDeleteTarget] = useState(null);
  const [officerEditor, setOfficerEditor] = useState(null);
  const [officerDeleteTarget, setOfficerDeleteTarget] = useState(null);
  const [saveBusy, setSaveBusy] = useState(false);

  const publicRequest = useCallback(async (path, options = {}) => {
    const response = await fetch(apiUrl(path), {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || "The request could not be completed.");
    }
    return data;
  }, []);

  const adminRequest = useCallback(
    async (path, options = {}) => {
      const response = await fetch(apiUrl(path), {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
          ...(options.headers || {}),
        },
      });
      const data = await response.json();
      if (response.status === 401) {
        clearStoredRootAdminSession();
        setAuthToken("");
        setRootAdmin(null);
        setSessionExpiresAt(null);
      }
      if (!response.ok) {
        throw new Error(data.message || "The request could not be completed.");
      }
      return data;
    },
    [authToken],
  );

  useEffect(() => {
    let active = true;
    publicRequest("/api/root-admin/setup-status")
      .then((data) => {
        if (active) setSetupState(data.initialized ? "ready" : "bootstrap");
      })
      .catch((error) => {
        if (active) {
          setSetupState("error");
          setSetupError(error.message);
        }
      });
    return () => {
      active = false;
    };
  }, [publicRequest]);

  const loadAdminData = useCallback(async () => {
    setDataBusy(true);
    try {
      const [locationData, masterData, officerData] = await Promise.all([
        adminRequest("/api/root-admin/utility-locations"),
        adminRequest("/api/root-admin/location-master"),
        adminRequest(
          `/api/root-admin/officers?locationCode=${encodeURIComponent(officerLocationCode)}`,
        ),
      ]);
      setLocations(locationData.locations || []);
      setPricing(locationData.pricing || []);
      setMasterLocations(masterData.locations || []);
      setOfficers(officerData.officers || []);
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setDataBusy(false);
    }
  }, [adminRequest, officerLocationCode]);

  useEffect(() => {
    if (authToken) loadAdminData();
  }, [authToken, loadAdminData]);

  useEffect(() => {
    if (!authToken || !sessionExpiresAt) return undefined;
    const remainingTime = sessionExpiresAt - Date.now();
    if (remainingTime <= 0) {
      clearStoredRootAdminSession();
      setAuthToken("");
      setRootAdmin(null);
      setSessionExpiresAt(null);
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      clearStoredRootAdminSession();
      setAuthToken("");
      setRootAdmin(null);
      setSessionExpiresAt(null);
      setNotice({
        severity: "info",
        message: "Your root admin session expired. Please sign in again.",
      });
    }, remainingTime);
    return () => window.clearTimeout(timeoutId);
  }, [authToken, sessionExpiresAt]);

  const completeAuthentication = (data) => {
    const expiresAt = Date.now() + ROOT_ADMIN_SESSION_DURATION_MS;
    sessionStorage.setItem(
      ROOT_ADMIN_SESSION_STORAGE_KEY,
      JSON.stringify({
        token: data.token,
        rootAdmin: data.rootAdmin,
        expiresAt,
      }),
    );
    setAuthToken(data.token);
    setRootAdmin(data.rootAdmin);
    setSessionExpiresAt(expiresAt);
    setLoginForm({ email: data.rootAdmin.EMAIL, password: "" });
    setBootstrapForm((current) => ({ ...current, key: "", password: "" }));
    setNotice({ severity: "success", message: "Root admin access verified." });
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setAuthBusy(true);
    try {
      const data = await publicRequest("/api/root-admin/login", {
        method: "POST",
        body: JSON.stringify(loginForm),
      });
      completeAuthentication(data);
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleBootstrap = async (event) => {
    event.preventDefault();
    setAuthBusy(true);
    try {
      const data = await publicRequest("/api/root-admin/bootstrap", {
        method: "POST",
        headers: { "x-root-bootstrap-key": bootstrapForm.key },
        body: JSON.stringify({
          email: bootstrapForm.email,
          password: bootstrapForm.password,
        }),
      });
      setSetupState("ready");
      setBootstrapForm({ key: "", email: "", password: "" });
      completeAuthentication(data);
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    clearStoredRootAdminSession();
    setAuthToken("");
    setRootAdmin(null);
    setSessionExpiresAt(null);
    setLocations([]);
    setPricing([]);
    setMasterLocations([]);
    setOfficers([]);
  };

  const handleSaveLocation = async () => {
    if (!locationEditor) return;
    setSaveBusy(true);
    try {
      await adminRequest(
        `/api/root-admin/utility-locations/${locationEditor.row.ID}/access`,
        {
          method: "PATCH",
          body: JSON.stringify(locationPatchFromEditor(locationEditor)),
        },
      );
      setLocationEditor(null);
      setNotice({ severity: "success", message: "Location access updated." });
      await loadAdminData();
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleSaveMasterLocation = async () => {
    if (!masterEditor) return;
    setSaveBusy(true);
    try {
      const isEditing = Boolean(masterEditor.ID);
      await adminRequest(
        isEditing
          ? `/api/root-admin/location-master/${masterEditor.ID}`
          : "/api/root-admin/location-master",
        {
          method: isEditing ? "PATCH" : "POST",
          body: JSON.stringify({
            stateOffice: masterEditor.STATE_OFFICE,
            locationName: masterEditor.LOCATION_NAME,
            locationCode: masterEditor.LOCATION_CODE,
          }),
        },
      );
      setMasterEditor(null);
      setNotice({
        severity: "success",
        message: isEditing
          ? "Master location updated."
          : "Master location added.",
      });
      await loadAdminData();
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleDeleteMasterLocation = async () => {
    if (!masterDeleteTarget) return;
    setSaveBusy(true);
    try {
      await adminRequest(
        `/api/root-admin/location-master/${masterDeleteTarget.ID}`,
        { method: "DELETE" },
      );
      setMasterDeleteTarget(null);
      setNotice({ severity: "success", message: "Master location deleted." });
      await loadAdminData();
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleSaveOfficer = async () => {
    if (!officerEditor) return;
    setSaveBusy(true);
    try {
      await adminRequest(`/api/root-admin/officers/${officerEditor.ID}`, {
        method: "PATCH",
        body: JSON.stringify({
          locationCode: officerEditor.LOCATION_CODE,
          officerName: officerEditor.OFFICER_NAME,
          mailId: officerEditor.MAIL_ID,
          mobileNo: officerEditor.MOBILE_NO,
          role: officerEditor.ROLE,
          status: officerEditor.STATUS,
          empId: officerEditor.Emp_ID,
          designation: officerEditor.DESIGNATION,
        }),
      });
      setOfficerEditor(null);
      setNotice({ severity: "success", message: "Officer record updated." });
      await loadAdminData();
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setSaveBusy(false);
    }
  };

  const handleDeleteOfficer = async () => {
    if (!officerDeleteTarget) return;
    setSaveBusy(true);
    try {
      await adminRequest(`/api/root-admin/officers/${officerDeleteTarget.ID}`, {
        method: "DELETE",
      });
      setOfficerDeleteTarget(null);
      setNotice({ severity: "success", message: "Officer record deleted." });
      await loadAdminData();
    } catch (error) {
      setNotice({ severity: "error", message: error.message });
    } finally {
      setSaveBusy(false);
    }
  };

  const locationColumns = useMemo(
    () => [
      {
        field: "STATE_OFFICE",
        headerName: "State office",
        minWidth: 130,
        flex: 0.7,
      },
      {
        field: "LOCATION_NAME",
        headerName: "Location Name",
        minWidth: 190,
        flex: 1.2,
      },
      {
        field: "LOCATION_CODE",
        headerName: "Location Code",
        minWidth: 100,
        flex: 0.55,
      },
      {
        field: "ADMIN_MAIL_ID",
        headerName: "Admin Email",
        minWidth: 190,
        flex: 1.2,
      },
      {
        field: "ACTIVE",
        headerName: "App status",
        minWidth: 120,
        renderCell: ({ value }) => (
          <Chip
            size="small"
            color={String(value).toUpperCase() === "Y" ? "success" : "default"}
            label={String(value).toUpperCase() === "Y" ? "Active" : "Disabled"}
          />
        ),
      },
      {
        field: "TRIAL_ELIGIBLE",
        headerName: "Legacy access",
        minWidth: 120,
        renderCell: ({ value }) =>
          isSqlTrue(value) ? (
            <Check size="small" color="success" />
          ) : (
            <Clear size="small" color="warning" />
          ),
      },
      {
        field: "TRIAL_ENDS_AT",
        headerName: "Trial ends",
        minWidth: 170,
        flex: 0.8,
        renderCell: ({ value, row }) => {
          if (isSqlTrue(row.TRIAL_ELIGIBLE)) {
            return String(row.ACTIVE || "").toUpperCase() === "Y"
              ? "Legacy access"
              : "Awaiting activation";
          }
          if (value) return displayDate(value);
          return String(row.ACTIVE || "").toUpperCase() === "Y"
            ? "Trial not started"
            : "Awaiting activation";
        },
      },
      ...APPLICATIONS.map((application) => ({
        field: `${application.code}_STATUS`,
        headerName: application.name,
        minWidth: 200,
        valueGetter: (_, row) => row.applicationStatuses?.[application.code],
        renderCell: ({ value }) => {
          const status = APPLICATION_STATUSES[value];
          return status ? (
            <Chip size="small" label={status.label} color={status.color} />
          ) : (
            "Unavailable"
          );
        },
      })),
      {
        field: "isAllPaid",
        headerName: "All apps paid",
        type: "boolean",
        minWidth: 130,
      },
      {
        field: "actions",
        headerName: "Actions",
        width: 76,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Tooltip title="Edit location access and payment dates">
            <IconButton
              aria-label={`Edit ${row.LOCATION_NAME}`}
              onClick={() => {
                const form = getLocationForm(row);
                setLocationEditor({ row, initial: form, current: form });
              }}
            >
              <EditOutlinedIcon />
            </IconButton>
          </Tooltip>
        ),
      },
    ],
    [],
  );

  const masterColumns = useMemo(
    () => [
      {
        field: "STATE_OFFICE",
        headerName: "State office",
        minWidth: 150,
        flex: 0.8,
      },
      {
        field: "LOCATION_NAME",
        headerName: "Location name",
        minWidth: 240,
        flex: 1.4,
      },
      {
        field: "LOCATION_CODE",
        headerName: "Location code",
        minWidth: 140,
        flex: 0.8,
      },
      {
        field: "actions",
        headerName: "Actions",
        width: 110,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={0.25}>
            <Tooltip title="Edit location">
              <IconButton
                aria-label={`Edit ${row.LOCATION_NAME}`}
                onClick={() => setMasterEditor({ ...row })}
              >
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete location">
              <IconButton
                aria-label={`Delete ${row.LOCATION_NAME}`}
                color="error"
                onClick={() => setMasterDeleteTarget(row)}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [],
  );

  const officerColumns = useMemo(
    () => [
      { field: "LOCATION_CODE", headerName: "Location Code", minWidth: 100 },
      { field: "OFFICER_NAME", headerName: "Officer", minWidth: 180, flex: 1 },
      { field: "MAIL_ID", headerName: "Email", minWidth: 210, flex: 1.2 },
      { field: "MOBILE_NO", headerName: "Mobile", minWidth: 130 },
      { field: "ROLE", headerName: "Role", minWidth: 125 },
      {
        field: "STATUS",
        headerName: "Status",
        minWidth: 115,
        renderCell: ({ value }) => (
          <Chip
            size="small"
            color={
              String(value).toUpperCase() === "ACTIVE" ? "success" : "default"
            }
            label={value || "Unknown"}
          />
        ),
      },
      {
        field: "actions",
        headerName: "Actions",
        width: 110,
        sortable: false,
        filterable: false,
        renderCell: ({ row }) => (
          <Stack direction="row" spacing={0.25}>
            <Tooltip title="Edit officer">
              <IconButton
                aria-label={`Edit ${row.OFFICER_NAME}`}
                onClick={() => setOfficerEditor({ ...row })}
              >
                <EditOutlinedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Delete officer">
              <IconButton
                aria-label={`Delete ${row.OFFICER_NAME}`}
                color="error"
                onClick={() => setOfficerDeleteTarget(row)}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
      },
    ],
    [],
  );

  const updateLocationForm = (field, value) => {
    setLocationEditor((current) => ({
      ...current,
      current: { ...current.current, [field]: value },
    }));
  };

  const updateApplicationForm = (code, field, value) => {
    setLocationEditor((current) => ({
      ...current,
      current: {
        ...current.current,
        applications: {
          ...current.current.applications,
          [code]: {
            ...current.current.applications[code],
            [field]: value,
          },
        },
      },
    }));
  };

  if (setupState === "loading") {
    return (
      <Box className="root-admin-loading">
        <CircularProgress />
      </Box>
    );
  }

  if (setupState === "error") {
    return (
      <Box className="root-admin-auth-page">
        <Alert severity="error">
          {setupError} Apply `root_admin_migration.sql` before opening root
          administration.
        </Alert>
      </Box>
    );
  }

  if (!authToken) {
    const bootstrapMode = setupState === "bootstrap";
    return (
      <Box className="root-admin-auth-page">
        <Card className="root-admin-auth-card" elevation={5}>
          <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
            <Box className="root-admin-brand">
              <Box className="root-admin-brand-mark">
                <LockIcon />
              </Box>
              <Typography variant="overline" color="primary">
                IOCL Utility App
              </Typography>
            </Box>
            <Typography variant="h4" fontWeight={700} sx={{ mb: 1 }}>
              {bootstrapMode ? "Set up root access" : "Root admin sign in"}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              {bootstrapMode
                ? "Create the first root account using the one-time key configured on the server."
                : "Sign in with your separate root admin account to manage locations and officers."}
            </Typography>
            <Box
              component="form"
              onSubmit={bootstrapMode ? handleBootstrap : handleLogin}
              className="root-admin-form"
            >
              {bootstrapMode && (
                <TextField
                  label="One-time server setup key"
                  type="password"
                  value={bootstrapForm.key}
                  onChange={(event) =>
                    setBootstrapForm((current) => ({
                      ...current,
                      key: event.target.value,
                    }))
                  }
                  required
                  fullWidth
                  autoComplete="new-password"
                />
              )}
              <TextField
                label="Root admin email"
                type="email"
                value={bootstrapMode ? bootstrapForm.email : loginForm.email}
                onChange={(event) =>
                  bootstrapMode
                    ? setBootstrapForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    : setLoginForm((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                }
                required
                fullWidth
                autoComplete="username"
              />
              <TextField
                label="Password"
                type="password"
                value={
                  bootstrapMode ? bootstrapForm.password : loginForm.password
                }
                onChange={(event) =>
                  bootstrapMode
                    ? setBootstrapForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }))
                    : setLoginForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }))
                }
                required
                fullWidth
                inputProps={bootstrapMode ? { minLength: 6 } : undefined}
                autoComplete={
                  bootstrapMode ? "new-password" : "current-password"
                }
                helperText={
                  bootstrapMode ? "Use at least 6 characters." : undefined
                }
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={authBusy}
                fullWidth
              >
                {authBusy
                  ? "Verifying..."
                  : bootstrapMode
                    ? "Create root account"
                    : "Sign in securely"}
              </Button>
            </Box>
          </CardContent>
        </Card>
        <Snackbar
          open={Boolean(notice)}
          autoHideDuration={6000}
          onClose={() => setNotice(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        >
          <Alert
            severity={notice?.severity || "info"}
            onClose={() => setNotice(null)}
            variant="filled"
          >
            {notice?.message}
          </Alert>
        </Snackbar>
      </Box>
    );
  }

  const handleDialogClose = (event, reason) => {
    // Prevent closing when clicking/tapping outside the dialog
    if (reason && reason === "backdropClick") {
      return;
    }
    !saveBusy && setLocationEditor(null);
  };

  return (
    <Box className="root-admin-shell">
      <AppBar position="static" elevation={0} className="root-admin-appbar">
        <Toolbar className="root-admin-toolbar">
          <Box>
            <Typography variant="overline" sx={{ opacity: 0.8 }}>
              IOCL Utility App
            </Typography>
            <Typography variant="h6" fontWeight={700} lineHeight={1.2}>
              Root administration
            </Typography>
          </Box>
          <Box sx={{ flex: 1 }} />
          <Typography className="root-admin-user">
            {rootAdmin?.EMAIL}
          </Typography>
          <Tooltip title="Refresh data">
            <span>
              <IconButton
                color="inherit"
                onClick={loadAdminData}
                disabled={dataBusy}
                aria-label="Refresh admin data"
              >
                <RefreshIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Button
            color="inherit"
            startIcon={<LogoutIcon />}
            onClick={handleLogout}
          >
            Sign out
          </Button>
        </Toolbar>
      </AppBar>

      <Box className="root-admin-content">
        <Box className="root-admin-heading">
          <Box>
            <Typography variant="h4" fontWeight={700}>
              Administration
            </Typography>
            <Typography color="text.secondary">
              Manage location subscriptions, master locations, and officer
              access.
            </Typography>
          </Box>
          <Chip
            label="Root access verified"
            color="success"
            variant="outlined"
          />
        </Box>

        <Card className="root-admin-card" elevation={0}>
          <Tabs
            value={tab}
            onChange={(_, value) => setTab(value)}
            variant="scrollable"
            scrollButtons="auto"
            className="root-admin-tabs"
          >
            <Tab label="Location access & payment dates" />
            <Tab label="Location master" />
            <Tab label="Officer directory" />
          </Tabs>
          <Box className="root-admin-tab-content">
            {tab === 0 && (
              <Box>
                <Box className="root-admin-section-heading">
                  <Box>
                    <Typography variant="h6" fontWeight={700}>
                      Registered locations
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Activate locations and manage legacy access, trials, and
                      per-app payment validity.
                    </Typography>
                  </Box>
                </Box>
                <Stack
                  direction="row"
                  spacing={1}
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ mb: 2 }}
                >
                  {pricing.map((plan) => (
                    <Chip
                      key={plan.PLAN_CODE}
                      variant="outlined"
                      color={plan.IS_ACTIVE ? "primary" : "default"}
                      label={`${plan.PLAN_NAME}: ${formatPrice(plan.ANNUAL_PRICE)} / year${plan.IS_ACTIVE ? "" : " (hidden)"}`}
                    />
                  ))}
                </Stack>
                <Box className="root-admin-grid">
                  <DataGrid
                    rows={locations}
                    columns={locationColumns}
                    getRowId={(row) => row.ID}
                    loading={dataBusy}
                    disableRowSelectionOnClick
                    slots={{
                      toolbar: EditToolbar,
                    }}
                    initialState={{
                      pagination: { paginationModel: { pageSize: 10 } },
                    }}
                    pageSizeOptions={[10, 25, 50]}
                  />
                </Box>
              </Box>
            )}

            {tab === 1 && (
              <Box>
                <Box className="root-admin-section-heading">
                  <Box>
                    <Typography variant="h6" fontWeight={700}>
                      Location master
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Maintain the official location list used during
                      registration.
                    </Typography>
                  </Box>
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={() =>
                      setMasterEditor({
                        STATE_OFFICE: "",
                        LOCATION_NAME: "",
                        LOCATION_CODE: "",
                      })
                    }
                  >
                    Add location
                  </Button>
                </Box>
                <Box className="root-admin-grid">
                  <DataGrid
                    rows={masterLocations}
                    columns={masterColumns}
                    getRowId={(row) => row.ID}
                    loading={dataBusy}
                    disableRowSelectionOnClick
                    initialState={{
                      pagination: { paginationModel: { pageSize: 10 } },
                    }}
                    slots={{
                      toolbar: EditToolbar,
                    }}
                    pageSizeOptions={[10, 25, 50]}
                  />
                </Box>
              </Box>
            )}

            {tab === 2 && (
              <Box>
                <Box className="root-admin-section-heading root-admin-officer-heading">
                  <Box>
                    <Typography variant="h6" fontWeight={700}>
                      Officer directory
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Update officer details, roles, and active status.
                    </Typography>
                  </Box>
                  <FormControl
                    size="small"
                    className="root-admin-location-filter"
                  >
                    <InputLabel id="officer-location-filter-label">
                      Location
                    </InputLabel>
                    <Select
                      labelId="officer-location-filter-label"
                      value={officerLocationCode}
                      label="Location"
                      onChange={(event) =>
                        setOfficerLocationCode(event.target.value)
                      }
                    >
                      <MenuItem value="">All locations</MenuItem>
                      {locations.map((location) => (
                        <MenuItem
                          key={location.LOCATION_CODE}
                          value={location.LOCATION_CODE}
                        >
                          {location.LOCATION_NAME} ({location.LOCATION_CODE})
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
                <Box className="root-admin-grid">
                  <DataGrid
                    rows={officers}
                    columns={officerColumns}
                    getRowId={(row) => row.ID}
                    loading={dataBusy}
                    disableRowSelectionOnClick
                    initialState={{
                      pagination: { paginationModel: { pageSize: 10 } },
                    }}
                    slots={{
                      toolbar: EditToolbar,
                    }}
                    pageSizeOptions={[10, 25, 50]}
                  />
                </Box>
              </Box>
            )}
          </Box>
        </Card>
      </Box>

      <Dialog
        open={Boolean(locationEditor)}
        onClose={handleDialogClose}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Location access and payment details</DialogTitle>
        {locationEditor && (
          <>
            <DialogContent dividers>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {locationEditor.row.LOCATION_NAME} (
                {locationEditor.row.LOCATION_CODE})
              </Typography>
              <Stack spacing={2.5}>
                <FormControl fullWidth>
                  <InputLabel id="location-active-label">
                    Application access
                  </InputLabel>
                  <Select
                    labelId="location-active-label"
                    label="Application access"
                    value={locationEditor.current.active}
                    onChange={(event) =>
                      updateLocationForm("active", event.target.value)
                    }
                  >
                    <MenuItem value="Y">Enabled</MenuItem>
                    <MenuItem value="N">Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControlLabel
                  control={
                    <Switch
                      checked={locationEditor.current.trialEligible}
                      onChange={(event) =>
                        updateLocationForm(
                          "trialEligible",
                          event.target.checked,
                        )
                      }
                    />
                  }
                  label="Legacy access (no trial or payment required)"
                />
                <TextField
                  label="Admin email"
                  type="email"
                  fullWidth
                  value={locationEditor.current.adminMailId}
                  onChange={(event) =>
                    updateLocationForm("adminMailId", event.target.value)
                  }
                  InputLabelProps={{ shrink: true }}
                  helperText="Enter the admin email for this location."
                />
                <FormControl fullWidth>
                  <InputLabel id="location-language-label">
                    Default language
                  </InputLabel>
                  <Select
                    labelId="location-language-label"
                    label="Default language"
                    value={locationEditor.current.localLanguageCode}
                    onChange={(event) =>
                      updateLocationForm(
                        "localLanguageCode",
                        event.target.value,
                      )
                    }
                  >
                    {LANGUAGES.map((language) => (
                      <MenuItem key={language.code} value={language.code}>
                        {language.code === "en"
                          ? "English"
                          : `${language.name} (${language.native})`}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Box className="root-admin-date-grid">
                  <TextField
                    label="Trial started at"
                    type="datetime-local"
                    fullWidth
                    value={locationEditor.current.trialStartedAt}
                    onChange={(event) =>
                      updateLocationForm("trialStartedAt", event.target.value)
                    }
                    InputLabelProps={{ shrink: true }}
                    helperText="Enter local time; the end is set automatically to 30 days later. Dates remain NULL until the trial starts."
                  />
                  <TextField
                    label="Trial ends at (30 days later)"
                    type="datetime-local"
                    value={trialEndAfterThirtyDays(
                      locationEditor.current.trialStartedAt,
                    )}
                    InputLabelProps={{ shrink: true }}
                    InputProps={{ readOnly: true }}
                  />
                </Box>
                <Divider />
                <Typography variant="subtitle1" fontWeight={700}>
                  Per-application dates
                </Typography>
                {APPLICATIONS.map((application) => {
                  const dates =
                    locationEditor.current.applications[application.code];
                  return (
                    <Card
                      key={application.code}
                      variant="outlined"
                      className="root-admin-app-date-card"
                    >
                      <CardContent>
                        <Typography fontWeight={700} sx={{ mb: 2 }}>
                          {application.name}
                        </Typography>
                        <Box className="root-admin-date-grid">
                          {[["paidOn", "Paid on"]].map(([field, label]) => (
                            <TextField
                              key={field}
                              label={label}
                              type="datetime-local"
                              value={dates[field]}
                              onChange={(event) =>
                                updateApplicationForm(
                                  application.code,
                                  field,
                                  event.target.value,
                                )
                              }
                              InputLabelProps={{ shrink: true }}
                              helperText={
                                field === "paidOn"
                                  ? "Access starts on this date and ends one year later. Clear it to remove paid dates; unset dates remain NULL."
                                  : "Local time; stored as UTC."
                              }
                              size="small"
                            />
                          ))}
                        </Box>
                      </CardContent>
                    </Card>
                  );
                })}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={handleDialogClose} disabled={saveBusy}>
                Cancel
              </Button>
              <Button
                variant="contained"
                onClick={handleSaveLocation}
                disabled={saveBusy}
              >
                {saveBusy ? "Saving..." : "Save access"}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog
        open={Boolean(masterEditor)}
        onClose={() => !saveBusy && setMasterEditor(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {masterEditor?.ID ? "Edit master location" : "Add master location"}
        </DialogTitle>
        {masterEditor && (
          <>
            <DialogContent className="root-admin-dialog-form">
              <TextField
                label="State office"
                value={masterEditor.STATE_OFFICE}
                onChange={(event) =>
                  setMasterEditor((current) => ({
                    ...current,
                    STATE_OFFICE: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Location name"
                value={masterEditor.LOCATION_NAME}
                onChange={(event) =>
                  setMasterEditor((current) => ({
                    ...current,
                    LOCATION_NAME: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Location code"
                value={masterEditor.LOCATION_CODE || ""}
                onChange={(event) =>
                  setMasterEditor((current) => ({
                    ...current,
                    LOCATION_CODE: event.target.value,
                  }))
                }
                fullWidth
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setMasterEditor(null)} disabled={saveBusy}>
                Cancel
              </Button>
              <Button
                variant="contained"
                onClick={handleSaveMasterLocation}
                disabled={saveBusy}
              >
                Save location
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog
        open={Boolean(masterDeleteTarget)}
        onClose={() => !saveBusy && setMasterDeleteTarget(null)}
      >
        <DialogTitle>Delete master location?</DialogTitle>
        <DialogContent>
          <Typography>
            Delete {masterDeleteTarget?.LOCATION_NAME} from the master list? A
            location referenced by registered utility credentials cannot be
            deleted.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMasterDeleteTarget(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={handleDeleteMasterLocation}
            disabled={saveBusy}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(officerEditor)}
        onClose={() => !saveBusy && setOfficerEditor(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Edit officer record</DialogTitle>
        {officerEditor && (
          <>
            <DialogContent className="root-admin-dialog-form">
              <TextField
                label="Location code"
                value={officerEditor.LOCATION_CODE || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    LOCATION_CODE: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Officer name"
                value={officerEditor.OFFICER_NAME || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    OFFICER_NAME: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Email"
                type="email"
                value={officerEditor.MAIL_ID || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    MAIL_ID: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Mobile"
                value={officerEditor.MOBILE_NO || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    MOBILE_NO: event.target.value,
                  }))
                }
                required
                fullWidth
              />
              <TextField
                label="Employee ID"
                value={officerEditor.Emp_ID || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    Emp_ID: event.target.value,
                  }))
                }
                fullWidth
              />
              <TextField
                label="Designation"
                value={officerEditor.DESIGNATION || ""}
                onChange={(event) =>
                  setOfficerEditor((current) => ({
                    ...current,
                    DESIGNATION: event.target.value,
                  }))
                }
                fullWidth
              />
              <FormControl fullWidth>
                <InputLabel id="officer-role-label">Role</InputLabel>
                <Select
                  labelId="officer-role-label"
                  label="Role"
                  value={String(officerEditor.ROLE || "").toUpperCase()}
                  onChange={(event) =>
                    setOfficerEditor((current) => ({
                      ...current,
                      ROLE: event.target.value,
                    }))
                  }
                >
                  {["USER", "ADMIN", "SUPER_ADMIN", "SECURITY"].map((role) => (
                    <MenuItem value={role} key={role}>
                      {role.replace("_", " ")}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel id="officer-status-label">Status</InputLabel>
                <Select
                  labelId="officer-status-label"
                  label="Status"
                  value={String(officerEditor.STATUS || "").toUpperCase()}
                  onChange={(event) =>
                    setOfficerEditor((current) => ({
                      ...current,
                      STATUS: event.target.value,
                    }))
                  }
                >
                  <MenuItem value="ACTIVE">Active</MenuItem>
                  <MenuItem value="INACTIVE">Inactive</MenuItem>
                </Select>
              </FormControl>
            </DialogContent>
            <DialogActions>
              <Button
                onClick={() => setOfficerEditor(null)}
                disabled={saveBusy}
              >
                Cancel
              </Button>
              <Button
                variant="contained"
                onClick={handleSaveOfficer}
                disabled={saveBusy}
              >
                Save officer
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <Dialog
        open={Boolean(officerDeleteTarget)}
        onClose={() => !saveBusy && setOfficerDeleteTarget(null)}
      >
        <DialogTitle>Delete officer record?</DialogTitle>
        <DialogContent>
          <Typography>
            Permanently delete {officerDeleteTarget?.OFFICER_NAME}'s officer
            credential? This does not delete associated application records.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOfficerDeleteTarget(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={handleDeleteOfficer}
            disabled={saveBusy}
          >
            Delete officer
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(notice)}
        autoHideDuration={6000}
        onClose={() => setNotice(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          severity={notice?.severity || "info"}
          variant="filled"
          onClose={() => setNotice(null)}
          sx={{ width: "100%" }}
        >
          {notice?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default RootAdminPage;

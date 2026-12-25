import React, { useState, useEffect } from "react";
import { apiUrl } from "../api";
import { useSelector } from "react-redux";
import Table from "react-bootstrap/Table";
import "../css/page_layout.css";
import {
  Button,
  TextField,
  CircularProgress,
  Autocomplete,
  Typography,
  Checkbox,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
  Box,
  IconButton,
  InputAdornment,
} from "@mui/material";
import { DemoItem } from "@mui/x-date-pickers/internals/demo";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import dayjs from "dayjs";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import NavbarWorkerEntry from "../components/NavbarWorkerEntry";
import { Close, Search } from "@mui/icons-material";
import useBilingual from "../i18n/useBilingual";

function toTitleCase(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\b\w+/g, (word) => {
      if (/[A-Z]/.test(word.slice(1))) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    });
}

export default function LabourPassDashboard() {
  const t = useBilingual();
  const {
    labour_masterList,
    officerList,
    contractorList,
    locationCode,
    selectedTerminal,
    userType,
    userName,
    localLanguageCode,
  } = useSelector((state) => state.myApp);
  const locationName = selectedTerminal[selectedTerminal.length - 1];
  const [records, setRecords] = useState([]);
  const [recordsLaborsEntry, setRecordsLaborsEntry] = useState([]);
  const [saveLoader, setSaveLoader] = useState(false);
  const [contractor, setContractor] = useState("");
  const [labourName, setLabourName] = useState("");
  const [mobileNo, setMobileNo] = useState("");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [address, setAddress] = useState("");
  const [approvingOfficer, setApprovingOfficer] = useState("");
  const [purpose, setPurpose] = useState("");
  const [timeIn, setTimeIn] = useState("");
  const [searchContractor, setSearchContractor] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [approvingOfficer_1, setApprovingOfficer_1] = useState("");
  const [multiPurpose, setMultiPurpose] = useState("");
  const [multiTimeIn, setMultiTimeIn] = useState("");
  const [selectedLabourIds, setSelectedLabourIds] = useState([]);
  const [selectedForwardLabourIds, setSelectedForwardLabourIds] = useState([]);
  const [seaching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitting_1, setSubmitting_1] = useState(false);
  const [formType, setFormType] = useState("Multi");
  useEffect(() => {
    fetchLabourEntryRecords();
  }, []);
  const location_officerList = officerList.filter(
    (item) =>
      ["ADMIN", "SUPER_ADMIN"].includes(item.ROLE) && item.STATUS == "ACTIVE",
  );
  const checkIfOfficerListHasDuplicates =
    location_officerList.length !=
    [...new Set(location_officerList.map((item) => item["OFFICER_NAME"]))]
      .length;
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const tableRecords = records.filter((record) => {
    if (!normalizedTableSearch) return true;
    const request = recordsLaborsEntry.find(
      (item) => item.AADHAAR_NO === record.AADHAAR_NO,
    );
    return [
      ...Object.values(record),
      request?.APPROVING_OFFICER,
      request?.REQUEST_STATUS,
    ].some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(normalizedTableSearch),
    );
  });

  const FinalOfficerList = checkIfOfficerListHasDuplicates
    ? [
        ...new Set(
          location_officerList.map(
            (item) => `${item["OFFICER_NAME"]}(${item["Emp_ID"]})`,
          ),
        ),
      ]
    : [...new Set(location_officerList.map((item) => item["OFFICER_NAME"]))];

  const getTodayLabel = () =>
    new Date().toLocaleDateString("en-GB").replace(/\//g, "-");

  const officerName =
    approvingOfficer !== ""
      ? checkIfOfficerListHasDuplicates
        ? approvingOfficer.split("(")[0].trim()
        : approvingOfficer
      : "";
  const mailID =
    approvingOfficer !== ""
      ? checkIfOfficerListHasDuplicates
        ? officerList.find(
            (item) =>
              item.OFFICER_NAME.toLowerCase().trim() ===
              approvingOfficer.split("(")[0].toLowerCase().trim(),
          )?.MAIL_ID || ""
        : officerList.find(
            (item) =>
              item.OFFICER_NAME.toLowerCase().trim() ===
              approvingOfficer.toLowerCase().trim(),
          )?.MAIL_ID || ""
      : "";

  const selectedOfficerName =
    approvingOfficer_1 !== ""
      ? checkIfOfficerListHasDuplicates
        ? approvingOfficer_1.split("(")[0].trim()
        : approvingOfficer_1
      : "";
  const selectedOfficerMail =
    approvingOfficer_1 !== ""
      ? checkIfOfficerListHasDuplicates
        ? officerList.find(
            (item) =>
              item.OFFICER_NAME.toLowerCase().trim() ===
              approvingOfficer_1.split("(")[0].toLowerCase().trim(),
          )?.MAIL_ID || ""
        : officerList.find(
            (item) =>
              item.OFFICER_NAME.toLowerCase().trim() ===
              approvingOfficer_1.toLowerCase().trim(),
          )?.MAIL_ID || ""
      : "";
  const toggleLabourSelection = (record) => {
    setSelectedLabourIds((current) =>
      current.includes(record.ID)
        ? current.filter((id) => id !== record.ID)
        : [...current, record.ID],
    );
  };

  const handleReset = () => {
    setContractor("");
    setLabourName("");
    setMobileNo("");
    setAadhaarNo("");
    setAddress("");
    setPurpose("");
    setTimeIn("");
    setApprovingOfficer("");
  };
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (userType !== "Contractor" && !contractor) {
      alert("Please select contractor.");
      return;
    }
    if (!labourName) {
      alert("Please select/enter labour name.");
      return;
    }
    const labourAlreadyRequestedToday = recordsLaborsEntry.filter(
      (val) => val["AADHAAR_NO"] == aadhaarNo,
    );
    if (labourAlreadyRequestedToday.length > 0) {
      alert("This labour name has already been requested today.");
      return;
    }
    if (!mobileNo) {
      alert("Please select/enter mobile no.");
      return;
    }
    if (!/^[0-9]{10}$/.test(mobileNo)) {
      alert("Mobile No should be exactly 10 digits.");
      return;
    }
    if (!aadhaarNo) {
      alert("Please select/enter aadhaar no.");
      return;
    }
    if (!address) {
      alert("Please select/enter address.");
      return;
    }
    if (!purpose) {
      alert("Please enter purpose.");
      return;
    }
    if (!timeIn) {
      alert("Please enter timeIn.");
      return;
    }
    if (!officerName) {
      alert("Please select approving officer.");
      return;
    }
    setSubmitting(true);
    setSaveLoader(true);
    try {
      const response = await fetch(apiUrl("/api/labour-pass-requests"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationCode: String(locationCode),
          contractor: userType === "Contractor" ? userName : contractor,
          purpose,
          timeIn,
          approvingOfficer: officerName,
          mailID,
          labours: [
            {
              labourName,
              mobileNo,
              aadhaarNo,
              address,
            },
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Unable to submit request.");
      fetchLabourEntryRecords();
      alert(`Request sent to ${officerName} for approval.`);
      handleReset();
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
      setSubmitting(false);
    }
  };

  const submitSelectedLabours = async () => {
    const selectedLabours = records.filter((record) =>
      selectedLabourIds.includes(record.ID),
    );
    if (!selectedLabours.length) return alert("Select at least one labour.");
    if (
      !multiPurpose ||
      !multiTimeIn ||
      !selectedOfficerName ||
      !selectedOfficerMail
    ) {
      return alert(
        "Enter purpose, time in and select an approving officer first.",
      );
    }

    setSubmitting_1(true);
    setSaveLoader(true);
    try {
      const response = await fetch(apiUrl("/api/labour-pass-requests"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationCode: String(locationCode),
          contractor: userType === "Contractor" ? userName : searchContractor,
          purpose: multiPurpose,
          timeIn: multiTimeIn,
          approvingOfficer: selectedOfficerName,
          mailID: selectedOfficerMail,
          labours: selectedLabours.map((record) => ({
            labourName: record.LABOUR_NAME,
            mobileNo: record.MOBILE_NO,
            aadhaarNo: record.AADHAAR_NO,
            address: record.ADDRESS,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Unable to submit request.");
      fetchLabourEntryRecords();
      alert(`Request sent to ${selectedOfficerName} for approval.`);
      setSelectedLabourIds([]);
      setMultiPurpose("");
      setMultiTimeIn("");
      setApprovingOfficer_1("");
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
      setSubmitting_1(false);
    }
  };

  const forwardSelectedRequest = async () => {
    const selectedRequests = recordsLaborsEntry.filter(
      (item) =>
        selectedForwardLabourIds.includes(item.ID) &&
        item.REQUEST_STATUS === "PENDING",
    );
    const requestTokens = [
      ...new Set(
        selectedRequests.map((item) => item.REQUEST_TOKEN).filter(Boolean),
      ),
    ];
    if (!selectedOfficerName || !selectedOfficerMail) {
      alert("Select the next approving officer first.");
      return;
    }
    requestTokens.forEach(async (token, index) => {
      try {
        setSaveLoader(true);
        const response = await fetch(
          apiUrl(`/api/labour-pass-requests/${token}/forward`),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              approvingOfficer: selectedOfficerName,
              mailID: selectedOfficerMail,
            }),
          },
        );
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Unable to forward request.");
        await fetchLabourEntryRecords();
        setSelectedForwardLabourIds([]);
        setApprovingOfficer_1("");
        requestTokens.length === index + 1
          ? alert(`Request forwarded to ${data.approvingOfficer} for approval.`)
          : null;
      } catch (error) {
        alert(error.message);
      } finally {
        setSaveLoader(false);
      }
    });
  };
  const fetchRecords = async () => {
    setSaveLoader(true);
    setSearching(true);
    try {
      const params = new URLSearchParams();
      params.append("location_code", String(locationCode));
      if (searchContractor) {
        params.append("contractor", searchContractor);
      } else if (userType === "Contractor") {
        params.append("contractor", userName);
      }

      const url = apiUrl(`/api/labour-master-data?${params.toString()}`);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();
      const zlist = Array.isArray(data) ? data : [];
      setRecords(zlist);
      // zlist.length == 0
      //   ? alert("No records found matching the search criteria.")
      //   : null;
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
      setSearching(false);
    }
  };

  const fetchLabourEntryRecords = async () => {
    try {
      const params = new URLSearchParams();
      params.append("location_code", String(locationCode));

      if (searchContractor) {
        params.append("contractor", searchContractor);
      } else if (userType === "Contractor") {
        params.append("contractor", userName);
      }
      params.append(
        "fetchdate",
        getTodayLabel().split("-").reverse().join("-"),
      );

      const url = apiUrl(`/api/labour-pass-requests?${params.toString()}`);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();
      const zlist = Array.isArray(data) ? data : [];
      setRecordsLaborsEntry(zlist);
      // zlist.length == 0
      //   ? alert("No records found matching the search criteria.")
      //   : null;
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
      setSearching(false);
    }
  };
  const selected_labour_masterList =
    labour_masterList.length > 0
      ? labour_masterList.filter(
          (ele) =>
            ele.CONTRACTOR.toLowerCase() ==
            (userType == "Contractor"
              ? userName.toLowerCase()
              : contractor.toLowerCase()),
        )
      : [];
  const MultiForm = (
    <div
      className="d-flex flex-column justify-content-center align-items-center w-100"
      style={{ borderTop: "1px solid black" }}
    >
      <Typography
        variant="h5"
        className="px-2 px-lg-0 text-center"
        style={{ borderBottom: "1px dashed black", width: "90%" }}
      >
        {t("Multiple Worker Pass Request")}
      </Typography>

      <div className="d-flex flex-wrap justify-content-center align-items-end w-100 p-2 p-lg-0 gap-4 m-3 mb-2">
        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
          }}
        >
          <Typography>{t("Location Name")}</Typography>
          <TextField
            fullWidth
            variant="outlined"
            value={locationName}
            style={{ backgroundColor: "white" }}
            size="small"
            disabled
            sx={{
              "& .MuiOutlinedInput-root": {
                paddingTop: "1px !important", // Reducer top whitespace
                paddingBottom: "1px !important", // Keeps it centered vertically
              },
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
                fontFamily: "Lucida Sans",
                backgroundColor: "white",
              },
              "& .MuiInputBase-input::placeholder": {
                fontFamily: "Lucida Sans",
                fontSize: "0.8rem", // Optional: adjust placeholder size
                fontStyle: "italic", // Optional: make placeholder italicized
                textTransform: "none",
              },
            }}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
          }}
        >
          <Typography>{t("Contractor")}</Typography>
          <Autocomplete
            name="Search Contractor"
            className="w-100"
            value={
              userType === "Contractor"
                ? userName
                : searchContractor !== ""
                  ? searchContractor
                  : null
            }
            disabled={userType === "Contractor"}
            onChange={(event, newValue) => {
              newValue !== null
                ? setSearchContractor(newValue)
                : setSearchContractor("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            options={
              contractorList.length > 0
                ? [
                    ...new Set(
                      contractorList
                        .filter((item) => item.STATUS == "ACTIVE")
                        .map((item) =>
                          toTitleCase(item["CONTRACTOR_NAME"].trim()),
                        ),
                    ),
                  ]
                : []
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={"Select Contractor from Dropdown"}
                InputLabelProps={{
                  ...params.InputLabelProps,
                  shrink: true,
                }}
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Button
          color="primary"
          variant="contained"
          style={{ width: 220 }}
          disabled={seaching}
          onClick={(e) => {
            if (searchContractor !== "" || userType === "Contractor") {
              fetchRecords(e);
              fetchLabourEntryRecords();
            } else {
              alert("No contractor is selected!");
            }
          }}
        >
          {seaching ? "Searching..." : "SEARCH RECORDS"}
        </Button>

        <Button
          color="primary"
          variant="outlined"
          style={{ width: 220, backgroundColor: "white" }}
          onClick={(e) => {
            setRecords([]);
            setSearchContractor("");
            setSelectedLabourIds([]);
          }}
        >
          CLEAR VIEW
        </Button>
      </div>

      <div className="d-flex flex-wrap justify-content-center align-items-end w-100 p-2 p-lg-0 gap-4 m-1 mb-3">
        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
          }}
        >
          <Typography>{t("Purpose of Request")}</Typography>
          <TextField
            fullWidth
            variant="outlined"
            multiline
            value={multiPurpose}
            style={{ backgroundColor: "white" }}
            placeholder={"Type Purpose..."}
            onChange={(e) =>
              setMultiPurpose(e.target.value ? e.target.value : "")
            }
            sx={{
              "& .MuiOutlinedInput-root": {
                paddingTop: "10px !important", // Reducer top whitespace
                paddingBottom: "10px !important", // Keeps it centered vertically
              },
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
                fontFamily: "Lucida Sans",
                backgroundColor: "white",
              },
              "& .MuiInputBase-input::placeholder": {
                fontFamily: "Lucida Sans",
                fontSize: "0.8rem", // Optional: adjust placeholder size
                fontStyle: "italic", // Optional: make placeholder italicized
                textTransform: "none",
              },
            }}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
          }}
        >
          <Typography>{t("Time In")}</Typography>
          <div style={{ backgroundColor: "white" }}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoItem>
                <TimePicker
                  value={multiTimeIn ? dayjs(multiTimeIn, "HH:mm:ss") : null}
                  format="HH:mm:ss"
                  onChange={(newValue) => {
                    if (newValue) {
                      setMultiTimeIn(newValue.format("HH:mm:ss"));
                    } else {
                      setMultiTimeIn("");
                    }
                  }}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      sx: {
                        "& .MuiInputBase-input": {
                          fontSize: "1rem",
                          paddingTop: "10px !important", // Reduces extra top whitespace
                          paddingBottom: "10px !important", // Keeps it centered vertically
                          fontFamily: "Lucida Sans",
                          color: "black",
                        },
                        "& input::placeholder": {
                          fontFamily: "Lucida Sans",
                          fontSize: "0.8rem", // Optional: adjust placeholder size
                          fontStyle: "italic", // Optional: make placeholder italicized
                        },
                      },
                    },
                  }}
                />
              </DemoItem>
            </LocalizationProvider>
          </div>
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
          }}
        >
          <Typography>{t("Approving Officer")}</Typography>
          <Autocomplete
            className="w-100"
            options={FinalOfficerList.map((value) => toTitleCase(value.trim()))}
            name="Select Approving Name"
            value={approvingOfficer_1 !== "" ? approvingOfficer_1 : null}
            isOptionEqualToValue={(option, value) => option === value}
            onChange={(e, newValue) =>
              newValue !== null
                ? setApprovingOfficer_1(newValue)
                : setApprovingOfficer_1("")
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="Select Location Code"
                InputLabelProps={{
                  ...params.InputLabelProps,
                  shrink: true,
                }}
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Button
          color="success"
          variant="contained"
          // sx={{ m: 2, mt: { xs: 0, lg: 4 } }}
          style={{ width: 220 }}
          disabled={submitting_1 || selectedLabourIds.length === 0}
          onClick={submitSelectedLabours}
        >
          {submitting_1 ? "Submitting..." : "SUBMIT SELECTED"}
        </Button>
        <Button
          color="warning"
          variant="outlined"
          // sx={{ m: 2, mt: { xs: 0, lg: 4 } }}
          style={{ width: 220, backgroundColor: "white" }}
          disabled={saveLoader || !selectedForwardLabourIds.length}
          onClick={forwardSelectedRequest}
        >
          FORWARD REQUEST
        </Button>
      </div>

      <div className="ttes_table_view permit-display-table-wrap">
        <Table bordered hover striped className="ttes_table">
          <thead className="table-head">
            <tr>
              <th
                colSpan={8}
                style={{
                  border: 0,
                  padding: "10px 12px",
                  backgroundColor: "#f8fafc",
                }}
              >
                <div className="d-flex align-items-center justify-content-start flex-wrap gap-2">
                  <TextField
                    value={tableSearch}
                    onChange={(event) => setTableSearch(event.target.value)}
                    placeholder="Search contractor, worker, mobile, Aadhaar..."
                    aria-label="Search labour pass records"
                    size="small"
                    variant="outlined"
                    sx={{
                      width: "min(100%, 480px)",
                      "& .MuiOutlinedInput-root": {
                        borderRadius: "10px",
                        backgroundColor: "#fff",
                        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.08)",
                      },
                      "& .MuiInputBase-input": {
                        fontFamily: "Lucida Sans",
                        fontSize: "0.875rem",
                        padding: "10px 8px",
                      },
                      "& .MuiInputBase-input::placeholder": {
                        opacity: 0.7,
                        fontSize: "0.8rem",
                      },
                    }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <Search fontSize="small" color="action" />
                        </InputAdornment>
                      ),
                      endAdornment: tableSearch ? (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            aria-label="Clear table search"
                            onClick={() => setTableSearch("")}
                            edge="end"
                          >
                            <Close fontSize="small" />
                          </IconButton>
                        </InputAdornment>
                      ) : null,
                    }}
                  />
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontWeight: 600, whiteSpace: "nowrap" }}
                  >
                    {normalizedTableSearch
                      ? `${tableRecords.length} matching ${tableRecords.length === 1 ? "record" : "records"}`
                      : `${tableRecords.length} ${tableRecords.length === 1 ? "record" : "records"}`}
                  </Typography>
                </div>
              </th>
            </tr>
            <tr>
              <th style={{ width: 250, textTransform: "uppercase" }}>
                {t("Contractor")}
              </th>
              <th style={{ width: 120, textTransform: "uppercase" }}>
                {t("Select")}
                <Checkbox
                  size="small"
                  checked={
                    records.length > 0 &&
                    records.filter(
                      (record) =>
                        !recordsLaborsEntry.find(
                          (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                        )?.REQUEST_STATUS,
                    ).length > 0 &&
                    selectedLabourIds.length ===
                      records.filter(
                        (record) =>
                          !recordsLaborsEntry.find(
                            (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                          )?.REQUEST_STATUS,
                      ).length
                  }
                  indeterminate={
                    selectedLabourIds.length > 0 &&
                    selectedLabourIds.length <
                      records.filter(
                        (record) =>
                          !recordsLaborsEntry.find(
                            (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                          )?.REQUEST_STATUS,
                      ).length
                  }
                  onChange={(event) => {
                    const eligibleRecords = records.filter(
                      (record) =>
                        !recordsLaborsEntry.find(
                          (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                        )?.REQUEST_STATUS,
                    );
                    setSelectedLabourIds(
                      event.target.checked
                        ? eligibleRecords.map((record) => record.ID)
                        : [],
                    );
                  }}
                />
              </th>
              <th style={{ width: 250, textTransform: "uppercase" }}>
                {t("Worker Name")}
              </th>
              <th style={{ width: 200, textTransform: "uppercase" }}>
                {t("Mobile No")}
              </th>
              <th style={{ width: 200, textTransform: "uppercase" }}>
                {t("Aadhaar No")}
              </th>
              <th style={{ flex: 1, textTransform: "uppercase" }}>
                {t("Address")}
              </th>
              <th style={{ width: 250, textTransform: "uppercase" }}>
                {t("Approving Officer")}
              </th>
              <th style={{ width: 200, textTransform: "uppercase" }}>
                {t("Approval Status")}
              </th>
            </tr>
          </thead>
          <tbody>
            {Array.from(
              {
                length:
                  tableRecords.length > 0
                    ? tableRecords.length
                    : normalizedTableSearch
                      ? 1
                      : 6,
              },
              (_, i) => {
                if (normalizedTableSearch && tableRecords.length === 0) {
                  return (
                    <tr key="no-matches">
                      <td
                        colSpan={8}
                        style={{
                          padding: "24px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        No records match “{tableSearch.trim()}”.
                      </td>
                    </tr>
                  );
                }

                const record = tableRecords[i];
                const requestStatus = record
                  ? recordsLaborsEntry.find(
                      (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                    )?.REQUEST_STATUS || ""
                  : "";
                const labour_id = record
                  ? recordsLaborsEntry.find(
                      (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                    )?.ID || ""
                  : "";
                return (
                  <tr key={i}>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["CONTRACTOR"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? (
                        <Checkbox
                          checked={
                            selectedLabourIds.includes(record.ID) ||
                            selectedForwardLabourIds.includes(labour_id)
                          }
                          onChange={() => (
                            <>
                              {requestStatus === "" ||
                              requestStatus === "REJECTED"
                                ? toggleLabourSelection(record)
                                : ""}
                              {requestStatus === "PENDING"
                                ? setSelectedForwardLabourIds((prev) =>
                                    selectedForwardLabourIds.includes(labour_id)
                                      ? prev.filter((id) => id !== labour_id)
                                      : [...prev, labour_id],
                                  )
                                : null}
                            </>
                          )}
                          disabled={requestStatus === "APPROVED"}
                        />
                      ) : (
                        ""
                      )}
                      {record ? i + 1 : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["LABOUR_NAME"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["MOBILE_NO"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["AADHAAR_NO"] : ""}
                    </td>
                    <td
                      style={{ textAlign: "center", overflowWrap: "anywhere" }}
                    >
                      {record ? record["ADDRESS"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record
                        ? recordsLaborsEntry.find(
                            (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                          )?.APPROVING_OFFICER || ""
                        : ""}
                    </td>
                    <td
                      style={{
                        textAlign: "center",
                        fontWeight: "bold",
                        color: record
                          ? recordsLaborsEntry.find(
                              (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                            )?.REQUEST_STATUS === "PENDING"
                            ? "blue"
                            : recordsLaborsEntry.find(
                                  (item) =>
                                    item.AADHAAR_NO === record.AADHAAR_NO,
                                )?.REQUEST_STATUS === "APPROVED"
                              ? "green"
                              : "black"
                          : "black",
                      }}
                    >
                      {record
                        ? recordsLaborsEntry.find(
                            (item) => item.AADHAAR_NO === record.AADHAAR_NO,
                          )?.REQUEST_STATUS || ""
                        : ""}
                    </td>
                  </tr>
                );
              },
            )}
          </tbody>
        </Table>
      </div>
    </div>
  );

  const SingleForm = (
    <div className="d-flex flex-column justify-content-center align-items-center w-100">
      <Typography
        className="px-2 px-lg-0 text-center"
        variant="h5"
        style={{ borderBottom: "1px dashed black", width: "90%" }}
      >
        {t("Single Worker Pass Request")}
      </Typography>
      <Typography
        variant="h7"
        className="px-2 px-lg-0 text-center"
        style={{ borderBottom: "1px dashed black", width: "90%" }}
      >
        If the Worker is new and expected to come regularly, please add in the
        Contractor Master Data for ease of apply.
      </Typography>
      <div
        className={`d-flex flex-wrap justify-content-center ${localLanguageCode && localLanguageCode !== "en" ? "align-items-end" : "align-items-center"} w-100 p-2`}
      >
        {saveLoader ? (
          <CircularProgress
            color="success"
            sx={{
              position: "fixed",
              zIndex: 2000,
              transform: "translate(-50%, -50%)",
              left: "45%",
              top: "40%",
              zoom: 3,
            }}
          />
        ) : null}
        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Location Name")}</Typography>
          <TextField
            fullWidth
            variant="outlined"
            value={locationName}
            style={{ backgroundColor: "white" }}
            size="small"
            disabled
            sx={{
              "& .MuiOutlinedInput-root": {
                paddingTop: "1px !important", // Reducer top whitespace
                paddingBottom: "1px !important", // Keeps it centered vertically
              },
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
                fontFamily: "Lucida Sans",
                backgroundColor: "white",
              },
              "& .MuiInputBase-input::placeholder": {
                fontFamily: "Lucida Sans",
                fontSize: "0.8rem", // Optional: adjust placeholder size
                fontStyle: "italic", // Optional: make placeholder italicized
                textTransform: "none",
              },
            }}
          />
        </Box>
        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Contractor Name")}</Typography>
          <Autocomplete
            className="w-100"
            options={
              contractorList.length > 0
                ? [
                    ...new Set(
                      contractorList
                        .filter((item) => item.STATUS == "ACTIVE")
                        .map((item) =>
                          toTitleCase(item["CONTRACTOR_NAME"].trim()),
                        ),
                    ),
                  ]
                : []
            }
            name="contractor"
            value={
              userType === "Contractor"
                ? userName
                : contractor !== ""
                  ? contractor
                  : null
            }
            disabled={userType === "Contractor"}
            freeSolo
            isOptionEqualToValue={(option, value) =>
              String(option).toLowerCase() === String(value).toLowerCase()
            }
            onInputChange={(event, newValue, reason) => {
              newValue !== null
                ? setContractor(toTitleCase(newValue))
                : setContractor("");
            }}
            onChange={(e, newValue) =>
              newValue !== null ? setContractor(newValue) : setContractor("")
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={"Select Contractor from Dropdown"}
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Worker Name")}</Typography>
          <Autocomplete
            name="labourName"
            className="w-100"
            value={labourName !== "" ? labourName : null}
            isOptionEqualToValue={(option, value) => option === value}
            onInputChange={(event, newValue, reason) => {
              newValue !== null
                ? setLabourName(toTitleCase(newValue))
                : setLabourName("");
            }}
            onChange={(event, newValue) => {
              newValue !== null ? setLabourName(newValue) : setLabourName("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={contractor == ""}
            options={
              selected_labour_masterList.length > 0
                ? [
                    ...new Set(
                      selected_labour_masterList.map((item) =>
                        toTitleCase(item["LABOUR_NAME"].trim()),
                      ),
                    ),
                  ]
                : []
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={
                  contractor == ""
                    ? "Select Contractor First"
                    : "Select From Dropdown or Type For New..."
                }
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Mobile No (10-digit)")}</Typography>
          <Autocomplete
            name="Mobile No"
            className="w-100"
            value={mobileNo !== "" ? mobileNo : null}
            isOptionEqualToValue={(option, value) => option === value}
            onInputChange={(event, newValue) => {
              newValue !== null
                ? setMobileNo(newValue.replace(/\D/g, ""))
                : setMobileNo("");
            }}
            onChange={(event, newValue) => {
              newValue !== null
                ? setMobileNo(newValue.replace(/\D/g, ""))
                : setMobileNo("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={labourName == ""}
            options={
              labour_masterList.length > 0
                ? [
                    ...new Set(
                      labour_masterList
                        .filter(
                          (ele) =>
                            ele.LABOUR_NAME == labourName && ele.MOBILE_NO,
                        )
                        .map((item) => item["MOBILE_NO"]),
                    ),
                  ]
                : []
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                type="text"
                inputProps={{
                  ...params.inputProps,
                  inputMode: "numeric",
                  maxLength: 10,
                }}
                placeholder={
                  labourName == ""
                    ? "Select Worker Name First"
                    : "Select From Dropdown or Type For New..."
                }
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>
        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Aadhaar No / ID Proof No")}</Typography>
          <Autocomplete
            name="Aadhaar No"
            className="w-100"
            value={aadhaarNo !== "" ? aadhaarNo : null}
            isOptionEqualToValue={(option, value) => option === value}
            onInputChange={(event, newValue) => {
              newValue !== null
                ? setAadhaarNo(newValue.toLocaleUpperCase())
                : setAadhaarNo("");
            }}
            onChange={(event, newValue) => {
              newValue !== null ? setAadhaarNo(newValue) : setAadhaarNo("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={labourName == ""}
            options={
              labour_masterList.length > 0
                ? [
                    ...new Set(
                      labour_masterList
                        .filter(
                          (ele) =>
                            ele.LABOUR_NAME == labourName && ele.AADHAAR_NO,
                        )
                        .map((item) => item["AADHAAR_NO"]),
                    ),
                  ]
                : []
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder={
                  labourName == ""
                    ? "Select Worker Name First"
                    : "Select From Dropdown or Type For New..."
                }
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Address")}</Typography>
          <Autocomplete
            name="address"
            className="w-100"
            value={address !== "" ? address : null}
            isOptionEqualToValue={(option, value) => option === value}
            onInputChange={(event, newValue) => {
              newValue !== null ? setAddress(newValue) : setAddress("");
            }}
            onChange={(event, newValue) => {
              newValue !== null ? setAddress(newValue) : setAddress("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={labourName == ""}
            options={
              labour_masterList.length > 0
                ? [
                    ...new Set(
                      labour_masterList
                        .filter(
                          (ele) => ele.LABOUR_NAME == labourName && ele.ADDRESS,
                        )
                        .map((item) => item["ADDRESS"]),
                    ),
                  ]
                : []
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                multiline
                placeholder={
                  labourName == ""
                    ? "Select Worker Name First"
                    : "Select From Dropdown or Type For New..."
                }
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& .MuiInputBase-input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Purpose")}</Typography>
          <TextField
            fullWidth
            variant="outlined"
            multiline
            value={purpose}
            style={{ backgroundColor: "white" }}
            placeholder={"Type Purpose..."}
            onChange={(e) => setPurpose(e.target.value ? e.target.value : "")}
            sx={{
              "& .MuiOutlinedInput-root": {
                paddingTop: "10px !important", // Reducer top whitespace
                paddingBottom: "10px !important", // Keeps it centered vertically
              },
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
                fontFamily: "Lucida Sans",
                backgroundColor: "white",
              },
              "& .MuiInputBase-input::placeholder": {
                fontFamily: "Lucida Sans",
                fontSize: "0.8rem", // Optional: adjust placeholder size
                fontStyle: "italic", // Optional: make placeholder italicized
                textTransform: "none",
              },
            }}
          />
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Time In")}</Typography>
          <div style={{ backgroundColor: "white" }}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoItem>
                <TimePicker
                  value={timeIn ? dayjs(timeIn, "HH:mm:ss") : null}
                  format="HH:mm:ss"
                  onChange={(newValue) => {
                    if (newValue) {
                      setTimeIn(newValue.format("HH:mm:ss"));
                    } else {
                      setTimeIn("");
                    }
                  }}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      sx: {
                        "& .MuiInputBase-input": {
                          fontSize: "1rem",
                          paddingTop: "10px !important", // Reduces extra top whitespace
                          paddingBottom: "10px !important", // Keeps it centered vertically
                          fontFamily: "Lucida Sans",
                          color: "black",
                        },
                        "& input::placeholder": {
                          fontFamily: "Lucida Sans",
                          fontSize: "0.8rem", // Optional: adjust placeholder size
                          fontStyle: "italic", // Optional: make placeholder italicized
                        },
                      },
                    },
                  }}
                />
              </DemoItem>
            </LocalizationProvider>
          </div>
        </Box>

        <Box
          sx={{
            maxWidth: { xs: "100%", lg: "350px" },
            width: "100%",
            margin: 1,
          }}
        >
          <Typography>{t("Approving Officer")}</Typography>
          <Autocomplete
            className="w-100"
            options={FinalOfficerList.map((value) => toTitleCase(value.trim()))}
            name="Location Code"
            value={approvingOfficer !== "" ? approvingOfficer : null}
            isOptionEqualToValue={(option, value) => option === value}
            onChange={(e, newValue) =>
              newValue !== null
                ? setApprovingOfficer(newValue)
                : setApprovingOfficer("")
            }
            sx={{
              // 1. Increase font size of the placeholder/input text
              "& .MuiInputBase-input": {
                fontSize: "1rem",
              },
              "& .MuiOutlinedInput-root": {
                paddingTop: "2px !important", // Reducer top whitespace
                paddingBottom: "2px !important", // Keeps it centered vertically
              },
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="Select Location Code"
                InputProps={{
                  ...params.InputProps,
                  style: {
                    fontFamily: "Lucida Sans",
                    backgroundColor: "white",
                  },
                  sx: {
                    "& input::placeholder": {
                      fontFamily: "Lucida Sans",
                      fontSize: "0.8rem", // Optional: adjust placeholder size
                      fontStyle: "italic", // Optional: make placeholder italicized
                    },
                  },
                }}
              />
            )}
          />
        </Box>
      </div>
      <div
        className="d-flex flex-sm-row justify-content-center align-items-center position-relative pt-0"
        style={{ borderTop: "1px dashed", width: "90%" }}
      >
        <Button
          color="primary"
          variant="contained"
          sx={{ m: 1 }}
          style={{ width: 200 }}
          disabled={submitting}
          onClick={handleSubmit}
        >
          {submitting ? "Submitting..." : "SUBMIT"}
        </Button>
      </div>
    </div>
  );

  return (
    <div
      className={
        "d-flex flex-column justify-content-start align-items-center w-100 h-100"
      }
    >
      <NavbarWorkerEntry />

      <FormControl
        className="d-xxl-none d-flex align-items-center justify-content-center w-100"
        sx={{
          borderBottom: formType === "Single" ? "1px solid black" : "none",
        }}
        disabled={locationName == ""}
      >
        <RadioGroup
          row
          value={formType}
          onChange={(event) => {
            setFormType(event.target.value);
          }}
        >
          <FormControlLabel
            value="Single"
            control={<Radio />}
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
            }}
            label={t("Single Worker Pass Request")}
          />
          <FormControlLabel
            value="Multi"
            control={<Radio />}
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
            }}
            label={t("Multiple Worker Pass Request")}
          />
        </RadioGroup>
      </FormControl>
      {formType == "Single" && (
        <div className="d-xxl-none d-block w-100">{SingleForm}</div>
      )}
      <div className="d-xxl-block d-none w-100">{SingleForm}</div>
      {formType == "Multi" && (
        <div className="d-xxl-none d-block w-100">{MultiForm}</div>
      )}
      <div className="d-xxl-block d-none w-100">{MultiForm}</div>
    </div>
  );
}

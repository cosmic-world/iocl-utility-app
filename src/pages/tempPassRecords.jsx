import React, { useState, useEffect, useRef } from "react";
import { apiUrl } from "../api";
import { useDispatch, useSelector } from "react-redux";
import Table from "react-bootstrap/Table";
import "../css/page_layout.css";
import {
  Button,
  TextField,
  CircularProgress,
  Autocomplete,
  Typography,
  IconButton,
  ButtonGroup,
  InputAdornment,
} from "@mui/material";
import { DemoItem } from "@mui/x-date-pickers/internals/demo";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import dayjs from "dayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import NavbarTemporaryPass from "../components/NavbarTemporaryPass";
import {
  Visibility,
  UploadFile,
  History,
  PhotoCamera,
  Search,
  Close,
} from "@mui/icons-material";
import { SetMasterList } from "../action/userSlice";
import CameraModal from "./CameraModal";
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

export default function tempPassDashboard() {
  const dispatch = useDispatch();
  const t = useBilingual();
  const {
    masterList,
    userType,
    locationCode,
    selectedTerminal,
    localLanguageCode,
  } = useSelector((state) => state.myApp);
  const locationName = selectedTerminal[selectedTerminal.length - 1];
  const [records, setRecords] = useState([]);

  const [saveLoader, setSaveLoader] = useState(false);

  const [crewType, setCrewType] = useState("");
  const [vendor, setVendor] = useState("");
  const [crewName, setCrewName] = useState("");

  const [ttNo, setTTNo] = useState("");
  const [mobileNo, setMobileNo] = useState("");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [drivingLicence, setDrivingLicence] = useState("");
  const [requestStart, setRequestStart] = useState("");
  const [requestEnd, setRequestEnd] = useState("");
  const [searchTT, setSearchTT] = useState("");
  const [searchVendor, setSearchVendor] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [seaching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [documents, setDocuments] = useState(Array(3).fill(null));

  useEffect(() => {
    handleSync();
    fetchRecords();
  }, []);

  const getTodayLabel = () =>
    new Date().toLocaleDateString("en-GB").replace(/\//g, "-");

  const handleSync = async () => {
    setSaveLoader(true);
    setSyncing(true);
    try {
      const response = await fetch(apiUrl("/api/ttcrew-master-data"));
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();

      const zlist = Array.isArray(data) ? data : [];

      setSaveLoader(false);
      dispatch(SetMasterList(zlist));
      zlist.length > 0 ? null : alert("No records found in the database.");
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
      setSyncing(false);
    }
  };

  const fetchRecords = async (e, type) => {
    setSaveLoader(true);
    setSearching(true);
    try {
      const params = new URLSearchParams();
      params.append("location_code", String(locationCode));
      if (searchVendor) params.append("vendor", searchVendor);
      if (searchTT) params.append("tt_no", searchTT);
      params.append(
        "up_to_date",
        getTodayLabel().split("-").reverse().join("-"),
      );

      const url = apiUrl(`/api/temp_pass_records?${params.toString()}`);
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();
      const zlist = Array.isArray(data) ? data : [];
      zlist.length > 0 ? (
        <>{setRecords(zlist)}</>
      ) : (
        <>
          {setRecords(zlist)}
          {type === "search"
            ? alert("No records found matching the search criteria.")
            : null}
        </>
      );
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
      setSearching(false);
    }
  };
  const handleFileChange = (index, event) => {
    const file = event.target.files[0];
    if (!file) return;

    // Validate file type
    const allowedTypes = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
    ];
    if (!allowedTypes.includes(file.type)) {
      alert("Only PDF and image files (PNG, JPEG, JPG, WEBP) are allowed");
      return;
    }

    // Validate file size (max 30MB)
    if (file.size > 30 * 1024 * 1024) {
      alert("File size must be less than 30MB");
      return;
    }

    // Update documents array
    const newDocuments = [...documents];
    newDocuments[index] = file;
    setDocuments(newDocuments);
  };

  const handlePostData = async (e) => {
    e.preventDefault();

    if (!crewType) {
      alert("Please select Crew Type.");
      return;
    }

    if (!vendor) {
      alert("Please enter/select Vendor.");
      return;
    }

    if (!crewName) {
      alert("Please enter/select Crew Name.");
      return;
    }

    if (!ttNo) {
      alert("Please enter/select TT No.");
      return;
    }

    if (!mobileNo) {
      alert("Please enter/select Mobile No.");
      return;
    }

    if (!/^[0-9]{10}$/.test(mobileNo)) {
      alert("Mobile No should be exactly 10 digits.");
      return;
    }

    if (!aadhaarNo) {
      alert("Please enter/select ID Proof No.");
      return;
    }

    if (crewType === "DRIVER" && !drivingLicence) {
      alert("Driving Licence No is required for Driver.");
      return;
    }

    if (!requestStart) {
      alert("Please select Request From date.");
      return;
    }

    if (!requestEnd) {
      alert("Please select Request To date.");
      return;
    }

    if (requestStart && requestEnd) {
      const fromDate = new Date(requestStart.split("-").reverse().join("-"));
      const toDate = new Date(requestEnd.split("-").reverse().join("-"));
      if (toDate < fromDate) {
        alert(
          "Request To date must be greater than or equal to Request From date.",
        );
        return;
      }
    }

    if (records.length > 0) {
      if (
        records.filter(
          (ele) =>
            ele["tt_no"] == ttNo &&
            ele["crew_name"] == crewName &&
            ele["crew_type"] == crewType,
        ).length > 0
      ) {
        alert(
          `Pending Temporary Pass request for TT crew: ${crewName} and TT: ${ttNo} is already exist.\nCheck Existing Request Table`,
        );
        return;
      }
    }

    setSaveLoader(true);
    setSubmitting(true);

    try {
      const formData = new FormData();
      // Add form fields
      formData.append("location_code", locationCode);
      formData.append("vendor", vendor);
      formData.append("crew_type", crewType);
      formData.append("crew_name", crewName);
      formData.append("tt_no", ttNo);
      formData.append("mobile_no", mobileNo);
      formData.append("govt_id", aadhaarNo);
      formData.append("driving_licence_no", drivingLicence);
      formData.append(
        "request_from",
        requestStart.split("-").reverse().join("-"),
      );
      formData.append("request_to", requestEnd.split("-").reverse().join("-"));

      // Add files (only if they exist)
      if (documents[0]) formData.append("request_letter", documents[0]);
      if (documents[1]) formData.append("id_proof", documents[1]);
      if (documents[2]) formData.append("driving_licence_front", documents[2]);
      if (documents[3]) formData.append("driving_licence_back", documents[3]);
      if (documents[4]) formData.append("additional_doc", documents[4]);
      // Submit to server
      const response = await fetch(apiUrl("/api/upload-temp-pass"), {
        method: "POST",
        body: formData,
      });
      const uploadMaster = async () => {
        try {
          const payload = {
            location_code: String(locationCode),
            vendor: vendor,
            crew_type: crewType,
            crew_name: crewName,
            tt_no: ttNo,
            mobile_no: mobileNo,
            govt_id: aadhaarNo,
            driving_licence_no: drivingLicence,
          };

          await fetch(apiUrl("/api/upload-master"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });
        } catch (error) {
          alert("Error: " + error.message);
        } finally {
          setIsNew(false);
          handleSync();
        }
      };
      isNew ? uploadMaster() : null;
      if (response.ok) {
        alert("Record submitted successfully!");
        // Reset form
        setVendor("");
        setCrewType("");
        setCrewName("");
        setTTNo("");
        setMobileNo("");
        setAadhaarNo("");
        setDrivingLicence("");
        setRequestStart("");
        setRequestEnd("");
        setDocuments(Array(5).fill(null));
      } else {
        const data = await response.json();
        alert("connection error: " + data.error);
      }
    } catch (error) {
      alert("Error: " + error.message);
    } finally {
      setSaveLoader(false);
      setSubmitting(false);
    }
  };

  const parseApprovalHistory = (value) => {
    if (!value) return [];
    const trimmed = String(value).trim();
    if (!trimmed) return [];
    return trimmed
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  };

  const handleApproveToday = async (recordId) => {
    setSaveLoader(true);
    setApprovingId(recordId);
    try {
      const response = await fetch(apiUrl(`/api/records/${recordId}/approve`), {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to update approval history");
      }

      setRecords((prevRecords) =>
        prevRecords.map((item) =>
          (item.Id ?? item.id) === recordId
            ? { ...item, approval_history: data.approval_history }
            : item,
        ),
      );
      alert("Approval recorded for today.");
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
      setApprovingId(null);
    }
  };

  const fileInputRefs = useRef([]);
  const cameraInputRefs = useRef([]);
  const [activeCamIndex, setActiveCamIndex] = useState(null); // Tracks which row is actively using the camera

  const handleCameraClick = async (index) => {
    try {
      // Check if mediaDevices API is supported
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        alert("Your browser does not support camera features.");
        return;
      }

      // List all media devices
      const devices = await navigator.mediaDevices.enumerateDevices();
      const hasVideoDevice = devices.some(
        (device) => device.kind === "videoinput",
      );

      if (!hasVideoDevice) {
        alert("No camera is available to open on this device.");
      } else {
        // Camera exists! Open the modal for this specific document index
        setActiveCamIndex(index);
      }
    } catch (error) {
      alert("Error checking for camera availability.");
      console.error(error);
    }
  };

  const handleCameraCapture = (index, file) => {
    // Mock event object to seamlessly feed your existing handleFileChange function
    const mockEvent = {
      target: {
        files: [file],
      },
    };
    handleFileChange(index, mockEvent);
  };

  const existingVendorList =
    masterList.length > 0
      ? [
          ...new Set(
            masterList
              .filter((ele) => ele.LOCATION_CODE == locationCode)
              .map((item) => item["VENDOR"])
              .filter(Boolean),
          ),
        ]
      : [];

  const newVendorList =
    records.length > 0
      ? [...new Set(records.map((item) => item["vendor"]).filter(Boolean))]
      : [];
  const combinedVendorList = [
    ...new Set([...existingVendorList, ...newVendorList]),
  ];

  const existingTTList =
    masterList.length > 0
      ? [
          ...new Set(
            masterList
              .filter((ele) => ele.LOCATION_CODE == locationCode)
              .map((item) => item["TT"])
              .filter(Boolean),
          ),
        ]
      : [];
  const newTTList =
    records.length > 0
      ? [...new Set(records.map((item) => item["tt_no"]).filter(Boolean))]
      : [];
  const combinedTTList = [...new Set([...existingTTList, ...newTTList])];
  const filteredRecords = records.filter(
    (record) =>
      record["vendor"] &&
      record["vendor"].toLowerCase().includes(searchVendor.toLowerCase()) &&
      record["tt_no"] &&
      record["tt_no"].toLowerCase().includes(searchTT.toLowerCase()),
  );
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const tableRecords = filteredRecords.filter(
    (record) =>
      !normalizedTableSearch ||
      Object.values(record).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedTableSearch),
      ),
  );
  const [isNew, setIsNew] = useState(false);

  return (
    <div
      className={`d-flex flex-column justify-content-start align-items-center w-100 h-100${localLanguageCode && localLanguageCode !== "en" ? " tt-bilingual-page" : ""}`}
    >
      <NavbarTemporaryPass />
      <div
        className="d-flex flex-column justify-content-start align-items-center"
        style={{
          borderBottom: "1px solid black",
          width: "100%",
          height: "fit-content",
        }}
      >
        <Typography
          variant="h5"
          className="w-75 d-flex justify-content-center align-items-center"
          style={{ borderBottom: "1px dashed black" }}
        >
          {t("New Request")}
        </Typography>
        <Typography
          variant="h7"
          className="w-75 d-flex justify-content-center align-items-center"
          style={{ borderBottom: "1px dashed black" }}
        >
          {t(
            "If Pass Request for the TT crew is already given for this period, please check the Existing Request Table and ask for today's approval",
          )}
        </Typography>
        <div
          className={`d-flex flex-wrap justify-content-center align-items-center w-100 p-2${localLanguageCode && localLanguageCode !== "en" ? " tt-bilingual-fields" : ""}`}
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

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Crew Type")}</Typography>
            <Autocomplete
              className="w-100"
              options={["DRIVER", "HELPER"]}
              name="CREW TYPE"
              value={crewType !== "" ? crewType : null}
              isOptionEqualToValue={(option, value) => option === value}
              onChange={(e, newValue) =>
                newValue !== null ? setCrewType(newValue) : setCrewType("")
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
                  placeholder="Select Driver or Helper"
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Vendor")}</Typography>
            <Autocomplete
              name="Vendor"
              className="w-100"
              value={vendor !== "" ? vendor : null}
              onInputChange={(event, newValue, reason) => {
                newValue !== null
                  ? setVendor(toTitleCase(newValue))
                  : setVendor("");
                if (reason === "input") {
                  newValue !== null
                    ? !(masterList.length > 0
                        ? [
                            ...new Set(
                              masterList
                                .filter(
                                  (ele) => ele.LOCATION_CODE == locationCode,
                                )
                                .map((item) => item["VENDOR"]),
                            ),
                          ]
                        : [].includes(newValue))
                      ? setIsNew(true)
                      : setIsNew(false)
                    : setIsNew(false);
                }
              }}
              onChange={(event, newValue) => {
                newValue !== null ? setVendor(newValue.trim()) : setVendor("");
              }}
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              freeSolo
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter((ele) => ele.LOCATION_CODE == locationCode)
                          .map((item) => item["VENDOR"]),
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
                    locationCode == ""
                      ? "Select Location Code First or Type For New..."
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Crew Name")}</Typography>
            <Autocomplete
              name="CrewName"
              className="w-100"
              value={crewName !== "" ? crewName : null}
              onInputChange={(event, newValue, reason) => {
                newValue !== null
                  ? setCrewName(toTitleCase(newValue))
                  : setCrewName("");
                if (reason === "input") {
                  newValue !== null
                    ? !(masterList.length > 0
                        ? [
                            ...new Set(
                              masterList
                                .filter(
                                  (ele) =>
                                    ele.LOCATION_CODE == locationCode &&
                                    ele.VENDOR == vendor,
                                )
                                .map((item) => item["CREW_NAME"]),
                            ),
                          ]
                        : [].includes(newValue))
                      ? setIsNew(true)
                      : setIsNew(false)
                    : setIsNew(false);
                }
              }}
              onChange={(event, newValue) => {
                newValue !== null
                  ? setCrewName(newValue.trim())
                  : setCrewName("");
              }}
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              freeSolo
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter(
                            (ele) =>
                              ele.LOCATION_CODE == locationCode &&
                              ele.VENDOR == vendor,
                          )
                          .map((item) => item["CREW_NAME"]),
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
                    vendor == ""
                      ? "Select Vendor First or Type For New..."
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("TT No")}</Typography>
            <Autocomplete
              name="TTNo"
              className="w-100"
              value={ttNo !== "" ? ttNo : null}
              onInputChange={(event, newValue) => {
                newValue !== null
                  ? setTTNo(newValue.toLocaleUpperCase().replace(/\s/g, ""))
                  : setTTNo("");
                if (reason === "input") {
                  newValue !== null
                    ? !(masterList.length > 0
                        ? [
                            ...new Set(
                              masterList
                                .filter(
                                  (ele) =>
                                    ele.LOCATION_CODE == locationCode &&
                                    ele.VENDOR == vendor,
                                )
                                .map((item) => item["TT_NO"]),
                            ),
                          ]
                        : [].includes(newValue))
                      ? setIsNew(true)
                      : setIsNew(false)
                    : setIsNew(false);
                }
              }}
              onChange={(event, newValue) => {
                newValue !== null
                  ? setTTNo(newValue.replace(/\s/g, ""))
                  : setTTNo("");
              }}
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              freeSolo
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter(
                            (ele) =>
                              ele.LOCATION_CODE == locationCode &&
                              ele.VENDOR == vendor,
                          )
                          .map((item) => item["TT_NO"]),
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
                    vendor == ""
                      ? "Select Vendor First or Type For New..."
                      : "Select From Dropdown or Type For New..."
                  }
                  InputProps={{
                    ...params.InputProps,
                    style: {
                      fontFamily: "Lucida Sans",
                      backgroundColor: "white",
                      textTransform: "uppercase",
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Mobile No (10-digit)")}</Typography>
            <Autocomplete
              name="Mobile No"
              className="w-100"
              value={mobileNo !== "" ? mobileNo : null}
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
              disabled={crewName == ""}
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter(
                            (ele) =>
                              ele.LOCATION_CODE == locationCode &&
                              ele.CREW_NAME == crewName &&
                              ele.MOBILE_NO,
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
                    crewName == ""
                      ? "Select Crew Name First"
                      : "Select From Dropdown or Type For New..."
                  }
                  InputProps={{
                    ...params.InputProps,
                    style: {
                      fontFamily: "Lucida Sans",
                      backgroundColor: "white",
                      textTransform: "uppercase",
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("ID Proof No")}</Typography>
            <Autocomplete
              name="Aadhaar No"
              className="w-100"
              value={aadhaarNo !== "" ? aadhaarNo : null}
              onInputChange={(event, newValue) => {
                newValue !== null
                  ? setAadhaarNo(
                      newValue.toLocaleUpperCase().replace(/\s/g, ""),
                    )
                  : setAadhaarNo("");
              }}
              onChange={(event, newValue) => {
                newValue !== null
                  ? setAadhaarNo(newValue.replace(/\s/g, ""))
                  : setAadhaarNo("");
              }}
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              freeSolo
              disabled={crewName == ""}
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter(
                            (ele) =>
                              ele.LOCATION_CODE == locationCode &&
                              ele.CREW_NAME == crewName &&
                              ele.GOVT_ID,
                          )
                          .map((item) => item["GOVT_ID"]),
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
                    crewName == ""
                      ? "Select Crew Name First"
                      : "Select From Dropdown or Type For New..."
                  }
                  InputProps={{
                    ...params.InputProps,
                    style: {
                      fontFamily: "Lucida Sans",
                      backgroundColor: "white",
                      textTransform: "uppercase",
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Driving Licence No")}</Typography>
            <Autocomplete
              name="Driving Licence"
              className="w-100"
              value={drivingLicence !== "" ? drivingLicence : null}
              onInputChange={(event, newValue) => {
                newValue !== null
                  ? setDrivingLicence(
                      newValue.toLocaleUpperCase().replace(/\s/g, ""),
                    )
                  : setDrivingLicence("");
              }}
              onChange={(event, newValue) => {
                newValue !== null
                  ? setDrivingLicence(newValue.replace(/\s/g, ""))
                  : setDrivingLicence("");
              }}
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              freeSolo
              disabled={crewName == "" || crewType == "HELPER"}
              options={
                masterList.length > 0
                  ? [
                      ...new Set(
                        masterList
                          .filter(
                            (ele) =>
                              ele.LOCATION_CODE == locationCode &&
                              ele.CREW_NAME == crewName &&
                              ele.DRIVING_LICENCE,
                          )
                          .map((item) => item["DRIVING_LICENCE"]),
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
                    crewType == ""
                      ? "Select Crew Type First"
                      : crewType == "HELPER"
                        ? "Applicable For Driver Only"
                        : crewName == ""
                          ? "Select Crew Name First"
                          : "Select From Dropdown or Type For New..."
                  }
                  InputProps={{
                    ...params.InputProps,
                    style: {
                      fontFamily: "Lucida Sans",
                      backgroundColor: "white",
                      textTransform: "uppercase",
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Request From")}</Typography>
            <div style={{ backgroundColor: "white" }}>
              <LocalizationProvider dateAdapter={AdapterDayjs}>
                <DemoItem>
                  <DatePicker
                    value={
                      requestStart ? dayjs(requestStart, "DD-MM-YYYY") : null
                    }
                    format="DD-MM-YYYY"
                    onChange={(newValue) => {
                      if (newValue) {
                        setRequestStart(newValue.format("DD-MM-YYYY"));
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
          </div>

          <div style={{ width: "100%", maxWidth: 350, margin: 5 }}>
            <Typography>{t("Request To")}</Typography>
            <div style={{ backgroundColor: "white" }}>
              <LocalizationProvider dateAdapter={AdapterDayjs}>
                <DemoItem>
                  <DatePicker
                    value={requestEnd ? dayjs(requestEnd, "DD-MM-YYYY") : null}
                    format="DD-MM-YYYY"
                    onChange={(newValue) => {
                      if (newValue) {
                        setRequestEnd(newValue.format("DD-MM-YYYY"));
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
          </div>
        </div>

        <div
          className={`d-flex flex-wrap justify-content-center align-items-center w-100 p-2${localLanguageCode && localLanguageCode !== "en" ? " tt-bilingual-documents" : ""}`}
        >
          {[
            "Request Letter",
            "ID Proof",
            "Driving Licence Front",
            "Driving Licence Back",
            "Additional Doc",
          ].map((field, index) => (
            <div
              key={index}
              style={{ width: "300px" }}
              className="d-flex flex-column align-items-center align-items-sm-start"
            >
              <Typography>{t(field)}</Typography>

              <ButtonGroup variant="contained">
                <Button
                  startIcon={<UploadFile />}
                  style={{
                    fontFamily: "Lucida Sans",
                    textTransform: "none",
                    width: "200px",
                  }}
                  onClick={() => fileInputRefs.current[index]?.click()}
                >
                  {"Choose File"}
                </Button>
                <Button
                  // color="secondary"
                  variant="outlined"
                  style={{ backgroundColor: "white" }}
                  onClick={() => handleCameraClick(index)}
                  // onClick={() => cameraInputRefs.current[index]?.click()}
                >
                  <PhotoCamera />
                </Button>
              </ButtonGroup>

              <Typography
                variant="body2"
                style={{ fontFamily: "Lucida Sans", color: "#555" }}
              >
                {documents[index]
                  ? `Selected: ${documents[index].name.slice(0, 20)}`
                  : t("No file chosen")}
              </Typography>

              <input
                type="file"
                ref={(el) => (fileInputRefs.current[index] = el)}
                accept=".pdf,image/*"
                onChange={(e) => handleFileChange(index, e)}
                style={{ display: "none" }}
              />

              <input
                type="file"
                ref={(el) => (cameraInputRefs.current[index] = el)}
                accept="image/*"
                capture="environment" // Focuses on the rear camera (use "user" for front/selfie camera)
                onChange={(e) => handleFileChange(index, e)}
                style={{ display: "none" }}
              />
            </div>
          ))}
          <CameraModal
            open={activeCamIndex !== null}
            onClose={() => setActiveCamIndex(null)}
            onCapture={(file) => handleCameraCapture(activeCamIndex, file)}
          />
        </div>
        <div
          className="d-flex flex-sm-row justify-content-center align-items-center position-relative pt-0"
          style={{
            borderTop: "1px dashed",
            width: "90%",
            height: "30%",
            overflow: "auto",
          }}
        >
          <Button
            color="primary"
            variant="contained"
            sx={{ m: 1 }}
            style={{ width: 200 }}
            disabled={submitting}
            onClick={(e) => {
              handlePostData(e);
            }}
          >
            {submitting ? t("Submitting...") : t("Submit")}
          </Button>
        </div>
      </div>

      <Typography
        variant="h5"
        className="w-75 d-flex justify-content-center align-items-start"
        style={{ borderBottom: "1px dashed black" }}
      >
        {t("Existing Request")}
      </Typography>

      <div className="d-flex flex-wrap justify-content-center gap-2 align-items-center w-100 p-2">
        <div style={{ width: "100%", maxWidth: 350 }}>
          <TextField
            fullWidth
            variant="outlined"
            label={t("Location Name")}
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
        </div>

        <div style={{ width: "100%", maxWidth: 350 }}>
          <Autocomplete
            name="Search Vendor"
            className="w-100"
            value={searchVendor !== "" ? searchVendor : null}
            onInputChange={(event, newValue) => {
              newValue !== null
                ? setSearchVendor(newValue)
                : setSearchVendor("");
            }}
            onChange={(event, newValue) => {
              newValue !== null
                ? setSearchVendor(newValue)
                : setSearchVendor("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            options={combinedVendorList}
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
                label={t("Vendor")}
                placeholder={"Select From Vendor Dropdown or Type For New..."}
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
        </div>

        <div style={{ width: "100%", maxWidth: 350 }}>
          <Autocomplete
            name="SearchTTNo"
            className="w-100"
            value={searchTT !== "" ? searchTT : null}
            onInputChange={(event, newValue) => {
              newValue !== null ? setSearchTT(newValue) : setSearchTT("");
            }}
            onChange={(event, newValue) => {
              newValue !== null ? setSearchTT(newValue) : setSearchTT("");
            }}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            options={combinedTTList}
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
                label="TT"
                placeholder={"Select From TT Dropdown or Type For New..."}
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
        </div>

        <Button
          color="primary"
          variant="contained"
          style={{ width: 200 }}
          disabled={seaching}
          onClick={(e) => {
            fetchRecords(e, "search");
          }}
        >
          {seaching ? "Searching..." : t("Search Records")}
        </Button>

        <Button
          color="primary"
          variant="outlined"
          style={{ width: 200, backgroundColor: "white" }}
          onClick={(e) => {
            setRecords([]);
            setSearchTT("");
            setSearchVendor("");
          }}
        >
          {t("Clear View")}
        </Button>
      </div>

      <div className="ttes_table_view">
        <Table bordered hover striped className="ttes_table">
          <thead className="table-head">
            <tr>
              <th
                colSpan={17}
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
                    placeholder="Search name, vendor, TT, mobile, ID..."
                    aria-label="Search temporary pass records"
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
            <tr style={{ textTransform: "uppercase" }}>
              <th style={{ width: 100 }}>{t("Date")}</th>
              <th style={{ width: 100 }}>{t("Crew Type")}</th>
              <th style={{ width: 150 }}>{t("Crew Name")}</th>
              <th>{t("Vendor")}</th>
              <th style={{ width: 100 }}>{t("TT No")}</th>
              <th style={{ width: 100 }}>{t("Mobile No")}</th>
              <th style={{ width: 150 }}>{t("Govt ID")}</th>
              <th style={{ width: 150 }}>{t("Driving Licence No")}</th>
              <th>{t("Request From")}</th>
              <th>{t("Request To")}</th>
              <th>{t("Pass Requested (Days)")}</th>
              <th>{t("Approval History")}</th>
              <th style={{ width: 100 }}>{t("Request Letter")}</th>
              <th style={{ width: 100 }}>{t("ID Proof")}</th>
              <th style={{ width: 100 }}>{t("Driving Licence Front")}</th>
              <th style={{ width: 100 }}>{t("Driving Licence Back")}</th>
              <th style={{ width: 100 }}>{t("Additional Doc")}</th>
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
                      : 7,
              },
              (_, i) => {
                if (normalizedTableSearch && tableRecords.length === 0) {
                  return (
                    <tr key="no-matches">
                      <td
                        colSpan={17}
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
                const getLink = (value) => {
                  if (!value) return "-";
                  const url = value.startsWith("http")
                    ? value
                    : `/uploads/${value}`;
                  return (
                    <a href={url} target="_blank" rel="noreferrer">
                      <Visibility color="secondary" />
                    </a>
                  );
                };
                const getDaysDifference = (fromStr, toStr) => {
                  if (!fromStr || !toStr) return 0;

                  // Split "DD-MM-YYYY" strings
                  const [fromDay, fromMonth, fromYear] = fromStr.split("-");
                  const [toDay, toMonth, toYear] = toStr.split("-");

                  // Create Date objects (Month is 0-indexed, so subtract 1)
                  const dateFrom = new Date(fromYear, fromMonth - 1, fromDay);
                  const dateTo = new Date(toYear, toMonth - 1, toDay);

                  // Calculate difference in milliseconds
                  const diffTime = dateTo - dateFrom;

                  // Convert to total days
                  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                };
                return (
                  <tr key={i}>
                    <td style={{ textAlign: "center" }}>
                      {record
                        ? new Date(record.created_at)
                            .toLocaleDateString("en-GB")
                            .replace(/\//g, "-")
                        : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["crew_type"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["crew_name"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["vendor"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["tt_no"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["mobile_no"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["govt_id"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? record["driving_licence_no"] : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record
                        ? new Date(record["request_from"])
                            .toLocaleDateString("en-GB")
                            .replace(/\//g, "-")
                        : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record
                        ? new Date(record["request_to"])
                            .toLocaleDateString("en-GB")
                            .replace(/\//g, "-")
                        : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record
                        ? getDaysDifference(
                            new Date(record["request_from"])
                              .toLocaleDateString("en-GB")
                              .replace(/\//g, "-"),
                            new Date(record["request_to"])
                              .toLocaleDateString("en-GB")
                              .replace(/\//g, "-"),
                          )
                        : ""}
                    </td>
                    <td style={{ textAlign: "center", minWidth: 180 }}>
                      {record ? (
                        <div className="d-flex justify-content-center align-items-center gap-2 text-nowrap">
                          <Button
                            size="small"
                            variant={
                              parseApprovalHistory(
                                record.approval_history,
                              ).includes(getTodayLabel())
                                ? "outlined"
                                : "contained"
                            }
                            color="success"
                            disabled={
                              userType == "User" ||
                              userType == "Contractor" ||
                              approvingId === record.Id ||
                              parseApprovalHistory(
                                record.approval_history,
                              ).includes(getTodayLabel())
                            }
                            onClick={() => handleApproveToday(record.Id)}
                          >
                            {approvingId === record.Id
                              ? "..."
                              : parseApprovalHistory(
                                    record.approval_history,
                                  ).includes(getTodayLabel())
                                ? "Approved"
                                : "Approve Today"}
                          </Button>
                          <label>{`${parseApprovalHistory(record.approval_history).length}-Days`}</label>
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={() => {
                              const historyDates = parseApprovalHistory(
                                record.approval_history,
                              );
                              const message =
                                historyDates.length > 0
                                  ? `${record["crew_name"]}\n${record["vendor"]}\n${record["tt_no"]}\n${record["crew_type"]}\nPrevious approvals:\n${historyDates.join("\n")}`
                                  : "No previous approvals yet.";
                              alert(message);
                            }}
                          >
                            <History fontSize="small" />
                          </IconButton>
                        </div>
                      ) : (
                        ""
                      )}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? getLink(record.request_letter_path) : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? getLink(record.id_proof_path) : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? getLink(record.driving_licence_front_path) : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? getLink(record.driving_licence_back_path) : ""}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {record ? getLink(record.additional_doc_path) : ""}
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
}

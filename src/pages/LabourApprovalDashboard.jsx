import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography,
  Autocomplete,
  TextField,
} from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import UndoIcon from "@mui/icons-material/Undo";
import { useDispatch, useSelector } from "react-redux";
import { apiUrl } from "../api";
import Table from "react-bootstrap/Table";
import NavbarWorkerEntry from "../components/NavbarWorkerEntry";
import TableSearchBar from "../components/TableSearchBar";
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

export default function LabourApprovalDashboard() {
  const t = useBilingual();
  const { userType, locationCode, contractorList, navBarComponent } =
    useSelector((state) => state.myApp);
  const dispatch = useDispatch();
  const [recordsLaborsEntry, setRecordsLaborsEntry] = useState([]);
  const $table = document.querySelector(".ttes_table_view");
  const $table_height = $table ? $table.clientHeight : 500;
  const $thead = document.querySelector(".table-head");
  const $thead_height = $thead ? $thead.clientHeight : 50;
  const tbody_rows_count = Math.floor(($table_height - $thead_height) / 45);
  const [saveLoader, setSaveLoader] = useState(false);
  const [searchContractor, setSearchContractor] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const [approvingId, setApprovingId] = useState(null);
  const [editingGatePassId, setEditingGatePassId] = useState(null);
  const getTodayLabel = () =>
    new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
  const [gatePassNo, setGatePassNo] = useState({});
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const tableRecords = recordsLaborsEntry.filter(
    (record) =>
      !normalizedTableSearch ||
      Object.values(record).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedTableSearch),
      ),
  );

  const handleSubmit = async () => {
    try {
      const params = new URLSearchParams();
      params.append("location_code", String(locationCode));
      if (searchContractor) params.append("contractor", searchContractor);
      params.append(
        "fetchdate",
        getTodayLabel().split("-").reverse().join("-"),
      );
      const response = await fetch(
        apiUrl(`/api/labour-pass-requests?${params.toString()}`),
      );
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();
      const zlist = Array.isArray(data) ? data : [];
      zlist.length == 0 && searchContractor != ""
        ? alert("No records found")
        : null;
      setRecordsLaborsEntry(zlist);
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
    }
  };

  const handleUpdateGatePassNo = async (recordId) => {
    if (!recordId) return;
    const gatePass = String(gatePassNo[recordId] || "")
      .replace(/\s/g, "")
      .toUpperCase();
    if (!/^[RGY]-\d+$/.test(gatePass)) {
      alert(
        "Gatepass no must start with 'R-' for Red Pass, 'G-' for Green Pass or 'Y-' for Yellow Pass followed by a number",
      );
      return;
    }

    setSaveLoader(true);
    setApprovingId(recordId);
    try {
      const response = await fetch(
        apiUrl(
          `/api/labour-pass-requests/${recordId}/${encodeURIComponent(gatePass)}`,
        ),
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to update gate pass number");
      }

      setRecordsLaborsEntry((prevRecords) =>
        prevRecords.map((item) =>
          String(item.ID ?? item.id) === String(recordId)
            ? { ...item, GATE_PASS_NO: data.GATE_PASS_NO }
            : item,
        ),
      );
      setGatePassNo((previous) => ({
        ...previous,
        [recordId]: data.GATE_PASS_NO,
      }));
      setEditingGatePassId(null);
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
      setApprovingId(null);
    }
  };

  useEffect(() => {
    handleSubmit();
  }, []);

  const todayListedContractors = [
    ...new Set(recordsLaborsEntry.map((item) => item.CONTRACTOR.trim())),
  ];

  return (
    <div
      className={
        "d-flex flex-column justify-content-start align-items-center w-100 h-100"
      }
    >
      <NavbarWorkerEntry />
      <Box
        sx={{
          width: "100%",
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="center"
          alignItems={{ sm: "center" }}
          sx={{ mb: 1 }}
        >
          <Box>
            <Typography
              variant="h5"
              sx={{ color: "#12324a", textAlign: "center" }}
            >
              Review today's pending requests and monitor approval status
            </Typography>
          </Box>
        </Stack>
        <div className="d-flex flex-wrap gap-2 justify-content-center align-items-center my-2">
          <div style={{ width: "100%", maxWidth: 350 }}>
            <Autocomplete
              name="Search Contractor"
              value={searchContractor !== "" ? searchContractor : null}
              onInputChange={(event, newValue, reason) => {
                newValue !== null
                  ? setSearchContractor(toTitleCase(newValue))
                  : setSearchContractor("");
              }}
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
                      ...new Set([
                        ...todayListedContractors,
                        ...contractorList
                          .filter((item) => item.STATUS == "ACTIVE")
                          .map((item) =>
                            toTitleCase(item["CONTRACTOR_NAME"].trim()),
                          ),
                      ]),
                    ]
                  : []
              }
              isOptionEqualToValue={(option, value) =>
                String(option).toLowerCase() === String(value).toLowerCase()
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
                  label={t("Contractor")}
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
            variant="outlined"
            onClick={handleSubmit}
            disabled={saveLoader}
            style={{ width: 200, backgroundColor: "white" }}
          >
            Search
          </Button>
          <Button
            color="primary"
            variant="outlined"
            style={{ width: 200, backgroundColor: "white" }}
            onClick={(e) => {
              setRecordsLaborsEntry([]);
              setSearchContractor("");
            }}
          >
            Clear Table
          </Button>
        </div>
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

        <div className="ttes_table_view permit-display-table-wrap">
          <Table bordered hover striped className="ttes_table">
            <thead className="table-head">
              <tr>
                <th colSpan={10} style={{ border: 0, padding: 0 }}>
                  <TableSearchBar
                    value={tableSearch}
                    onChange={setTableSearch}
                    placeholder="Search contractor, worker, mobile, Aadhaar..."
                    ariaLabel="Search labour approval records"
                    resultCount={tableRecords.length}
                  />
                </th>
              </tr>
              <tr style={{ textTransform: "uppercase" }}>
                <th style={{ width: 100 }}>{t("SL No")}</th>
                <th style={{ width: 250 }}>{t("Contractor Name")}</th>
                <th style={{ width: 250 }}>{t("Worker Name")}</th>
                <th style={{ width: 140 }}>{t("Mobile No")}</th>
                <th style={{ width: 140 }}>{t("Aadhaar No")}</th>
                <th>{t("Address")}</th>
                <th style={{ width: 100 }}>{t("Time In")}</th>
                <th style={{ width: 200 }}>{t("Approving Officer")}</th>
                <th style={{ width: 100 }}>{t("Approval Status")}</th>
                <th style={{ width: 300 }}>{t("Gate Pass No")}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from(
                {
                  length: normalizedTableSearch
                    ? Math.max(tableRecords.length, 1)
                    : Math.max(tableRecords.length, tbody_rows_count),
                },
                (_, i) => {
                  if (normalizedTableSearch && tableRecords.length === 0) {
                    return (
                      <tr key="no-matches">
                        <td
                          colSpan={10}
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
                  const isApproved = record?.REQUEST_STATUS === "APPROVED";
                  const id = record?.ID ?? record?.id;
                  const hasGatePass = Boolean(record?.GATE_PASS_NO);
                  const isEditingGatePass = editingGatePassId === id;
                  return (
                    <tr key={i}>
                      <td style={{ textAlign: "center" }}>
                        {record ? i + 1 : ""}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {record ? record["CONTRACTOR"] : ""}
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
                        style={{
                          textAlign: "center",
                          overflowWrap: "anywhere",
                        }}
                      >
                        {record ? record["ADDRESS"] : ""}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {record ? record["TIME_IN"] : ""}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {record ? record["APPROVING_OFFICER"] : ""}
                      </td>
                      <td
                        style={{
                          textAlign: "center",
                          fontWeight: "bold",
                          color:
                            record?.REQUEST_STATUS === "PENDING"
                              ? "blue"
                              : record?.REQUEST_STATUS === "APPROVED"
                                ? "green"
                                : "black",
                        }}
                      >
                        {record?.REQUEST_STATUS || ""}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <div className="d-flex justify-content-center align-items-center gap-2 text-nowrap">
                          <TextField
                            fullWidth
                            variant="outlined"
                            value={
                              record
                                ? (gatePassNo[id] ?? record.GATE_PASS_NO ?? "")
                                : ""
                            }
                            disabled={
                              !record ||
                              userType === "User" ||
                              userType === "Contractor" ||
                              !isApproved ||
                              (hasGatePass && !isEditingGatePass)
                            }
                            style={{
                              backgroundColor: "white",
                              visibility: record ? "visible" : "hidden",
                            }}
                            placeholder={"e.g., R-1 or G-1 or Y-1"}
                            onChange={(e) =>
                              setGatePassNo((previous) => ({
                                ...previous,
                                [id]: e.target.value.toUpperCase(),
                              }))
                            }
                            sx={{
                              "& .MuiOutlinedInput-root": {
                                paddingTop: "0px !important", // Reducer top whitespace
                                paddingBottom: "0px !important", // Keeps it centered vertically
                              },
                              // 1. Increase font size of the placeholder/input text
                              "& .MuiInputBase-input": {
                                fontSize: "1rem",
                                fontFamily: "Lucida Sans",
                                backgroundColor: "white",
                                textTransform: "uppercase",
                                textAlign: "center !important",
                                padding: "8px !important",
                              },
                              "& .MuiInputBase-input::placeholder": {
                                fontFamily: "Lucida Sans",
                                fontSize: "0.8rem", // Optional: adjust placeholder size
                                fontStyle: "italic", // Optional: make placeholder italicized
                                textTransform: "none",
                                textAlign: "center !important",
                                padding: "8px !important",
                              },
                            }}
                          />
                          {record &&
                            hasGatePass &&
                            isApproved &&
                            userType !== "user" &&
                            (isEditingGatePass ? (
                              <UndoIcon
                                size="small"
                                color="error"
                                aria-label="Cancel editing gate pass number"
                                onClick={() => {
                                  setGatePassNo((previous) => {
                                    const next = { ...previous };
                                    delete next[id];
                                    return next;
                                  });
                                  setEditingGatePassId(null);
                                }}
                                disabled={saveLoader}
                              ></UndoIcon>
                            ) : (
                              <EditIcon
                                size="small"
                                color="primary"
                                aria-label="Edit gate pass number"
                                onClick={() => {
                                  setGatePassNo((previous) => ({
                                    ...previous,
                                    [id]: record.GATE_PASS_NO,
                                  }));
                                  setEditingGatePassId(id);
                                }}
                                disabled={saveLoader}
                              ></EditIcon>
                            ))}
                          <Button
                            size="small"
                            variant={"contained"}
                            style={{
                              width: 150,
                              visibility: record ? "visible" : "hidden",
                            }}
                            color="success"
                            disabled={
                              !record ||
                              userType === "User" ||
                              userType === "Contractor" ||
                              !isApproved ||
                              (hasGatePass && !isEditingGatePass)
                            }
                            onClick={() => record && handleUpdateGatePassNo(id)}
                          >
                            {"Update"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                },
              )}
            </tbody>
          </Table>
        </div>
      </Box>
    </div>
  );
}

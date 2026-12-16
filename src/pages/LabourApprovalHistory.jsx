import React, { useState, useEffect } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Autocomplete,
  TextField,
} from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import { apiUrl } from "../api";
import Table from "react-bootstrap/Table";
import { DemoItem } from "@mui/x-date-pickers/internals/demo";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import dayjs from "dayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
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

export default function LabourApprovalHistory() {
  const t = useBilingual();
  const { locationCode, selectedTerminal, contractorList } = useSelector(
    (state) => state.myApp,
  );
  const locationName = selectedTerminal[selectedTerminal.length - 1] || "";
  const [recordsLaborsEntry, setRecordsLaborsEntry] = useState([]);
  const $table = document.querySelector(".ttes_table_view");
  const $table_height = $table ? $table.clientHeight : 500;
  const $thead = document.querySelector(".table-head");
  const $thead_height = $thead ? $thead.clientHeight : 50;
  const tbody_rows_count = Math.floor(($table_height - $thead_height) / 45);
  const [saveLoader, setSaveLoader] = useState(false);
  const [searchContractor, setSearchContractor] = useState("");
  const [tableSearch, setTableSearch] = useState("");
  const getTodayLabel = () =>
    new Date().toLocaleDateString("en-GB").replace(/\//g, "-");
  const [creation_date, setCreation_date] = useState(getTodayLabel());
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

  const handleFetch = async () => {
    try {
      if (creation_date == "") {
        setCreation_date(getTodayLabel());
      }
      const params = new URLSearchParams();
      params.append("location_code", String(locationCode));
      if (searchContractor) params.append("contractor", searchContractor);
      const fetchdate =
        creation_date != ""
          ? creation_date.split("-").reverse().join("-")
          : getTodayLabel().split("-").reverse().join("-");
      params.append("fetchdate", fetchdate);
      const url = apiUrl(`/api/labour-pass-requests?${params.toString()}`);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Failed to load records");
      }
      const data = await response.json();
      const zlist = Array.isArray(data)
        ? data.filter((item) => item.REQUEST_STATUS === "APPROVED")
        : [];
      zlist.length == 0 ? alert("No records found") : null;
      setRecordsLaborsEntry(zlist);
    } catch (error) {
      console.error("Failed to fetch records", error);
    } finally {
      setSaveLoader(false);
    }
  };

  useEffect(() => {
    handleFetch();
  }, []);

  const handlePrintReport = async (format) => {
    if (format === "permission" && (!searchContractor || !creation_date)) {
      alert(
        "Select a contractor and creation date before printing the permission letter.",
      );
      return;
    }

    const params = new URLSearchParams({
      format,
      location_code: String(locationCode),
      locationName: toTitleCase(String(locationName)),
    });
    if (format === "permission" && searchContractor)
      params.append("contractor", searchContractor);
    if (creation_date) {
      params.append("fetchdate", creation_date.split("-").reverse().join("-"));
    }

    try {
      setSaveLoader(true);
      const response = await fetch(
        apiUrl(`/api/labour-pass-reports?${params.toString()}`),
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Unable to create report");
      }
      const blob = await response.blob();
      const reportUrl = URL.createObjectURL(blob);
      window.open(reportUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
    }
  };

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
          <div style={{ width: "100%", maxWidth: 350 }}>
            <div style={{ backgroundColor: "white" }}>
              <LocalizationProvider dateAdapter={AdapterDayjs}>
                <DemoItem>
                  <DatePicker
                    value={
                      creation_date ? dayjs(creation_date, "DD-MM-YYYY") : null
                    }
                    format="DD-MM-YYYY"
                    onChange={(newValue) => {
                      if (newValue) {
                        setCreation_date(newValue.format("DD-MM-YYYY"));
                      } else {
                        setCreation_date("");
                      }
                    }}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        label: "Created on",
                        InputLabelProps: { shrink: true },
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
          <Button
            variant="outlined"
            onClick={handleFetch}
            disabled={saveLoader}
            style={{ width: 200, backgroundColor: "white" }}
          >
            Fetch
          </Button>
          <Button
            color="primary"
            variant="outlined"
            style={{ width: 200, backgroundColor: "white" }}
            onClick={() => {
              setRecordsLaborsEntry([]);
              setSearchContractor("");
              setCreation_date("");
            }}
          >
            Clear Table
          </Button>
          <Button
            variant="contained"
            color="success"
            style={{ width: 250 }}
            disabled={saveLoader}
            onClick={() => handlePrintReport("permission")}
          >
            Print Permission Letter
          </Button>
          <Button
            variant="contained"
            color="info"
            style={{ width: 250 }}
            disabled={saveLoader}
            onClick={() => handlePrintReport("register")}
          >
            Print Labour Register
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

        <div
          className="ttes_table_view permit-display-table-wrap"
          style={{ flex: 1, minHeight: 0, height: "auto" }}
        >
          <Table bordered hover striped className="ttes_table">
            <thead className="table-head">
              <tr>
                <th colSpan={9} style={{ border: 0, padding: 0 }}>
                  <TableSearchBar
                    value={tableSearch}
                    onChange={setTableSearch}
                    placeholder="Search contractor, worker, mobile, Aadhaar..."
                    ariaLabel="Search labour approval history"
                    resultCount={tableRecords.length}
                  />
                </th>
              </tr>
              <tr style={{ textTransform: "uppercase" }}>
                <th style={{ width: 100 }}>{t("SL No")}</th>
                <th style={{ width: 150 }}>{t("Date")}</th>
                <th style={{ width: 250 }}>{t("Contractor Name")}</th>
                <th style={{ width: 250 }}>{t("Worker Name")}</th>
                <th style={{ width: 160 }}>{t("Mobile No")}</th>
                <th style={{ width: 160 }}>{t("Aadhaar No")}</th>
                <th style={{ flex: 1 }}>{t("Address")}</th>
                <th style={{ width: 120 }}>{t("Time In")}</th>
                <th style={{ width: 180 }}>{t("Gate Pass No")}</th>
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
                          colSpan={9}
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
                  return (
                    <tr key={i}>
                      <td style={{ textAlign: "center" }}>
                        {record ? i + 1 : ""}
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {record
                          ? record["CREATED_AT"]
                              .slice(0, 10)
                              .split("-")
                              .reverse()
                              .join("-")
                          : ""}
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
                        {record ? record["GATE_PASS_NO"] : ""}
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

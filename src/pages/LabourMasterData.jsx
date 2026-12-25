import React, { useState, useRef, useEffect } from "react";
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
  Box,
  MenuItem,
} from "@mui/material";
import { Download, Edit, Save, Cancel, Delete, Add } from "@mui/icons-material";
import { SetLabourMasterList } from "../action/userSlice";
import NavbarWorkerEntry from "../components/NavbarWorkerEntry";
import TableSearchBar from "../components/TableSearchBar";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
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

function toProperCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

export default function LabourMasterData({ handleSync }) {
  const dispatch = useDispatch();
  const t = useBilingual();
  const {
    contractorList,
    userName,
    locationCode,
    selectedTerminal,
    userType,
    labour_masterList,
    localLanguageCode,
  } = useSelector((state) => state.myApp);
  const locationName = selectedTerminal[selectedTerminal.length - 1];
  const [saveLoader, setSaveLoader] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [file, setFile] = useState(null);
  const [contractor, setContractor] = useState("");
  const [labourName, setLabourName] = useState("");
  const [mobileNo, setMobileNo] = useState("");
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [address, setAddress] = useState("");
  const [editingLabourId, setEditingLabourId] = useState(null);
  const [editingLabour, setEditingLabour] = useState(null);
  const [tableSearch, setTableSearch] = useState("");
  const fileInputRef = useRef(null);

  const handleExcelChange = (e) => {
    setFile(e.target.files[0]);
  };

  const handleExcelSubmit = async (e) => {
    e.preventDefault();
    setSaveLoader(true);

    if (!file) return alert("Please select an Excel file first!");

    setLoading(true);
    const formData = new FormData();
    formData.append("excel_file", file); // Must match upload.single('excel_file') on backend

    try {
      const response = await fetch(
        apiUrl(
          `/api/upload-labour-excel?locationCode=${encodeURIComponent(locationCode || "")}`,
        ),
        {
          method: "POST",
          body: formData,
        },
      );
      const data = await response.json();

      if (data.success) {
        alert(data.message);
        handleSync();
      } else {
        alert("Upload failed: " + data.message);
      }
    } catch (error) {
      console.error("Error uploading excel:", error);
    } finally {
      setSaveLoader(false);
      setLoading(false);
      setFile(null); // Reset file input after submission
      if (fileInputRef.current) {
        fileInputRef.current.value = ""; // ◄ Forces the browser UI text to reset to "No file chosen"
      }
    }
  };

  const handlePostData = async (e) => {
    e.preventDefault();
    if (userType !== "Contractor" && !contractor) {
      alert("Please enter/select Contractor.");
      return;
    }

    if (!labourName) {
      alert("Please enter Worker Name.");
      return;
    }

    if (!mobileNo) {
      alert("Please enter Mobile No.");
      return;
    }

    if (!/^[0-9]{10}$/.test(mobileNo)) {
      alert("Mobile No should be exactly 10 digits.");
      return;
    }

    if (!aadhaarNo) {
      alert("Please enter Aadhaar No or ID Proof No.");
      return;
    }

    if (!address) {
      alert("Please enter Address");
      return;
    }

    setSaveLoader(true);
    setSubmitting(true);

    try {
      const payload = {
        locationCode: String(locationCode),
        contractor: userType == "Contractor" ? userName : contractor,
        labourName,
        mobileNo,
        aadhaarNo,
        address,
      };
      // Submit to server
      const response = await fetch(apiUrl("/api/upload-labour-single"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json", // <-- ADD THIS CRITICAL LINE
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        alert("Record submitted successfully!");
        // Reset form
        setContractor("");
        setLabourName("");
        setMobileNo("");
        setAadhaarNo("");
        setAddress("");
        handleSync();
      } else {
        const error = await response.text();
        alert("Error submitting form: " + error);
      }
    } catch (error) {
      alert("Error: " + error.message);
    } finally {
      setSaveLoader(false);
      setSubmitting(false);
    }
  };

  const handleEditLabour = (record) => {
    setEditingLabourId(record.ID);
    setEditingLabour({
      contractor: record.CONTRACTOR || "",
      labourName: record.LABOUR_NAME || "",
      mobileNo: record.MOBILE_NO || "",
      aadhaarNo: record.AADHAAR_NO || "",
      address: record.ADDRESS || "",
    });
  };

  const handleSaveLabour = async (record) => {
    if (
      !editingLabour?.contractor ||
      !editingLabour.labourName ||
      !/^\d{10}$/.test(editingLabour.mobileNo) ||
      !editingLabour.aadhaarNo ||
      !editingLabour.address
    ) {
      alert("Enter valid worker details.");
      return;
    }

    setSaveLoader(true);
    try {
      const response = await fetch(
        apiUrl(`/api/labour-master-data/${record.ID}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-user-role": userType,
          },
          body: JSON.stringify({ locationCode, ...editingLabour }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Failed to update worker.");
      const updatedRecord = {
        ...record,
        CONTRACTOR: editingLabour.contractor,
        LABOUR_NAME: toProperCase(editingLabour.labourName),
        MOBILE_NO: editingLabour.mobileNo,
        AADHAAR_NO: editingLabour.aadhaarNo.toUpperCase(),
        ADDRESS: editingLabour.address,
      };
      dispatch(
        SetLabourMasterList(
          labour_masterList.map((item) =>
            item.ID === record.ID ? updatedRecord : item,
          ),
        ),
      );
      setEditingLabourId(null);
      setEditingLabour(null);
      alert("Worker updated successfully.");
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
    }
  };

  const handleDeleteLabour = async (record) => {
    if (!window.confirm("Are you sure you want to delete this worker?")) {
      return;
    }

    setSaveLoader(true);
    try {
      const response = await fetch(
        apiUrl(`/api/labour-master-data/${record.ID}`),
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            "x-user-role": userType,
          },
          body: JSON.stringify({ locationCode }),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Failed to delete worker.");
      dispatch(
        SetLabourMasterList(
          labour_masterList.filter(
            (item) => String(item.ID) !== String(record.ID),
          ),
        ),
      );
      alert("Worker deleted successfully.");
    } catch (error) {
      alert(error.message);
    } finally {
      setSaveLoader(false);
    }
  };

  const selected_labour_masterList =
    userType === "Contractor" && labour_masterList.length > 0
      ? labour_masterList.filter(
          (item) => item.CONTRACTOR.toLowerCase() === userName.toLowerCase(),
        )
      : labour_masterList;
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const tableRecords = selected_labour_masterList.filter(
    (record) =>
      !normalizedTableSearch ||
      Object.values(record).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedTableSearch),
      ),
  );

  return (
    <div
      className={
        "d-flex flex-column justify-content-start align-items-center w-100 h-100"
      }
      style={{
        overflow: "none",
        overflowX: "auto",
      }}
    >
      <NavbarWorkerEntry />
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
      <div className="p-2 w-100">
        <Accordion sx={{ width: "100%", backgroundColor: "transparent" }}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Add color="success" style={{ marginRight: "4px", zoom: 1.5 }} />
            <Typography
              component="span"
              variant="h6"
              style={{ fontStyle: "italic", paddingTop: "2px" }}
            >
              {t("Add Worker")}
            </Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Box
              sx={{ p: 3, border: "1px dashed #ccc", mt: 1, borderRadius: 2 }}
            >
              <Typography variant="h6" gutterBottom>
                Bulk Upload of via Excel
              </Typography>

              <Box sx={{ mb: 2 }}>
                <Typography
                  variant="body2"
                  color="textSecondary"
                  sx={{ mb: 1 }}
                >
                  Please use our official excel template.
                </Typography>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<Download />}
                  href="/template_labour.xlsx" // Points directly to the file in your public folder
                  download="Labour_Master_Template.xlsx" // Forces the browser to download it instead of opening it
                >
                  Download Excel Template
                </Button>
              </Box>

              <hr style={{ border: "0.5px solid #eee", margin: "15px 0" }} />

              <form onSubmit={handleExcelSubmit}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls"
                  onChange={handleExcelChange}
                  style={{ marginBottom: "1rem" }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  color="primary"
                  disabled={loading}
                  sx={{ mb: 2 }}
                  style={{ width: 150 }}
                >
                  {loading ? "Uploading..." : "Upload"}
                </Button>
              </form>
            </Box>

            <div
              className="d-flex flex-column justify-content-center align-items-center w-100 p-2 mt-2"
              style={{ border: "1px dashed #ccc" }}
            >
              <div
                className={`d-flex flex-wrap justify-content-center gap-2 align-items-center w-100 p-2${localLanguageCode && localLanguageCode !== "en" ? " tt-bilingual-fields" : ""}`}
              >
                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Location Name")}</Typography>
                  <TextField
                    fullWidth
                    variant="outlined"
                    value={locationName}
                    style={{ backgroundColor: "white" }}
                    disabled
                    sx={{
                      // 1. Increase font size of the placeholder/input text
                      "& .MuiInputBase-input": {
                        fontSize: "1rem",
                        fontFamily: "Lucida Sans",
                        paddingTop: "10px !important", // Reducer top whitespace
                        paddingBottom: "10px !important", // Keeps it centered vertically
                      },
                    }}
                  />
                </div>
                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Contractor Name")}</Typography>
                  <Autocomplete
                    name="Search Contractor"
                    className="w-100"
                    value={
                      userType === "Contractor"
                        ? userName
                        : contractor !== ""
                          ? contractor
                          : null
                    }
                    onChange={(event, newValue) => {
                      newValue !== null
                        ? setContractor(newValue)
                        : setContractor("");
                    }}
                    disabled={userType === "Contractor"}
                    selectOnFocus
                    clearOnBlur
                    handleHomeEndKeys
                    freeSolo
                    options={
                      contractorList.length > 0
                        ? contractorList
                            .filter((item) => item.STATUS == "ACTIVE")
                            .map((contractor) =>
                              toTitleCase(contractor["CONTRACTOR_NAME"].trim()),
                            )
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
                </div>

                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Worker Name")}</Typography>
                  <TextField
                    fullWidth
                    variant="outlined"
                    value={labourName}
                    style={{ backgroundColor: "white" }}
                    onChange={(e) =>
                      setLabourName(toProperCase(e.target.value))
                    }
                    sx={{
                      // 1. Increase font size of the placeholder/input text
                      "& .MuiInputBase-input": {
                        fontSize: "1rem",
                        fontFamily: "Lucida Sans",
                        paddingTop: "10px !important", // Reducer top whitespace
                        paddingBottom: "10px !important", // Keeps it centered vertically
                      },
                    }}
                  />
                </div>

                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Mobile No (10-digit)")}</Typography>
                  <TextField
                    fullWidth
                    variant="outlined"
                    value={mobileNo}
                    type="text"
                    inputProps={{ inputMode: "numeric", maxLength: 10 }}
                    style={{ backgroundColor: "white" }}
                    error={mobileNo && mobileNo.length !== 10}
                    onChange={(e) =>
                      setMobileNo(e.target.value.replace(/\D/g, ""))
                    }
                    sx={{
                      // 1. Increase font size of the placeholder/input text
                      "& .MuiInputBase-input": {
                        fontSize: "1rem",
                        fontFamily: "Lucida Sans",
                        paddingTop: "10px !important", // Reducer top whitespace
                        paddingBottom: "10px !important", // Keeps it centered vertically
                      },
                    }}
                  />
                </div>

                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Aadhaar No (12-digit)")}</Typography>
                  <TextField
                    fullWidth
                    variant="outlined"
                    value={aadhaarNo}
                    type="text"
                    inputProps={{ inputMode: "numeric", maxLength: 12 }}
                    error={aadhaarNo && aadhaarNo.length !== 12}
                    style={{ backgroundColor: "white" }}
                    onChange={(e) =>
                      setAadhaarNo(e.target.value.replace(/\D/g, ""))
                    }
                    sx={{
                      // 1. Increase font size of the placeholder/input text
                      "& .MuiInputBase-input": {
                        fontSize: "1rem",
                        fontFamily: "Lucida Sans",
                        paddingTop: "10px !important", // Reducer top whitespace
                        paddingBottom: "10px !important", // Keeps it centered vertically
                      },
                    }}
                  />
                </div>

                <div style={{ width: "100%", maxWidth: 350 }}>
                  <Typography>{t("Address")}</Typography>
                  <TextField
                    fullWidth
                    multiline
                    variant="outlined"
                    value={address}
                    style={{ backgroundColor: "white" }}
                    onChange={(e) =>
                      setAddress(e.target.value ? e.target.value : "")
                    }
                    sx={{
                      // 1. Increase font size of the placeholder/input text
                      "& .MuiInputBase-input": {
                        fontSize: "1rem",
                        fontFamily: "Lucida Sans",
                      },
                    }}
                  />
                </div>
              </div>

              <Button
                color="primary"
                variant="contained"
                sx={{ m: 2 }}
                style={{ width: 200 }}
                disabled={submitting}
                onClick={(e) => {
                  handlePostData(e);
                }}
              >
                {submitting ? "Submitting..." : "SUBMIT"}
              </Button>
            </div>
          </AccordionDetails>
        </Accordion>

        <Typography variant="h6" sx={{ mt: 2 }}>
          {t("Workers for Selected Contractor")}
        </Typography>
        <div className="ttes_table_view permit-display-table-wrap">
          <Table bordered hover striped className="ttes_table">
            <thead className="table-head">
              <tr>
                <th
                  colSpan={
                    userType !== "Contractor" && userType !== "User" ? 6 : 5
                  }
                  style={{ border: 0, padding: 0 }}
                >
                  <TableSearchBar
                    value={tableSearch}
                    onChange={setTableSearch}
                    placeholder="Search contractor, worker, mobile, Aadhaar..."
                    ariaLabel="Search labour master data"
                    resultCount={tableRecords.length}
                  />
                </th>
              </tr>
              <tr>
                <th style={{ textTransform: "uppercase" }}>
                  {t("Contractor")}
                </th>
                <th style={{ textTransform: "uppercase" }}>
                  {t("Worker Name")}
                </th>
                <th style={{ textTransform: "uppercase" }}>{t("Mobile No")}</th>
                <th style={{ textTransform: "uppercase" }}>
                  {t("Aadhaar / ID Proof")}
                </th>
                <th style={{ textTransform: "uppercase" }}>{t("Address")}</th>
                {userType != "Contractor" && userType != "User" ? (
                  <th style={{ textTransform: "uppercase" }}>{t("Action")}</th>
                ) : null}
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
                          colSpan={
                            userType !== "Contractor" && userType !== "User"
                              ? 6
                              : 5
                          }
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
                  const isEditing =
                    editingLabourId === (record ? record.ID : i);
                  return (
                    <tr key={record ? record.ID : i}>
                      <td>
                        {isEditing && record ? (
                          <TextField
                            select
                            size="small"
                            value={editingLabour.contractor}
                            SelectProps={{
                              MenuProps: {
                                MenuListProps: {
                                  sx: { py: 0 },
                                },
                                PaperProps: {
                                  sx: {
                                    maxHeight: 350,
                                    "& .MuiMenuItem-root": {
                                      minHeight: "auto",
                                      py: 1,
                                      cursor: "pointer",
                                    },
                                  },
                                },
                              },
                            }}
                            sx={{
                              minWidth: 180,
                              "& .MuiInputBase-input": {
                                textAlign: "center",
                                backgroundColor: "#f5f5f5",
                                cursor: "pointer",
                                paddingTop: "10px !important",
                                paddingBottom: "10px !important",
                              },
                              "& .MuiSelect-select": {
                                cursor: "pointer",
                              },
                            }}
                            onChange={(e) =>
                              setEditingLabour({
                                ...editingLabour,
                                contractor: e.target.value,
                              })
                            }
                          >
                            {[...contractorList]
                              .filter((item) => item.STATUS == "ACTIVE")
                              .sort((a, b) => {
                                const aName = a.CONTRACTOR_NAME || "";
                                const bName = b.CONTRACTOR_NAME || "";
                                const aIsCurrent =
                                  aName.toLowerCase() ===
                                  editingLabour.contractor.toLowerCase();
                                const bIsCurrent =
                                  bName.toLowerCase() ===
                                  editingLabour.contractor.toLowerCase();

                                if (aIsCurrent !== bIsCurrent) {
                                  return aIsCurrent ? -1 : 1;
                                }
                                return aName.localeCompare(bName, undefined, {
                                  sensitivity: "base",
                                });
                              })
                              .map((contractorRecord) => (
                                <MenuItem
                                  key={contractorRecord.ID}
                                  value={contractorRecord.CONTRACTOR_NAME}
                                  sx={{ borderBottom: "1px solid #222" }}
                                >
                                  {contractorRecord.CONTRACTOR_NAME}
                                </MenuItem>
                              ))}
                          </TextField>
                        ) : record ? (
                          record.CONTRACTOR
                        ) : (
                          ""
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <TextField
                            size="small"
                            sx={{
                              "& .MuiInputBase-input": {
                                textAlign: "center",
                                backgroundColor: "#f5f5f5",
                              },
                            }}
                            value={editingLabour.labourName}
                            onChange={(e) =>
                              setEditingLabour({
                                ...editingLabour,
                                labourName: e.target.value,
                              })
                            }
                          />
                        ) : record ? (
                          record.LABOUR_NAME
                        ) : (
                          ""
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <TextField
                            size="small"
                            sx={{
                              "& .MuiInputBase-input": {
                                textAlign: "center",
                                backgroundColor: "#f5f5f5",
                              },
                            }}
                            value={editingLabour.mobileNo}
                            inputProps={{ maxLength: 10, inputMode: "numeric" }}
                            onChange={(e) =>
                              setEditingLabour({
                                ...editingLabour,
                                mobileNo: e.target.value.replace(/\D/g, ""),
                              })
                            }
                          />
                        ) : record ? (
                          record.MOBILE_NO
                        ) : (
                          ""
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <TextField
                            size="small"
                            sx={{
                              "& .MuiInputBase-input": {
                                textAlign: "center",
                                backgroundColor: "#f5f5f5",
                              },
                            }}
                            value={editingLabour.aadhaarNo}
                            onChange={(e) =>
                              setEditingLabour({
                                ...editingLabour,
                                aadhaarNo: e.target.value,
                              })
                            }
                          />
                        ) : record ? (
                          record.AADHAAR_NO
                        ) : (
                          ""
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <TextField
                            size="small"
                            sx={{
                              "& .MuiInputBase-input": {
                                textAlign: "center",
                                backgroundColor: "#f5f5f5",
                              },
                            }}
                            value={editingLabour.address}
                            onChange={(e) =>
                              setEditingLabour({
                                ...editingLabour,
                                address: e.target.value,
                              })
                            }
                          />
                        ) : record ? (
                          record.ADDRESS
                        ) : (
                          ""
                        )}
                      </td>
                      {userType != "Contractor" && userType != "User" ? (
                        <td>
                          {isEditing ? (
                            <>
                              <Button
                                startIcon={<Save />}
                                onClick={() => handleSaveLabour(record)}
                              >
                                Save
                              </Button>
                              <Button
                                startIcon={<Cancel />}
                                onClick={() => {
                                  setEditingLabourId(null);
                                  setEditingLabour(null);
                                }}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                startIcon={<Edit />}
                                onClick={() => handleEditLabour(record)}
                                disabled={saveLoader}
                              >
                                Edit
                              </Button>
                              <Button
                                color="error"
                                startIcon={<Delete />}
                                onClick={() => handleDeleteLabour(record)}
                                disabled={saveLoader}
                              >
                                Delete
                              </Button>
                            </>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  );
                },
              )}
            </tbody>
          </Table>
        </div>
      </div>
    </div>
  );
}

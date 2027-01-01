import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "../api";
import { useSelector } from "react-redux";
import Table from "react-bootstrap/Table";
import NavbarMaterialManagement from "../components/NavbarMaterialManagement";
import MaterialEntryFormModal from "./MaterialEntryFormModal";
import {
  Button,
  IconButton,
  TextField,
  Autocomplete,
  CircularProgress,
} from "@mui/material";
import { Cancel, Delete, Edit, Save } from "@mui/icons-material";
import RefreshIcon from "@mui/icons-material/Refresh";
import { DemoItem } from "@mui/x-date-pickers/internals/demo";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import PrintIcon from "@mui/icons-material/Print";
import TableSearchBar from "../components/TableSearchBar";
import useBilingual from "../i18n/useBilingual";

dayjs.extend(customParseFormat);

const pageDetails = {
  iocl_incoming: { title: "IOCL Incoming", type: "ioc_incoming" },
  iocl_returnable: { title: "IOCL Returnable", type: "ioc_returnable" },
  iocl_non_return: { title: "IOCL Non-Returnable", type: "ioc_non_return" },
  contractor_incoming: {
    title: "Contractor Incoming",
    type: "contractor_incoming",
  },
  contractor_return: {
    title: "Contractor Returnable",
    type: "contractor_returnable",
  },
  contractor_non_return: {
    title: "Contractor Non-Returnable",
    type: "contractor_non_return",
  },
  inward: { title: "Vehicle Inward", type: "vehicle_inward" },
  outward: { title: "Vehicle Outward", type: "vehicle_outward" },
};

const entryColumns = [
  "Date_Entry",
  "Contractor_Name",
  "Person_responsible",
  "Materials",
  "Content",
  "Quantity",
  "Vehicle_No",
  "Officer_Name",
  "Approval_Status",
];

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

function FormField({
  label,
  type = "text",
  value,
  inputValue,
  options,
  issuerName,
  insertedMaterialEntryId,
  ...props
}) {
  const { userName, userType } = useSelector((state) => state.myApp);
  const t = useBilingual();
  const isSuperAdmin = userType == "SUPER_ADMIN";
  return (
    <label className={`mm-field`}>
      <span className="mm-field-label">{t(label)}</span>
      {type == "textarea" ? (
        <TextField
          fullWidth
          multiline
          variant="outlined"
          value={value}
          disabled={
            insertedMaterialEntryId &&
            issuerName.trim().toLowerCase() != userName.trim().toLowerCase() &&
            !isSuperAdmin
          }
          {...props}
          style={{ backgroundColor: "white" }}
          inputProps={{
            inputMode:
              label.includes("Mobile") || label.includes("Aadhaar")
                ? "numeric"
                : "text",
            maxLength: label.includes("Aadhaar")
              ? 12
              : label.includes("Mobile")
                ? 10
                : undefined,
          }}
          size="small"
          sx={{
            "& .MuiOutlinedInput-root": {
              padding: "1px 3px !important", // Reducer top whitespace
            },
            // 1. Increase font size of the placeholder/input text
            "& .MuiInputBase-input": {
              padding: "1px 3px !important",
              fontSize: "0.875rem",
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
      ) : type == "date" ? (
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <DemoItem>
            <DatePicker
              value={value ? dayjs(value, "DD-MM-YYYY") : null}
              format="DD-MM-YYYY"
              onChange={props.onChange}
              disabled={
                insertedMaterialEntryId &&
                issuerName.trim().toLowerCase() !=
                  userName.trim().toLowerCase() &&
                !isSuperAdmin
              }
              slotProps={{
                textField: {
                  fullWidth: true,
                  InputLabelProps: { shrink: true },
                  sx: {
                    "& .MuiInputBase-input": {
                      fontSize: "0.875rem",
                      padding: "2px 4px !important",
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
      ) : type == "time" ? (
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <DemoItem>
            <TimePicker
              value={value ? dayjs(value, "HH:mm:ss") : null}
              format="HH:mm:ss"
              onChange={props.onChange}
              disabled={
                insertedMaterialEntryId &&
                issuerName.trim().toLowerCase() !=
                  userName.trim().toLowerCase() &&
                !isSuperAdmin
              }
              slotProps={{
                textField: {
                  fullWidth: true,
                  sx: {
                    "& .MuiInputBase-input": {
                      fontSize: "0.875rem",
                      padding: "2px 4px !important",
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
      ) : type == "select" ? (
        <Autocomplete
          className="w-100"
          options={options}
          {...props}
          name="Issuer"
          inputValue={inputValue}
          disabled={
            props.disabled ||
            (insertedMaterialEntryId &&
              issuerName.trim().toLowerCase() !==
                userName.trim().toLowerCase() &&
              !isSuperAdmin)
          }
          value={
            props.freeSolo
              ? value || null
              : options.find(
                  (option) =>
                    (typeof option == "object" ? option.value : option) ==
                    value,
                ) || null
          }
          getOptionLabel={(option) =>
            typeof option == "object" ? option.label : option
          }
          isOptionEqualToValue={(option, selected) =>
            (typeof option == "object" ? option.value : option) ==
            (typeof selected == "object" ? selected.value : selected)
          }
          sx={{
            width: "100%",
            // 1. Increase font size of the placeholder/input text
            "& .MuiInputBase-input": {
              fontSize: "0.875rem",
            },
            "& .MuiAutocomplete-inputRoot.MuiOutlinedInput-root": {
              padding: "1px 2px !important",
            },
            "& .MuiAutocomplete-input": {
              padding: "1px 2px !important",
            },
          }}
          ListboxProps={{
            sx: {
              "& .MuiAutocomplete-option": {
                fontSize: "0.875rem",
                lineHeight: 1.4,
              },
            },
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              fullWidth
              size="small"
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
      ) : (
        <TextField
          fullWidth
          variant="outlined"
          value={value}
          disabled={
            insertedMaterialEntryId &&
            issuerName.trim().toLowerCase() != userName.trim().toLowerCase() &&
            !isSuperAdmin
          }
          {...props}
          style={{ backgroundColor: "white" }}
          inputProps={{
            inputMode:
              label.includes("Mobile") || label.includes("Aadhaar")
                ? "numeric"
                : "text",
            maxLength: label.includes("Aadhaar")
              ? 12
              : label.includes("Mobile")
                ? 10
                : undefined,
          }}
          size="small"
          sx={{
            "& .MuiOutlinedInput-root": {
              padding: "1px 3px !important", // Reducer top whitespace
            },
            // 1. Increase font size of the placeholder/input text
            "& .MuiInputBase-input": {
              padding: "1px 3px !important",
              fontSize: "0.875rem",
              fontFamily: "Lucida Sans",
              backgroundColor: "white",
            },
            "& .MuiInputBase-input::placeholder": {
              fontFamily: "Lucida Sans",
              fontSize: "0.8rem", // Optional: adjust placeholder size
              fontStyle: "italic", // Optional: make placeholder italicized
              textTransform: "none",
            },
            "&:disabled": {
              cursor: "not-allowed",
              backgroundColor: "gray",
              pointerEvents: "all !important",
            },
          }}
        />
      )}
    </label>
  );
}

function ImportTable({
  columns,
  rows = [],
  loading = false,
  selectedRowId,
  onSelectRow,
  onSaveRow,
  onDeleteRow,
  canManageRows = false,
  actionLoadingId,
}) {
  const t = useBilingual();
  const [tableSearch, setTableSearch] = useState("");
  const [editingRowId, setEditingRowId] = useState(null);
  const [editingRow, setEditingRow] = useState(null);
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const filteredRows = rows.filter(
    (record) =>
      !normalizedTableSearch ||
      Object.values(record).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedTableSearch),
      ),
  );
  const handleEdit = (record) => {
    const parsedDate = dayjs(String(record.Date_Entry || "").slice(0, 10));
    const fallbackDate = dayjs(String(record.Date_Entry || ""), "DD-MM-YYYY");
    setEditingRowId(String(record.ID));
    setEditingRow({
      ...record,
      Date_Entry: parsedDate.isValid()
        ? parsedDate.format("YYYY-MM-DD")
        : fallbackDate.isValid()
          ? fallbackDate.format("YYYY-MM-DD")
          : "",
    });
  };
  const handleSave = async (record) => {
    const saved = await onSaveRow(record, editingRow);
    if (saved) {
      setEditingRowId(null);
      setEditingRow(null);
    }
  };

  return (
    <div className="mm-import-table-wrap permit-display-table-wrap">
      <TableSearchBar
        value={tableSearch}
        onChange={setTableSearch}
        placeholder="Search pending entries..."
        ariaLabel="Search pending material entries"
        resultCount={filteredRows.length}
      />
      <Table bordered hover className="ttes_table">
        <thead className="table-head">
          <tr>
            <th scope="col" className="mm-import-select-column">
              {t("Select")}
            </th>
            <th scope="col" className="mm-import-select-column">
              {t("SL No")}
            </th>
            {columns.map((column) => (
              <th
                key={column}
                className={
                  [
                    "SL No",
                    "Quantity",
                    "Vehicle No",
                    "Date",
                    "From",
                    "To",
                  ].includes(column)
                    ? "mm-centered-column"
                    : undefined
                }
              >
                {t(column)}
              </th>
            ))}
            {canManageRows ? <th scope="col">{t("Action")}</th> : null}
          </tr>
        </thead>
        <tbody>
          {filteredRows.length ? (
            filteredRows.map((record, index) => {
              const isSelected =
                String(record.ID ?? index) == String(selectedRowId ?? "");
              const isEditing = editingRowId == String(record.ID);
              const isActionLoading =
                String(actionLoadingId ?? "") == String(record.ID);
              return (
                <tr
                  key={record.ID ?? index}
                  className={isSelected ? "mm-import-row-selected" : undefined}
                  aria-selected={isSelected}
                  onClick={() => onSelectRow(record)}
                >
                  <td className="mm-import-select-column">
                    <input
                      type="radio"
                      name="mm-import-selected-row"
                      aria-label={`Select request ${record.ID ?? index + 1}`}
                      checked={isSelected}
                      onChange={() => onSelectRow(record)}
                    />
                  </td>
                  <td>{index + 1}</td>
                  {columns.map((column) => {
                    const parsedDate = dayjs(
                      String(record["Date_Entry"] || "").slice(0, 10),
                    );
                    return (
                      <td key={column}>
                        {isEditing &&
                        column !== "Approval_Status" &&
                        column !== "Officer_Name" ? (
                          <TextField
                            size="small"
                            type={column == "Date_Entry" ? "date" : "text"}
                            value={editingRow[column] ?? ""}
                            onChange={(event) =>
                              setEditingRow((current) => ({
                                ...current,
                                [column]: event.target.value,
                              }))
                            }
                            inputProps={
                              column == "Date_Entry"
                                ? undefined
                                : { "aria-label": `Edit ${column}` }
                            }
                            sx={{
                              "& .MuiInputBase-input": {
                                backgroundColor: "white",
                              },
                            }}
                          />
                        ) : column == "Date_Entry" ? (
                          parsedDate.isValid() ? (
                            parsedDate.format("DD-MM-YYYY")
                          ) : (
                            ""
                          )
                        ) : (
                          (record[column] ?? "")
                        )}
                      </td>
                    );
                  })}
                  {canManageRows ? (
                    <td onClick={(event) => event.stopPropagation()}>
                      {isEditing ? (
                        <>
                          <Button
                            size="small"
                            startIcon={<Save />}
                            onClick={() => handleSave(record)}
                            disabled={isActionLoading}
                          >
                            Save
                          </Button>
                          <Button
                            size="small"
                            startIcon={<Cancel />}
                            onClick={() => {
                              setEditingRowId(null);
                              setEditingRow(null);
                            }}
                            disabled={isActionLoading}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="small"
                            startIcon={<Edit />}
                            onClick={() => handleEdit(record)}
                            disabled={Boolean(actionLoadingId)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            startIcon={<Delete />}
                            onClick={() => onDeleteRow(record)}
                            disabled={Boolean(actionLoadingId)}
                          >
                            Delete
                          </Button>
                        </>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })
          ) : (
            <tr className="mm-empty-row">
              <td colSpan={columns.length + 2 + (canManageRows ? 1 : 0)}>
                {normalizedTableSearch
                  ? `No records match “${tableSearch.trim()}”.`
                  : loading
                    ? "Loading pending entries..."
                    : "No pending entries to display"}
              </td>
            </tr>
          )}
        </tbody>
      </Table>
    </div>
  );
}

function RegisterTable({
  columns,
  rows = [],
  className = "",
  selectedRowIds = [],
  onToggleRow,
  onSelectAllRows,
  onPrintRow,
  printing = false,
}) {
  const t = useBilingual();
  const [tableSearch, setTableSearch] = useState("");
  const normalizedTableSearch = tableSearch.trim().toLowerCase();
  const filteredRows = rows.filter(
    (row) =>
      !normalizedTableSearch ||
      Object.values(row).some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(normalizedTableSearch),
      ),
  );
  const hasSelectionColumn = className !== "mm-entry-table";
  const selectAllRef = useRef(null);
  const selectedCount = rows.filter((row) =>
    selectedRowIds.includes(String(row.ID)),
  ).length;
  const allRowsSelected = rows.length > 0 && selectedCount == rows.length;
  const someRowsSelected = selectedCount > 0 && !allRowsSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someRowsSelected;
    }
  }, [someRowsSelected]);

  return (
    <div className="mm-import-table-wrap mm-register-table-wrap permit-display-table-wrap">
      <TableSearchBar
        value={tableSearch}
        onChange={setTableSearch}
        placeholder="Search register..."
        ariaLabel="Search material register"
        resultCount={filteredRows.length}
      />
      <div className="mm-register-scroll">
        <Table bordered hover className="ttes_table">
          <thead className="table-head">
            <tr>
              {hasSelectionColumn ? (
                <th
                  className="mm-register-select-column"
                  style={{ width: "42px", textAlign: "center" }}
                >
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all register rows"
                    checked={allRowsSelected}
                    disabled={rows.length == 0}
                    onChange={(event) =>
                      onSelectAllRows?.(event.target.checked)
                    }
                  />
                </th>
              ) : null}
              {columns.map((column) => (
                <th
                  key={column}
                  className={
                    [
                      "SL No",
                      "ID",
                      "Quantity",
                      "Vehicle No",
                      "Date",
                      "From",
                      "To",
                      "Gate Pass No",
                    ].includes(column)
                      ? "mm-centered-column"
                      : undefined
                  }
                >
                  {t(column)}
                </th>
              ))}
              {className == "mm-entry-table" ? null : (
                <th style={{ textAlign: "center", width: "160px" }}>
                  {t("Print")}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length ? (
              filteredRows.map((row, index) => {
                const isSelected = selectedRowIds.includes(String(row.ID));
                const selectedCellStyle = isSelected
                  ? { backgroundColor: "#eaf4ff" }
                  : undefined;
                return (
                  <tr
                    key={row.ID || `${row["SL No"]}-${index}`}
                    aria-selected={hasSelectionColumn ? isSelected : undefined}
                    onClick={
                      onToggleRow ? () => onToggleRow(row.ID) : undefined
                    }
                    style={{
                      cursor: onToggleRow ? "pointer" : undefined,
                    }}
                  >
                    {hasSelectionColumn ? (
                      <td
                        className="mm-register-select-column"
                        style={{
                          width: "42px",
                          textAlign: "center",
                          ...(selectedCellStyle || {}),
                        }}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select gate pass ${row["Gate Pass No"] || ""}`}
                          checked={isSelected}
                          disabled={!onToggleRow}
                          onClick={(event) => event.stopPropagation()}
                          onChange={() => onToggleRow?.(row.ID)}
                        />
                      </td>
                    ) : null}
                    {columns.map((column) => (
                      <td key={column} style={selectedCellStyle}>
                        {row[column] ?? ""}
                      </td>
                    ))}
                    {className == "mm-entry-table" ? null : (
                      <td
                        style={{
                          textAlign: "center",
                          ...(selectedCellStyle || {}),
                        }}
                      >
                        <IconButton
                          type="button"
                          size="small"
                          aria-label={`Print gate pass ${row["Gate Pass No"] || ""}`}
                          title="Print gate pass"
                          disabled={!onPrintRow || printing}
                          onClick={(event) => {
                            event.stopPropagation();
                            onPrintRow?.(row);
                          }}
                        >
                          <PrintIcon color="secondary" />
                        </IconButton>
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr className="mm-empty-row">
                <td colSpan={columns.length + (hasSelectionColumn ? 2 : 0)}>
                  {normalizedTableSearch
                    ? `No records match “${tableSearch.trim()}”.`
                    : "No records to display"}
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </div>
    </div>
  );
}

function ActionButton({
  children,
  variant = "default",
  registerView,
  ...props
}) {
  const t = useBilingual();
  return (
    <Button
      variant={registerView == "not-returned" ? "contained" : "outlined"}
      size="small"
      color="primary"
      sx={{
        my: 1,
        minWidth: 180,
        backgroundColor: registerView == "not-returned" ? null : "white",
      }}
      {...props}
    >
      {typeof children == "string" ? t(children.trim()) : children}
    </Button>
  );
}

function MaterialForm({
  details,
  date,
  setDate,
  time,
  setTime,
  issuerName,
  setIssuerName,
  FinalOfficerList,
  FinalSecurityList,
  contractorList,
  fromDate,
  setFromDate,
  toDate,
  setToDate,
  isReturnable,
  isIncoming,
  isOutgoing,
  isByVehicle,
  setIsByVehicle,
  insertedMaterialEntryId,
  setInsertedMaterialEntryId,
  fromLocation,
  setFromLocation,
  toLocation,
  setToLocation,
  contractorName,
  setContractorName,
  contractorMobile,
  setContractorMobile,
  contractorAadhaar,
  setContractorAadhaar,
  contractorPerson,
  setContractorPerson,
  material,
  setMaterial,
  content,
  setContent,
  purpose,
  setPurpose,
  quantity,
  setQuantity,
  setOutwardOptions,
  setPendingTTListForOutward,
  listRefreshKey,
  setListRefreshKey,
  outwardNo,
  setOutwardNo,
  inwardNo,
  setInwardNo,
  remarks,
  setRemarks,
  vehicleNo,
  setVehicleNo,
  driverName,
  setDriverName,
  helperName,
  setHelperName,
  driverMobile,
  setDriverMobile,
  driverAadhaar,
  setDriverAadhaar,
  driverLicense,
  setDriverLicense,
  importRows,
  setImportRows,
  pendingTTListForOutward,
}) {
  const t = useBilingual();
  const [saveLoader, setSaveLoader] = useState(false);
  const [securityName, setSecurityName] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [registerRows, setRegisterRows] = useState([]);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerLoadingView, setRegisterLoadingView] = useState("");
  const [registerView, setRegisterView] = useState("details");
  const [selectedRegisterRowIds, setSelectedRegisterRowIds] = useState([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const registerRequestId = useRef(0);
  const [importLoading, setImportLoading] = useState(false);
  const importRequestId = useRef(0);
  const [selectedImportRow, setSelectedImportRow] = useState(null);
  const [importActionLoadingId, setImportActionLoadingId] = useState(null);
  const [formClearKey, setFormClearKey] = useState(0);
  const { locationCode, userName, userType, navBarComponent } = useSelector(
    (state) => state.myApp,
  );
  const isSuperAdmin = userType == "SUPER_ADMIN";
  useEffect(() => {
    registerRequestId.current += 1;
    setRegisterRows([]);
    setSelectedRegisterRowIds([]);
    setRegisterView("details");
    setRegisterLoading(false);
    setRegisterLoadingView("");
  }, [details.type, locationCode]);

  useEffect(() => {
    let active = true;
    const requestUrl =
      isIncoming && isReturnable
        ? apiUrl(
            `/api/material-returns?locationCode=${encodeURIComponent(locationCode || "")}&sourceType=${encodeURIComponent(details.type)}`,
          )
        : isOutgoing
          ? apiUrl(
              `/api/material-pending-tt-outward?locationCode=${encodeURIComponent(locationCode || "")}`,
            )
          : null;
    if (!requestUrl) return undefined;

    fetch(requestUrl)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            data.message || "Unable to load pending material entries.",
          );
        }
        if (active) {
          if (isOutgoing) {
            const rows = data.rows || [];
            setPendingTTListForOutward(rows);
            setInwardNo((selectedId) =>
              rows.some((row) => String(row.inwardNo) == String(selectedId))
                ? selectedId
                : "",
            );
          } else {
            const rows = data.rows || [];
            setOutwardOptions(rows);
            setOutwardNo((selectedId) =>
              rows.some((row) => String(row.outwardNo) == String(selectedId))
                ? selectedId
                : "",
            );
          }
        }
      })
      .catch((error) => {
        if (active) alert(error.message);
      });

    return () => {
      active = false;
    };
  }, [
    details.type,
    isIncoming,
    isOutgoing,
    isReturnable,
    listRefreshKey,
    locationCode,
    setInwardNo,
    setOutwardNo,
    setOutwardOptions,
    setPendingTTListForOutward,
    registerRows,
  ]);
  const isInwardOutward =
    details.type == "vehicle_inward" || details.type == "vehicle_outward";
  const isVehicleEntry = isInwardOutward || isByVehicle;
  const isOutward = [
    "ioc_returnable",
    "ioc_non_return",
    "contractor_returnable",
    "contractor_non_return",
    "outward",
  ].includes(details.type);

  useEffect(() => {
    setRegisterRows([]);
    setRegisterLoading(false);
    setRegisterLoadingView("");
    setRegisterView("details");
    setSelectedImportRow(null);
    setInsertedMaterialEntryId(null);
    setImportRows([]);
    setImportLoading(false);
  }, [details.type]);

  useEffect(() => {
    setSelectedImportRow(null);
    setInsertedMaterialEntryId(null);
  }, [importRows]);

  const handleImport = async () => {
    const requestId = importRequestId.current + 1;
    importRequestId.current = requestId;
    setImportLoading(true);
    setImportRows([]);
    setSelectedImportRow(null);
    setInsertedMaterialEntryId(null);
    try {
      const response = await fetch(
        apiUrl(
          `/api/material-entry-form/pending?locationCode=${encodeURIComponent(locationCode)}`,
        ),
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to import pending entries.");
      }
      if (requestId == importRequestId.current) {
        setImportRows(
          result.rows.filter(
            (val) => val["Type_Of_Request"] == details.title,
          ) || [],
        );
      }
    } catch (error) {
      if (requestId == importRequestId.current) {
        alert(error.message);
      }
    } finally {
      if (requestId == importRequestId.current) {
        setImportLoading(false);
      }
    }
  };

  const handleSaveImportRow = async (record, editedRow) => {
    setImportActionLoadingId(record.ID);
    try {
      const response = await fetch(
        apiUrl(`/api/material-entry-form/${record.ID}`),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-user-role": userType,
          },
          body: JSON.stringify({
            locationCode,
            date: editedRow.Date_Entry,
            contractorName: editedRow.Contractor_Name,
            personResponsible: editedRow.Person_responsible,
            materials: editedRow.Materials,
            content: editedRow.Content,
            quantity: editedRow.Quantity,
            vehicleNo: editedRow.Vehicle_No,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to update material request.");
      }

      const updatedRow = {
        ...record,
        Date_Entry: editedRow.Date_Entry,
        Contractor_Name: editedRow.Contractor_Name,
        Person_responsible: editedRow.Person_responsible,
        Materials: editedRow.Materials,
        Content: editedRow.Content,
        Quantity: editedRow.Quantity,
        Vehicle_No: editedRow.Vehicle_No,
      };
      setImportRows((rows) =>
        rows.map((row) =>
          String(row.ID) == String(record.ID) ? updatedRow : row,
        ),
      );
      setSelectedImportRow((row) =>
        String(row?.ID) == String(record.ID) ? updatedRow : row,
      );
      alert("Material request updated.");
      return true;
    } catch (error) {
      alert(error.message);
      return false;
    } finally {
      setImportActionLoadingId(null);
    }
  };

  const handleDeleteImportRow = async (record) => {
    if (
      !window.confirm("Are you sure you want to delete this material request?")
    ) {
      return;
    }

    setImportActionLoadingId(record.ID);
    try {
      const response = await fetch(
        apiUrl(`/api/material-entry-form/${record.ID}`),
        {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            "x-user-role": userType,
          },
          body: JSON.stringify({ locationCode }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to delete material request.");
      }
      setImportRows((rows) =>
        rows.filter((row) => String(row.ID) !== String(record.ID)),
      );
      setSelectedImportRow((row) =>
        String(row?.ID) == String(record.ID) ? null : row,
      );
      alert("Material request deleted.");
    } catch (error) {
      alert(error.message);
    } finally {
      setImportActionLoadingId(null);
    }
  };

  const handleInsertSelectedRow = () => {
    if (!selectedImportRow) return;
    if (
      String(selectedImportRow["Approval_Status"] || "")
        .trim()
        .toUpperCase() !== "APPROVED"
    ) {
      alert("Only approved requests can be inserted into the form.");
      return;
    }
    const values = selectedImportRow;

    setFromLocation(values.From || "");
    setToLocation(values.To || "");
    const parsedDate = dayjs(String(values.Date_Entry || "").slice(0, 10));
    setDate(parsedDate.isValid() ? parsedDate.format("DD-MM-YYYY") : "");
    const timeValue =
      values.Time instanceof Date
        ? values.Time.toISOString()
        : String(values.Time || "");
    const timeMatch = timeValue.match(/(?:T|^)(\d{2}:\d{2})(?::(\d{2}))?/);
    setTime(timeMatch ? `${timeMatch[1]}:${timeMatch[2] || "00"}` : "");
    setIssuerName(values.Officer_Name || "");
    setContractorName(toTitleCase(values.Contractor_Name || ""));
    setContractorMobile(String(values.Contractor_Mobile ?? ""));
    setContractorAadhaar(String(values.Contractor_Aadhaar ?? ""));
    setContractorPerson(values.Person_responsible || "");
    setSecurityName(values.Security_Name || "");
    setMaterial(values.Materials || "");
    setContent(values.Content || "");
    setPurpose(values.Purpose || "");
    setRemarks(values.Remarks || "");
    setVehicleNo(values.Vehicle_No || "");
    setDriverName(values.Driver_Name || "");
    setHelperName(values.Helper_Name || "");
    setDriverMobile(String(values.Driver_Mobile ?? ""));
    setDriverAadhaar(String(values.Driver_Aadhaar ?? ""));
    setDriverLicense(values.Driver_License || "");
    setQuantity(String(values.Quantity ?? ""));
    setChallanNo(values.Challan_No || "");
    setOutwardNo("");
    setInwardNo("");
    setIsByVehicle(
      String(values.Person_OR_Vehicle || "").toUpperCase() == "VEHICLE",
    );
    setInsertedMaterialEntryId(Number(values.ID));
  };

  const loadRegister = async (view) => {
    if (view == "details") {
      const parsedFromDate = dayjs(fromDate, "DD-MM-YYYY", true);
      const parsedToDate = dayjs(toDate, "DD-MM-YYYY", true);
      if (!parsedFromDate.isValid() || !parsedToDate.isValid()) {
        setRegisterRows([]);
        setRegisterView("details");
        setSelectedRegisterRowIds([]);
        alert(t("Select valid From and To dates."));
        return;
      }
      if (parsedFromDate.valueOf() > parsedToDate.valueOf()) {
        setRegisterRows([]);
        setRegisterView("details");
        setSelectedRegisterRowIds([]);
        alert(t("From date must be on or before To date."));
        return;
      }
    }

    const params = new URLSearchParams({
      locationCode: String(locationCode || ""),
      sourceType: details.type,
      view,
    });
    if (view == "details") {
      params.set("fromDate", fromDate);
      params.set("toDate", toDate);
    }

    const requestId = registerRequestId.current + 1;
    registerRequestId.current = requestId;
    setSelectedRegisterRowIds([]);
    setRegisterLoading(true);
    setRegisterLoadingView(view);
    try {
      const response = await fetch(
        apiUrl(`/api/material-register?${params.toString()}`),
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to load register records.");
      }
      if (requestId == registerRequestId.current) {
        setRegisterRows(result.rows || []);
        setRegisterView(view);
        setSelectedRegisterRowIds([]);
      }
    } catch (error) {
      if (requestId == registerRequestId.current) {
        alert(error.message);
      }
    } finally {
      if (requestId == registerRequestId.current) {
        setRegisterLoading(false);
        setRegisterLoadingView("");
      }
    }
  };

  const toggleRegisterRow = (id) => {
    const rowId = String(id);
    setSelectedRegisterRowIds((selectedIds) =>
      selectedIds.includes(rowId)
        ? selectedIds.filter((selectedId) => selectedId !== rowId)
        : [...selectedIds, rowId],
    );
  };

  const selectAllRegisterRows = (selected) => {
    setSelectedRegisterRowIds(
      selected
        ? registerRows.map((row) => String(row.ID)).filter((id) => id !== "")
        : [],
    );
  };

  const openPdfReport = async (url, fallbackMessage, requestOptions) => {
    const reportWindow = window.open("about:blank", "_blank");
    if (!reportWindow) {
      throw new Error("Allow pop-ups to open the PDF report.");
    }
    reportWindow.opener = null;
    try {
      const response = await fetch(url, requestOptions);
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.message || fallbackMessage);
      }
      const reportUrl = URL.createObjectURL(await response.blob());
      reportWindow.location.href = reportUrl;
      window.setTimeout(() => URL.revokeObjectURL(reportUrl), 300000);
    } catch (error) {
      reportWindow.close();
      throw error;
    }
  };

  const handlePrintGatepass = async (row) => {
    const ids = row?.ID
      ? [String(row.ID)]
      : selectedRegisterRowIds.length > 0
        ? selectedRegisterRowIds
        : registerRows.map((registerRow) => String(registerRow.ID));
    if (ids.length == 0) {
      alert("Load register records before printing gate passes.");
      return;
    }
    setPdfLoading(true);
    try {
      await openPdfReport(
        apiUrl("/api/material-gatepass/print"),
        "Unable to create the gate-pass PDF.",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids,
            locationCode: String(locationCode || ""),
            sourceType: details.type,
            sourceTitle: details.title,
          }),
        },
      );
    } catch (error) {
      alert(error.message);
    } finally {
      setPdfLoading(false);
    }
  };

  const handlePrintRegister = async (type="") => {
    const parsedFromDate = dayjs(fromDate, "DD-MM-YYYY", true);
    const parsedToDate = dayjs(toDate, "DD-MM-YYYY", true);
    if (!parsedFromDate.isValid() || !parsedToDate.isValid()) {
      alert(t("Select valid From and To dates."));
      return;
    }
    if (parsedFromDate.valueOf() > parsedToDate.valueOf()) {
      alert(t("From date must be on or before To date."));
      return;
    }
    console.log('fromDate',fromDate);
    console.log('toDate',toDate);
    
    const params = new URLSearchParams({
      locationCode: String(locationCode || ""),
      sourceType: details.type,
      sourceTitle: details.title.toUpperCase(),
      registerType: type,
      view: "details",
      format: "pdf",
      fromDate,
      toDate,
    });
    setPdfLoading(true);
    try {
      await openPdfReport(
        apiUrl(`/api/material-register?${params.toString()}`),
        type == "vehicle in_out"
          ? "Unable to create the vehicle in/out register PDF."
          : "Unable to create the material register PDF.",
      );
    } catch (error) {
      alert(error.message);
    } finally {
      setPdfLoading(false);
    }
  };

  const handleClear = () => {
    setFormClearKey((key) => key + 1);
    setFromLocation("");
    setToLocation("");
    setDate("");
    setTime("");
    setIssuerName("");
    setContractorName("");
    setContractorMobile("");
    setContractorAadhaar("");
    setContractorPerson("");
    setSecurityName("");
    setMaterial("");
    setContent("");
    setPurpose("");
    setRemarks("");
    setVehicleNo("");
    setDriverName("");
    setHelperName("");
    setDriverMobile("");
    setDriverAadhaar("");
    setDriverLicense("");
    setQuantity("");
    setChallanNo("");
    setOutwardNo("");
    setInwardNo("");
    setIsByVehicle(false);
    setSelectedImportRow(null);
    setInsertedMaterialEntryId(null);
  };
  
  const handleGenerate = async (e) => {
    e.preventDefault();
    if (fromLocation == "") return alert(t("Please enter From Location."));
    if (toLocation == "") return alert(t("Please enter To Location."));
    if (date == "") return alert(t("Please select Date."));
    if (time == "") return alert(t("Please select Time."));
    if (issuerName == "") return alert(t("Please select Issuer Name."));
    if (contractorName == "") return alert(t("Please enter Contractor Name."));
    if (contractorMobile == "")
      return alert(t("Please enter Contractor Mobile."));
    if (!/^\d{10}$/.test(contractorMobile)) {
      alert(t("Contractor mobile must contain exactly 10 digits."));
      return;
    }
    if (
      !(contractorAadhaar == "" || contractorAadhaar == undefined) &&
      !/^\d{12}$/.test(contractorAadhaar)
    )
      return alert(t("Contractor Aadhaar must contain exactly 12 digits."));
    if (contractorPerson == "")
      return alert(t("Please enter Contractor Person."));
    if (securityName == "") return alert(t("Please enter Security Name."));
    if (material == "") return alert(t("Please enter Material."));
    if (content == "") return alert(t("Please enter Content."));
    if (purpose == "") return alert(t("Please enter Purpose."));
    if (isByVehicle || isInwardOutward) {
      if (vehicleNo == "") return alert(t("Please enter Vehicle No."));
      if (driverName == "") return alert(t("Please enter Driver Name."));
      if (driverMobile == "") return alert(t("Please enter Driver Mobile."));
      if (driverMobile.length != 10)
        return alert(t("Driver mobile must contain exactly 10 digits."));
      if (
        !(driverAadhaar == "" || driverAadhaar == undefined) &&
        !/^\d{12}$/.test(driverAadhaar)
      )
        return alert(t("Driver Aadhaar must contain exactly 12 digits."));
      if (driverLicense == "") return alert(t("Please enter Driver License."));
    }
    if (quantity == "") return alert(t("Please enter Quantity."));
    if (details.type == "vehicle_outward" && inwardNo == "")
      return alert(t("No inward found with the given vehicle no. Please check."));
    if (isIncoming && isReturnable && outwardNo == "")
      return alert(t("Please select the returnable Outward No."));

    const materialEntryFormId = insertedMaterialEntryId;
    if (
      materialEntryFormId !== null &&
      (!Number.isInteger(materialEntryFormId) || materialEntryFormId <= 0)
    ) {
      return alert("The selected material request has an invalid ID.");
    }

    setSaveLoader(true);
    try {
      const payload = {
        locationCode: String(locationCode),
        materialEntryFormId,
        fromLocation,
        toLocation,
        date,
        time,
        issuerName,
        contractorName,
        contractorMobile,
        contractorAadhaar,
        contractorPerson,
        securityName,
        material,
        content,
        purpose,
        remarks,
        vehicleNo: isVehicleEntry ? vehicleNo : "",
        driverName: isVehicleEntry ? driverName : "",
        helperName: isVehicleEntry ? helperName : "",
        driverMobile: isVehicleEntry ? driverMobile : "",
        driverAadhaar: isVehicleEntry ? driverAadhaar : "",
        driverLicense: isVehicleEntry ? driverLicense : "",
        quantity,
        challanNo,
        outwardNo: isIncoming && isReturnable ? outwardNo : "",
        sourceInwardNo: isOutgoing ? inwardNo : "",
        isReturnable: isIncoming && isReturnable,
        personOrVehicle: isVehicleEntry ? "Vehicle" : "Person",
        materialType: details.type,
        type: isInwardOutward ? "vehicle" : "material",
      };
      // Submit to server
      const response = await fetch(apiUrl("/api/upload-material"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json", // <-- ADD THIS CRITICAL LINE
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();
      if (response.ok) {
        if (materialEntryFormId !== null) {
          setImportRows((rows) =>
            rows.filter((row) => Number(row.ID) !== materialEntryFormId),
          );
          setSelectedImportRow((row) =>
            Number(row?.ID) == materialEntryFormId ? null : row,
          );
          setInsertedMaterialEntryId(null);
        }
        alert(
          `${result.message || "Record submitted successfully!"}\n${
            result.gatePassNo
              ? `${details.type == "vehicle_inward" || isIncoming ? "Inward" : "Outward"} Gate Pass No : ${result.gatePassNo}`
              : ""
          }`,
        );
        handleClear();
        setListRefreshKey((key) => key + 1);
      } else {
        alert("Error submitting: " + (result.message || "Please try again."));
      }
    } catch (error) {
      alert("Error: " + error.message);
    } finally {
      setSaveLoader(false);
    }
  };

  useEffect(() => {
    handleClear();
  }, [navBarComponent]);

  return (
    <>
      <section
        className="mm-form-area"
        aria-label={`${details.title} entry form`}
      >
        <div className="mm-form-grid sec-1">
          <FormField
            label="From Location"
            value={fromLocation}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setFromLocation(toTitleCase(e.target.value))}
          />
          <FormField
            label="To Location"
            value={toLocation}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setToLocation(toTitleCase(e.target.value))}
          />
          <FormField
            label="Date"
            type="date"
            value={date}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => {
              if (e) {
                setDate(e.format("DD-MM-YYYY"));
              } else {
                setDate("");
              }
            }}
          />
          {/* {isReturnable && <FormField label="Probable Return Date" type="date" value={returnDate} onChange={(e) => setReturnDate(e.format("DD-MM-YYYY"))} />} */}
          <FormField
            label={isOutward ? "Time Out" : "Time"}
            type="time"
            value={time}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => {
              if (e) {
                setTime(e.format("HH:mm:ss"));
              } else {
                setTime("");
              }
            }}
          />
          <FormField
            label="Issuer Name"
            type="select"
            disabled={importRows.length != 0}
            options={FinalOfficerList.map((val) => toTitleCase(val))}
            value={toTitleCase(issuerName)}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e, newValue) =>
              setIssuerName(newValue?.value || newValue || "")
            }
          />
          <FormField
            key={`contractor-name-${formClearKey}`}
            label="Contractor Name"
            type="select"
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            options={
              contractorList.length > 0
                ? [
                    ...new Set(
                      contractorList
                        .filter((item) => item.STATUS == "ACTIVE")
                        .map((item) => toTitleCase(item["CONTRACTOR_NAME"])),
                    ),
                  ]
                : []
            }
            value={contractorName || null}
            inputValue={contractorName}
            freeSolo
            isOptionEqualToValue={(option, value) =>
              String(option).toLowerCase() == String(value).toLowerCase()
            }
            onInputChange={(event, newValue, reason) => {
              if (reason == "input") {
                setContractorName(toTitleCase(newValue));
              } else if (reason == "clear") {
                setContractorName("");
              }
            }}
            onChange={(e, newValue) => setContractorName(toTitleCase(newValue))}
          />

          <FormField
            key={`contractor-mobile-${formClearKey}`}
            label="Contractor Mobile (10-digit)"
            type="select"
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            options={
              contractorList.length > 0
                ? [
                    ...new Set(
                      contractorList
                        .filter(
                          (ele) =>
                            ele.CONTRACTOR_NAME.toLowerCase().trim() ==
                              contractorName.toLowerCase().trim() &&
                            ele.MOBILE_NO,
                        )
                        .map((item) => item["MOBILE_NO"]),
                    ),
                  ]
                : []
            }
            value={contractorMobile !== "" ? contractorMobile : null}
            inputValue={contractorMobile}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={contractorName == ""}
            isOptionEqualToValue={(option, value) =>
              String(option).toLowerCase() == String(value).toLowerCase()
            }
            onInputChange={(event, newValue) => {
              newValue !== null
                ? setContractorMobile(newValue.replace(/\D/g, ""))
                : setContractorMobile("");
            }}
            onChange={(event, newValue) => {
              newValue !== null
                ? setContractorMobile(newValue.replace(/\D/g, ""))
                : setContractorMobile("");
            }}
          />
          <FormField
            key={`contractor-aadhaar-${formClearKey}`}
            label="Contractor Aadhaar (12-digit)"
            type="select"
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            options={
              contractorList.length > 0
                ? [
                    ...new Set(
                      contractorList
                        .filter(
                          (ele) =>
                            ele.CONTRACTOR_NAME.toLowerCase().trim() ==
                              contractorName.toLowerCase().trim() &&
                            ele.AADHAAR_NO,
                        )
                        .map((item) => item["AADHAAR_NO"]),
                    ),
                  ]
                : []
            }
            value={contractorAadhaar !== "" ? contractorAadhaar : null}
            inputValue={contractorAadhaar}
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            freeSolo
            disabled={contractorName == ""}
            isOptionEqualToValue={(option, value) =>
              String(option).toLowerCase() == String(value).toLowerCase()
            }
            onInputChange={(event, newValue) => {
              newValue !== null
                ? setContractorAadhaar(newValue.replace(/\D/g, ""))
                : setContractorAadhaar("");
            }}
            onChange={(event, newValue) => {
              newValue !== null
                ? setContractorAadhaar(newValue.replace(/\D/g, ""))
                : setContractorAadhaar("");
            }}
          />
          <FormField
            label="Contractor Person"
            value={contractorPerson}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setContractorPerson(toTitleCase(e.target.value))}
          />
          <FormField
            key={`security-name-${formClearKey}`}
            label="Security Name"
            type="select"
            options={FinalSecurityList.map((val) => toTitleCase(val))}
            value={toTitleCase(securityName) || null}
            inputValue={toTitleCase(securityName)}
            freeSolo
            isOptionEqualToValue={(option, value) =>
              String(option).toLowerCase() == String(value).toLowerCase()
            }
            onInputChange={(event, newValue, reason) => {
              if (reason == "input") {
                setSecurityName(toTitleCase(newValue));
              } else if (reason == "clear") {
                setSecurityName("");
              }
            }}
            onChange={(e, newValue) => setSecurityName(toTitleCase(newValue))}
          />
          <FormField
            label={"Material"}
            type="textarea"
            className="mm-wide-field mm-centered-wide-field"
            value={material}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setMaterial(e.target.value)}
          />
          <FormField
            label="Content"
            type="textarea"
            className="mm-wide-field mm-centered-wide-field"
            value={content}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setContent(e.target.value)}
          />
          <FormField
            label="Purpose"
            type="textarea"
            className="mm-wide-field"
            value={purpose}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setPurpose(e.target.value)}
          />
          <FormField
            label="Remarks"
            type="textarea"
            className="mm-wide-field"
            value={remarks}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setRemarks(e.target.value)}
          />
          {!(
            details.type == "vehicle_inward" ||
            details.type == "vehicle_outward"
          ) ? (
            <div
              className="mm-person-choice mm-field"
              role="group"
              aria-labelledby="mm-person-choice-label"
            >
              <span className="mm-field-label" id="mm-person-choice-label">
                {t("By Person Or Vehicle")}
              </span>
              <div>
                <label>
                  <input
                    type="radio"
                    name="mm-entry-mode"
                    value="By Person"
                    disabled={
                      insertedMaterialEntryId &&
                      issuerName.trim().toLowerCase() !=
                        userName.trim().toLowerCase()
                    }
                    checked={isByVehicle == false}
                    onChange={() => {
                      setIsByVehicle(false);
                      setInwardNo("");
                    }}
                  />{" "}
                  {t("By Person")}
                </label>
                <label>
                  <input
                    type="radio"
                    name="mm-entry-mode"
                    value="By Vehicle"
                    disabled={
                      insertedMaterialEntryId &&
                      issuerName.trim().toLowerCase() !=
                        userName.trim().toLowerCase()
                    }
                    checked={isByVehicle == true}
                    onChange={() => setIsByVehicle(true)}
                  />{" "}
                  {t("By Vehicle")}
                </label>
              </div>
            </div>
          ) : null}
          {isByVehicle ||
          details.type == "vehicle_inward" ||
          details.type == "vehicle_outward" ? (
            <>
              <FormField
                label="Vehicle No"
                value={vehicleNo}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) =>{
                  setVehicleNo(e.target.value?.toUpperCase().replace(/\s+/g, '') || "")
                  const matchedTT = pendingTTListForOutward.filter(val =>
                    val.Vehicle_No?.toUpperCase().replace(/\s+/g, '').includes(
                      e.target.value?.toUpperCase().replace(/\s+/g, '')
                    )
                  );

                  setInwardNo(
                    e.target.value && matchedTT.length == 1
                      ? matchedTT[0]?.inwardNo || ""
                      : ""
                  );
                }}
              />
              <FormField
                label="Driver Name"
                value={driverName}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) => setDriverName(toTitleCase(e.target.value))}
              />
              <FormField
                label="Helper Name"
                value={helperName}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) => setHelperName(toTitleCase(e.target.value))}
              />
              <FormField
                label="Driver Mobile"
                type="tel"
                value={driverMobile}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) =>
                  setDriverMobile(e.target.value.replace(/\D/g, ""))
                }
              />
              <FormField
                label="Driver Aadhaar"
                value={driverAadhaar}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) =>
                  setDriverAadhaar(e.target.value.replace(/\D/g, ""))
                }
              />
              <FormField
                label="Driver License"
                value={driverLicense}
                insertedMaterialEntryId={insertedMaterialEntryId}
                issuerName={issuerName}
                onChange={(e) =>
                  setDriverLicense(e.target.value?.toUpperCase().replace(/\s+/g, '') || "")
                }
              />
            </>
          ) : null}

          <FormField
            label="Quantity"
            value={quantity}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <FormField
            label="Challan No / LR No"
            value={challanNo}
            insertedMaterialEntryId={insertedMaterialEntryId}
            issuerName={issuerName}
            onChange={(e) => setChallanNo(e.target.value)}
          />
        </div>

        <div className="mm-actions sec-2">
          <ActionButton type="button" onClick={handleClear}>
            CLEAR
          </ActionButton>
          <ActionButton
            onClick={handleImport}
            disabled={
              userType == "User" || userType == "Contractor" || importLoading
            }
          >
            {importLoading ? "IMPORTING..." : "IMPORT"}
          </ActionButton>
          <ActionButton
            disabled={
              userType == "User" ||
              userType == "Contractor" ||
              !selectedImportRow
            }
            onClick={handleInsertSelectedRow}
            title={
              selectedImportRow &&
              String(selectedImportRow["Approval_Status"] || "")
                .trim()
                .toUpperCase() !== "APPROVED"
                ? "Only approved requests can be inserted"
                : "Insert the selected approved request into the form"
            }
          >
            INSERT
          </ActionButton>
          <ActionButton
            disabled={
              userType == "User" ||
              userType == "Contractor" ||
              importRows.length == 0
            }
            onClick={() => {
              setImportRows([]);
              setSelectedImportRow(null);
              setInsertedMaterialEntryId(null);
            }}
          >
            CLEAR IMPORT LIST
          </ActionButton>
          <ActionButton
            onClick={handleGenerate}
            disabled={
              userType == "User" || userType == "Contractor" || saveLoader
            }
          >
            {saveLoader ? "SUBMITTING..." : "GENERATE"}
          </ActionButton>
        </div>
        <ImportTable
          columns={entryColumns}
          rows={importRows}
          loading={importLoading}
          selectedRowId={selectedImportRow?.ID}
          canManageRows={
            issuerName.trim().toLowerCase() == userName.trim().toLowerCase() ||
            isSuperAdmin
          }
          actionLoadingId={importActionLoadingId}
          onSaveRow={handleSaveImportRow}
          onDeleteRow={handleDeleteImportRow}
          onSelectRow={(row) => {
            setSelectedImportRow(row);
            setInsertedMaterialEntryId(null);
          }}
        />

        <div className="mm-actions sec-3">
          <label className="mm-field mm-register-date">
            <span className="mm-field-label">{t("FROM")}</span>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoItem>
                <DatePicker
                  value={fromDate ? dayjs(fromDate, "DD-MM-YYYY") : null}
                  format="DD-MM-YYYY"
                  onChange={(e) => {
                    if (e) {
                      setFromDate(e.format("DD-MM-YYYY"));
                    } else {
                      setFromDate("");
                    }
                  }}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      InputLabelProps: { shrink: true },
                      sx: {
                        "& .MuiInputBase-input": {
                          fontSize: "0.875rem",
                          padding: "4px !important",
                          fontFamily: "Lucida Sans",
                          color: "black",
                          height: "29px",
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
          </label>
          <label className="mm-field mm-register-date">
            <span className="mm-field-label">{t("TO")}</span>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DemoItem>
                <DatePicker
                  value={toDate ? dayjs(toDate, "DD-MM-YYYY") : null}
                  format="DD-MM-YYYY"
                  onChange={(e) => {
                    if (e) {
                      setToDate(e.format("DD-MM-YYYY"));
                    } else {
                      setToDate("");
                    }
                  }}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      InputLabelProps: { shrink: true },
                      sx: {
                        "& .MuiInputBase-input": {
                          fontSize: "0.875rem",
                          padding: "4px !important",
                          fontFamily: "Lucida Sans",
                          color: "black",
                          height: "29px",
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
          </label>
          <ActionButton
            type="button"
            disabled={registerLoading}
            onClick={() => loadRegister("details")}
          >
            {registerLoading && registerLoadingView == "details"
              ? "LOADING..."
              : "SHOW DETAILS"}
          </ActionButton>
          {/* {!isInwardOutward ? ( */}
            <ActionButton
              type="button"
              disabled={pdfLoading}
              onClick={handlePrintRegister}
            >
              {pdfLoading ? "GENERATING..." : "PRINT REGISTER"}
            </ActionButton>
          {/* ) : null} */}
          <ActionButton
            type="button"
            disabled={
              registerLoading || pdfLoading || registerRows.length == 0
            }
            onClick={() => handlePrintGatepass()}
            title={
              selectedRegisterRowIds.length > 0
                ? `Print ${selectedRegisterRowIds.length} selected gate pass(es)`
                : "No rows selected: print every gate pass in the register"
            }
          >
            PRINT GATEPASS
          </ActionButton>
          <ActionButton
            onClick={() => {
              setRegisterRows([]);
              setRegisterView("details");
              setRegisterLoadingView("");
              setSelectedRegisterRowIds([]);
            }}
          >
            CLEAR GRIDVIEW
          </ActionButton>
          {details.type == "ioc_returnable" ||
          details.type == "contractor_returnable" ? (
            <ActionButton
              type="button"
              disabled={registerLoading}
              variant="contained"
              registerView={registerView}
              onClick={() => loadRegister("not-returned")}
            >
              {registerLoading && registerLoadingView == "not-returned"
                ? "LOADING..."
                : "SHOW NOT RETURNED"}
            </ActionButton>
          ) : null}
          {details.type == "vehicle_outward" || details.type == "vehicle_inward" ? (
            <ActionButton
              type="button"
              disabled={pdfLoading}
              onClick={() => handlePrintRegister('vehicle in_out')}
            >
              {pdfLoading ? "GENERATING..." : 
              `PRINT VEHICLE ${details.type === "vehicle_inward" ? "IN" : "IN / OUT"} REGISTER`}
            </ActionButton>
          ) : null}
        </div>
        <RegisterTable
          columns={[
            "SL No",
            "Date",
            "From",
            "To",
            "Contractor",
            "Person",
            "Material",
            "Quantity",
            "Gate Pass No",
            "Vehicle No",
            ...(registerView == "not-returned" ? ["Return Status"] : []),
            "Approval Status",
          ]}

          rows={registerRows}
          selectedRowIds={selectedRegisterRowIds}
          onToggleRow={toggleRegisterRow}
          onSelectAllRows={selectAllRegisterRows}
          onPrintRow={handlePrintGatepass}
          printing={registerLoading || pdfLoading}
        />
      </section>
    </>
  );
}

export default function MaterialGatePass({ showEntryForm, setShowEntryForm }) {
  const t = useBilingual();
  const localLanguageCode = useSelector(
    (state) => state.myApp.localLanguageCode,
  );
  const { officerList, contractorList, fullOfficerList, userName, userType } =
    useSelector((state) => state.myApp);
  const [fromLocation, setFromLocation] = useState("");
  const [toLocation, setToLocation] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [contractorMobile, setContractorMobile] = useState("");
  const [contractorAadhaar, setContractorAadhaar] = useState("");
  const [contractorPerson, setContractorPerson] = useState("");
  const [material, setMaterial] = useState("");
  const [content, setContent] = useState("");
  const [purpose, setPurpose] = useState("");
  const [quantity, setQuantity] = useState("");
  const [remarks, setRemarks] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [helperName, setHelperName] = useState("");
  const [driverMobile, setDriverMobile] = useState("");
  const [driverAadhaar, setDriverAadhaar] = useState("");
  const [driverLicense, setDriverLicense] = useState("");
  const [date, setDate] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [outwardOptions, setOutwardOptions] = useState([]);
  const [time, setTime] = useState("");
  const [issuerName, setIssuerName] = useState("");
  const [isReturnable, setIsReturnable] = useState(false);
  const [outwardNo, setOutwardNo] = useState("");
  const [pendingTTListForOutward, setPendingTTListForOutward] = useState([]);
  const [inwardNo, setInwardNo] = useState("");
  const [isByVehicle, setIsByVehicle] = useState(false);
  const [insertedMaterialEntryId, setInsertedMaterialEntryId] = useState(null);
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [importRows, setImportRows] = useState([]);
  const navBarComponent = useSelector((state) => state.myApp.navBarComponent);
  const details = pageDetails[navBarComponent];
  const isIncoming =
    details.type == "ioc_incoming" || details.type == "contractor_incoming";
  const isOutgoing = [
    "vehicle_outward",
    "ioc_returnable",
    "ioc_non_return",
    "contractor_returnable",
    "contractor_non_return",
  ].includes(details.type);
  const location_officerList = officerList.filter(
    (item) =>
      ["ADMIN", "SUPER_ADMIN"].includes(item.ROLE) && item.STATUS == "ACTIVE",
  );
  const checkIfOfficerListHasDuplicates =
    location_officerList.length !=
    [...new Set(location_officerList.map((item) => item["OFFICER_NAME"]))]
      .length;

  const FinalOfficerList = checkIfOfficerListHasDuplicates
    ? [
        ...new Set(
          location_officerList.map(
            (item) => `${item["OFFICER_NAME"]}(${item["Emp_ID"]})`,
          ),
        ),
      ]
    : [...new Set(location_officerList.map((item) => item["OFFICER_NAME"]))];
  const location_securityList = officerList.filter(
    (item) => item.ROLE == "SECURITY" && item.STATUS == "ACTIVE",
  );
  const checkIfSecurityListHasDuplicates =
    location_securityList.length !=
    [...new Set(location_securityList.map((item) => item["OFFICER_NAME"]))]
      .length;
  const FinalSecurityList = checkIfSecurityListHasDuplicates
    ? [
        ...new Set(
          location_securityList.map(
            (item) => `${item["OFFICER_NAME"]}(${item["MOBILE_NO"]})`,
          ),
        ),
      ]
    : [...new Set(location_securityList.map((item) => item["OFFICER_NAME"]))];

  return (
    <div
      className={`mm-page d-flex flex-column align-items-start justify-content-start w-100${localLanguageCode && localLanguageCode !== "en" ? " mm-bilingual" : ""}`}
    >
      <NavbarMaterialManagement
        onOpenEntryForm={() => setShowEntryForm(true)}
        showEntryForm={showEntryForm}
      />
      <MaterialEntryFormModal
        show={showEntryForm}
        setShowEntryForm={setShowEntryForm}
        fullOfficerList={fullOfficerList}
        contractorList={contractorList.length > 0 ? contractorList : []}
      />
      {isOutgoing || isIncoming ? (
        <div className="mm-toolbar">
          <div className="mm-side-actions">
            {isOutgoing ? (
              <>
                <div className="mm-refresh-control">
                  <FormField
                    label="Select From Pending TT for Outward"
                    type="select"
                    disabled={
                      details.type !== "vehicle_outward" &&
                      Boolean(insertedMaterialEntryId) &&
                      userType !== "SUPER_ADMIN" &&
                      issuerName.trim().toLowerCase() !==
                        String(userName || "")
                          .trim()
                          .toLowerCase()
                    }
                    options={pendingTTListForOutward.map((option) => ({
                      value: String(option.inwardNo),
                      label: `#${option.inwardGatePassNo} - ${option.dateEntry || ""} -${option.Vehicle_No || ""} - ${option.contractorName || ""} - ${option.purpose || ""}`,
                    }))}
                    value={String(inwardNo)}
                    inputValue={inwardNo!=="" ? pendingTTListForOutward.filter(val=>val.inwardNo == inwardNo)
                      .map(val => `${val.inwardGatePassNo || ""} - ${val.dateEntry || ""} - ${val.Vehicle_No || ""} - ${val.contractorName || ""} - ${val.purpose || ""}`)[0] : ""}
                    freeSolo
                    isOptionEqualToValue={(option, value) =>
                      String(option) == String(value)
                    }
                    onChange={(e, newValue) => {
                      const selectedInwardNo = newValue?.value || "";
                      setInwardNo(selectedInwardNo);
                      const selectedInward = pendingTTListForOutward.find(
                        (option) =>
                          String(option.inwardNo) == selectedInwardNo,
                      );
                      if (!selectedInward) return;
                      const values = selectedInward.formValues || {};
                      setFromLocation(values.toLocation || "");
                      setToLocation(values.fromLocation || "");
                      setContractorName(toTitleCase(values.contractorName));
                      setContractorMobile(
                        String(values.contractorMobile || ""),
                      );
                      setContractorAadhaar(
                        String(values.contractorAadhaar || ""),
                      );
                      setContractorPerson(values.contractorPerson || "");
                      if (details.type == "vehicle_outward") {
                        setMaterial(values.material || "");
                        setContent(values.content || "");
                        setPurpose(values.purpose || "");
                        setRemarks(values.remarks || "");
                        setQuantity(String(values.quantity || ""));
                      }
                      setIsByVehicle(true);
                      setVehicleNo(values.vehicleNo || "");
                      setDriverName(values.driverName || "");
                      setHelperName(values.helperName || "");
                      setDriverMobile(String(values.driverMobile || ""));
                      setDriverAadhaar(String(values.driverAadhaar || ""));
                      setDriverLicense(values.driverLicense || "");
                    }}
                  />
                  <IconButton
                    type="button"
                    size="small"
                    color="primary"
                    aria-label="Refresh pending vehicle entries"
                    title="Refresh pending vehicle entries"
                    onClick={() => setListRefreshKey((key) => key + 1)}
                  >
                    <RefreshIcon fontSize="small" />
                  </IconButton>
                </div>
              </>
            ) : null}

            {isIncoming ? (
              <>
                <label className="mm-check">
                  <input
                    type="checkbox"
                    checked={!isReturnable}
                    onChange={(e) => setIsReturnable(false)}
                  />{" "}
                  {t("This is a New Incoming Material")}
                </label>
                <label className="mm-check">
                  <input
                    type="checkbox"
                    checked={isReturnable}
                    onChange={(e) => setIsReturnable(true)}
                  />{" "}
                  {t("This was a Returnable Outgoing Material")}
                </label>
                {isReturnable && (
                  <div className="mm-refresh-control">
                    <FormField
                      label="Outward No"
                      type="select"
                      options={outwardOptions.map((option) => ({
                        value: String(option.outwardNo),
                        label: `#${option.outwardGatePassNo} - ${option.dateEntry || ""} - ${option.contractorName || ""} - ${option.materials || ""}`,
                      }))}
                      value={outwardNo}
                      onChange={(e, newValue) => {
                        const selectedOutwardNo = newValue?.value || "";
                        setOutwardNo(selectedOutwardNo);
                        const selectedOutward = outwardOptions.find(
                          (option) =>
                            String(option.outwardNo) == selectedOutwardNo,
                        );
                        if (!selectedOutward) return;

                        const values = selectedOutward.formValues || {};
                        !importRows.length > 0
                          ? setFromLocation(values.toLocation || "")
                          : null;
                        !importRows.length > 0
                          ? setToLocation(values.fromLocation || "")
                          : null;
                        !importRows.length > 0
                          ? setContractorName(
                              toTitleCase(values.contractorName),
                            )
                          : null;
                        !importRows.length > 0
                          ? setContractorMobile(
                              String(values.contractorMobile || ""),
                            )
                          : null;
                        !importRows.length > 0
                          ? setContractorAadhaar(
                              String(values.contractorAadhaar || ""),
                            )
                          : null;
                        !importRows.length > 0
                          ? setContractorPerson(values.contractorPerson || "")
                          : null;
                        !importRows.length > 0
                          ? setMaterial(values.material || "")
                          : null;
                        !importRows.length > 0
                          ? setContent(values.content || "")
                          : null;
                        !importRows.length > 0
                          ? setPurpose(values.purpose || "")
                          : null;
                        !importRows.length > 0
                          ? setQuantity(String(values.quantity || ""))
                          : null;
                      }}
                    />
                    <IconButton
                      type="button"
                      size="small"
                      color="primary"
                      aria-label="Refresh pending outward records"
                      title="Refresh pending outward records"
                      onClick={() => setListRefreshKey((key) => key + 1)}
                    >
                      <RefreshIcon fontSize="small" />
                    </IconButton>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      <MaterialForm
        details={details}
        date={date}
        setDate={setDate}
        time={time}
        setTime={setTime}
        issuerName={issuerName}
        setIssuerName={setIssuerName}
        FinalOfficerList={FinalOfficerList}
        FinalSecurityList={FinalSecurityList}
        contractorList={contractorList}
        fromDate={fromDate}
        setFromDate={setFromDate}
        toDate={toDate}
        setToDate={setToDate}
        isReturnable={isReturnable}
        isIncoming={isIncoming}
        isOutgoing={isOutgoing}
        isByVehicle={isByVehicle}
        setIsByVehicle={setIsByVehicle}
        insertedMaterialEntryId={insertedMaterialEntryId}
        setInsertedMaterialEntryId={setInsertedMaterialEntryId}
        fromLocation={fromLocation}
        setFromLocation={setFromLocation}
        toLocation={toLocation}
        setToLocation={setToLocation}
        contractorName={contractorName}
        setContractorName={setContractorName}
        contractorMobile={contractorMobile}
        setContractorMobile={setContractorMobile}
        contractorAadhaar={contractorAadhaar}
        setContractorAadhaar={setContractorAadhaar}
        contractorPerson={contractorPerson}
        setContractorPerson={setContractorPerson}
        material={material}
        setMaterial={setMaterial}
        content={content}
        setContent={setContent}
        purpose={purpose}
        setPurpose={setPurpose}
        quantity={quantity}
        setQuantity={setQuantity}
        setOutwardOptions={setOutwardOptions}
        setPendingTTListForOutward={setPendingTTListForOutward}
        listRefreshKey={listRefreshKey}
        setListRefreshKey={setListRefreshKey}
        outwardNo={outwardNo}
        setOutwardNo={setOutwardNo}
        inwardNo={inwardNo}
        setInwardNo={setInwardNo}
        remarks={remarks}
        setRemarks={setRemarks}
        vehicleNo={vehicleNo}
        setVehicleNo={setVehicleNo}
        driverName={driverName}
        setDriverName={setDriverName}
        helperName={helperName}
        setHelperName={setHelperName}
        driverMobile={driverMobile}
        setDriverMobile={setDriverMobile}
        driverAadhaar={driverAadhaar}
        setDriverAadhaar={setDriverAadhaar}
        driverLicense={driverLicense}
        setDriverLicense={setDriverLicense}
        importRows={importRows}
        setImportRows={setImportRows}
        pendingTTListForOutward={pendingTTListForOutward}
      />
    </div>
  );
}

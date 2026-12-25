import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Col, Form, Modal, Row } from "react-bootstrap";
import ModalDialog from "react-bootstrap/ModalDialog";
import Draggable from "react-draggable";
import { Close } from "@mui/icons-material";
import {
  Button,
  TextField,
  CircularProgress,
  Autocomplete,
} from "@mui/material";
import { DemoItem } from "@mui/x-date-pickers/internals/demo";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import dayjs from "dayjs";
import { apiUrl } from "../api";
import useBilingual from "../i18n/useBilingual";

class DraggableModalDialog extends React.Component {
  render() {
    return (
      <Draggable handle=".modal-header">
        <ModalDialog {...this.props} />
      </Draggable>
    );
  }
}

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

export default function formControlPage({ show, setShow }) {
  const t = useBilingual();
  const {
    officerList,
    contractorList,
    locationCode,
    locationList,
    localLanguageCode,
  } = useSelector((state) => state.myApp);
  const isBilingual = Boolean(localLanguageCode && localLanguageCode !== "en");
  const [saveLoader, setSaveLoader] = useState(false);
  const [permitType, setPermitType] = useState("");
  const [workDesc, setWorkDesc] = useState("");
  const [workLocation, setWorkLocation] = useState("");
  const [receiverName, setReceiverName] = useState("");
  const [clrStart, setClrStart] = useState("");
  const [clrEnd, setClrEnd] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [permitNo, setPermitNo] = useState("");
  const contractorListForLocation = contractorList;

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

  const officerName =
    receiverName !== ""
      ? checkIfOfficerListHasDuplicates
        ? receiverName.split("(")[0].trim()
        : receiverName
      : "";

  const findLocationName = (permitNo) => {
    const locCode = String(permitNo || "").match(/^\d{4}/)?.[0];
    if (!locCode) {
      return null;
    }
    return (
      locationList.find((location) => location["LOCATION_CODE"] == locCode)?.[
        "LOCATION_NAME"
      ] ?? null
    );
  };

  const handleResetForm = () => {
    setSaveLoader(false);
    setPermitType("");
    setWorkDesc("");
    setWorkLocation("");
    setReceiverName("");
    setClrStart("");
    setClrEnd("");
    setContractorName("");
    setPermitNo("");
  };

  const handleCloseModal = () => {
    handleResetForm();
    setShow(false);
  };

  const handlePostData = async () => {
    if (
      permitType == "" ||
      permitNo == "" ||
      workDesc == "" ||
      workLocation == "" ||
      receiverName == "" ||
      clrStart == "" ||
      clrEnd == "" ||
      contractorName == ""
    ) {
      alert("All fields must be filled");
      return;
    }
    if (!locationCode || !permitNo.startsWith(locationCode)) {
      alert(
        `Permit No must start with the location code: ${locationCode || "N/A"}`,
      );
      return;
    }
    if (!/^\d{4}[HCWE]\d{7}$/.test(permitNo.trim().toUpperCase())) {
      alert("Invalid Permit No!");
      return;
    }
    const permitLocationName = findLocationName(permitNo);
    if (permitLocationName == null) {
      alert("Unable to resolve a location for this Permit No.");
      return;
    }
    if (clrEnd <= clrStart) {
      alert(
        "Clearance End time must be after Clearance Start time. Check AM/PM format.",
      );
      return;
    }
    setSaveLoader(true);
    try {
      const payload = {
        "Permit Type": permitType,
        "Work Description": workDesc,
        "Work Location": workLocation,
        "Receiver Name": officerName,
        "Clearance From": clrStart,
        "Clearance Till": clrEnd,
        "Contractor Name": contractorName,
        "Permit No": permitNo,
        locationCode: String(locationCode),
      };

      const response = await fetch(apiUrl("/api/permits/manual"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to submit permit.");
      }
      alert(result.message || "Data submitted successfully");
      handleResetForm();
    } catch (error) {
      alert(error.message || "Unable to submit permit. Check your connection.");
    } finally {
      setSaveLoader(false);
    }
  };

  return (
    <Modal
      dialogAs={DraggableModalDialog}
      show={show}
      onHide={handleCloseModal}
      size="xl"
      backdrop="static"
      centered
      scrollable
      dialogClassName={`material-entry-modal permit-entry-modal${isBilingual ? " material-entry-bilingual" : ""}`}
    >
      <Modal.Header style={{ cursor: "move" }} closeButton>
        <div>
          <Modal.Title>{t("Work Permit Request")}</Modal.Title>
          <div className="material-entry-subtitle">
            {t("Enter permit details and clearance information.")}
          </div>
        </div>
      </Modal.Header>
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          handlePostData();
        }}
        noValidate
      >
        <Modal.Body className="overflow-auto">
          <section className="material-entry-section">
            <div className="material-entry-section-heading">
              <span className="material-entry-section-number">01</span>
              <div>
                <h3>{t("Permit details")}</h3>
                <p>
                  {t("Choose the permit type and describe the planned work.")}
                </p>
              </div>
            </div>
            <Row className="g-3">
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-type">
                  <Form.Label>
                    {t("Permit type")} <span className="text-danger">*</span>
                  </Form.Label>
                  <Autocomplete
                    className="w-100"
                    options={[
                      "Hot Work",
                      "Cold Work",
                      "Height Work",
                      "Electrical Work",
                    ]}
                    value={permitType || null}
                    getOptionLabel={(option) => t(option)}
                    ListboxProps={{
                      sx: {
                        "& .MuiAutocomplete-option": {
                          overflowWrap: "anywhere",
                        },
                      },
                    }}
                    isOptionEqualToValue={(option, value) => option === value}
                    onChange={(_, newValue) => setPermitType(newValue || "")}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        error={permitType === ""}
                        placeholder={t("Select permit type")}
                        InputProps={{
                          ...params.InputProps,
                          style: { height: 40, fontSize: "0.9rem" },
                        }}
                      />
                    )}
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-number">
                  <Form.Label>
                    {t("Permit number")} <span className="text-danger">*</span>
                  </Form.Label>
                  <TextField
                    className="w-100"
                    value={permitNo}
                    error={permitNo === ""}
                    placeholder={t("Enter permit number")}
                    onChange={(event) =>
                      setPermitNo(event.target.value.toUpperCase())
                    }
                    inputProps={{ autoComplete: "off" }}
                    InputProps={{ style: { height: 40, fontSize: "0.9rem" } }}
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-officer">
                  <Form.Label>
                    {t("Officer name")} <span className="text-danger">*</span>
                  </Form.Label>
                  <Autocomplete
                    className="w-100"
                    options={FinalOfficerList.map((value) =>
                      toTitleCase(String(value || "").trim()),
                    )}
                    value={receiverName || null}
                    isOptionEqualToValue={(option, value) => option === value}
                    onChange={(_, newValue) => setReceiverName(newValue || "")}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        error={receiverName === ""}
                        placeholder={t("Select approving officer")}
                        InputProps={{
                          ...params.InputProps,
                          style: { height: 40, fontSize: "0.9rem" },
                        }}
                      />
                    )}
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group controlId="permit-work-description">
                  <Form.Label>
                    {t("Work description")}{" "}
                    <span className="text-danger">*</span>
                  </Form.Label>
                  <TextField
                    className="w-100"
                    value={workDesc}
                    error={workDesc === ""}
                    placeholder={t("Describe the work")}
                    onChange={(event) => setWorkDesc(event.target.value)}
                    inputProps={{ autoComplete: "off" }}
                    InputProps={{ style: { height: 40, fontSize: "0.9rem" } }}
                  />
                </Form.Group>
              </Col>
              <Col xs={12} md={6}>
                <Form.Group controlId="permit-work-area">
                  <Form.Label>
                    {t("Work area")} <span className="text-danger">*</span>
                  </Form.Label>
                  <TextField
                    className="w-100"
                    value={workLocation}
                    error={workLocation === ""}
                    placeholder={t("Enter work area")}
                    onChange={(event) => setWorkLocation(event.target.value)}
                    inputProps={{ autoComplete: "off" }}
                    InputProps={{ style: { height: 40, fontSize: "0.9rem" } }}
                  />
                </Form.Group>
              </Col>
            </Row>
          </section>

          <section className="material-entry-section">
            <div className="material-entry-section-heading">
              <span className="material-entry-section-number">02</span>
              <div>
                <h3>{t("Clearance and contractor")}</h3>
                <p>
                  {t("Set the authorized time window and contractor details.")}
                </p>
              </div>
            </div>
            <Row className="g-3">
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-clearance-from">
                  <Form.Label>
                    {t("Clearance from")} <span className="text-danger">*</span>
                  </Form.Label>
                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <DemoItem>
                      <TimePicker
                        name="clr-start-time"
                        value={
                          clrStart
                            ? dayjs()
                                .hour(Number(clrStart.split(":")[0]))
                                .minute(Number(clrStart.split(":")[1]))
                            : dayjs("")
                        }
                        slotProps={{
                          textField: {
                            fullWidth: true,
                            sx: {
                              "& .MuiInputBase-root": { height: "40px" },
                              "& .MuiInputBase-input": {
                                fontSize: "0.9rem",
                              },
                            },
                          },
                        }}
                        onChange={(newValue) => {
                          if (newValue?.isValid()) {
                            setClrStart(newValue.format("HH:mm"));
                          }
                        }}
                      />
                    </DemoItem>
                  </LocalizationProvider>
                </Form.Group>
              </Col>
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-clearance-till">
                  <Form.Label>
                    {t("Clearance till")} <span className="text-danger">*</span>
                  </Form.Label>
                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <DemoItem>
                      <TimePicker
                        name="clr-end-time"
                        value={
                          clrEnd
                            ? dayjs()
                                .hour(Number(clrEnd.split(":")[0]))
                                .minute(Number(clrEnd.split(":")[1]))
                            : dayjs("")
                        }
                        slotProps={{
                          textField: {
                            fullWidth: true,
                            sx: {
                              "& .MuiInputBase-root": { height: "40px" },
                              "& .MuiInputBase-input": {
                                fontSize: "0.9rem",
                              },
                            },
                          },
                        }}
                        onChange={(newValue) => {
                          if (newValue?.isValid()) {
                            setClrEnd(newValue.format("HH:mm"));
                          }
                        }}
                      />
                    </DemoItem>
                  </LocalizationProvider>
                </Form.Group>
              </Col>
              <Col xs={12} md={6} lg={4}>
                <Form.Group controlId="permit-contractor">
                  <Form.Label>
                    {t("Contractor name")}{" "}
                    <span className="text-danger">*</span>
                  </Form.Label>
                  <Autocomplete
                    className="w-100"
                    options={contractorListForLocation
                      .filter((item) => item.STATUS == "ACTIVE")
                      .map((item) => toTitleCase(item["CONTRACTOR_NAME"]))
                      .filter(Boolean)}
                    value={contractorName || null}
                    isOptionEqualToValue={(option, value) => option === value}
                    onInputChange={(_, newValue) => {
                      setContractorName(
                        newValue ? newValue.toLocaleUpperCase().trim() : "",
                      );
                    }}
                    onChange={(_, newValue) =>
                      setContractorName(newValue || "")
                    }
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        error={contractorName === ""}
                        placeholder={t("Select contractor")}
                        InputProps={{
                          ...params.InputProps,
                          style: { height: 40, fontSize: "0.9rem" },
                        }}
                      />
                    )}
                  />
                </Form.Group>
              </Col>
            </Row>
          </section>
        </Modal.Body>
        <Modal.Footer className="justify-content-center gap-2">
          <Button
            type="submit"
            color="success"
            variant="contained"
            disabled={saveLoader}
            style={{
              minWidth: 180,
              minHeight: 42,
              height: isBilingual ? "auto" : 42,
              fontSize: "0.9rem",
            }}
          >
            {saveLoader ? (
              <CircularProgress color="inherit" size={20} />
            ) : (
              t("SUBMIT PERMIT")
            )}
          </Button>
          <Button
            type="button"
            variant="outlined"
            color="inherit"
            disabled={saveLoader}
            onClick={handleCloseModal}
            style={{
              minWidth: 140,
              minHeight: 42,
              height: isBilingual ? "auto" : 42,
              fontSize: "0.9rem",
            }}
          >
            <Close style={{ marginRight: "5px" }} />
            {t("Close")}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

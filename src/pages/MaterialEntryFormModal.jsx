import React, { useEffect, useState } from "react";
import { Button, Col, Form, Modal, Row, Spinner } from "react-bootstrap";
import { apiUrl } from "../api";
import ModalDialog from "react-bootstrap/ModalDialog";
import Draggable from "react-draggable";
import { TextField, Autocomplete } from "@mui/material";
import { useSelector } from "react-redux";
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

function FormSection({ number, title, description, children }) {
  const t = useBilingual();
  return (
    <section className="material-entry-section">
      <div className="material-entry-section-heading">
        <span className="material-entry-section-number">{number}</span>
        <div>
          <h3>{t(title)}</h3>
          <p>{t(description)}</p>
        </div>
      </div>
      <Row className="g-3">{children}</Row>
    </section>
  );
}

function EntryField({
  label,
  name,
  value,
  onChange,
  required = false,
  maxLength,
  type = "text",
  ...props
}) {
  const t = useBilingual();
  return (
    <Col xs={12} md={6} lg={4}>
      <Form.Group controlId={`material-entry-${name}`}>
        <Form.Label>
          {t(label)}
          {required ? <span className="text-danger"> *</span> : null}
        </Form.Label>
        <Form.Control
          name={name}
          type={type}
          value={value ?? ""}
          onChange={onChange}
          required={required}
          maxLength={maxLength}
          {...props}
        />
      </Form.Group>
    </Col>
  );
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
function formatOfficerOption(value) {
  const match = String(value || "").match(/^(.*?)\(([^()]*)\)$/);
  return match ? `${toTitleCase(match[1])}(${match[2]})` : toTitleCase(value);
}

export default function MaterialEntryFormModal({
  show,
  fullOfficerList,
  contractorList,
  setShowEntryForm,
}) {
  const t = useBilingual();
  const { locationList, locationCode, localLanguageCode, selectedTerminal } =
    useSelector((state) => state.myApp);
  const locationName = selectedTerminal[selectedTerminal.length - 1];
  const [form, setForm] = useState({});
  const options = [];
  (locationList || [])
    .filter((item) => !locationCode || item.LOCATION_CODE === locationCode)
    .forEach((location) => {
      options.push({
        label: location.LOCATION_CODE,
        value: location.LOCATION_NAME,
      });
    });
  const onHide = () => {
    setShowEntryForm(false);
    setForm({});
  };
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const contractorNameOptions = contractorList
    .filter((item) => item.STATUS == "ACTIVE")
    .map((item) => toTitleCase(item["CONTRACTOR_NAME"]));
  const requestTypeList = [
    { label: "IOCL Incoming", value: "ioc_incoming" },
    { label: "IOCL Non-Returnable", value: "ioc_non_return" },
    { label: "IOCL Returnable", value: "ioc_returnable" },
    { label: "Contractor Incoming", value: "contractor_incoming" },
    { label: "Contractor Non-Returnable", value: "contractor_non_return" },
    { label: "Contractor Returnable", value: "contractor_returnable" },
    { label: "Vehicle Inward", value: "vehicle_inward" },
    { label: "Vehicle Outward", value: "vehicle_outward" },
  ];
  useEffect(() => {
    if (show) {
      setSuccess("");
    }
  }, [show]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    const numericFieldLimits = {
      contractorAadhaar: 12,
      driverMobile: 10,
      driverAadhaar: 12,
    };

    const nextValue = [
      "contractorName",
      "fromLocation",
      "toLocation",
      "driverName",
      "helperName",
      "locationName",
      "personResponsible",
    ].includes(name)
      ? toTitleCase(value)
      : ["vehicleNo", "driverLicense"].includes(name)
        ? value.toUpperCase()
        : value;
    const finalValue = numericFieldLimits[name]
      ? nextValue.replace(/\D/g, "").slice(0, numericFieldLimits[name])
      : nextValue;
    if (
      name == "requestType" &&
      (finalValue === "vehicle_inward" || finalValue === "vehicle_outward")
    ) {
      setForm((current) => ({ ...current, ["personOrVehicle"]: "Vehicle" }));
    } else if (
      name == "requestType" &&
      finalValue !== "vehicle_inward" &&
      finalValue !== "vehicle_outward"
    ) {
      setForm((current) => ({ ...current, ["personOrVehicle"]: "" }));
    }
    setForm((current) => ({ ...current, [name]: finalValue }));
  };
  const selectedOfficerList = fullOfficerList.filter(
    (val) =>
      val["LOCATION_CODE"] == form.locationCode &&
      ["ADMIN", "SUPER_ADMIN"].includes(val.ROLE) &&
      val.STATUS == "ACTIVE",
  );
  const checkIfOfficerListHasDuplicates =
    selectedOfficerList.length !=
    [...new Set(selectedOfficerList.map((item) => item["OFFICER_NAME"]))]
      .length;

  const FinalOfficerList = checkIfOfficerListHasDuplicates
    ? [
        ...new Set(
          selectedOfficerList.map(
            (item) => `${item["OFFICER_NAME"]}(${item["Emp_ID"]})`,
          ),
        ),
      ]
    : [...new Set(selectedOfficerList.map((item) => item["OFFICER_NAME"]))];

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSuccess("");
    const requiredFields = [
      ["Location name", form.locationName],
      ["Location code", form.locationCode],
      ...(selectedTerminal == ""
        ? [["Location passcode", form.locationPasscode]]
        : []),
      ["Type of request", form.requestType],
      ["Entry date", form.date],
      ["Entry time", form.time],
      ["From", form.fromLocation],
      ["To", form.toLocation],
      ["Approving officer", form.officerName],
      ["Contractor name", form.contractorName],
      ["Contractor mobile", form.contractorMobile],
      ["Person responsible", form.personResponsible],
      ["Materials", form.materials],
      ["Content", form.content],
      ["Purpose", form.purpose],
      ["Quantity", form.quantity],
      ["Person or vehicle", form.personOrVehicle],
    ];
    const missingField = requiredFields.find(
      ([, value]) => !String(value || "").trim(),
    );
    if (missingField) {
      alert(`${t(missingField[0])} ${t("is required.")}`);
      return;
    }
    const [year, month, day] = form.date.split("-").map(Number);
    const entryDate = new Date(year, month - 1, day);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(form.date) ||
      entryDate.getFullYear() !== year ||
      entryDate.getMonth() !== month - 1 ||
      entryDate.getDate() !== day
    ) {
      alert(t("Enter a valid entry date."));
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(form.time)) {
      alert(t("Enter a valid entry time."));
      return;
    }
    const fieldLimits = [
      ["Location code", form.locationCode, 50],
      ["Type of request", form.requestType, 200],
      ["From", form.fromLocation, 50],
      ["To", form.toLocation, 50],
      ["Approving officer", form.officerName, 50],
      ["Contractor name", form.contractorName, 50],
      ["Person responsible", form.personResponsible, 50],
      ["Materials", form.materials, 200],
      ["Content", form.content, 200],
      ["Purpose", form.purpose, 200],
      ["Quantity", form.quantity, 50],
      ["Remarks", form.remarks, 50],
      ["Vehicle number", form.vehicleNo, 50],
      ["Driver name", form.driverName, 50],
      ["Helper name", form.helperName, 50],
      ["Driver license", form.driverLicense, 50],
      ["Challan number", form.challanNo, 50],
    ];
    const oversizedField = fieldLimits.find(
      ([, value, maxLength]) => String(value || "").trim().length > maxLength,
    );
    if (oversizedField) {
      alert(
        `${oversizedField[0]} cannot exceed ${oversizedField[2]} characters.`,
      );
      return;
    }
    if (!/^\d{10}$/.test(form.contractorMobile)) {
      alert(t("Contractor mobile must contain exactly 10 digits."));
      return;
    }
    if (
      !(form.contractorAadhaar == "" || form.contractorAadhaar == undefined) &&
      !/^\d{12}$/.test(form.contractorAadhaar)
    ) {
      alert(t("Contractor Aadhaar must contain exactly 12 digits."));
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.vehicleNo == "" || form.vehicleNo == undefined)
    ) {
      alert(t("Vehicle number is missing."));
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.driverName == "" || form.driverName == undefined)
    ) {
      alert(t("Driver name is missing."));
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      !/^\d{10}$/.test(form.driverMobile)
    ) {
      alert(t("Driver mobile must contain exactly 10 digits."));
      return;
    }
    if (
      !(form.driverAadhaar == "" || form.driverAadhaar == undefined) &&
      !/^\d{12}$/.test(form.driverAadhaar)
    ) {
      alert(t("Driver Aadhaar must contain exactly 12 digits."));
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.driverLicense == "" || form.driverLicense == undefined)
    ) {
      alert(t("Driver license is missing."));
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(apiUrl("/api/material-entry-form"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, locationCode: form.locationCode }),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(data.message || "Unable to submit the material request.");
        return;
      }
      setForm({});
      setSuccess(data.message || "Request submitted for approval.");
      alert(data.message || "Request submitted for approval.");
    } catch (submitError) {
      alert(submitError.message || "Unable to submit the material request.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      dialogAs={DraggableModalDialog}
      show={show}
      onHide={onHide}
      size="xl"
      centered
      scrollable
      backdrop="static"
      dialogClassName={`material-entry-modal${localLanguageCode && localLanguageCode !== "en" ? " material-entry-bilingual" : ""}`}
    >
      <Modal.Header style={{ cursor: "move" }} closeButton>
        <div>
          <Modal.Title>{t("Material In / Out Request")}</Modal.Title>
          <div className="material-entry-subtitle">
            {t(
              "Complete the request details and submit it to the approving officer.",
            )}
          </div>
        </div>
      </Modal.Header>
      <Form onSubmit={handleSubmit} noValidate>
        <Modal.Body className="overflow-auto">
          <FormSection
            number="01"
            title="Request details"
            description="Choose the route and identify this request."
          >
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-location">
                <Form.Label>
                  {t("Select Location")} <span className="text-danger">*</span>
                </Form.Label>
                <Autocomplete
                  className="w-100"
                  options={options}
                  value={
                    options.find(
                      (option) => option.value === form.locationName,
                    ) || null
                  }
                  getOptionLabel={(option) =>
                    `${option.value} (${option.label})`
                  }
                  isOptionEqualToValue={(option, value) =>
                    option.value === value.value
                  }
                  onChange={(_, selectedLocation) => {
                    setForm((current) => ({
                      ...current,
                      locationName: selectedLocation?.value || "",
                      locationCode: selectedLocation?.label || "",
                      locationPasscode: "",
                      officerName: "",
                    }));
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
                      required
                      placeholder={t("Search or select a location")}
                      InputProps={{
                        ...params.InputProps,
                        style: {
                          fontFamily: "inherit",
                          fontSize: "0.9rem",
                          height: "40px",
                        },
                      }}
                    />
                  )}
                />
              </Form.Group>
            </Col>

            {selectedTerminal == "" ? (
              <EntryField
                label="Location passcode"
                name="locationPasscode"
                value={form.locationPasscode}
                onChange={handleChange}
                required
                maxLength={50}
                placeholder="Confirm location passcode"
              />
            ) : null}

            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-Typeofrequest">
                <Form.Label>
                  {t("Type of request")} <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="requestType"
                  value={form.requestType ?? ""}
                  onChange={handleChange}
                  required
                >
                  <option value="">{t("Select type of request")}</option>
                  {requestTypeList.map((val, index) => (
                    <option key={index} value={val.value}>
                      {t(val.label)}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>

            <EntryField
              label="Entry date"
              name="date"
              type="date"
              value={form.date}
              onChange={handleChange}
              required
            />
            <EntryField
              label="Entry time"
              name="time"
              type="time"
              step="1"
              value={form.time}
              onChange={handleChange}
              required
            />
            <EntryField
              label="From"
              name="fromLocation"
              value={form.fromLocation}
              onChange={handleChange}
              required
              maxLength={50}
              placeholder="Enter from location"
            />
            <EntryField
              label="To"
              name="toLocation"
              value={form.toLocation}
              onChange={handleChange}
              required
              maxLength={50}
              placeholder="Enter to location"
            />
          </FormSection>

          <FormSection
            number="02"
            title="People and authorization"
            description="Select the approving officer and record the responsible parties."
          >
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-officerName">
                <Form.Label>
                  {t("Approving officer")}{" "}
                  <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="officerName"
                  value={form.officerName ?? ""}
                  onChange={handleChange}
                  required
                >
                  <option value="">{t("Select an officer")}</option>
                  {FinalOfficerList.map((officer) => (
                    <option key={officer} value={formatOfficerOption(officer)}>
                      {formatOfficerOption(officer)}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-contractorName">
                <Form.Label>
                  {t("Contractor name")} <span className="text-danger">*</span>
                </Form.Label>
                <Autocomplete
                  className="w-100"
                  options={contractorNameOptions}
                  freeSolo
                  value={form.contractorName || null}
                  inputValue={form.contractorName || ""}
                  getOptionLabel={(option) =>
                    typeof option === "string"
                      ? option
                      : option?.CONTRACTOR_NAME || ""
                  }
                  isOptionEqualToValue={(option, value) => option === value}
                  ListboxProps={{
                    sx: {
                      "& .MuiAutocomplete-option": {
                        fontSize: "0.875rem",
                        lineHeight: 1.4,
                      },
                    },
                  }}
                  onInputChange={(event, newValue, reason) => {
                    newValue !== null
                      ? setForm((current) => ({
                          ...current,
                          ["contractorName"]: toTitleCase(newValue),
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["contractorName"]: "",
                        }));
                  }}
                  onChange={(e, newValue) =>
                    newValue !== null
                      ? setForm((current) => ({
                          ...current,
                          ["contractorName"]: toTitleCase(newValue),
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["contractorName"]: "",
                        }))
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={"Select From Dropdown or Type For New..."}
                      InputProps={{
                        ...params.InputProps,
                        style: {
                          fontFamily: "inherit",
                          fontSize: "0.9rem",
                          height: "40px",
                        },
                      }}
                    />
                  )}
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-contractorMobile">
                <Form.Label>
                  {t("Contractor mobile (10-digit)")}{" "}
                  <span className="text-danger">*</span>
                </Form.Label>
                <Autocomplete
                  className="w-100"
                  options={
                    contractorList.length > 0
                      ? [
                          ...new Set(
                            contractorList
                              .filter(
                                (ele) =>
                                  ele.CONTRACTOR_NAME?.toLowerCase().trim() ==
                                    form.contractorName?.toLowerCase().trim() &&
                                  ele.MOBILE_NO,
                              )
                              .map((item) => item["MOBILE_NO"]),
                          ),
                        ]
                      : []
                  }
                  freeSolo
                  value={form.contractorMobile || null}
                  inputValue={form.contractorMobile || ""}
                  getOptionLabel={(option) =>
                    typeof option === "string"
                      ? option
                      : option?.MOBILE_NO.replace(/\D/g, "") || ""
                  }
                  isOptionEqualToValue={(option, value) => option === value}
                  ListboxProps={{
                    sx: {
                      "& .MuiAutocomplete-option": {
                        fontSize: "0.875rem",
                        lineHeight: 1.4,
                      },
                    },
                  }}
                  onInputChange={(event, newValue, reason) => {
                    const digits = String(newValue || "")
                      .replace(/\D/g, "")
                      .slice(0, 10);
                    setForm((current) => ({
                      ...current,
                      contractorMobile: digits,
                    }));
                  }}
                  onChange={(e, newValue) =>
                    newValue !== null
                      ? setForm((current) => ({
                          ...current,
                          ["contractorMobile"]: newValue.replace(/\D/g, ""),
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["contractorMobile"]: "",
                        }))
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={"Select From Dropdown or Type For New..."}
                      required
                      inputProps={{
                        ...params.inputProps,
                        inputMode: "numeric",
                        maxLength: 10,
                        pattern: "[0-9]{10}",
                      }}
                      InputProps={{
                        ...params.InputProps,
                        style: {
                          fontFamily: "inherit",
                          fontSize: "0.9rem",
                          height: "40px",
                        },
                      }}
                    />
                  )}
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-contractorAadhaar">
                <Form.Label>{t("Contractor aadhaar (12-digit)")}</Form.Label>
                <Autocomplete
                  className="w-100"
                  options={
                    contractorList.length > 0
                      ? [
                          ...new Set(
                            contractorList
                              .filter(
                                (ele) =>
                                  ele.CONTRACTOR_NAME?.toLowerCase().trim() ==
                                    form.contractorName?.toLowerCase().trim() &&
                                  ele.AADHAAR_NO,
                              )
                              .map((item) => item["AADHAAR_NO"]),
                          ),
                        ]
                      : []
                  }
                  freeSolo
                  value={form.contractorAadhaar || null}
                  inputValue={form.contractorAadhaar || ""}
                  getOptionLabel={(option) =>
                    typeof option === "string"
                      ? option
                      : option?.AADHAAR_NO.replace(/\D/g, "") || ""
                  }
                  isOptionEqualToValue={(option, value) => option === value}
                  ListboxProps={{
                    sx: {
                      "& .MuiAutocomplete-option": {
                        fontSize: "0.875rem",
                        lineHeight: 1.4,
                      },
                    },
                  }}
                  onInputChange={(event, newValue, reason) => {
                    const digits = String(newValue || "")
                      .replace(/\D/g, "")
                      .slice(0, 12);
                    setForm((current) => ({
                      ...current,
                      contractorAadhaar: digits,
                    }));
                  }}
                  onChange={(e, newValue) =>
                    newValue !== null
                      ? setForm((current) => ({
                          ...current,
                          ["contractorAadhaar"]: newValue.replace(/\D/g, ""),
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["contractorAadhaar"]: "",
                        }))
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder={"Select From Dropdown or Type For New..."}
                      inputProps={{
                        ...params.inputProps,
                        inputMode: "numeric",
                        maxLength: 12,
                        pattern: "[0-9]{12}",
                      }}
                      InputProps={{
                        ...params.InputProps,
                        style: {
                          fontFamily: "inherit",
                          fontSize: "0.9rem",
                          height: "40px",
                        },
                      }}
                    />
                  )}
                />
              </Form.Group>
            </Col>
            <EntryField
              label="Person responsible"
              name="personResponsible"
              value={form.personResponsible}
              onChange={handleChange}
              required
              maxLength={50}
              placeholder="Enter person responsible"
            />
          </FormSection>

          <FormSection
            number="03"
            title="Material details"
            description="Describe the materials, their purpose, and supporting reference."
          >
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-materials">
                <Form.Label>
                  {t("Materials")} <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="materials"
                  value={form.materials ?? ""}
                  onChange={handleChange}
                  required
                  maxLength={200}
                  placeholder="Enter material details"
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-content">
                <Form.Label>
                  {t("Content")} <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="content"
                  value={form.content ?? ""}
                  onChange={handleChange}
                  required
                  maxLength={200}
                  placeholder="Enter contents"
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-purpose">
                <Form.Label>
                  {t("Purpose")} <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="purpose"
                  value={form.purpose ?? ""}
                  onChange={handleChange}
                  required
                  maxLength={200}
                  placeholder="Enter purpose"
                />
              </Form.Group>
            </Col>
            <EntryField
              label="Quantity"
              name="quantity"
              value={form.quantity}
              onChange={handleChange}
              required
              maxLength={50}
              placeholder="Enter quantity"
            />
            <EntryField
              label="Challan number / LR no"
              name="challanNo"
              value={form.challanNo}
              onChange={handleChange}
              maxLength={50}
              placeholder="Enter challan number / LR no"
            />
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-remarks">
                <Form.Label>{t("Remarks")}</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="remarks"
                  value={form.remarks ?? ""}
                  onChange={handleChange}
                  maxLength={50}
                  placeholder="Enter remarks"
                />
              </Form.Group>
            </Col>
          </FormSection>

          <FormSection
            number="04"
            title="Movement and vehicle"
            description="Specify whether the material is carried by person or vehicle."
          >
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-personOrVehicle">
                <Form.Label>
                  {t("Person or vehicle")}{" "}
                  <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="personOrVehicle"
                  value={form.personOrVehicle ?? ""}
                  onChange={handleChange}
                  required
                  disabled={
                    form.requestType === "vehicle_inward" ||
                    form.requestType === "vehicle_outward"
                  }
                >
                  <option value="">{t("By Person or By Vehicle")}</option>
                  <option value="Person">{t("Person")}</option>
                  <option value="Vehicle">{t("Vehicle")}</option>
                </Form.Select>
              </Form.Group>
            </Col>
            {form.personOrVehicle === "Vehicle" ? (
              <>
                <EntryField
                  label="Vehicle number"
                  name="vehicleNo"
                  value={form.vehicleNo}
                  onChange={handleChange}
                  required
                  maxLength={50}
                  placeholder="Enter vehicle number"
                />
                <EntryField
                  label="Driver name"
                  name="driverName"
                  value={form.driverName}
                  onChange={handleChange}
                  required
                  maxLength={50}
                  placeholder="Enter driver name"
                />
                <EntryField
                  label="Helper name"
                  name="helperName"
                  value={form.helperName}
                  onChange={handleChange}
                  maxLength={50}
                  placeholder="Enter helper name"
                />
                <EntryField
                  label="Driver mobile (10-digit)"
                  name="driverMobile"
                  value={form.driverMobile}
                  onChange={handleChange}
                  required
                  maxLength={10}
                  inputMode="numeric"
                  pattern="([0-9]{10})?"
                  placeholder="Enter a 10-digit mobile number"
                />
                <EntryField
                  label="Driver Aadhaar (12-digit)"
                  name="driverAadhaar"
                  value={form.driverAadhaar}
                  onChange={handleChange}
                  maxLength={12}
                  inputMode="numeric"
                  pattern="([0-9]{12})?"
                  placeholder="Enter a 12-digit Aadhaar number, or leave blank."
                />
                <EntryField
                  label="Driver license"
                  name="driverLicense"
                  value={form.driverLicense}
                  onChange={handleChange}
                  required
                  maxLength={50}
                  placeholder="Enter driver license"
                />
              </>
            ) : null}
          </FormSection>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>
            {t("Close")}
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={submitting || Boolean(success)}
          >
            {submitting ? (
              <>
                <Spinner size="sm" animation="border" className="me-2" />
                {t("Submitting...")}
              </>
            ) : (
              t("Submit for approval")
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

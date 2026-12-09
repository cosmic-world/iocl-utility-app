import React, { useEffect, useState } from "react";
import { Alert, Button, Col, Form, Modal, Row, Spinner } from "react-bootstrap";
import { apiUrl } from "../api";
import ModalDialog from "react-bootstrap/ModalDialog";
import Draggable from "react-draggable";
import {
  IconButton,
  TextField,
  Autocomplete,
  CircularProgress,
} from "@mui/material";
import { useDispatch, useSelector } from "react-redux";

class DraggableModalDialog extends React.Component {
  render() {
    return (
      <Draggable handle=".modal-header">
        <ModalDialog {...this.props} />
      </Draggable>
    );
  }
}

function getLocalDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getLocalTime() {
  return new Date().toTimeString().slice(0, 8);
}

function createInitialForm(requestType, contractorName) {
  return {
    requestType,
    date: getLocalDate(),
    time: getLocalTime(),
    fromLocation: "",
    toLocation: "",
    officerName: "",
    contractorName: contractorName || "",
    contractorMobile: "",
    contractorAadhaar: "",
    personResponsible: "",
    securityName: "",
    materials: "",
    content: "",
    purpose: "",
    remarks: "",
    quantity: "",
    challanNo: "",
    personOrVehicle: "Person",
    vehicleNo: "",
    driverName: "",
    helperName: "",
    driverAadhaar: "",
    driverMobile: "",
    driverLicense: "",
  };
}

function FormSection({ number, title, description, children }) {
  return (
    <section className="material-entry-section">
      <div className="material-entry-section-heading">
        <span className="material-entry-section-number">{number}</span>
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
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
  return (
    <Col xs={12} md={6} lg={4}>
      <Form.Group controlId={`material-entry-${name}`}>
        <Form.Label>
          {label}
          {required ? <span className="text-danger"> *</span> : null}
        </Form.Label>
        <Form.Control
          name={name}
          type={type}
          value={value}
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
  const { selectedTerminal, locationList, locationCode } = useSelector(
    (state) => state.myApp,
  );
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
  .filter(item=>item.STATUS=='ACTIVE')
  .map((item) =>
    toTitleCase(item["CONTRACTOR_NAME"]),
  );
  const requestTypeList = [
    "IOCL Incoming",
    "IOCL Non-Returnable",
    "IOCL Returnable",
    "Contractor Incoming",
    "Contractor Non-Return",
    "Contractor Returnable",
    "Empty Vehicle Inward",
    "Empty Vehicle Outward",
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
      "securityName",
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
    setForm((current) => ({ ...current, [name]: finalValue }));
  };
  const selectedOfficerList = fullOfficerList.filter(
    (val) =>
      val["LOCATION_CODE"] == form.locationCode &&
      ["ADMIN", "SUPER_ADMIN"].includes(val.ROLE) 
      && val.STATUS=='ACTIVE'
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

  const location_securityList = fullOfficerList.filter(
    (item) =>
      item["LOCATION_CODE"] == form.locationCode && item.ROLE === "SECURITY" && item.STATUS=='ACTIVE'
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

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSuccess("");
    const requiredFields = [
      ["Location name", form.locationName],
      ["Location code", form.locationCode],
      ["Type of request", form.requestType],
      ["Entry date", form.date],
      ["Entry time", form.time],
      ["From", form.fromLocation],
      ["To", form.toLocation],
      ["Approving officer", form.officerName],
      ["Contractor name", form.contractorName],
      ["Contractor mobile", form.contractorMobile],
      ["Person responsible", form.personResponsible],
      ["Security name", form.securityName],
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
      alert(`${missingField[0]} is required.`);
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
      alert("Enter a valid entry date.");
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(form.time)) {
      alert("Enter a valid entry time.");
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
      ["Security name", form.securityName, 50],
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
      alert("Contractor mobile must contain exactly 10 digits.");
      return;
    }
    if (
      !(form.contractorAadhaar == "" || form.contractorAadhaar == undefined) &&
      !/^\d{12}$/.test(form.contractorAadhaar)
    ) {
      alert("Contractor Aadhaar must contain exactly 12 digits.");
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.vehicleNo == "" || form.vehicleNo == undefined)
    ) {
      alert("Vehicle number is missing.");
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.driverName == "" || form.driverName == undefined)
    ) {
      alert("Driver name is missing.");
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      !/^\d{10}$/.test(form.driverMobile)
    ) {
      alert("Driver mobile must contain exactly 10 digits.");
      return;
    }
    if (
      !(form.driverAadhaar == "" || form.driverAadhaar == undefined) &&
      !/^\d{12}$/.test(form.driverAadhaar)
    ) {
      alert("Driver Aadhaar must contain exactly 12 digits.");
      return;
    }
    if (
      form.personOrVehicle == "Vehicle" &&
      (form.driverLicense == "" || form.driverLicense == undefined)
    ) {
      alert("Driver license is missing.");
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
      }
      setForm({});
      setSuccess(data.message || "Request submitted for approval.");
      alert("Request submitted for approval.")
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
      dialogClassName="material-entry-modal"
    >
      <Modal.Header style={{ cursor: "move" }} closeButton>
        <div>
          <Modal.Title>Material In / Out Request</Modal.Title>
          <div className="material-entry-subtitle">
            Complete the request details and submit it to the approving officer.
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
                  Select Location <span className="text-danger">*</span>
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
                      officerName: "",
                      securityName: "",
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
                      placeholder="Search or select a location"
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
              <Form.Group controlId="material-entry-Typeofrequest">
                <Form.Label>
                  Type of request <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="requestType"
                  value={form.requestType}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select type of request</option>
                  {requestTypeList.map((val, index) => (
                    <option key={index} value={val}>
                      {val}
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
            />
            <EntryField
              label="To"
              name="toLocation"
              value={form.toLocation}
              onChange={handleChange}
              required
              maxLength={50}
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
                  Approving officer <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="officerName"
                  value={form.officerName}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select an officer</option>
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
                  Contractor name <span className="text-danger">*</span>
                </Form.Label>
                <Autocomplete
                  className="w-100"
                  options={contractorNameOptions}
                  freeSolo
                  value={form.contractorName || null}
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
                          ["contractorName"]: toTitleCase(newValue)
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
                  Contractor mobile (10-digit){" "}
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
                  inputValue={form.contractorMobile}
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
                <Form.Label>Contractor aadhaar (12-digit)</Form.Label>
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
                  inputValue={form.contractorAadhaar}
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
            />
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-securityName">
                <Form.Label>
                  Security name <span className="text-danger">*</span>
                </Form.Label>
                <Autocomplete
                  className="w-100"
                  options={FinalSecurityList.map((value) => toTitleCase(value))}
                  freeSolo
                  value={form.securityName || null}
                  getOptionLabel={(option) =>
            typeof option === "object" ? option.label : option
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
                          ["securityName"]: toTitleCase(newValue)
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["securityName"]: "",
                        }));
                  }}
                  onChange={(e, newValue) =>
                    newValue !== null
                      ? setForm((current) => ({
                          ...current,
                          ["securityName"]: toTitleCase(newValue),
                        }))
                      : setForm((current) => ({
                          ...current,
                          ["securityName"]: "",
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
          </FormSection>

          <FormSection
            number="03"
            title="Material details"
            description="Describe the materials, their purpose, and supporting reference."
          >
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-materials">
                <Form.Label>
                  Materials <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="materials"
                  value={form.materials}
                  onChange={handleChange}
                  required
                  maxLength={200}
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-content">
                <Form.Label>
                  Content <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="content"
                  value={form.content}
                  onChange={handleChange}
                  required
                  maxLength={200}
                />
              </Form.Group>
            </Col>
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-purpose">
                <Form.Label>
                  Purpose <span className="text-danger">*</span>
                </Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="purpose"
                  value={form.purpose}
                  onChange={handleChange}
                  required
                  maxLength={200}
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
            />
            <EntryField
              label="Challan number"
              name="challanNo"
              value={form.challanNo}
              onChange={handleChange}
              maxLength={50}
            />
            <Col xs={12} md={6} lg={4}>
              <Form.Group controlId="material-entry-remarks">
                <Form.Label>Remarks</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={1}
                  name="remarks"
                  value={form.remarks}
                  onChange={handleChange}
                  maxLength={50}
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
                  Person or vehicle <span className="text-danger">*</span>
                </Form.Label>
                <Form.Select
                  name="personOrVehicle"
                  value={form.personOrVehicle}
                  onChange={handleChange}
                  required
                >
                  <option value="">By Person or By Vehicle</option>
                  <option value="Person">Person</option>
                  <option value="Vehicle">Vehicle</option>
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
                />
                <EntryField
                  label="Driver name"
                  name="driverName"
                  value={form.driverName}
                  onChange={handleChange}
                  required
                  maxLength={50}
                />
                <EntryField
                  label="Helper name"
                  name="helperName"
                  value={form.helperName}
                  onChange={handleChange}
                  maxLength={50}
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
                />
              </>
            ) : null}
          </FormSection>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>
            Close
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={submitting || Boolean(success)}
          >
            {submitting ? (
              <>
                <Spinner size="sm" animation="border" className="me-2" />
                Submitting...
              </>
            ) : (
              "Submit for approval"
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

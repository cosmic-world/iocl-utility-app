const test = require("node:test");
const assert = require("node:assert/strict");
const { bilingual } = require("./src/i18n/bilingual");
const { LANGUAGES } = require("./src/i18n/languages");

test("shows English only by default and English plus Hindi when selected", () => {
  assert.equal(bilingual("Vehicle No", "en"), "Vehicle No");
  assert.equal(bilingual("Vehicle No", "hi"), "Vehicle No / वाहन संख्या");
});

test("keeps English for missing translations and unsupported languages", () => {
  assert.equal(bilingual("Unknown label", "hi"), "Unknown label");
  assert.equal(bilingual("Vehicle No", "xx"), "Vehicle No");
  assert.equal(bilingual("toString", "hi"), "toString");
});

test("lists the supported location languages alphabetically", () => {
  assert.deepEqual(
    LANGUAGES.map((language) => language.name),
    ["Bengali", "English", "Gujarati", "Hindi", "Kannada", "Malayalam", "Marathi", "Tamil", "Telugu"],
  );
});

test("translates the location passcode label in every supported language", () => {
  const expected = {
    bn: "অবস্থানের পাসকোড",
    gu: "સ્થળનો પાસકોડ",
    hi: "स्थान का पासकोड",
    kn: "ಸ್ಥಳದ ಪಾಸ್‌ಕೋಡ್",
    ml: "സ്ഥലത്തിന്റെ പാസ്‌കോഡ്",
    mr: "ठिकाणाचा पासकोड",
    ta: "இடத்தின் கடவுக்குறியீடு",
    te: "ప్రదేశం పాస్‌కోడ్",
  };
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    assert.equal(
      bilingual("Location passcode", language.code),
      `Location passcode / ${expected[language.code]}`,
    );
  }
  assert.equal(bilingual("Location passcode", "en"), "Location passcode");
});

test("preserves digit counts in translated driver field labels", () => {
  const expectedDigits = {
    bn: ["১০", "১২"],
    gu: ["૧૦", "૧૨"],
    kn: ["10", "12"],
    ml: ["10", "12"],
    mr: ["१०", "१२"],
    ta: ["10", "12"],
    te: ["10", "12"],
  };
  for (const [language, [mobileDigits, aadhaarDigits]] of Object.entries(expectedDigits)) {
    assert.ok(bilingual("Driver mobile (10-digit)", language).split(" / ")[1].includes(mobileDigits));
    assert.ok(bilingual("Driver Aadhaar (12-digit)", language).split(" / ")[1].includes(aadhaarDigits));
  }
});

test("provides bilingual material labels for every regional language", () => {
  const labels = [
    "Material Management", "From Location", "To Location", "Contractor Name",
    "Material", "Content", "Purpose", "Vehicle No", "Driver Name",
    "Quantity", "GENERATE", "Please enter Vehicle No",
  ];
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    for (const label of labels) {
      const result = bilingual(label, language.code);
      assert.match(result, /^.+ \/ .+$/);
      assert.ok(!result.includes("undefined"));
    }
  }
});

test("translates application navigation in every supported regional language", () => {
  const labels = [
    "Temporary Pass Request", "Temporary Pass History", "TT Crew Master Data",
    "Permit Request Form", "Permit Table View", "Permit Layout View (Desktop Only)",
    "Modify Records (Admin Only)", "Worker Entry Request", "Approval Centre",
    "Approval History", "Worker Master Data", "Contractor Master Data",
  ];
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    for (const label of labels) {
      assert.match(bilingual(label, language.code), /^.+ \/ .+$/);
    }
  }
});

test("translates temporary pass form and table labels in every regional language", () => {
  const labels = [
    "New Request", "Existing Request", "Temporary Pass History Report", "Location Name", "Crew Type", "Vendor",
    "Crew Name", "TT No", "Mobile No (10-digit)", "Mobile No", "ID Proof No",
    "Govt ID", "Driving Licence No", "Request From", "Request To",
    "Pass Requested (Days)", "Approval History", "Request Letter", "ID Proof",
    "Driving Licence Front", "Driving Licence Back", "Additional Doc",
    "Choose File", "No file chosen", "Search Records", "Clear View", "Submit",
    "If Pass Request for the TT crew is already given for this period, please check the Existing Request Table and ask for today's approval",
  ];
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    for (const label of labels) {
      assert.match(bilingual(label, language.code), /^.+ \/ .+$/);
    }
  }
});

test("translates permit, worker and account field headings in every regional language", () => {
  const labels = [
    "SL No", "Date", "Permit Type", "Permit No", "Contractor Name",
    "Work Description", "Work Location", "Officer Name", "Clearance From",
    "Clearance Till", "Actions", "Save", "Cancel", "Edit", "Delete",
    "Worker Name", "Address", "Aadhaar No", "Time In", "Purpose of Request",
    "Aadhaar No (12-digit)", "Aadhaar No / ID Proof No", "Aadhaar / ID Proof",
    "Contractor", "Approval Status", "Gate Pass No", "Action", "Approving Officer",
    "Mail ID", "Role", "Name", "Emp ID", "Designation", "Status",
    "Single Worker Pass Request", "Multiple Worker Pass Request", "Add Worker",
    "Workers for Selected Contractor", "Add Contractor", "Existing Contractors for Location",
    "Add User", "Existing Users at", "Color", "Type of Permit",
  ];
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    for (const label of labels) {
      assert.match(bilingual(label, language.code), /^.+ \/ .+$/, `${label}: ${language.code}`);
    }
  }
});

test("translates the permit request form in every regional language", () => {
  const labels = [
    "Work Permit Request", "Enter permit details and clearance information.",
    "Permit details", "Choose the permit type and describe the planned work.",
    "Permit type", "Permit number", "Officer name", "Work description", "Work area",
    "Clearance and contractor", "Set the authorized time window and contractor details.",
    "Clearance from", "Clearance till", "Contractor name", "Select permit type",
    "Enter permit number", "Select approving officer", "Describe the work",
    "Enter work area", "Select contractor", "Hot Work", "Cold Work", "Height Work",
    "Electrical Work", "SUBMIT PERMIT", "Close",
  ];
  for (const language of LANGUAGES.filter((item) => item.code !== "en")) {
    for (const label of labels) {
      assert.match(bilingual(label, language.code), /^.+ \/ .+$/, `${label}: ${language.code}`);
    }
  }
  assert.equal(bilingual("Hot Work", "en"), "Hot Work");
});

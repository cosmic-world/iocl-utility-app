const test = require("node:test");
const assert = require("node:assert/strict");
const { parseVehicleInwardSelection } = require("./materialVehicleLink");

test("vehicle outward requires a pending inward", () => {
  assert.match(
    parseVehicleInwardSelection({
      isOutward: true,
      requiresInward: true,
      personOrVehicle: "Vehicle",
      sourceInwardNo: "",
    }).error,
    /Select a pending vehicle inward/,
  );
});

test("material outward may link a pending vehicle inward", () => {
  const input = {
    isOutward: true,
    requiresInward: false,
    personOrVehicle: "Vehicle",
  };
  assert.equal(parseVehicleInwardSelection(input).inwardId, null);
  assert.equal(
    parseVehicleInwardSelection({ ...input, sourceInwardNo: "42" }).inwardId,
    42,
  );
});

test("rejects invalid IDs, incoming entries and person-only links", () => {
  const input = {
    isOutward: true,
    requiresInward: false,
    personOrVehicle: "Vehicle",
    sourceInwardNo: "42",
  };
  assert.ok(parseVehicleInwardSelection({ ...input, sourceInwardNo: "0" }).error);
  assert.ok(parseVehicleInwardSelection({ ...input, sourceInwardNo: "abc" }).error);
  assert.ok(parseVehicleInwardSelection({ ...input, isOutward: false }).error);
  assert.ok(parseVehicleInwardSelection({ ...input, personOrVehicle: "Person" }).error);
});

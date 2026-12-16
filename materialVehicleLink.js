function parseVehicleInwardSelection({
  isOutward,
  requiresInward,
  personOrVehicle,
  sourceInwardNo,
}) {
  const selected = String(sourceInwardNo ?? "").trim();
  if (!selected) {
    return requiresInward
      ? { error: "Select a pending vehicle inward for outward." }
      : { inwardId: null };
  }

  const inwardId = Number(selected);
  if (
    !isOutward ||
    String(personOrVehicle || "").trim().toLowerCase() !== "vehicle" ||
    !Number.isInteger(inwardId) ||
    inwardId <= 0
  ) {
    return { error: "Select a valid pending vehicle inward for outward." };
  }
  return { inwardId };
}

module.exports = { parseVehicleInwardSelection };

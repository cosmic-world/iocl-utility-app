import React, { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useParams, useSearchParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableRow,
  Typography,
} from "@mui/material";
import { apiUrl } from "../api";
import { SetSelectedApplication } from "../action/userSlice";

const materialFields = [
  ["Type of request", "type_Of_Request"],
  ["Location", "Location_Code"],
  ["Entry date", "Date_Entry"],
  ["Time", "Time"],
  ["Vehicle No", "Vehicle_No"],
  ["From", "From"],
  ["To", "To"],
  ["Contractor", "Contractor_Name"],
  ["Contractor Aadhaar", "Contractor_Aadhaar"],
  ["Contractor mobile", "Contractor_Mobile"],
  ["Responsible person", "Person_responsible"],
  ["Materials", "Materials"],
  ["Content", "Content"],
  ["Purpose", "Purpose"],
  ["Quantity", "Quantity"],
  ["Challan No", "Challan_No"],
  ["Officer", "Officer_Name"],
  ["Security", "Security_Name"],
  ["Gate pass No", "Gate_Pass_No"],
  ["Remarks", "Remarks"],
  ["Driver", "Driver_Name"],
  ["Helper", "Helper_Name"],
  ["Driver Aadhaar", "Driver_Aadhaar"],
  ["Driver mobile", "Driver_Mobile"],
  ["Driver license", "Driver_License"],
  ["Returnable outward No", "Outward_No", "Outward No"],
  ["Returnable outward date", "Outward_Date", "Outward Date"],
  ["Returnable outward time", "Outward_Time", "Outward Time"],
];

function formatMaterialDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getUTCFullYear()}`;
}

function formatMaterialValue(key, value) {
  if (["Date_Entry", "Outward_Date", "Outward Date"].includes(key)) {
    return formatMaterialDate(value);
  }
  return value instanceof Date ? value.toISOString() : String(value);
}

export default function MaterialApproval() {
  const { token: routeToken } = useParams();
  const [searchParams] = useSearchParams();
  const token = routeToken || searchParams.get("token");
  const dispatch = useDispatch();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState("");
  const [isApproving, setIsApproving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(
      apiUrl(`/api/material-approval?token=${encodeURIComponent(token || "")}`),
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.message || "Unable to load material request.");
        }
        const { type_Of_Request, direction, record, ...rest } = data;
        const updatedData = {
          ...rest,
          record: {
            ...record,
            type_Of_Request,
            direction,
          },
        };
        if (active) setRequest(updatedData);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      });
    dispatch(SetSelectedApplication("IOCL Utility App"));
    return () => {
      active = false;
    };
  }, [dispatch, token]);

  const approveRequest = async () => {
    setIsApproving(true);
    setError("");
    try {
      const response = await fetch(
        apiUrl(
          `/api/material-approval/approve?token=${encodeURIComponent(
            token || "",
          )}`,
        ),
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Approval failed.");
      }
      setRequest((current) => ({
        ...current,
        approvalStatus: data.approvalStatus,
      }));
    } catch (approvalError) {
      setError(approvalError.message);
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "calc(100vh -50px)",
        py: { xs: 3, md: 3 },
        px: 2,
        fontFamily: "Lucida Sans",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          maxWidth: 900,
          mx: "auto",
          border: "1px solid #d8e1ea",
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <Box sx={{ bgcolor: "#0b5cab", color: "white", px: 4, py: 3 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            {request?.title || ""} Request Approval
          </Typography>
          <Typography sx={{ mt: 1, opacity: 0.86 }}>
            Review the details before approving.
          </Typography>
        </Box>
        <Box sx={{ p: { xs: 3, md: 5 } }}>
          {error && (
            <Alert severity="error" sx={{ mb: 3 }}>
              {error}
            </Alert>
          )}
          {!request && !error && (
            <Stack alignItems="center" py={8}>
              <CircularProgress />
            </Stack>
          )}
          {request && (
            <>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                sx={{ mb: 3 }}
              >
                <Box>
                  <Typography color="text.secondary" variant="body2">
                    APPROVING OFFICER
                  </Typography>
                  <Typography variant="h6">{request.officerName}</Typography>
                </Box>
                <Box>
                  <Typography color="text.secondary" variant="body2">
                    APPROVAL STATUS
                  </Typography>
                  <Typography
                    variant="h6"
                    color={
                      request.approvalStatus === "Approved"
                        ? "success.main"
                        : "warning.dark"
                    }
                  >
                    {request.approvalStatus}
                  </Typography>
                </Box>
              </Stack>
              <TableContainer
                component={Paper}
                variant="outlined"
                sx={{ mt: 2 }}
              >
                <Table
                  size="small"
                  sx={{ tableLayout: "fixed", width: "100%" }}
                >
                  <TableBody>
                    {materialFields.map(([label, key, alternateKey]) => {
                      const value =
                        label == "Time"
                          ? request.record.direction === "IN"
                            ? request.record.Time_IN
                            : request.record.Time_OUT
                          : (request.record?.[key] ??
                            (alternateKey
                              ? request.record?.[alternateKey]
                              : undefined));
                      if (
                        value === null ||
                        value === undefined ||
                        value === ""
                      ) {
                        return null;
                      }
                      return (
                        <TableRow key={key}>
                          <TableCell
                            sx={{
                              width: { xs: "38%", sm: 220 },
                              fontWeight: 700,
                              verticalAlign: "top",
                            }}
                          >
                            {label}
                          </TableCell>
                          <TableCell
                            sx={{
                              whiteSpace: "pre-wrap",
                              overflowWrap: "anywhere",
                              wordBreak: "break-word",
                              verticalAlign: "top",
                            }}
                          >
                            {formatMaterialValue(key, value)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
              {request.approvalStatus === "Pending" ? (
                <Button
                  variant="contained"
                  color="success"
                  disabled={isApproving}
                  onClick={approveRequest}
                  sx={{ mt: 4 }}
                >
                  {isApproving ? "Approving..." : "Approve request"}
                </Button>
              ) : null}
            </>
          )}
        </Box>
      </Paper>
    </Box>
  );
}

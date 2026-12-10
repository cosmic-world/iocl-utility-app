import React from "react";
import {
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import { Close, Search } from "@mui/icons-material";

export default function TableSearchBar({
  value,
  onChange,
  placeholder,
  ariaLabel,
  resultCount,
}) {
  const isFiltering = value.trim().length > 0;

  return (
    <div
      className="d-flex align-items-center justify-content-start flex-wrap gap-2"
      style={{
        padding: "10px 12px",
        backgroundColor: "#f8fafc",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      <TextField
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        size="small"
        variant="outlined"
        sx={{
          width: "min(100%, 480px)",
          "& .MuiOutlinedInput-root": {
            borderRadius: "10px",
            backgroundColor: "#fff",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.08)",
          },
          "& .MuiInputBase-input": {
            fontFamily: "Lucida Sans",
            fontSize: "0.875rem",
            padding: "10px 8px",
          },
          "& .MuiInputBase-input::placeholder": {
            opacity: 0.7,
            fontSize: "0.8rem",
          },
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Search fontSize="small" color="action" />
            </InputAdornment>
          ),
          endAdornment: value ? (
            <InputAdornment position="end">
              <IconButton
                size="small"
                aria-label="Clear table search"
                onClick={() => onChange("")}
                edge="end"
              >
                <Close fontSize="small" />
              </IconButton>
            </InputAdornment>
          ) : null,
        }}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ fontWeight: 600, whiteSpace: "nowrap" }}
      >
        {isFiltering
          ? `${resultCount} matching ${resultCount === 1 ? "record" : "records"}`
          : `${resultCount} ${resultCount === 1 ? "record" : "records"}`}
      </Typography>
    </div>
  );
}

import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { Button } from "@mui/material";
import RoleRestrictedTooltip from "../components/RoleRestrictedTooltip";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";
import useBilingual from "../i18n/useBilingual";

export default function NavbarTemporaryPass() {
  const dispatch = useDispatch();
  const t = useBilingual();
  const { navBarComponent, userType } = useSelector((state) => state.myApp);
  return (
    <div className="navbar">
      <div className="mm-nav mm-nav-centered">
        <Button
          variant={
            navBarComponent === "tempPassDashboard" ? "contained" : "outlined"
          }
          color="warning"
          sx={{
            my: 0,
            maxWidth: 320,
            width: "100%",
            backgroundColor:
              navBarComponent === "tempPassDashboard" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("TT Crew Temporary Pass Request"));
            dispatch(NavBarComponent("tempPassDashboard"));
          }}
        >
          {"Temporary Pass Request"}
        </Button>
        <Button
          variant={
            navBarComponent === "tempPassHistory" ? "contained" : "outlined"
          }
          color="warning"
          sx={{
            my: 0,
            maxWidth: 320,
            width: "100%",
            backgroundColor:
              navBarComponent === "tempPassHistory" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(
              SetSelectedApplication("TT Crew Temporary Pass History"),
            );
            dispatch(NavBarComponent("tempPassHistory"));
          }}
        >
          {"Temporary Pass History"}
        </Button>
        <RoleRestrictedTooltip
          show={userType == "User" || userType == "Contractor"}
        >
          <Button
            variant={
              navBarComponent === "masterData" ? "contained" : "outlined"
            }
            color="warning"
            sx={{
              my: 0,
              maxWidth: 320,
              width: "100%",
              backgroundColor:
                navBarComponent === "masterData" ? "null" : "white",
              "&:disabled": {
                cursor: "not-allowed",
                backgroundColor: "white",
                pointerEvents: "all !important",
              },
            }}
            onClick={() => {
              dispatch(SetSelectedApplication("TT Crew Master Data"));
              dispatch(NavBarComponent("masterData"));
            }}
            disabled={userType == "User" || userType == "Contractor"}
          >
            {"TT Crew Master Data"}
          </Button>
        </RoleRestrictedTooltip>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from "react";
import { Button } from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";
import RoleRestrictedTooltip from "../components/RoleRestrictedTooltip";
import useBilingual from "../i18n/useBilingual";

export default function NavbarWorkerEntry() {
  const dispatch = useDispatch();
  const t = useBilingual();
  const { navBarComponent, userType } = useSelector((state) => state.myApp);
  return (
    <div className="navbar">
      <div className="mm-nav mm-nav-centered">
        <RoleRestrictedTooltip show={userType == "User"}>
          <Button
            variant={
              navBarComponent === "labourPassDashboard"
                ? "contained"
                : "outlined"
            }
            color="warning"
            sx={{
              my: 0,
              maxWidth: 320,
              width: "100%",
              backgroundColor:
                navBarComponent === "labourPassDashboard" ? "null" : "white",
            }}
            onClick={() => {
              dispatch(SetSelectedApplication("Worker Entry Request"));
              dispatch(NavBarComponent("labourPassDashboard"));
            }}
            disabled={userType == "User"}
          >
            {"Worker Entry Request"}
          </Button>
        </RoleRestrictedTooltip>
        <Button
          variant={
            navBarComponent === "labourPassApproval" ? "contained" : "outlined"
          }
          color="warning"
          sx={{
            my: 0,
            maxWidth: 320,
            width: "100%",
            backgroundColor:
              navBarComponent === "labourPassApproval" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Worker Pass Approval Centre"));
            dispatch(NavBarComponent("labourPassApproval"));
          }}
        >
          {"Approval Centre"}
        </Button>
        <Button
          variant={
            navBarComponent === "labourPassHistory" ? "contained" : "outlined"
          }
          color="warning"
          sx={{
            my: 0,
            maxWidth: 320,
            width: "100%",
            backgroundColor:
              navBarComponent === "labourPassHistory" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Worker Pass History"));
            dispatch(NavBarComponent("labourPassHistory"));
          }}
        >
          {"Approval History"}
        </Button>
        <RoleRestrictedTooltip show={userType == "User"}>
          <Button
            variant={
              navBarComponent === "contractor_masterData"
                ? "contained"
                : "outlined"
            }
            color="warning"
            sx={{
              my: 0,
              maxWidth: 320,
              width: "100%",
              backgroundColor:
                navBarComponent === "contractor_masterData" ? "null" : "white",
            }}
            onClick={() => {
              dispatch(SetSelectedApplication("Worker Master Data"));
              dispatch(NavBarComponent("contractor_masterData"));
            }}
            disabled={userType == "User"}
          >
            {"Worker Master Data"}
          </Button>
        </RoleRestrictedTooltip>
        <Button
          variant={
            navBarComponent === "contractor_cred" ? "contained" : "outlined"
          }
          color="warning"
          sx={{
            my: 0,
            maxWidth: 320,
            width: "100%",
            backgroundColor:
              navBarComponent === "contractor_cred" ? "null" : "white",
            "&:disabled": {
              cursor: "not-allowed",
              backgroundColor: "white",
              pointerEvents: "all !important",
            },
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Contractor Master Data"));
            dispatch(NavBarComponent("contractor_cred"));
          }}
          // disabled={userType == "User"}
        >
          {"Contractor Master Data"}
        </Button>
      </div>
    </div>
  );
}

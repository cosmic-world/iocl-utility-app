import React, { useState } from "react";
import { useSelector, useDispatch } from "react-redux";
import { Button } from "@mui/material";
import RoleRestrictedTooltip from "./RoleRestrictedTooltip";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";

export default function NavbarTT_InOut() {
  const dispatch = useDispatch();
  const { navBarComponent, userType } = useSelector((state) => state.myApp);
  return (
    <div style={{ width: "100%" }}>
      <div className="navbar">
        <div className="mm-nav mm-nav-centered">
          <RoleRestrictedTooltip show={userType == "User"}>
            <Button
              variant={
                navBarComponent === "ttInOutDashboard"
                  ? "contained"
                  : "outlined"
              }
              color="warning"
              disabled={userType == "User"}
              sx={{
                my: 0,
                maxWidth: 320,
                width: "100%",
                backgroundColor:
                  navBarComponent === "ttInOutDashboard" ? "null" : "white",
              }}
              onClick={() => {
                dispatch(SetSelectedApplication("TT IN-OUT Dashboard"));
                dispatch(NavBarComponent("ttInOutDashboard"));
              }}
            >
              TT IN-OUT Dashboard
            </Button>
          </RoleRestrictedTooltip>
          <Button
            variant={
              navBarComponent === "ttInOutHistory" ? "contained" : "outlined"
            }
            color="warning"
            sx={{
              my: 0,
              maxWidth: 320,
              width: "100%",
              backgroundColor:
                navBarComponent === "ttInOutHistory" ? "null" : "white",
            }}
            onClick={() => {
              dispatch(SetSelectedApplication("TT IN-OUT History"));
              dispatch(NavBarComponent("ttInOutHistory"));
            }}
          >
            TT IN-OUT History
          </Button>
        </div>
      </div>
    </div>
  );
}

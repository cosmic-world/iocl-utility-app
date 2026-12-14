import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useSelector } from "react-redux";
import NavbarTT_InOut from '../components/NavbarTT_InOut'

export default function TT_In_Out() {
  return (
    <div
          className={
            "d-flex flex-column justify-content-start align-items-start w-100 h-100 p-0"
          }
          style={{
            overflowY: "hidden",
            overflowX: "auto",
            backgroundColor: "#dee4ea",
          }}
        >
          <NavbarTT_InOut />
          </div>
  )
}

import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useSelector } from "react-redux";
import Table from "react-bootstrap/Table";
import "../css/page_layout.css";
import NavbarPermit from "../components/NavbarPermit";

export default function PermitDisplay() {
  const { PermitList, officerList } = useSelector((state) => state.myApp);
  const [startIndex, setstartIndex] = useState(0);
  const tableRef = useRef(null);
  const tableHeadRef = useRef(null);
  const [tableSize, setTableSize] = useState({
    height: 0,
    headerHeight: 0,
  });
  useLayoutEffect(() => {
    const measureTable = () => {
      setTableSize({
        height: tableRef.current?.clientHeight || 0,
        headerHeight: tableHeadRef.current?.clientHeight || 0,
      });
    };
    measureTable();
    window.addEventListener("resize", measureTable);
    return () => window.removeEventListener("resize", measureTable);
  }, []);

  const tableBodyHeight = Math.max(
    0,
    tableSize.height - tableSize.headerHeight - 8,
  );
  const tbody_rows_count = Math.floor(tableBodyHeight / 45);
  const step = tbody_rows_count;
  const rowHeight =
    tbody_rows_count > 0 ? tableBodyHeight / tbody_rows_count : 45;
  const [clock, setClock] = React.useState(0);
  const officerListForLocation = officerList;

  useEffect(() => {
    setInterval(() => {
      if (clock > 5000) {
        setClock(0);
      } else {
        setClock((prevTemp) => prevTemp + 1);
      }
    }, 5000);
  }, []);

  const uniquePermitList = [
    ...new Map(PermitList.map((item) => [item["Permit No"], item])).values(),
  ];
  const findOfficerName = (item) => {
    const filteredOfficerName = officerListForLocation.find(
      (officer) => officer["Emp_ID"] == item,
    );
    if (filteredOfficerName) {
      return filteredOfficerName["OFFICER_NAME"];
    } else {
      return item;
    }
  };

  useEffect(() => {
    setstartIndex((prevState) =>
      prevState + step < uniquePermitList.length ? prevState + step : 0,
    );
  }, [clock]);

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
      <NavbarPermit />

      <div
        ref={tableRef}
        className="ttes_table_view"
      >
        <Table
          bordered
          hover
          className="ttes_table permit-table"
          style={{ margin: 0 }}
        >
          <thead ref={tableHeadRef} className="table-head">
            <tr>
              <th style={{ width: 100 }}>SL NO</th>
              <th style={{ width: 150 }}>DATE</th>
              <th style={{ width: 150 }}>PERMIT TYPE</th>
              <th style={{ width: 150 }}>PERMIT NO</th>
              <th style={{ width: 200 }}>CONTRACTOR NAME</th>
              <th>WORK DESCRIPTION</th>
              <th>WORK LOCATION</th>
              <th style={{ width: 200 }}>OFFICER NAME</th>
              <th style={{ width: 140 }}>CLEARANCE FROM</th>
              <th style={{ width: 140 }}>CLEARANCE TILL</th>
            </tr>
          </thead>
          <tbody
            style={{
              overflow: "hidden",
            }}
          >
            {Array.from({ length: tbody_rows_count }, (_, i) => {
              const permit = uniquePermitList[i + startIndex];
              return (
                <tr key={i} style={{ height: rowHeight }}>
                  <td style={{ textAlign: "center" }}>
                    {permit ? i + 1 + startIndex : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Date"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Permit Type"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Permit No"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Contractor Name"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit
                      ? (
                          permit["Work Description"]?.split("/")[1] ||
                          permit["Work Description"]
                        )?.slice(0, 100)
                      : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Work Location"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? findOfficerName(permit["Receiver Name"]) : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Clearance From"] : ""}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    {permit ? permit["Clearance Till"] : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
    </div>
  );
}

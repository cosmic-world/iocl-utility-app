import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useSelector } from "react-redux";
import Table from "react-bootstrap/Table";
import "../css/page_layout.css";
import NavbarPermit from "../components/NavbarPermit";
import useBilingual from "../i18n/useBilingual";

export default function PermitDisplay() {
  const t = useBilingual();
  const { PermitList, officerList, localLanguageCode } = useSelector(
    (state) => state.myApp,
  );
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
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(measureTable)
        : null;
    if (observer && tableRef.current) observer.observe(tableRef.current);
    if (observer && tableHeadRef.current)
      observer.observe(tableHeadRef.current);
    return () => {
      window.removeEventListener("resize", measureTable);
      if (observer) observer.disconnect();
    };
  }, [localLanguageCode]);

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

      <div ref={tableRef} className="ttes_table_view">
        <Table
          bordered
          hover
          className="ttes_table permit-table"
          style={{ margin: 0 }}
        >
          <thead ref={tableHeadRef} className="table-head">
            <tr style={{ textTransform: "uppercase" }}>
              <th style={{ width: 100 }}>{t("SL No")}</th>
              <th style={{ width: 150 }}>{t("Date")}</th>
              <th style={{ width: 150 }}>{t("Permit Type")}</th>
              <th style={{ width: 150 }}>{t("Permit No")}</th>
              <th style={{ width: 200 }}>{t("Contractor Name")}</th>
              <th>{t("Work Description")}</th>
              <th>{t("Work Location")}</th>
              <th style={{ width: 200 }}>{t("Officer Name")}</th>
              <th style={{ width: 140 }}>{t("Clearance From")}</th>
              <th style={{ width: 140 }}>{t("Clearance Till")}</th>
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

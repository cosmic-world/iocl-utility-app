import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";
import TempPassDashboard from "./tempPassRecords";
import TempPassHistoryTable from "./TempPassHistoryTable";
import Home2 from "./Home2";
import ProgressPage from "./ProgressPage";
import Contacts from "./contacts";
import MasterData from "./MasterData";
import LabourMasterData from "./LabourMasterData";
import LabourPassDashboard from "./LabourPassDashboard";
import ContractorCredentials from "./ContractorCredentials";
import OfficerCredentials from "./OfficerCredentials";
import FormControlPage from "./formControlPage";
import PermitDisplay from "./permitDisplay";
import LayoutDisplay from "./layoutDisplay";
import ModifyRecords from "./modifyRecords";
import LabourApprovalDashboard from "./LabourApprovalDashboard";
import LabourApprovalHistory from "./LabourApprovalHistory";
import SignIn from "./SignIn";
import MaterialGatePass from "./MaterialGatePass";
import TT_In_Out from "./TT_In_Out";

const APPLICATION_ROUTE_CODES = {
  tempPassDashboard: "TT_CREW_TEMP_PASS",
  tempPassHistory: "TT_CREW_TEMP_PASS",
  masterData: "TT_CREW_TEMP_PASS",
  formControl: "PERMIT_DASHBOARD",
  permitDisplay: "PERMIT_DASHBOARD",
  layoutDisplay: "PERMIT_DASHBOARD",
  modifyRecords: "PERMIT_DASHBOARD",
  labourPassDashboard: "WORKER_ENTRY",
  labourPassApproval: "WORKER_ENTRY",
  labourPassHistory: "WORKER_ENTRY",
  contractor_masterData: "WORKER_ENTRY",
  contractor_cred: "WORKER_ENTRY",
  iocl_incoming: "MATERIAL_MANAGEMENT",
  iocl_returnable: "MATERIAL_MANAGEMENT",
  iocl_non_return: "MATERIAL_MANAGEMENT",
  contractor_incoming: "MATERIAL_MANAGEMENT",
  contractor_return: "MATERIAL_MANAGEMENT",
  contractor_non_return: "MATERIAL_MANAGEMENT",
  inward: "MATERIAL_MANAGEMENT",
  outward: "MATERIAL_MANAGEMENT",
};

export default function LandingPage({
  state,
  handleSyncContractor,
  handleSync,
  handleSyncOfficer,
  handleSyncAllOfficer,
  showEntryForm,
  setShowEntryForm,
}) {
  const dispatch = useDispatch();
  const { navBarComponent, authorized, applicationEntitlements } = useSelector(
    (state) => state.myApp,
  );

  useEffect(() => {
    const applicationCode = APPLICATION_ROUTE_CODES[navBarComponent];
    if (!authorized || !applicationCode) return undefined;

    const entitlement = applicationEntitlements?.applications?.find(
      (application) => application.code === applicationCode,
    );
    if (!entitlement || entitlement.accessType === "legacy") {
      return undefined;
    }

    const accessValidTill =
      entitlement.accessValidTill ?? entitlement.validTill;
    const validTill = accessValidTill
      ? new Date(accessValidTill).getTime()
      : Number.NaN;
    const redirectToDashboard = () => {
      dispatch(NavBarComponent("home2"));
      dispatch(SetSelectedApplication("Application Dashboard"));
      window.alert(
        "This application's trial or subscription has expired. Contact the administrator.",
      );
    };

    if (
      !entitlement.enabled ||
      !Number.isFinite(validTill) ||
      validTill <= Date.now()
    ) {
      redirectToDashboard();
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      if (Date.now() >= validTill) {
        window.clearInterval(intervalId);
        redirectToDashboard();
      }
    }, 30000);
    return () => window.clearInterval(intervalId);
  }, [applicationEntitlements, authorized, dispatch, navBarComponent]);

  return (
    <div
      className="w-100"
      style={{ height: "calc(100% - 50px)", overflowY: "auto" }}
    >
      {navBarComponent === "" ? <ProgressPage /> : null}
      {navBarComponent === "home2" ? <Home2 /> : null}
      {navBarComponent === "tempPassDashboard" ? <TempPassDashboard /> : null}
      {navBarComponent === "tempPassHistory" ? <TempPassHistoryTable /> : null}
      {navBarComponent === "masterData" ? <MasterData /> : null}
      {navBarComponent === "labourPassDashboard" ? (
        <LabourPassDashboard />
      ) : null}
      {navBarComponent === "labourPassApproval" ? (
        <LabourApprovalDashboard />
      ) : null}
      {navBarComponent == "labourPassHistory" ? (
        <LabourApprovalHistory />
      ) : null}
      {navBarComponent === "contractor_masterData" ? (
        <LabourMasterData handleSync={handleSync} />
      ) : null}
      {navBarComponent === "contractor_cred" ? (
        <ContractorCredentials handleSyncContractor={handleSyncContractor} />
      ) : null}
      {navBarComponent === "officer_cred" ? (
        <OfficerCredentials
          handleSyncOfficer={handleSyncOfficer}
          handleSyncAllOfficer={handleSyncAllOfficer}
        />
      ) : null}
      {navBarComponent === "contacts" ? <Contacts /> : null}
      {navBarComponent === "formControl" ? <FormControlPage /> : null}
      {navBarComponent === "permitDisplay" ? <PermitDisplay /> : null}
      {navBarComponent === "layoutDisplay" ? (
        <LayoutDisplay state={state} />
      ) : null}
      {navBarComponent === "modifyRecords" ? <ModifyRecords /> : null}
      {navBarComponent === "sign-in" ? (
        <SignIn
          showEntryForm={showEntryForm}
          setShowEntryForm={setShowEntryForm}
        />
      ) : null}
      {[
        "iocl_incoming",
        "iocl_returnable",
        "iocl_non_return",
        "contractor_incoming",
        "contractor_return",
        "contractor_non_return",
        "inward",
        "outward",
      ].includes(navBarComponent) ? (
        <MaterialGatePass
          showEntryForm={showEntryForm}
          setShowEntryForm={setShowEntryForm}
        />
      ) : null}
      {navBarComponent === "ttInOutDashboard" ? <TT_In_Out /> : null}
    </div>
  );
}

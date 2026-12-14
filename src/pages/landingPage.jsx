import { useSelector } from "react-redux";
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

export default function LandingPage({
  state,
  handleSyncContractor,
  handleSync,
  handleSyncOfficer,
  handleSyncAllOfficer,
  showEntryForm,
  setShowEntryForm,
}) {
  const navBarComponent = useSelector((state) => state.myApp.navBarComponent);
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
      {navBarComponent === "ttInOutDashboard" ? <TT_In_Out/> : null}
    </div>
  );
}

import { Button, IconButton, Tooltip } from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";
import SummarizeOutlinedIcon from "@mui/icons-material/SummarizeOutlined";
import useBilingual from "../i18n/useBilingual";

export default function NavbarMaterialManagement({
  onOpenEntryForm,
  showEntryForm,
}) {
  const dispatch = useDispatch();
  const t = useBilingual();
  const { navBarComponent } = useSelector((state) => state.myApp);

  return (
    <div className="navbar">
      <div className="mm-nav">
        <Button
          variant={showEntryForm ? "contained" : "outlined"}
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor: showEntryForm ? "null" : "white",
          }}
          onClick={onOpenEntryForm}
        >
          {"Gate-Pass Form"}
        </Button>
        <Button
          variant={
            navBarComponent === "iocl_incoming" ? "contained" : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "iocl_incoming" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("IOCL Incoming"));
            dispatch(NavBarComponent("iocl_incoming"));
          }}
        >
          {"IOCL Incoming"}
        </Button>
        <Button
          variant={
            navBarComponent === "iocl_non_return" ? "contained" : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "iocl_non_return" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("IOCL Non-Returnable"));
            dispatch(NavBarComponent("iocl_non_return"));
          }}
        >
          {"IOCL Non-Returnable"}
        </Button>
        <Button
          variant={
            navBarComponent === "iocl_returnable" ? "contained" : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "iocl_returnable" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("IOCL Returnable"));
            dispatch(NavBarComponent("iocl_returnable"));
          }}
        >
          {"IOCL Returnable"}
        </Button>
        <Button
          variant={
            navBarComponent === "contractor_incoming" ? "contained" : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "contractor_incoming" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Contractor Incoming"));
            dispatch(NavBarComponent("contractor_incoming"));
          }}
        >
          {"Contractor Incoming"}
        </Button>
        <Button
          variant={
            navBarComponent === "contractor_non_return"
              ? "contained"
              : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "contractor_non_return" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Contractor Non-Returnable"));
            dispatch(NavBarComponent("contractor_non_return"));
          }}
        >
          {"Contractor Non-Return"}
        </Button>
        <Button
          variant={
            navBarComponent === "contractor_return" ? "contained" : "outlined"
          }
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor:
              navBarComponent === "contractor_return" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Contractor Returnable"));
            dispatch(NavBarComponent("contractor_return"));
          }}
        >
          {"Contractor Returnable"}
        </Button>
        <Button
          variant={navBarComponent === "inward" ? "contained" : "outlined"}
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor: navBarComponent === "inward" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Vehicle Inward"));
            dispatch(NavBarComponent("inward"));
          }}
        >
          {"Vehicle Inward"}
        </Button>
        <Button
          variant={navBarComponent === "outward" ? "contained" : "outlined"}
          color="warning"
          size="small"
          sx={{
            my: 0,
            maxWidth: 180,
            width: "100%",
            backgroundColor: navBarComponent === "outward" ? "null" : "white",
          }}
          onClick={() => {
            dispatch(SetSelectedApplication("Vehicle Outward"));
            dispatch(NavBarComponent("outward"));
          }}
        >
          {"Vehicle Outward"}
        </Button>
      </div>
    </div>
  );
}

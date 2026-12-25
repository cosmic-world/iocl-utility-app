import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import PhoneIcon from "@mui/icons-material/Phone";
import Button from "@mui/material/Button";
import AlternateEmailIcon from "@mui/icons-material/AlternateEmail";
import { useDispatch, useSelector } from "react-redux";
import { NavBarComponent, SetSelectedApplication } from "../action/userSlice";

export default function contacts() {
  const dispatch = useDispatch();
  const { userType } = useSelector((state) => state.myApp);
  return (
    <div className="d-flex w-100 h-100 justify-content-center align-items-center">
      <Card className="card-style" style={{ position: "relative" }}>
        <CardContent
          className="card-content w-100 h-100 d-flex flex-column justify-content-center align-items-center"
          style={{
            color: "black",
            fontFamily: "Lucida Sans",
            fontStyle: "italic",
            fontWeight: "bold",
            textAlign: "center",
          }}
        >
          <label
            style={{ color: "#0458d4", fontStyle: "normal", margin: "1rem" }}
          >
            <span>
              <PhoneIcon className="icon-size" />
            </span>
            +91 8939319191
          </label>
          <label
            style={{ color: "#0458d4", fontStyle: "normal", margin: "1rem" }}
          >
            <span>
              <PhoneIcon className="icon-size" />
            </span>
            +91 9488437115
          </label>
          <label
            style={{ color: "#d40404", fontStyle: "normal", margin: "1rem" }}
          >
            <span>
              <AlternateEmailIcon className="icon-size" />
            </span>
            sales@tasrnd.in
          </label>
          {userType === "" && (
            <Button
              type="button"
              variant="text"
              size="small"
              color="secondary"
              style={{
                width: 200,
                fontWeight: "bold",
                borderTop: "1px solid",
                borderRadius: 0,
                position: "absolute",
                bottom: 0,
                padding: "8px 11px",
              }}
              onClick={() => {
                dispatch(NavBarComponent("sign-in"));
                dispatch(SetSelectedApplication("Sign In"));
              }}
            >
              Go to Sign In
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

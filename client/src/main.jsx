import React from "react";
import ReactDOM from "react-dom/client";
import { CopilotKit } from "@copilotkit/react-core";
import "./index.css";
import App from "./App.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <CopilotKit
      runtimeUrl="http://localhost:4000/api/copilotkit"
      agent="pantry_chef"
    >
      <App />
    </CopilotKit>
  </React.StrictMode>
);

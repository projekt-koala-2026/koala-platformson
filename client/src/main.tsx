import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import NotificationProvider from "./components/NotificationProvider";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("Root element was not found");
createRoot(root).render(
    <StrictMode>
        <NotificationProvider>
            <App />
        </NotificationProvider>
    </StrictMode>
);

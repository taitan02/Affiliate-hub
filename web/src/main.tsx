import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./index.css";
import { Shell } from "./components/Shell";
import { Board } from "./pages/Board";
import { Links } from "./pages/Links";
import { Music } from "./pages/Music";
import { NewVideo } from "./pages/NewVideo";
import { Product } from "./pages/Product";
import { Radar } from "./pages/Radar";
import { RunPage } from "./pages/Run";

const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<Board />} />
            <Route path="/new" element={<NewVideo />} />
            <Route path="/runs/:id" element={<RunPage />} />
            <Route path="/products/:id" element={<Product />} />
            <Route path="/links" element={<Links />} />
            <Route path="/radar" element={<Radar />} />
            <Route path="/music" element={<Music />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

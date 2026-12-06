import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import "./index.css";
import { Shell } from "./components/Shell";
import { Board } from "./pages/Board";
import { BuyersBoard } from "./pages/buyers/Board";
import { BuyersWorkspace } from "./pages/buyers/Workspace";
import { Links } from "./pages/Links";
import { Music } from "./pages/Music";
import { NewVideo } from "./pages/NewVideo";
import { Product } from "./pages/Product";
import { RadarHistory } from "./pages/radar/History";
import { RadarInsights } from "./pages/radar/Insights";
import { RadarLayout } from "./pages/radar/Layout";
import { RadarQueue } from "./pages/radar/Queue";
import { RadarScanDetail } from "./pages/radar/Scan";
import { RadarSettings } from "./pages/radar/Settings";
import { RunPage } from "./pages/Run";
import { Settings } from "./pages/Settings";
import { Sheet } from "./pages/Sheet";
import { CarouselData } from "./pages/carousel/Data";
import { CarouselIdeas } from "./pages/carousel/Ideas";
import { CarouselLayout } from "./pages/carousel/Layout";
import { CarouselList } from "./pages/carousel/List";
import { CarouselWorkspace } from "./pages/carousel/Workspace";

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
            <Route path="/buyers" element={<BuyersBoard key="buyers" kind="buyers" />} />
            <Route path="/buyers/:id/:step?" element={<BuyersWorkspace kind="buyers" />} />
            <Route path="/versus" element={<BuyersBoard key="versus" kind="versus" />} />
            <Route path="/versus/:id/:step?" element={<BuyersWorkspace kind="versus" />} />
            <Route path="/sheet" element={<Sheet />} />
            <Route path="/links" element={<Links />} />
            <Route path="/radar" element={<RadarLayout />}>
              <Route index element={<RadarQueue />} />
              <Route path="scans" element={<RadarHistory />} />
              <Route path="insights" element={<RadarInsights />} />
              <Route path="settings" element={<RadarSettings />} />
            </Route>
            <Route path="/radar/scans/:id" element={<RadarScanDetail />} />
            <Route path="/carousel" element={<CarouselLayout />}>
              <Route index element={<CarouselIdeas />} />
              <Route path="list" element={<CarouselList />} />
              <Route path="data" element={<CarouselData />} />
            </Route>
            <Route path="/carousel/:id" element={<CarouselWorkspace />} />
            <Route path="/music" element={<Music />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

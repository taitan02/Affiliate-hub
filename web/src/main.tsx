import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Route, Routes } from "react-router";
import "./index.css";
import { Board } from "./pages/Board";
import { Links } from "./pages/Links";
import { Music } from "./pages/Music";
import { NewVideo } from "./pages/NewVideo";
import { Product } from "./pages/Product";
import { Radar } from "./pages/Radar";
import { RunPage } from "./pages/Run";

const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
new EventSource("/api/events").onmessage = () => void client.invalidateQueries();

const tab = ({ isActive }: { isActive: boolean }) => (isActive ? "font-medium" : "text-stone-500 dark:text-stone-400");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <header className="border-b border-stone-200 dark:border-stone-800">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3 text-sm">
            <span className="font-medium">Affiliate Hub</span>
            <NavLink to="/" end className={tab}>Video</NavLink>
            <NavLink to="/links" className={tab}>Link</NavLink>
            <NavLink to="/radar" className={tab}>Radar</NavLink>
            <NavLink to="/music" className={tab}>Nhạc</NavLink>
          </nav>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-6">
          <Routes>
            <Route path="/" element={<Board />} />
            <Route path="/new" element={<NewVideo />} />
            <Route path="/runs/:id" element={<RunPage />} />
            <Route path="/products/:id" element={<Product />} />
            <Route path="/links" element={<Links />} />
            <Route path="/radar" element={<Radar />} />
            <Route path="/music" element={<Music />} />
          </Routes>
        </main>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);

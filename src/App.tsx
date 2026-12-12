import { lazy, Suspense } from "react";
import { createBrowserRouter, Link, Outlet, RouterProvider } from "react-router";
import "./app/store"; // subscribe the stores to the event bus before any command is sent
import "./app/setupStore";
import "./app/runStore";
import Landing from "./pages/Landing";
import { missingCaps, Unsupported } from "./pages/Library";
import { LogoMark, TopBar } from "./ui/shell";
import { Toasts } from "./ui/toasts";

// Code splitting per route: the landing page loads first, other screens on demand.
const Files = lazy(() => import("./pages/Files"));
const Signals = lazy(() => import("./pages/Signals"));
const Settings = lazy(() => import("./pages/Settings"));
const Review = lazy(() => import("./pages/Review"));
const Analysis = lazy(() => import("./pages/analysis/Analysis"));
const Analyses = lazy(() => import("./pages/Library").then((m) => ({ default: m.Analyses })));
const Compare = lazy(() => import("./pages/Compare"));
const Home = lazy(() => import("./pages/Home"));
const Templates = lazy(() => import("./pages/Templates"));
const Vehicles = lazy(() => import("./pages/Library").then((m) => ({ default: m.Vehicles })));
const SettingsPage = lazy(() => import("./pages/Library").then((m) => ({ default: m.SettingsPage })));

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="grid flex-1 place-items-center px-8 text-center">
        <div>
          <svg viewBox="0 0 240 40" className="mx-auto mb-6 h-10 w-60" aria-hidden="true">
            <path d="M0 20h40l8-14 10 28 10-20 8 6h164" fill="none" stroke="#2F6BFF" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <h1 className="text-2xl font-bold">Signal lost</h1>
          <p className="mt-2 text-ink-2">This page does not exist.</p>
          <Link to="/" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover">
            Go to the start page
          </Link>
        </div>
      </main>
    </div>
  );
}

function RootLayout() {
  return (
    <>
      <Suspense
        fallback={
          <div className="grid min-h-screen place-items-center">
            <LogoMark size={36} />
          </div>
        }
      >
        <Outlet />
      </Suspense>
      <Toasts />
    </>
  );
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/new/files", element: <Files /> },
      { path: "/new/signals", element: <Signals /> },
      { path: "/new/settings", element: <Settings /> },
      { path: "/new/review", element: <Review /> },
      { path: "/home", element: <Home /> },
      { path: "/analyses", element: <Analyses /> },
      { path: "/compare", element: <Compare /> },
      { path: "/analyses/:id", element: <Analysis /> },
      { path: "/analyses/:id/:tab", element: <Analysis /> },
      { path: "/vehicles", element: <Vehicles /> },
      { path: "/templates", element: <Templates /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/help", element: <Analyses /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

export default function App() {
  const missing = missingCaps();
  if (missing.length) return <Unsupported missing={missing} />;
  return <RouterProvider router={router} />;
}

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { isContractConfigured } from "./lib/contract";
import { ItemPage } from "./pages/ItemPage";
import { ItemsPage } from "./pages/ItemsPage";
import { MyItemsPage } from "./pages/MyItemsPage";
import { PostItemPage } from "./pages/PostItemPage";
import { WalletProvider } from "./wallet/WalletProvider";
import "./styles.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 3_000 } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isContractConfigured ? (
      <QueryClientProvider client={queryClient}>
        <WalletProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<ItemsPage />} />
                <Route path="items/:id" element={<ItemPage />} />
                <Route path="post" element={<PostItemPage />} />
                <Route path="me" element={<MyItemsPage />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </WalletProvider>
      </QueryClientProvider>
    ) : (
      <main className="app">
        <h1>🎒 Lost &amp; Found</h1>
        <p className="error">
          No contract address yet. Deploy the contract (<code>npm run deploy:sepolia</code>), run <code>npm run export</code>, then restart the frontend.
        </p>
      </main>
    )}
  </StrictMode>,
);

import { NavLink, Outlet } from "react-router";
import { useStats } from "../hooks/queries";
import { useWallet } from "../wallet/WalletProvider";
import { ConnectButton } from "./ConnectButton";

export function Layout() {
  const { account, error } = useWallet();
  const { data: stats } = useStats();
  return (
    <div className="app">
      <header>
        <NavLink to="/" className="brand">
          🎒 Lost &amp; Found
        </NavLink>
        <nav>
          <NavLink to="/">Items</NavLink>
          <NavLink to="/post">Post an item</NavLink>
          {account && <NavLink to="/me">My items</NavLink>}
        </nav>
        <ConnectButton />
      </header>
      {error && <p className="error banner">{error}</p>}
      <main>
        <Outlet />
      </main>
      <footer className="muted">
        {stats
          ? `${stats.totalItems} items (${stats.open} open · ${stats.claimed} claimed · ${stats.approved} approved · ${stats.cancelled} cancelled) · indexed to block ${stats.sync.lastConfirmedBlock}${stats.sync.lagBlocks !== null ? ` (${stats.sync.lagBlocks} behind head)` : ""}`
          : "connecting to backend…"}
      </footer>
    </div>
  );
}

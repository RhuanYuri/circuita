import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import NotificationBell from "./NotificationBell";

function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Fecha o drawer automaticamente ao mudar de rota
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Fecha o drawer ao pressionar Escape
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [menuOpen]);

  function handleLogout() {
    logout();
    navigate("/");
  }

  const userInitials = user?.name
    ? user.name
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "US";

  return (
    <div className="app-shell">
      {menuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="sidebar-top-row">
          <div className="sidebar-brand">
            <h1 className="sidebar-title">Circuita</h1>
            <p className="sidebar-subtitle">Manutenção Corretiva</p>
          </div>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setMenuOpen(false)}
            aria-label="Fechar menu de navegação"
          >
            ×
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Navegação principal">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Dashboard
          </NavLink>

          <NavLink
            to="/equipments"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Equipamentos
          </NavLink>

          <NavLink
            to="/equipment-requests"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Solicitações de Equipamentos
          </NavLink>

          <NavLink
            to="/maintenance-requests"
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            Solicitações de Manutenção
          </NavLink>
        </nav>
      </aside>

      <div className="app-main">
        <header className="app-header">
          <div className="header-left">
            <button
              type="button"
              className="menu-toggle-btn"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Abrir menu de navegação"
              aria-expanded={menuOpen}
            >
              ☰
            </button>

            <div className="header-title-group">
              <h2 className="header-title">Painel</h2>
              <p className="page-subtitle header-subtitle">
                Acompanhe os módulos do sistema.
              </p>
            </div>
          </div>

          <div className="header-user">
            <NotificationBell />

            <div className="user-badge" title={user?.name || "Usuário"}>
              {userInitials}
            </div>

            <div className="header-user-info">
              <strong>{user?.name || "Usuário"}</strong>
              <span>{user?.role || "-"}</span>
            </div>

            <button
              className="btn btn-outline header-logout-btn"
              onClick={handleLogout}
              type="button"
            >
              Sair
            </button>
          </div>
        </header>

        <main className="app-content">{children}</main>
      </div>
    </div>
  );
}

export default Layout;

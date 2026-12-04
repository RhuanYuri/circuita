import { useEffect, useMemo, useState } from "react";
import Layout from "../components/Layout";
import api from "../api/axios";
import { useAuth } from "../contexts/AuthContext";

const LOCATIONS = [
  { key: "LAB_ELETRONICA", label: "Laboratório de Eletrônica", badgeColor: "#0284c7" },
  { key: "GEAD", label: "GEAD", badgeColor: "#7c3aed" },
];

function formatCurrency(value) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function summarizeByLocation(equipments, equipmentRequests, maintenanceRequests, locationKey) {
  const eqs = locationKey
    ? equipments.filter((item) => item.location === locationKey)
    : equipments;
  const eqReqs = locationKey
    ? equipmentRequests.filter((item) => item.location === locationKey)
    : equipmentRequests;
  const maintReqs = locationKey
    ? maintenanceRequests.filter((item) => (item.location || "LAB_ELETRONICA") === locationKey)
    : maintenanceRequests;

  const outOfStock = eqs.filter((item) => Number(item.quantity || 0) <= 0).length;
  const availableEqs = eqs.filter((item) => Number(item.quantity || 0) > 0).length;

  const eqPending = eqReqs.filter((item) => item.status === "PENDENTE").length;
  const eqApproved = eqReqs.filter((item) => item.status === "APROVADA").length;
  const eqWithdrawn = eqReqs.filter((item) => item.status === "RETIRADO").length;
  const eqRejected = eqReqs.filter((item) => item.status === "REJEITADA").length;

  const maintWaiting = maintReqs.filter((item) =>
    ["PENDENTE", "AGUARDANDO_VALIDACAO_ITF"].includes(item.status)
  ).length;
  const maintInProgress = maintReqs.filter((item) =>
    ["VALIDADA", "MANUTENCAO_INICIADA"].includes(item.status)
  ).length;
  const maintDone = maintReqs.filter((item) =>
    ["FINALIZADA", "CONCLUIDA"].includes(item.status)
  ).length;

  const costAvoidance = maintReqs.reduce(
    (acc, item) => acc + (Number(item.cost_avoidance) || 0),
    0
  );

  return {
    totalEquipments: eqs.length,
    availableEqs,
    outOfStock,
    totalEqRequests: eqReqs.length,
    eqPending,
    eqApproved,
    eqWithdrawn,
    eqRejected,
    totalMaint: maintReqs.length,
    maintWaiting,
    maintInProgress,
    maintDone,
    costAvoidance,
  };
}

function LocationPanel({ title, accentColor, summary }) {
  return (
    <section
      className="section-card"
      style={{
        borderTop: `4px solid ${accentColor}`,
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <h2 style={{ margin: 0, fontSize: "1.15rem", color: "#0f172a" }}>{title}</h2>
        <span
          className="badge"
          style={{
            background: `${accentColor}15`,
            color: accentColor,
            fontWeight: 700,
          }}
        >
          {summary.totalEquipments} equipamento(s)
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
          gap: "0.75rem",
        }}
      >
        <div className="metric-card" style={{ padding: "0.85rem" }}>
          <p className="metric-label">Disponíveis</p>
          <h3 className="metric-value" style={{ fontSize: "1.4rem", margin: 0 }}>
            {summary.availableEqs}
          </h3>
        </div>

        <div className="metric-card" style={{ padding: "0.85rem" }}>
          <p className="metric-label">Sem estoque</p>
          <h3
            className="metric-value"
            style={{
              fontSize: "1.4rem",
              margin: 0,
              color: summary.outOfStock > 0 ? "#dc2626" : "#15803d",
            }}
          >
            {summary.outOfStock}
          </h3>
        </div>

        <div className="metric-card" style={{ padding: "0.85rem" }}>
          <p className="metric-label">Pedidos pendentes</p>
          <h3 className="metric-value secondary" style={{ fontSize: "1.4rem", margin: 0 }}>
            {summary.eqPending}
          </h3>
        </div>

        <div className="metric-card" style={{ padding: "0.85rem" }}>
          <p className="metric-label">Cost avoidance</p>
          <h3 className="metric-value accent" style={{ fontSize: "1.15rem", margin: 0 }}>
            {formatCurrency(summary.costAvoidance)}
          </h3>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "0.75rem", fontSize: "0.875rem" }}>
        <div style={{ background: "#f8fafc", padding: "0.75rem", borderRadius: "0.5rem" }}>
          <strong style={{ display: "block", marginBottom: "0.4rem", color: "#334155" }}>
            Solicitações de Equipamento ({summary.totalEqRequests})
          </strong>
          <div>Pendentes: <strong>{summary.eqPending}</strong></div>
          <div>Aprovadas: <strong>{summary.eqApproved}</strong></div>
          <div>Retiradas: <strong>{summary.eqWithdrawn}</strong></div>
          <div>Rejeitadas: <strong>{summary.eqRejected}</strong></div>
        </div>

        <div style={{ background: "#f8fafc", padding: "0.75rem", borderRadius: "0.5rem" }}>
          <strong style={{ display: "block", marginBottom: "0.4rem", color: "#334155" }}>
            Ordens de Manutenção ({summary.totalMaint})
          </strong>
          <div>Aguardando validação: <strong>{summary.maintWaiting}</strong></div>
          <div>Em andamento: <strong>{summary.maintInProgress}</strong></div>
          <div>Concluídas / Finalizadas: <strong>{summary.maintDone}</strong></div>
        </div>
      </div>
    </section>
  );
}

function Dashboard() {
  const { token, user } = useAuth();

  const [equipments, setEquipments] = useState([]);
  const [equipmentRequests, setEquipmentRequests] = useState([]);
  const [maintenanceRequests, setMaintenanceRequests] = useState([]);
  const [locationFilter, setLocationFilter] = useState(
    user?.role === "GESTOR_GEAD" ? "GEAD" : "ALL"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.role === "GESTOR_GEAD") {
      setLocationFilter("GEAD");
    }
  }, [user?.role]);

  async function fetchDashboardData() {
    try {
      setLoading(true);
      setError("");

      const headers = { Authorization: `Bearer ${token}` };
      const [eqRes, eqReqRes, maintRes] = await Promise.all([
        api.get("/equipments/", { headers }),
        api.get("/equipment-requests/", { headers }),
        api.get("/maintenance-requests/", { headers }),
      ]);

      setEquipments(eqRes.data || []);
      setEquipmentRequests(eqReqRes.data || []);
      setMaintenanceRequests(maintRes.data || []);
    } catch (err) {
      console.error("Erro ao carregar indicadores do Dashboard:", err);
      setError(
        err?.response?.data?.detail ||
          "Não foi possível carregar o resumo operacional do Dashboard."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) {
      fetchDashboardData();
    }
  }, [token]);

  const activeLocationKey = locationFilter === "ALL" ? null : locationFilter;

  const overallSummary = useMemo(
    () =>
      summarizeByLocation(
        equipments,
        equipmentRequests,
        maintenanceRequests,
        activeLocationKey
      ),
    [equipments, equipmentRequests, maintenanceRequests, activeLocationKey]
  );

  const labSummary = useMemo(
    () =>
      summarizeByLocation(
        equipments,
        equipmentRequests,
        maintenanceRequests,
        "LAB_ELETRONICA"
      ),
    [equipments, equipmentRequests, maintenanceRequests]
  );

  const geadSummary = useMemo(
    () =>
      summarizeByLocation(
        equipments,
        equipmentRequests,
        maintenanceRequests,
        "GEAD"
      ),
    [equipments, equipmentRequests, maintenanceRequests]
  );

  const isGestorGead = user?.role === "GESTOR_GEAD";

  return (
    <Layout>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          flexWrap: "wrap",
          gap: "1rem",
          marginBottom: "1.25rem",
        }}
      >
        <div>
          <h1 className="page-title">Dashboard Operacional</h1>
          <p className="page-subtitle" style={{ marginBottom: 0 }}>
            Resumo de equipamentos, solicitações e manutenção por status e por local (RF12).
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", maxWidth: "100%" }}>
          <label htmlFor="dashboard-location-filter" style={{ fontSize: "0.875rem", fontWeight: 600 }}>
            Localidade:
          </label>
          <select
            id="dashboard-location-filter"
            className="select"
            value={locationFilter}
            disabled={isGestorGead}
            onChange={(e) => setLocationFilter(e.target.value)}
            style={{ width: "auto", minWidth: "min(220px, 100%)", flex: "1 1 180px" }}
          >
            {!isGestorGead && <option value="ALL">Todas as localidades</option>}
            {LOCATIONS.map((loc) => (
              <option key={loc.key} value={loc.key}>
                {loc.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-outline"
            onClick={fetchDashboardData}
            disabled={loading}
          >
            {loading ? "Atualizando..." : "Atualizar"}
          </button>
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}

      {loading ? (
        <div className="section-card">
          <p className="empty-state">Carregando resumo operacional...</p>
        </div>
      ) : (
        <>
          <div className="dashboard-grid" style={{ marginBottom: "1.5rem" }}>
            <div className="metric-card">
              <p className="metric-label">Equipamentos cadastrados</p>
              <h2 className="metric-value">{overallSummary.totalEquipments}</h2>
              <small style={{ color: overallSummary.outOfStock > 0 ? "#dc2626" : "#64748b" }}>
                {overallSummary.outOfStock} sem estoque
              </small>
            </div>

            <div className="metric-card">
              <p className="metric-label">Solicitações pendentes</p>
              <h2 className="metric-value secondary">
                {overallSummary.eqPending + overallSummary.maintWaiting}
              </h2>
              <small style={{ color: "#64748b" }}>
                {overallSummary.eqPending} equip. · {overallSummary.maintWaiting} manut.
              </small>
            </div>

            <div className="metric-card">
              <p className="metric-label">Manutenções concluídas</p>
              <h2 className="metric-value accent">{overallSummary.maintDone}</h2>
              <small style={{ color: "#64748b" }}>
                {overallSummary.maintInProgress} em andamento
              </small>
            </div>

            <div className="metric-card">
              <p className="metric-label">Cost avoidance acumulado</p>
              <h2 className="metric-value secondary" style={{ fontSize: "1.55rem" }}>
                {formatCurrency(overallSummary.costAvoidance)}
              </h2>
              <small style={{ color: "#64748b" }}>
                {overallSummary.eqWithdrawn} retirada(s) confirmada(s)
              </small>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                locationFilter === "ALL" ? "repeat(auto-fit, minmax(min(340px, 100%), 1fr))" : "1fr",
              gap: "1.25rem",
            }}
          >
            {(locationFilter === "ALL" || locationFilter === "LAB_ELETRONICA") && (
              <LocationPanel
                title="Painel Laboratório de Eletrônica"
                accentColor="#0284c7"
                summary={labSummary}
              />
            )}

            {(locationFilter === "ALL" || locationFilter === "GEAD") && (
              <LocationPanel
                title="Painel GEAD"
                accentColor="#7c3aed"
                summary={geadSummary}
              />
            )}
          </div>
        </>
      )}
    </Layout>
  );
}

export default Dashboard;
